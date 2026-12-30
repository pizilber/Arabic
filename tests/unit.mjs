// node tests/unit.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const at = (p) => new URL(p, import.meta.url), bytes = (p) => { const b = readFileSync(at(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
globalThis.fetch = async (u) => ({ json: async () => JSON.parse(readFileSync(at('../docs/' + u), 'utf8')) });
// an empty storage
const answer = () => { const r = {}; setTimeout(() => r.onsuccess?.()); return r; }, shelf = { get: answer, put: answer, getAllKeys: answer };
globalThis.indexedDB = { open: () => Object.assign(answer(), { result: { transaction: () => { const x = { objectStore: () => shelf }; setTimeout(() => x.oncomplete?.()); return x; } } }) };

const { Vad } = await import('../docs/js/vad.js');
const wav = await import('../docs/js/wav.js');
const { VoiceNet, picture, HOP, FFT, SEES, STEP } = await import('../docs/js/voicenet.js'), { Cutter, FRAME } = await import('../docs/js/cutter.js'), { Spotter, apart } = await import('../docs/js/spotter.js'), ear = await import('../docs/js/ear.js');
const { readError, nextReset } = await import('../docs/js/gemini.js');
const content = await import('../docs/js/content.js');
const srs = await import('../docs/js/srs.js');
const { progress } = await import('../docs/js/store.js');
const { otherStart } = await import('../docs/js/brain.js');
const [w1, w2] = [await content.loadWeek(1), await content.loadWeek(2)];

const speech = () => Float32Array.from(new Int16Array(bytes('fixture_speech.raw')), (s) => s / 32768);

