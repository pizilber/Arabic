// How well are his words understood? The app's own engine on long recordings of ten people who had no part in the training, with words
// that had none either. Each of them records five words three times in a quiet room, and then says them seven times each, among 35 other
// words, in random order and at different loudness, in a quiet room or next to a real tap.
//
//   python3 ear/train.py DATA words     once, to prepare the recordings (see there)
//   node ear/measure.mjs DATA           two minutes for each place: quiet, and a tap 20, 10 and 5 decibels below the voice
//   node ear/measure.mjs DATA quiet+    the same, but the app has always just said something: the word that he then says after it, or, before
//                                       one of the five, any other word. Another of the ten people plays the app
//   node ear/measure.mjs DATA quiet-    as long as a piece waits for its answer: only two of the five count, "okay" and "again". The other three
//                                       are marks, and what sounds like one of them and like "okay" is "okay"
//
// The numbers in docs/js/spotter.js were set with this. Since version 17:
//            understood   as another word   not sure
//   quiet      99.7%          0%              0%
//   20         98.9%          0%              0.6%
//   10         95.4%          0%              2.0%
//   5          87.7%          1.4%            5.4%
// The answer comes 0.15 to 0.2 seconds after the word. Of the other words, said alone, 11 to 14% are taken for one of the five, and 5% when
// the app has just said them. Words inside flowing speech never were. Measured apart: two or three more recordings next to the tap add about
// 3 points at 10, and 5 at 5.
//
// AKIN is from version 18, when "אוקיי" was too often taken for a mark, probably for "טעיתי". Real people who say these words were not at hand, so sixty made-up
// voices did (Piper, LibriTTS-R): "okay" recorded in one way, and said in a dozen others. Of every hundred that were taken for a mark, 99 are now
// "okay". Of the other words, said alone while a piece waits, 5.4% count in a quiet room and 5.7% at 10
import { readFileSync } from 'node:fs';

globalThis.indexedDB = { open: () => ({}) };
const [dir, ...places] = process.argv.slice(2), root = new URL('../docs/', import.meta.url), bytes = (p) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const [{ Vad }, { Cutter, FRAME }, { VoiceNet }, { Spotter }, ear] = await Promise.all(['vad', 'cutter', 'voicenet', 'spotter', 'ear'].map((f) => import(new URL(`js/${f}.js`, root))));
const net = await new VoiceNet(bytes(new URL('vendor/ear/voice.f16', root))).quicken(), [vad, vad2] = [0, 1].map(() => new Vad(bytes(new URL('vendor/vad/silero16k.bin', root))));
ear.useNet(net);

const { unseen, list } = JSON.parse(readFileSync(`${dir}/words.json`)), sound = new Int16Array(bytes(`${dir}/words.raw`)), tap = new Int16Array(bytes(`${dir}/tap.raw`));
const by = new Map(list.map((e) => [`${e.s} ${e.w} ${e.t}`, e]));
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, mix = (l) => l.map((x) => [rnd(), x]).sort(([a], [b]) => a - b).map(([, x]) => x), hush = () => (rnd() - 0.5) * 4e-4;

// He records a word, as on the page for it
function record(e) {
  const x = new Float32Array(19200 + e.n + 9600);
  for (let i = 0; i < x.length; i++) x[i] = hush();
  for (let i = 0; i < e.n; i++) x[19200 + i] += sound[e.at + i] / 32767;
  vad2.reset();
  const cut = new Cutter(vad2);
  let best = null;
  for (let i = 0; i + FRAME <= x.length; i += FRAME) { const w = cut.push(x.slice(i, i + FRAME)); if (w?.sure && (!best || w.b - w.a > best.b - best.a)) best = w; }
  return best && ear.shape(best.x, best.a, best.b);
}

