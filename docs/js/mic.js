// Microphone: open for as long as a lesson lasts. It hands on all that it hears, piece by piece (follow), or waits for one spoken
// question and returns just that stretch (listen).
import { settings, note } from './store.js';
import { Vad } from './vad.js';
import { FRAME_MS } from './cutter.js';
import { encodeWav } from './wav.js';
import { aborted } from './player.js';

class Mic {
  vad = null;
  ctx = null;
  stream = null;
  sink = null; // a question is being asked
  ears = null; // the words of a lesson, or of the recording of his words
  past = []; // the last third of a second, in case he answers before we start listening
  level = 0;

  get open() { return !!this.stream?.active; }

  async start() {
    if (this.open && this.ctx?.state !== 'closed') { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; }
    this.vad ??= await Vad.load('vendor/vad/silero16k.bin');
    // With all processing off, Android keeps full-quality playback to a Bluetooth earphone
    const audio = { echoCancellation: settings.clean, noiseSuppression: settings.clean, autoGainControl: settings.clean, channelCount: 1 };
    if (settings.mic) audio.deviceId = { exact: settings.mic };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio });
    } catch (e) {
      if (!settings.mic || e.name === 'NotAllowedError') throw e;
      delete audio.deviceId; // the chosen earphone is not connected
      this.stream = await navigator.mediaDevices.getUserMedia({ audio });
    }
    this.ctx = new AudioContext({ sampleRate: 16000 });
    await this.ctx.audioWorklet.addModule('js/mic-worklet.js');
    this.node = new AudioWorkletNode(this.ctx, 'tap', { numberOfOutputs: 1 });
    this.node.port.onmessage = (e) => this.frame(e.data);
    this.ctx.createMediaStreamSource(this.stream).connect(this.node);
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const t = this.stream.getAudioTracks()[0];
    t.onended = () => note('mic', 'track ended');
    t.onmute = () => note('mic', 'muted by the phone');
    note('mic', { label: t.label, rate: t.getSettings().sampleRate });
  }

  stop() {
    this.follow(null);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.stream = this.ctx = null;
  }

  frame(f) {
    let s = 0;
    for (let i = 0; i < f.length; i++) s += f[i] * f[i];
    this.level = Math.sqrt(s / f.length);
    this.beat = Date.now();
    if (this.sink) return this.sink(f, this.level);
    this.past.push(f);
    if (this.past.length > 10) this.past.shift();
    this.ears?.(f);
  }

  // From now on every frame of 512 samples goes to "each". lost() runs when the phone no longer delivers any. Without arguments: no more
  follow(each, lost) {
    clearInterval(this.pulse);
    this.ears = each ?? null;
    if (!each) return;
    this.vad.reset();
    this.beat = Date.now();
    this.pulse = setInterval(() => { if (Date.now() - this.beat > 5000) { note('mic', 'no sound frames'); this.follow(null); lost?.(); } }, 2500);
  }

  // Resolves {spoke, wav, sec}. onState(level, speaking) runs for every frame.
  listen({ signal, onState, wait = 9000, end = 1250, max = 20000 } = {}) {
    this.vad.reset();
    return new Promise((ok, no) => {
      if (signal?.aborted) return no(aborted());
      const kept = this.past.splice(0), hits = [];
      let loud = 0.004, speaking = false, quiet = 0, voicedMs = 0, t = 0, from = 0, frames = 0, topP = 0, topL = 0;
      const close = () => { this.sink = null; clearInterval(dog); signal?.removeEventListener('abort', stop); };
      const stop = () => { close(); no(aborted()); };
      const finish = (spoke) => {
        close();
        note('listen', { spoke, sec: +(t / 1000).toFixed(1), prob: +topP.toFixed(2), level: +topL.toFixed(4) });
        if (!spoke) return ok({ spoke: false });
        const part = kept.slice(from), x = new Float32Array(part.length * Vad.FRAME);
        let peak = 0;
        part.forEach((f, i) => { x.set(f, i * Vad.FRAME); for (const v of f) peak = Math.max(peak, Math.abs(v)); });
        const g = Math.min(20, 0.8 / Math.max(peak, 1e-4));
        for (let i = 0; i < x.length; i++) x[i] *= g;
        ok({ spoke: true, wav: encodeWav(x, 16000), sec: x.length / 16000, level: topL });
      };
      // if the phone stops delivering sound, do not hang forever
      const dog = setInterval(() => {
        if (frames === 0) { close(); note('mic', 'no sound frames'); no(new Error('mic-silent')); }
        frames = 0;
      }, 3000);
      signal?.addEventListener('abort', stop, { once: true });
      this.sink = (raw, level) => {
        frames++;
        t += FRAME_MS;
        loud = Math.max(level, loud * 0.995);
        const g = Math.min(10, Math.max(1, 0.06 / loud)), f = g === 1 ? raw : raw.map((v) => v * g);
        const p = this.vad.prob(f);
        kept.push(raw);
        topP = Math.max(topP, p);
        topL = Math.max(topL, level);
        hits.push(p > 0.5 ? 1 : 0);
        if (hits.length > 6) hits.shift();
        if (!speaking) {
          if (hits.reduce((a, b) => a + b, 0) >= 4) {
            speaking = true;
            quiet = 0;
            voicedMs = 0;
            from = Math.max(0, kept.length - 16); // half a second before he was noticed
          } else if (t > wait) return finish(false);
        } else {
          if (p > 0.35) { quiet = 0; voicedMs += FRAME_MS; } else quiet += FRAME_MS;
          if (quiet >= end) {
            if (voicedMs < 160) { speaking = false; hits.length = 0; } else return finish(true);
          }
          if ((kept.length - from) * FRAME_MS > max) return finish(true);
        }
        onState?.(level * g, speaking);
      };
    });
  }

  static async devices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  }
}
export const mic = new Mic();
export const micDevices = Mic.devices;