const tests = {
  'speech detection matches the original model'() {
    const v = new Vad(bytes('../docs/vendor/vad/silero16k.bin')), ref = JSON.parse(readFileSync(at('fixture_vad.json')));
    const x = speech();
    ref.forEach((p, i) => assert.ok(Math.abs(v.prob(x.slice(i * 512, i * 512 + 512)) - p) < 1e-4, `frame ${i}`));
  },
  // the reference comes from the code that the weights were trained with
  async 'the voice network gives the numbers it was trained to give, also for endless sound'() {
    const ref = JSON.parse(readFileSync(at('fixture_ear.json'))), slow = new VoiceNet(bytes('../docs/vendor/ear/voice.f16')), quick = await new VoiceNet(bytes('../docs/vendor/ear/voice.f16')).quicken(), n = SEES + STEP * (ref.rows.length - 1);
    assert.ok(quick.core && !slow.core);
    for (const net of [slow, quick]) {
      const x = speech().subarray(ref.from, ref.from + (n - 1) * HOP + FFT), pic = picture(x).map((v) => Math.max(v, 51) / 10 + 2), whole = net.run(pic, n);
      assert.equal(whole.length, ref.rows.length);
      const state = {}, bits = [];
      for (let i = 0, k = 0; i < n; i += k) { k = Math.min(n - i, STEP * (1 + (i % 3))); bits.push(...net.next(state, pic.subarray(i * 32, (i + k) * 32), k)); }
      assert.deepEqual(bits, whole);
      whole.forEach((r, i) => net.unit(r).forEach((v, j) => assert.ok(Math.abs(v - ref.rows[i][j]) < 0.004, `row ${i}, ${v} ${ref.rows[i][j]}`)));
    }
  },
  async 'his words are found in endless sound, each of them once, and nothing else'() {
    const vad = new Vad(bytes('../docs/vendor/vad/silero16k.bin')), x = speech(), rnd = ((a) => () => (a = (a * 16807) % 2147483647) / 2147483647)(7);
    const net = await new VoiceNet(bytes('../docs/vendor/ear/voice.f16')).quicken(); ear.useNet(net);
    // words out of a sentence. speed: said a little faster, and therefore also higher
    const PART = { one: [0.76, 1.15], two: [1.26, 1.72], three: [1.72, 2.4], short: [0.48, 0.74] };
    const say = (id, speed = 1, loud = 1) => { const [a, b] = PART[id].map((t) => t * 16000), n = Math.floor((b - a) / speed); return Float32Array.from({ length: n }, (_, i) => { const t = a + i * speed, k = Math.floor(t); return loud * (x[k] + (t - k) * (x[k + 1] - x[k])) * Math.min(1, i / 160, (n - i) / 160); }); };
    const room = (l, gap = 1.1) => { const out = []; for (const w of l) { for (let i = 0; i < gap * 16000; i++) out.push(0); for (const v of w) out.push(v); } for (let i = 0; i < 16000; i++) out.push(0); return Float32Array.from(out, (v) => v + (rnd() - 0.5) * 4e-4); };
    const frames = (y) => Array.from({ length: Math.floor(y.length / FRAME) }, (_, i) => y.subarray(i * FRAME, (i + 1) * FRAME));
    // recorded: each comes out of the silence once for sure, and holds the word
    const words = {};
    for (const id of Object.keys(PART)) for (const speed of [0.94, 1, 1.07]) {
      vad.reset(); const cut = new Cutter(vad), l = frames(room([say(id, speed)])).map((f) => cut.push(f)).filter((w) => w?.sure); assert.equal(l.length, 1, id);
      const [w] = l, { x: kept, a, b, rows } = ear.take(w), ms = (w.b - w.a) / 16, real = ((PART[id][1] - PART[id][0]) * 1000) / speed; assert.ok(ms > real * 0.6 && ms < real + 220, `${id} ${ms} ${real}`); (words[id] ??= []).push(ear.take(w));
      // what is kept of it is enough to make its rows once more, for another version of the network
      ear.shape(Float32Array.from(kept, (v) => v / 32767), a, b).forEach((r, i) => assert.ok(apart(r, rows[i]) < 0.01)); assert.ok(kept.length < 30000);
    }
    for (const id of Object.keys(PART)) for (const t of words[id]) assert.equal(ear.compare(t.rows, { ...words, [id]: words[id].filter((o) => o !== t) })[0].id, id);
    // and recognised, at another speed, louder or softer
    const listen = (y, deaf = () => false) => { vad.reset(); const s = new Spotter(net, vad, Object.fromEntries(Object.entries(words).map(([k, l]) => [k, l.map((t) => t.rows)])), 1); return frames(y).map((f, i) => s.push(f, deaf(i))).filter(Boolean).map((r) => r.id ?? `(${r.near})`); };
    const order = ['two', 'one', 'three', 'short', 'one', 'one', 'short', 'two', 'three', 'short', 'short', 'one', 'short'], line = order.map((id, i) => say(id, 0.95 + (i % 7) * 0.02, [1, 0.5, 1.6, 1, 0.7, 1.3, 1][i % 7]));
    assert.deepEqual(listen(room(line)), order);
    assert.deepEqual(listen(room(line), () => true), []); // what the app says itself
    for (const id of order.slice(0, 3)) assert.deepEqual(listen(room([say(id)], 0.45), (i) => i * FRAME < 0.4 * 16000), [id]); // he answers at once, when the app has just stopped speaking
    assert.deepEqual(listen(room([x])), []); // the same words in the middle of a sentence
    assert.deepEqual(listen(room([])), []);
    // what the app has just said is no command when he says it too. Here "two" is known in a way that lies near to it, and the app has said it just so
    const near = words.two.map((t) => t.rows.map((r) => net.unit(Float32Array.from(r, (v, i) => v + net.mean[i] + (rnd() - 0.5) * 0.3)))), said = (() => { const [a, b] = PART.two.map((t) => t * 16000), sr = 24000; return ear.shapeOf({ sr, pcm: Float32Array.from({ length: ((b - a) / 16000 + 0.6) * sr }, (_, i) => { const t = a + (i / sr - 0.3) * 16000; return t < a || t > b ? 0 : x[Math.floor(t)] * 0.6; }) }); })();
    const after = (others) => { vad.reset(); const s = new Spotter(net, vad, { near }, 1); s.others = others.map((rows) => ({ rows, cost: [] })); return frames(room([say('two', 1.02)])).map((f) => s.push(f)).filter(Boolean).length; };
    assert.equal(after([]), 1); assert.equal(after([said]), 0); assert.equal(after([words.three[0].rows]), 1);
    // a word that he can hardly mean now is the other one, if it sounds like both. "two" is near to his "wrong" here, and further from his "okay"
    const far = words.two.map((t) => t.rows.map((r) => net.unit(Float32Array.from(r, (v, i) => v + net.mean[i] + (rnd() - 0.5) * 0.75)))), hears = (okay, as) => { vad.reset(); const s = new Spotter(net, vad, { okay, wrong: near, again: words.short.map((t) => t.rows) }, 1); return frames(room([say('two', 1.02), say('short')])).map((f) => s.push(f, false, as)).filter(Boolean).map((r) => r.id + (r.by ? ` by ${r.by}` : '')); }, as = { wrong: 'okay' };
    assert.deepEqual(hears(far, null), ['wrong', 'again']); assert.deepEqual(hears(far, as), ['okay by wrong', 'again']); assert.deepEqual(hears(words.three.map((t) => t.rows), as), ['wrong', 'again']);
    // but a word of his own stays one, also when the app says it
    const s = new Spotter(net, vad, { one: words.one.map((t) => t.rows) }, 1); s.against([words.one[1].rows]); assert.equal(s.others.length, 0); s.against([said]); assert.equal(s.others.length, 1);
    assert.equal(ear.shapeOf({ sr: 16000, pcm: x }), null); // a whole sentence is never taken for one of his words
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
    assert.equal(day.kind, 'day'); assert.equal(day.limit, 100); assert.equal(e(429, 'Quota exceeded for metric: free_tier_input_token_count, limit: 250000 per day').limit, 0); assert.ok(Math.abs(day.until - Date.now() - 5299000) < 5000);
    const min = e(429, 'Quota exceeded', { status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'x.RetryInfo', retryDelay: '34s' }] });
    assert.equal(min.kind, 'minute'); assert.ok(Math.abs(min.until - Date.now() - 35500) < 2000);
    assert.equal(e(429, 'Quota exceeded for metric: free_tier_requests, limit: 0').kind, 'nofree');
    assert.equal(e(400, 'API key not valid. Please pass a valid API key.').kind, 'key');
    assert.equal(e(404, 'voice not found').kind, 'missing'); assert.equal(e(503, 'overloaded').kind, 'busy'); assert.equal(e(402, 'x').kind, 'credit'); assert.equal(e(400, 'bad field').kind, 'bad');
    const t = nextReset(Date.UTC(2026, 11, 23, 20)); // noon in Los Angeles
    assert.equal(new Date(t).toISOString().slice(0, 16), '2026-12-24T08:01');
  },
  'a verb that begins like someone else\'s is noticed in a recording'() {
    for (const [a, b] of [['بتوفر', 'تتوفر'], ['بتتوفر', 'تتوفر'], ['بتعرف', 'بيعرف'], ['بيقول', 'بتقول'], ['بشرب', 'تشرب']]) assert.ok(otherStart(a, b), `${a} ${b}`);
    // spelling only, or another word altogether, which is the business of the word check
    for (const [a, b] of [['منشوف', 'بنشوف'], ['بيشرب', 'بشرب'], ['بشوفها', 'بيشوفها'], ['بنت', 'بيت'], ['قهوة', 'اهوة'], ['مش', 'من'], ['الوقت', 'الوقت']]) assert.ok(!otherStart(a, b), `${a} ${b}`);
  },
  async 'requests to Claude keep to its schema rules, and its errors are told apart'() {
    const { strict, readError } = await import('../docs/js/claude.js');
    const s = strict({ type: 'object', properties: { minItems: { type: 'string' }, list: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'object', properties: { a: { type: 'integer', enum: [0, 1] } }, required: ['a'] } } }, required: ['list'] });
    assert.equal(s.additionalProperties, false); assert.equal(s.properties.list.items.additionalProperties, false); assert.deepEqual(s.properties.list.items.properties.a.enum, [0, 1]);
    assert.ok(!('maxItems' in s.properties.list) && !('minItems' in s.properties.list));
    const err = (type, message, details) => ({ type: 'error', error: { type, message, details } });
    for (const [k, st, b] of [['key', 401, err('authentication_error', 'invalid x-api-key')], ['blocked', 401, err('authentication_error', 'CORS requests are not allowed for this Organization because of its settings')],
      ['credit', 400, err('invalid_request_error', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.')], ['credit', 402, err('billing_error', 'x')],
      ['credit', 429, err('rate_limit_error', 'You have reached your API usage limits: x', { error_code: 'enforced_spend_limit_reached' })], ['minute', 429, err('rate_limit_error', 'x')], ['missing', 404, err('not_found_error', 'model: x')],
      ['blocked', 403, err('permission_error', 'x')], ['busy', 529, err('overloaded_error', 'Overloaded')], ['busy', 500, null], ['bad', 400, err('invalid_request_error', 'output_config: x')]]) assert.equal(readError(st, b).kind, k, `${st} ${JSON.stringify(b)}`);
  },
  async 'two weeks of study, from short sentences to long ones'() {
    const real = Date.now, long = content.days.flatMap((d) => d.s).filter((x) => x.len > content.SHORT);
    let now = new Date(2026, 11, 23, 21, 0).getTime(), p;
    Date.now = () => now;
    const study = (p, score = () => 2) => { for (const s of p.steps) { if (s.day) progress.days[s.day.id] ??= { start: srs.today() }; for (const it of s.items) it.kind === 'p' ? (progress.parts[it.id] = { at: now, score: 2 }) : srs.record(it.id, score(it)); } return srs.climb(); };
    const shape = (p) => p.steps.map((s) => `${s.type}:${s.items.length}`).join(' '), of = (p, type) => p.steps.find((s) => s.type === type)?.items ?? [];
    p = srs.plan(); assert.equal(shape(p), 'drill:7 new:10'); assert.deepEqual(of(p, 'new').map((x) => x.len), [2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    const [, , missed, twice] = of(p, 'new');
    assert.equal(study(p, (it) => (it === missed ? 0 : it === twice ? 1.5 : 2)), 0);    // ten sentences do not say enough yet
    p = srs.plan(); assert.equal(shape(p), ''); assert.equal(p.waiting.n, 2);          // rest until tomorrow
    assert.equal(shape(srs.plan({ early: true })), 'drill:7 new:10');                  // unless he wants more
    now += 5 * 36e5; assert.equal(srs.plan().day, null);                               // 2 in the morning is still today
    now += 7 * 36e5; p = srs.plan(); assert.equal(p.day.n, 2); assert.equal(shape(p), 'review:2 drill:7 new:10');
    assert.deepEqual(srs.rung(), { met: 10, clear: 8, next: 4, up: false }); assert.equal(study(p), 4); assert.equal(srs.plan({ early: true }).day.n, 3);
    // from now on a few longer ones a day, always of days that he has finished before, and one word longer when the last ones are clear
    const spans = [4], heard = new Set();
    for (let d = 3; d <= 10; d++) {
      now += 864e5; p = srs.plan(); assert.equal(p.day, content.days[d - 1]); assert.equal(of(p, 'new').length, 10); assert.equal(of(p, 'story').length, 0); assert.ok(of(p, 'review').length <= 18);
      const more = of(p, 'grow'); assert.equal(more.length, srs.GROW); assert.ok(more.every((x) => x.len > 3 && x.len <= progress.span && content.days.indexOf(x.day) < d - 1 && !heard.has(x))); assert.deepEqual(more.map((x) => x.len), more.map((x) => x.len).sort());
      more.forEach((x) => heard.add(x)); if (d === 3) assert.ok(more.every((x) => x.len === 4));
      const up = study(p); if (up) { assert.ok(of(p, 'grow').some((x) => x.len === spans.at(-1))); spans.push(up); }
      { const again = srs.plan(); assert.ok(again.steps.every((s) => s.type === 'review'), shape(again)); }
    }
    assert.ok(spans.length >= 2 && spans.every((n, i) => n === srs.SPANS[i + 1]), spans.join()); assert.equal(srs.currentDay(), null); assert.equal(srs.currentWeek(), w2);
    // the lessons are over: more of the longer ones a day, until none is left, and at last the story, one passage a day
    for (let i = 0, told = 0; i < 40; i++) {
      now += 864e5; p = srs.plan(); assert.ok(of(p, 'grow').length <= 2 * srs.GROW); told += of(p, 'story').length;
      if (of(p, 'story').length) assert.ok(progress.span === 99 && of(p, 'story').length === 1 && p.steps.at(-1).type === 'story');
      study(p); if (i === 39) assert.equal(told, 10);
    }
    assert.equal(progress.span, 99); assert.ok(long.every((x) => srs.state(x.id))); assert.deepEqual(srs.ripe(), []);
    const st = srs.stats(); assert.equal(st.seen, st.total); assert.equal(st.firstTime, st.total - 2); assert.equal(st.weak.length, 0);
    Date.now = real;
  },
  async 'how long the sentences are follows from what is clear to him, or from what he chooses'() {
    const all = content.days.flatMap((d) => d.s), reset = () => Object.assign(progress, { items: {}, parts: {}, days: {}, span: 3, since: 0 }), hear = (l, score) => l.forEach((x, i) => srs.record(x.id, score(i)));
    const three = all.filter((x) => x.len <= 3), four = all.filter((x) => x.len === 4), nine = all.find((x) => x.len > 7);
    // three out of ten are not clear yet: he stays, until they are, and hearing them again counts
    reset(); hear(three.slice(0, 20), (i) => (i % 10 < 3 ? 0 : 2)); assert.equal(srs.climb(), 0); assert.equal(progress.span, 3);
    for (let k = 0; k < 2; k++) hear(three.slice(0, 20).filter((_, i) => i % 10 < 3), () => 2); assert.equal(srs.climb(), 4); assert.equal(srs.climb(), 0);
    // what he heard without answering says nothing
    reset(); hear(three, () => null); assert.equal(srs.climb(), 0); assert.equal(srs.rung().met, 0);
    // a long sentence from before waits, with its record, until its length has come
    reset(); srs.record(nine.id, 0, Date.now() - 3 * 864e5); assert.ok(!srs.due(['s']).some(srs.within)); assert.deepEqual(srs.plan().steps.map((s) => s.type), ['drill', 'new']); assert.equal(srs.stats().weak.length, 0);
    await srs.setSpan(99).catch(() => {}); assert.equal(srs.plan().steps[0].items[0], nine); assert.equal(srs.stats().weak[0], nine);
    // the long ones that he heard before version 16, which did not write down the day, do not come back all at once: a few a day, as if they were new
    reset(); progress.span = 5; for (const d of content.days.slice(0, 3)) for (const x of d.s) { srs.record(x.id, 0, Date.now() - 5 * 864e5); if (x.len > 3) delete progress.items[x.id].from; }
    const step = (type) => srs.plan().steps.find((s) => s.type === type)?.items ?? [], back = step('grow'); assert.equal(back.length, srs.GROW); assert.ok(back.every((x) => x.len > 3 && x.len <= 5)); assert.ok(step('review').length >= 12); assert.ok([...step('review'), ...srs.stats().weak].every((x) => x.len <= 3));
    back.forEach((x) => srs.record(x.id, 0)); assert.deepEqual(srs.ripe(), []); assert.ok(back.every((x) => srs.due(['s'], srs.today() + 1).filter(srs.awake).includes(x) && srs.stats().weak.includes(x)));
    // his own choice holds. Only what he hears after it can change it
    reset(); hear([...three, ...four], () => 2); progress.span = 4; assert.equal(srs.rung().up, true);
    await new Promise((ok) => setTimeout(ok, 5)); srs.setSpan(3); assert.deepEqual(srs.rung(), { met: 0, clear: 0, next: 4, up: false });
    await new Promise((ok) => setTimeout(ok, 5)); hear(three.slice(0, 12), () => 2); assert.equal(srs.climb(), 4);
    reset();
  },
  async 'interviews are only for reading, each sentence as it was spoken'() {
    const talks = [await content.loadTalk(1), await content.loadTalk(2)], { real: voices } = await import('../docs/js/real.js'), clips = JSON.parse(readFileSync(at('../docs/data/voices.json'))).clips;
    assert.ok(Object.keys(clips).every((k) => /^(real|talk|cut):/.test(k)));
    for (const p of talks.flatMap((t) => t.p)) {
      for (const [i, c] of content.talkClips(p).entries()) assert.ok(c.key.startsWith('real:') && clips[c.key] && content.arKey(p.s[i]) === c.key, c.key);
      for (const x of p.s) { assert.equal(x.kind, 'l'); assert.ok(!srs.due(['s', 'w'], 1e9).includes(x)); }
    }
    // the same word: Google in the lessons, and a speaker, if there is one, for a word that is tapped in a passage
    const line = { kind: 'l' }, sentence = { kind: 's' };
    voices.set('real:شغل', { f: 'x.mp3', he: 'דובר' }); assert.equal(content.wordClip('شُغُل', line).key, 'real:شغل'); assert.equal(content.wordClip('شُغُل', sentence).key, 'ar:شغل'); assert.equal(content.arKey({ ar: 'شُغُل' }), 'ar:شغل');
    voices.clear(); assert.equal(content.wordClip('شُغُل', line).key, 'ar:شغل');
  },
  async 'every recording the course needs is well formed'() {
    const every = content.days.flatMap((d) => [content.dayClips(d), ...d.s.map(content.longClips), content.partClips(d.part)]).flat();
    for (const c of every) { assert.ok(c.text && c.key === `${c.lang}:${c.text}`); if (c.lang === 'ar') assert.ok(!/[\u05D0-\u05EA]/.test(c.text), c.text); else assert.ok(!/[\u0600-\u06FF]/.test(c.text), c.text); }
    // a verb is checked for the person it is about, and is recorded again with all its vowels
    const verbs = every.filter((c) => c.who); assert.ok(verbs.length > 40 && verbs.every((c) => c.size === 'word' && ['I', 'you', 'he', 'we'].includes(c.who) && content.bare(c.full) !== c.full), JSON.stringify(verbs.find((c) => content.bare(c.full) === c.full)));
    // in the word bank v only says that a word is a verb, and there is no person to check
    assert.equal(content.itemClips({ kind: 'v', ar: 'دَرَس', he: 'למד', v: 1 })[0].who, undefined);
    // a day begins with short sentences, and its lesson holds nothing else
    for (const d of content.days) { assert.deepEqual(d.s.map((x) => x.len), d.s.map((x) => x.len).sort((a, b) => a - b)); assert.ok(content.short(d).length === 10 && d.s.length > 14, d.id); const l = d.s.filter((x) => x.len > 3).map(content.arKey); assert.ok(!content.dayClips(d).some((c) => l.includes(c.key))); }
    // every word can be tapped for its meaning
    for (const d of content.days) for (const x of [...d.s, ...d.part.s]) for (const t of x.ar.match(content.WORD)) assert.ok(content.meaning(t), t);
  },
  // the reference comes from ts-fsrs, the published implementation. Each step: days since the last answer, the answer, stability, difficulty, days until the next
  async 'words are scheduled like the published FSRS-6'() {
    const m = await import('../docs/js/memory.js');
    for (const q of JSON.parse(readFileSync(at('fixture_fsrs.json')))) {
      let w = null;
      for (const [days, g, stab, diff] of q) { w = m.next(w, g, days); assert.ok(Math.abs(w.s - stab) < 1e-3 * Math.max(1, stab), `${w.s} ${stab}`); assert.ok(Math.abs(w.d - diff) < 1e-3, `${w.d} ${diff}`); }
    }
    for (const w of [null, { s: 0.2, d: 6 }, { s: 5, d: 5 }, { s: 200, d: 1 }]) for (const days of [0, 1, 7, 90]) { const [again, hard, good, easy] = m.gaps(w, days); assert.ok(again === 0 && hard >= 1 && hard < good && good < easy, `${hard} ${good} ${easy}`); }
  },
  async 'the word bank follows the lessons'() {
    const real = Date.now, b = await import('../docs/js/bank.js'), { settings } = await import('../docs/js/store.js');
    await b.loadBank().catch(() => {}); // his own lists live in the browser
    Object.assign(progress, { items: {}, parts: {}, days: {}, words: {}, want: {} });
    let now = new Date(2026, 11, 23, 21, 0).getTime();
    Date.now = () => now;
    const day = srs.today(), d1 = content.days[0];
    for (const w of b.bank.values()) {
      assert.ok(w.ar && w.he, w.id); assert.ok(!/[\u0600-\u06FF]/.test(w.he) && !/[\u05D0-\u05EA]/.test(w.ar + (w.x ?? '')), w.id);
      const [a, h] = content.itemClips(w); assert.equal(a.size, 'word'); assert.ok(a.key.startsWith('ar:') && h.key === `he:${w.he}`);
      if (w.l === 1) { assert.ok(w.ex && w.exhe); }
    }
    // common words that he does not meet in the lessons come after those that he does
    const order = b.freshWords(), first = b.wordsIn(d1.s[0]).map((id) => b.bank.get(id)).filter((w) => !w.l);
    assert.ok(first.length && first.every((w) => order.indexOf(w) < 8), order.slice(0, 8).map((w) => w.ar).join(' ')); assert.ok(order.findIndex((w) => w.l === 1) > 20); assert.ok(order.findIndex((w) => w.l === 2) > order.findLastIndex((w) => w.l === 1));
    // a later day is not given away
    const today = new Set([...d1.s, ...d1.part.s].flatMap(b.wordsIn)), later = content.days[6].s.flatMap(b.wordsIn).filter((id) => !today.has(id) && !b.bank.get(id).l); assert.ok(later.length && later.every((id) => !order.includes(b.bank.get(id))));
    // new words a day. One that he already knew does not count
    assert.equal(b.newLeft(), settings.newWords); b.grade(order[0].id, 3); b.grade(order[1].id, 4); assert.equal(b.newLeft(), settings.newWords - 1);
    assert.equal(b.level(order[0].id), 1); assert.equal(b.level(order[1].id), 2); assert.equal(progress.words[order[1].id].due, day + 8);
    // very hard: again today, and after a right answer tomorrow
    b.grade(order[2].id, 1); assert.deepEqual(b.dueWords().map((w) => w.id), [order[2].id]); b.grade(order[2].id, 3); assert.ok(progress.words[order[2].id].due > day); assert.equal(b.dueWords().length, 0);
    // a word that was missed inside a sentence comes first, whether he has studied it or not
    const x = content.byId.get('w1.d1.s4'), ids = b.wordsIn(x), token = (id) => x.ar.match(content.WORD).find((t) => b.idOf(t) === id), old = ids.find((id) => !b.bank.get(id).l), other = b.freshWords(40).at(-1);
    b.know(old, 20); assert.equal(b.dueWords().length, 0);
    assert.deepEqual(b.missedIn(x, [token(old), 'مش هون', 'لا شيء']), [old]); assert.equal(b.dueWords()[0].id, old);
    b.sooner(other.id); assert.equal(b.freshWords()[0], other); b.grade(other.id, 2); assert.ok(!progress.want[other.id]);
    now += 864e5; assert.equal(b.newLeft(), settings.newWords); assert.equal(b.round().filter((w) => !progress.words[w.id]).length, settings.newWords);
    // every form in the texts leads to a word that exists
    for (const s of content.byId.values()) if (s.kind === 's' || s.kind === 'l') for (const t of s.ar.match(content.WORD)) { const id = b.idOf(t); if (id) assert.ok(b.bank.has(id), `${t} ${id}`); }
    assert.equal(b.idOf('عالشغل'), 'شغل'); assert.equal(b.idOf('لازم'), 'لازم'); assert.equal(b.idOf('معنا'), 'مع'); assert.equal(b.idOf('رامي'), null);
    Date.now = real;
  },
  async 'a word is learned in two directions, and words that say the same are one card'() {
    const real = Date.now, b = await import('../docs/js/bank.js'), { settings } = await import('../docs/js/store.js'), W = (id) => b.bank.get(id), names = (l) => l.map((w) => w.id);
    Object.assign(progress, { items: {}, parts: {}, days: {}, words: {}, want: {}, say: {}, wantSay: {} });
    b.setOwn([['إيش', 'מה?'], ['اسم', 'שם'], ['هناك', 'שם'], ['حط', 'שם']].map(([ar, he]) => ({ id: `m:${ar}`, ar, he })));
    let now = new Date(2026, 11, 23, 21, 0).getTime();
    Date.now = () => now;
    const day = srs.today();
    // two words for one meaning: either is enough. The common one leads, unless he only knows the other
    assert.deepEqual(names(b.ways(W('m:إيش'))), ['شو', 'm:إيش']); assert.match(b.differ(W('شو')), /إيش/); assert.equal(b.hint(W('شو')), '');
    b.know('m:إيش', 20); assert.equal(b.lead(W('شو')).id, 'm:إيش'); b.know('شو', 20); assert.equal(b.lead(W('m:إيش')).id, 'شو');
    // one Hebrew word with three meanings: three cards, and each question says which one
    assert.ok(W('إسم').mine && !W('m:اسم')); // his own spelling of a word that is already there
    for (const i of ['إسم', 'm:هناك', 'm:حط']) { assert.deepEqual(names(b.ways(W(i))), [i]); assert.ok(b.hint(W(i)) && b.flip(W(i)).ask === `שם, ${b.hint(W(i))}`, i); assert.deepEqual(b.near(W(i)), []); }
    // he is asked to say only what he understands well, one card for both words
    assert.deepEqual(names(b.freshSay()), ['شو']); b.know('m:هناك', 20); b.grade('إسم', 3); assert.deepEqual(names(b.freshSay()).sort(), ['m:هناك', 'شو'].sort());
    // each direction has a schedule of its own
    const before = structuredClone(progress.words); b.grade('شو', 3, day, true); assert.deepEqual(progress.words, before); assert.equal(b.level('شو', true), 1); assert.equal(b.level('شو'), 2); assert.equal(b.newLeft(day, true), settings.newSay - 1); assert.equal(b.newLeft(day), settings.newWords - 1);
    // never both directions on one day, also through the other word
    b.sooner('m:إيش'); b.sooner('شو'); assert.deepEqual(b.dueWords(), []); progress.say['شو'].at--; assert.equal(b.dueWords().length, 2);
    b.grade('m:إيش', 3); b.sooner('شو', day, true); assert.deepEqual(b.dueWords(day, true), []); now += 864e5; assert.deepEqual(names(b.dueWords(day + 1, true)), ['شو']);
    // a round has both, and a meaning only once
    const r = b.round(), out = r.filter((x) => x.kind === 'o'), id = (x) => b.lead(x.w ?? x).id; assert.ok(out.length && out.length < r.length && r.slice(0, 6).some((x) => x.kind === 'o')); assert.equal(new Set(r.map(id)).size, r.length);
    // particles that no one would say on their own, and literary words, are asked from Arabic only
    for (const w of b.bank.values()) if (w.one || w.lit) b.know(w.id, 20); assert.ok(b.freshSay(5000).every((w) => !w.one && !w.lit)); assert.ok([...b.bank.values()].some((w) => w.one) && [...b.bank.values()].some((w) => w.lit));
    // every question can be spoken, and is recorded with its explanation
    const keys = new Set(b.bankAhead().map(([, c]) => c.key)); for (const w of b.bank.values()) { const { ask } = b.flip(w); assert.ok(!/[\u0600-\u06FF]/.test(ask) && b.senses(w.he).length, w.id); assert.ok(keys.has(`he:${ask}`) && keys.has(content.arKey(w)), ask); }
    b.setOwn([]); Date.now = real;
  },
  async 'a list of words is read from different files'() {
    const b = await import('../docs/js/bank.js'), one = (t) => b.readList(t).map((w) => [w.ar, w.he, w.x]);
    assert.deepEqual(one('שולחן\tطاولة\nكلب\tכלב'), [['طاولة', 'שולחן', undefined], ['كلب', 'כלב', undefined]]);
    assert.deepEqual(one('#separator:tab\n<b>كتاب</b> [sound:x.mp3]\tספר&nbsp;\ttag'), [['كتاب', 'ספר', undefined]]);
    assert.deepEqual(one('صاحب – صحاب = חבר\r\nيا ريت; הלוואי'), [['صاحب', 'חבר', 'صحاب'], ['يا ريت', 'הלוואי', undefined]]);
    assert.deepEqual(one('hello\n\nשלום'), []); assert.throws(() => b.readList('{"a":1}'));
    // a word that is already in the bank keeps its own card
    assert.equal(b.readList('بيت = בית')[0].id, 'بيت'); assert.equal(b.readList('طاولة = שולחן')[0].id, 'm:طاولة');
  },
  async 'the stories of the roots tab stand on words of the bank'() {
    const b = await import('../docs/js/bank.js'), j = JSON.parse(readFileSync(at('../docs/data/roots.json'), 'utf8')), own = [...b.bank.values()].filter((w) => w.own).length;
    assert.ok(j.words <= b.bank.size - own); assert.equal(new Set(j.s.map((s) => s.id)).size, j.s.length);
    for (const s of j.s) {
      const ids = [...s.w, ...s.m], text = s.p.join(' ');
      for (const id of ids) assert.ok(b.bank.has(id), `${s.id} ${id}`);
      assert.deepEqual([...new Set([...text.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]))].sort(), [...ids].sort(), s.id);
      assert.ok(s.h && s.src.length && j.types[s.t] && s.at <= j.at, s.id);
      for (const [a, he] of s.add ?? []) assert.ok(!b.bank.has(b.card(a, he).id), `${s.id} ${a}`);
    }
    assert.ok(j.s.filter((s) => s.t < 5).length * 2 >= j.s.length, 'at least half on the Hebrew side');
  },
  async 'whatever can be heard is planned, by the day on which he will need it'() {
    const need = await import('../docs/js/need.js'), b = await import('../docs/js/bank.js'), { studio } = await import('../docs/js/studio.js'), { settings } = await import('../docs/js/store.js');
    const { days, talks, weeks, byId, dayClips, talkClips, itemClips, wordClip, WORD } = content, t = srs.today();
    for (const l of [weeks, days, talks]) l.length = 0;
    byId.clear(); Object.assign(progress, { items: {}, parts: {}, days: {}, words: {}, say: {}, want: {}, wantSay: {} });
    assert.equal((await need.loadCourse()).whole, true);
    // two days are behind him, and he has begun with some words, one of which comes back only in a month
    for (const d of days.slice(0, 2)) { progress.days[d.id] = { start: t - 1 }; for (const x of [...content.short(d), ...d.drill]) progress.items[x.id] = { b: 3, due: t + 9, n: 1, ok: 1, h: [2], last: Date.now() - 864e5, from: t - 1 }; }
    progress.span = 4;
    const own = [...b.bank.values()].filter((w) => w.ex && b.example(w)?.kind === 'x'), [later, never] = [own[3], own.at(-1)];
    for (const w of [...own.slice(0, 3), later]) b.grade(w.id, 3, t - 1);
    progress.words[later.id].due = t + 14;
    let soon, far;
    const plan = studio.plan; studio.plan = (...l) => { [soon, far] = l.map((x) => x.map((c) => c.key)); };
    settings.ready = false; need.prepare(); assert.equal(soon, undefined); settings.ready = true; need.prepare(); studio.plan = plan;
    const all = new Set([...soon, ...far]), parts = talks.flatMap((x) => x.p), key = (x) => itemClips(x)[0].key, tokens = (l) => l.flatMap((x) => x.ar.match(WORD).map((w) => wordClip(w, x).key));
    // near: the lessons of today and tomorrow, the longer sentences of both days, the passage he reads next to them, and the words
    const long = days.slice(0, 2).flatMap((d) => d.s).filter((x) => x.len === 4), five = days.flatMap((d) => d.s).filter((x) => x.len === 5), ar = (l) => l.filter((c) => c.lang === 'ar');
    assert.ok(long.length >= 8); for (const c of [...dayClips(days[2]), ...dayClips(days[3]), ...long.slice(0, 8).flatMap(content.longClips), ...ar(content.partClips(days[2].part)), ...b.bankClips()]) assert.ok(soon.includes(c.key), c.key);
    assert.ok(five.every((x) => !soon.includes(key(x)))); for (const c of parts.flatMap(talkClips)) assert.ok(all.has(c.key) && !soon.includes(c.key)); assert.ok(soon.indexOf(key(long[0])) > soon.indexOf(key(content.short(days[2])[9])));
    for (const x of byId.values()) if (x.ar) assert.ok(all.has(key(x)), x.ar);
    for (const l of [...days.flatMap((d) => [d.s, d.part.s]), ...parts.map((p) => p.s)]) for (const k of tokens(l)) assert.ok(all.has(k), k);
    for (const w of b.bank.values()) { assert.ok(all.has(key(w)), w.ar); if (b.example(w)) assert.ok(all.has(key(b.example(w))), w.ex); }
    for (const [a, he] of JSON.parse(readFileSync(at('../docs/data/roots.json'), 'utf8')).s.flatMap((x) => x.add ?? [])) assert.ok(all.has(key({ ...b.card(a, he), kind: 'v' })), a);
    const only = (l) => l.filter((k) => !soon.includes(k)), first = (l) => Math.min(...only(l).map((k) => far.indexOf(k))), order = [[key(b.example(later))], dayClips(days[4]).map((c) => c.key), dayClips(days[6]).map((c) => c.key), dayClips(days[9]).map((c) => c.key)].map(first);
    assert.deepEqual(order, [...order].sort((x, y) => x - y)); assert.ok(first(five.map(key)) < first(days.flatMap((d) => d.s).filter((x) => x.len > 7).map(key))); assert.ok(first(tokens(days[2].s)) < order[2]); assert.ok(first([key(b.example(never))]) > order[2]);
    assert.equal(new Set(need.everything().map((c) => c.key)).size, all.size);
  },
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) { try { await fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 6).join('\n      ')); } }
process.exit(bad ? 1 : 0);
