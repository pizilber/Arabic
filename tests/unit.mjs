// node tests/unit.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const at = (p) => new URL(p, import.meta.url), bytes = (p) => { const b = readFileSync(at(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
globalThis.fetch = async (u) => ({ json: async () => JSON.parse(readFileSync(at('../docs/' + u), 'utf8')) });

const { Vad } = await import('../docs/js/vad.js');
const wav = await import('../docs/js/wav.js');
const { readError, nextReset } = await import('../docs/js/gemini.js');
const content = await import('../docs/js/content.js');
const srs = await import('../docs/js/srs.js');
const { progress } = await import('../docs/js/store.js');

const tests = {
  'speech detection matches the original model'() {
    const v = new Vad(bytes('../docs/vendor/vad/silero16k.bin')), ref = JSON.parse(readFileSync(at('fixture_vad.json')));
    const x = Float32Array.from(new Int16Array(bytes('fixture_speech.raw')), (s) => s / 32768);
    ref.forEach((p, i) => assert.ok(Math.abs(v.prob(x.slice(i * 512, i * 512 + 512)) - p) < 1e-4, `frame ${i}`));
  },
  'WAV survives a round trip'() {
    const x = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 9) * 0.4), d = wav.decodeAudio(new Uint8Array(wav.encodeWav(x, 24000)));
    assert.equal(d.sr, 24000); assert.equal(d.pcm.length, 5000); assert.ok(d.pcm.every((v, i) => Math.abs(v - x[i]) < 1e-3));
    assert.deepEqual([...wav.fromBase64(wav.toBase64(new Uint8Array([1, 2, 250]).buffer))], [1, 2, 250]);
  },
  'a batch is cut at its long pauses and refused when unclear'() {
    const make = (gaps) => { const out = []; [30, 22, 40].forEach((n, k) => { for (let i = 0; i < n * 1500; i++) out.push(Math.sin(i * 0.05) * 0.3 * (0.6 + 0.4 * Math.sin(i / 900))); for (let i = 0; i < (gaps[k] ?? 0.3) * 24000; i++) out.push(0.0002); }); return Float32Array.from(out); };
    assert.equal(wav.splitRecording(make([1.2, 1.1]), 24000, [30, 22, 40]).length, 3);
    assert.equal(wav.splitRecording(make([1.2, 0.2]), 24000, [30, 22, 40]), null);
    assert.equal(wav.splitRecording(new Float32Array(24000), 24000, [10]), null);
  },
  'Google errors are told apart'() {
    const e = (c, m, extra = {}) => readError(c, { error: { code: c, message: m, ...extra } });
    const day = e(429, 'Rate limit exceeded for model x (limit: 100 requests per day on Tier 1). Please retry in 1h28m19s or upgrade.');
    assert.equal(day.kind, 'day'); assert.ok(Math.abs(day.until - Date.now() - 5299000) < 5000);
    const min = e(429, 'Quota exceeded', { status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'x.RetryInfo', retryDelay: '34s' }] });
    assert.equal(min.kind, 'minute'); assert.ok(Math.abs(min.until - Date.now() - 35500) < 2000);
    assert.equal(e(429, 'Quota exceeded for metric: free_tier_requests, limit: 0').kind, 'nofree');
    assert.equal(e(400, 'API key not valid. Please pass a valid API key.').kind, 'key');
    assert.equal(e(404, 'voice not found').kind, 'missing'); assert.equal(e(503, 'overloaded').kind, 'busy'); assert.equal(e(402, 'x').kind, 'credit'); assert.equal(e(400, 'bad field').kind, 'bad');
    const t = nextReset(Date.UTC(2026, 11, 23, 20)); // noon in Los Angeles
    assert.equal(new Date(t).toISOString().slice(0, 16), '2026-12-24T08:01');
  },
  async 'five days of study'() {
    const w = await content.loadWeek(1), real = Date.now;
    let now = new Date(2026, 11, 23, 21, 0).getTime();
    Date.now = () => now;
    const study = (p, score) => { for (const s of p.steps) { if (s.day) progress.days[s.day.id] ??= { start: srs.today() }; for (const it of s.items) it.kind === 'p' ? (progress.parts[it.id] = { at: now, score: 2 }) : srs.record(it.id, score(it)); } };
    const shape = (p) => p.steps.map((s) => `${s.type}:${s.items.length}`).join(' ');
    let p = srs.plan();
    assert.equal(shape(p), 'drill:7 new:8 story:1');
    study(p, (it) => (it.id.endsWith('s3') ? 0 : it.id.endsWith('s4') ? 1.5 : 2));
    p = srs.plan(); assert.equal(shape(p), ''); assert.equal(p.waiting.n, 2);          // rest until tomorrow
    assert.equal(shape(srs.plan({ early: true })), 'drill:7 new:8 story:1');           // unless he wants more
    now += 5 * 36e5; assert.equal(srs.plan().day, null);                               // 2 in the morning is still today
    now += 7 * 36e5; p = srs.plan(); assert.equal(p.day.n, 2); assert.equal(shape(p), 'review:2 drill:7 new:8 story:1');
    study(p, () => 2);
    now += 864e5; p = srs.plan(); assert.equal(p.day.n, 3); assert.ok(p.steps.find((s) => s.type === 'review').items.length <= 14);
    study(p, () => 2);
    for (let d = 4; d <= 5; d++) { now += 864e5; p = srs.plan(); assert.equal(p.day.n, d); study(p, () => 2); }
    assert.equal(srs.currentDay(), null);
    now += 3 * 864e5; p = srs.plan(); assert.ok(p.steps.every((s) => s.type === 'review') && p.steps.length === 1);
    const st = srs.stats(); assert.equal(st.seen, 40); assert.equal(st.firstTime, 38);
    Date.now = real;
  },
  async 'every recording the course needs is well formed'() {
    const w = await content.loadWeek(1);
    for (const d of w.days) for (const c of content.dayClips(d)) { assert.ok(c.text && c.key === `${c.lang}:${c.text}`); if (c.lang === 'ar') assert.ok(!/[\u05D0-\u05EA]/.test(c.text), c.text); else assert.ok(!/[\u0600-\u06FF]/.test(c.text), c.text); }
  },
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) { try { await fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 6).join('\n      ')); } }
process.exit(bad ? 1 : 0);
