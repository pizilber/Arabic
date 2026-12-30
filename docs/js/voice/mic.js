// Microphone: open for as long as a lesson lasts. It hands on all that it hears, piece by piece (follow), or waits for
// one spoken question and returns just that stretch (listen).
import { note, settings } from '../phone/store.js';
import { aborted } from '../time.js';
import { Utterance } from './utterance.js';
import { Vad } from './vad.js';

const RATE = 16000;
const JUST_NOW = 10; // frames that are kept, a third of a second, in case he speaks before we start listening
const LOST = 5000; // milliseconds without a sound after which the phone no longer delivers any

class Mic {
  vad = null;
  ctx = null;
  stream = null;
  sink = null; // a question is being asked
  ears = null; // the words of a lesson, or of the recording of his words
  past = [];
  level = 0;
  beat = 0; // when the last frame came

  get open() {
    return !!this.stream?.active;
  }

  async start() {
    if (this.open && this.ctx?.state !== 'closed') {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    this.vad ??= await Vad.load('vendor/vad/silero16k.bin');
    this.stream = await openStream();
    this.ctx = new AudioContext({ sampleRate: RATE });
    await this.ctx.audioWorklet.addModule('js/voice/mic-worklet.js');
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

  // f: 512 samples
  frame(f) {
    let s = 0;
    for (let i = 0; i < f.length; i++) s += f[i] * f[i];
    this.level = Math.sqrt(s / f.length);
    this.beat = Date.now();
    if (this.sink) return this.sink(f, this.level);
    this.past.push(f);
    if (this.past.length > JUST_NOW) this.past.shift();
    this.ears?.(f);
  }

  /**
   * From now on every frame goes to "each". lost() runs when the phone no longer delivers any. Without arguments: no
   * more.
   */
  follow(each, lost) {
    clearInterval(this.pulse);
    this.ears = each ?? null;
    if (!each) return;
    this.vad.reset();
    this.beat = Date.now();
    this.pulse = setInterval(() => {
      if (Date.now() - this.beat <= LOST) return;
      note('mic', 'no sound frames');
      this.follow(null);
      lost?.();
    }, LOST / 2);
  }

  /**
   * One spoken question. Resolves { spoke, wav, sec }. onState(level, speaking) runs for every frame. The limits stand
   * in utterance.js.
   */
  listen({ signal, onState, ...limits } = {}) {
    this.vad.reset();
    return new Promise((ok, no) => {
      if (signal?.aborted) return no(aborted());
      const question = new Utterance(this.vad, this.past.splice(0), limits);
      let frames = 0;
      const close = () => {
        this.sink = null;
        clearInterval(dog);
        signal?.removeEventListener('abort', stop);
      };
      const stop = () => {
        close();
        no(aborted());
      };
      // if the phone stops delivering sound, do not hang forever
      const dog = setInterval(() => {
        if (frames === 0) {
          close();
          note('mic', 'no sound frames');
          no(new Error('mic-silent'));
        }
        frames = 0;
      }, 3000);
      signal?.addEventListener('abort', stop, { once: true });
      this.sink = (frame, level) => {
        frames++;
        const heard = question.push(frame, level);
        if (!heard) return onState?.(question.level, question.speaking);
        close();
        note('listen', { spoke: heard.spoke, ...question.report });
        ok(heard);
      };
    });
  }
}

async function openStream() {
  // With all processing off, Android keeps full-quality playback to a Bluetooth earphone
  const { clean } = settings;
  const audio = { echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean, channelCount: 1 };
  if (settings.mic) audio.deviceId = { exact: settings.mic };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch (e) {
    if (!settings.mic || e.name === 'NotAllowedError') throw e;
    delete audio.deviceId; // the chosen earphone is not connected
    return navigator.mediaDevices.getUserMedia({ audio });
  }
}

/** What to tell him when the microphone could not be opened (ui/messages.js). */
export const micTrouble = (e) => (e.name === 'NotAllowedError' ? 'mic-denied' : 'mic');

export async function micDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const nameless = ['', 'default', 'communications'];
  return all.filter((d) => d.kind === 'audioinput' && !nameless.includes(d.deviceId));
}

export const mic = new Mic();
