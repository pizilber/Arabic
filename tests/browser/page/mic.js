// A microphone that says what the test wants, when it wants it. window.WATER is set before: how loud the water runs
// next to him, where 0.08 is about 10 decibels below his voice.
//   SAY(wav in base64)  plays it into the microphone. Returns when the word is over, with the time
//   TAP(v)              the water runs so loud from now on
//   ECHO(v)             how much of what the app plays comes back: 0 with earphones, 0.3 for a loudspeaker
//   NOMIC               the name of the error that the phone gives instead of a microphone
{
  const RATE = 48000;
  let context, out, tap;
  let echo = 0;

  const loop = (fill, gain) => {
    const buffer = context.createBuffer(1, RATE * 4, RATE);
    fill(buffer.getChannelData(0));
    const source = context.createBufferSource();
    Object.assign(source, { buffer, loop: true });
    source.connect(gain).connect(out);
    source.start();
  };
  const hiss = (x) => {
    for (let i = 0; i < x.length; i++) x[i] = (Math.random() - 0.5) * 2e-4;
  };
  const water = (x) => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < x.length; i++) {
      const w = Math.random() * 2 - 1;
      a = 0.92 * a + 0.08 * w;
      b = 0.6 * b + 0.4 * w;
      x[i] = b - a * 0.8;
    }
  };
  const open = () => {
    if (context) return;
    context = new AudioContext({ sampleRate: RATE });
    out = context.createMediaStreamDestination();
    tap = context.createGain();
    tap.gain.value = window.WATER;
    loop(hiss, context.createGain());
    loop(water, tap);
  };
  const soundOf = async (buffer) => {
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(buffer);
    return source;
  };

  navigator.mediaDevices.getUserMedia = async () => {
    if (window.NOMIC) throw new DOMException('no', window.NOMIC);
    open();
    await context.resume();
    return new MediaStream(out.stream.getAudioTracks().map((t) => t.clone()));
  };
  window.TAP = (v) => {
    open();
    tap.gain.value = v;
  };
  window.ECHO = (v) => {
    echo = v;
  };
  window.SAY = async (wav) => {
    open();
    await context.resume();
    const source = await soundOf(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer);
    source.connect(out);
    await new Promise((ok) => {
      source.onended = ok;
      source.start();
    });
    return performance.now();
  };

  // what the app plays comes back into the microphone
  const blobs = new Map();
  const makeUrl = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = makeUrl(blob);
    if (blob.type === 'audio/wav') blobs.set(url, blob);
    return url;
  };
  async function playBack(element, src, since) {
    const source = await soundOf(await blobs.get(src).arrayBuffer());
    if (element.src !== src || element.paused) return;
    const gain = context.createGain();
    gain.gain.value = echo;
    const small = context.createBiquadFilter(); // a loudspeaker of this size has no low sounds
    small.type = 'highpass';
    small.frequency.value = 350;
    source.playbackRate.value = element.playbackRate;
    source.connect(small).connect(gain).connect(out);
    source.start(0, (performance.now() - since) / 1000);
    const stop = () => {
      try {
        source.stop(context.currentTime + 0.06);
      } catch {
        /* it is over already */
      }
    };
    for (const event of ['pause', 'ended', 'emptied']) element.addEventListener(event, stop, { once: true });
  }
  const { play } = HTMLMediaElement.prototype;
  HTMLMediaElement.prototype.play = function () {
    if (echo && !this.loop && blobs.has(this.src)) playBack(this, this.src, performance.now()).catch(() => {});
    return play.call(this);
  };
}