for (const name of places.length ? places : ['quiet', '20', '10', '5']) {
  const place = name.replace(/[+-]$/, ''), after = name.endsWith('+'), waits = name.endsWith('-');
  const n = { said: 0, right: 0, wrong: 0, unsure: 0, others: 0, taken: 0, unsureOther: 0, twice: 0, nothing: 0, sec: 0 }, late = [], who = [];
  for (let s = 21; s <= 30; s++) {
    seed = s * 7919;
    const five = mix(unseen).slice(0, 5), times = mix([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), of = (w, l) => l.map((t) => by.get(`${s} ${w} ${t}`)).filter(Boolean), words = {};
    for (const w of five) words[w] = of(w, times.slice(0, 3)).map(record).filter(Boolean);
    const [okay, again, ...marks] = five, count = waits ? [okay, again] : five, as = waits ? Object.fromEntries(marks.map((w) => [w, `${okay}`])) : null;
    const mine = count.flatMap((w) => of(w, times.slice(3))), others = list.filter((e) => e.s === s && !five.includes(e.w) && e.t <= 2);
    // the long recording, and where each word stands in it
    seed = s * 31 + place.length;
    const line = mix([...mine, ...others]), at = [];
    let end = 24000;
    for (const e of line) { at.push({ w: e.w, from: end, a: end + e.a, z: end + e.z, loud: 10 ** ((rnd() * 6 - 3) / 20) }); end += e.n + Math.floor((0.9 + rnd() * 1.2) * 16000); }
    const x = new Float32Array(end + 16000), k = Math.floor(rnd() * tap.length), water = place === 'quiet' ? 0 : 10 ** (-place / 20) / 32767;
    for (let i = 0; i < x.length; i++) x[i] = hush() + tap[(k + i) % tap.length] * water;
    line.forEach((e, j) => { for (let i = 0; i < e.n; i++) x[at[j].from + i] += (sound[e.at + i] / 32767) * at[j].loud; });
    vad.reset();
    const spotter = new Spotter(net, vad, words), heard = [], app = s === 30 ? 21 : s + 1;
    for (let i = 0, k = 0; i + FRAME <= x.length; i += FRAME) {
      while (after && k < at.length && i > (k ? at[k - 1].z + 9000 : 0)) {
        const { w } = at[k++], e = five.includes(w) ? mix(list.filter((e) => e.s === app && !five.includes(e.w) && e.t === 1))[0] : by.get(`${app} ${w} 1`) ?? by.get(`${app} ${w} 2`), said = e && record(e);
        spotter.against(said ? [said] : []);
      }
      const r = spotter.push(x.subarray(i, i + FRAME), false, as);
      if (r) heard.push({ at: i + FRAME, ...r });
    }
    // an answer belongs to a word when it comes during the word or up to 0.8 seconds after it
    const used = new Set(), before = n.right;
    for (const q of at) {
      const l = heard.filter((h, j) => h.at > q.a + 2400 && h.at <= q.z + 12800 && !used.has(j) && used.add(j)), r = l.find((h) => count.includes(+h.id));
      if (!five.includes(q.w)) { n.others++; if (r) n.taken++; else if (l.length) n.unsureOther++; continue; }
      n.said++;
      if (l.filter((h) => h.id).length > 1) n.twice++;
      if (+r?.id === q.w) { n.right++; late.push((r.at - q.z) / 16); } else if (r) n.wrong++; else if (l.length) n.unsure++;
    }
    n.nothing += heard.filter((h, j) => h.id && !used.has(j)).length;
    n.sec += x.length / 16000;
    who.push(((100 * (n.right - before)) / mine.length).toFixed(0));
  }
  late.sort((a, b) => a - b);
  const share = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
  console.log(`${name}: understood ${share(n.right, n.said)}, as another word ${share(n.wrong, n.said)}, not sure ${share(n.unsure, n.said)}, twice ${share(n.twice, n.said)} | other words taken for one of his ${share(n.taken, n.others)}, not sure ${share(n.unsureOther, n.others)} | out of nothing ${((60 * n.nothing) / n.sec).toFixed(2)} a minute | after ${[0.05, 0.5, 0.95].map((p) => late[Math.floor(late.length * p)]?.toFixed(0)).join(', ')} ms | each of the ten: ${who.join(' ')}`);
}
