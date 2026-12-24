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
const { command, person, sameMeaning } = await import('../docs/js/intent.js');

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
  'spoken commands are understood on the phone'() {
    const want = {again:['שוב פעם','שוב','עוד פעם','עוד פעם.','עוד פעם בבקשה','תשמיע שוב','שוב פעם, בבקשה','אפשר לשמוע שוב?','תחזור על זה','לא שמעתי','לא שמעתי טוב','מה?','מה אמרת','פעם נוספת','אה, שוב','רגע, שוב פעם','עוד הפעם'],
slow:['לאט','יותר לאט','תשמיע לאט','עוד פעם לאט','לאט יותר בבקשה','שוב, לאט'],next:['הלאה','הבא','תמשיך','דלג','תעבור הלאה','המשפט הבא','קדימה','בוא נמשיך'],back:['הקודם','המשפט הקודם','תחזור אחורה','תחזור למשפט הקודם'],
translate:['תרגם','מה הפירוש?','מה זה אומר','תרגום בבקשה','מה המשמעות'],dont_know:['לא יודע','לא הבנתי','לא הבנתי כלום','אין לי מושג','לא הצלחתי להבין','אני לא יודע','לא ברור לי','פספסתי','בעצם לא הבנתי'],
pause:['עצור','רגע','הפסקה','תעצור','חכה רגע'],stop:['מספיק להיום','סיימנו','די','תסיים'],claim:['צדקתי','זה מה שאמרתי','אבל אמרתי נכון','אבל זה מה שאמרתי','רגע, צדקתי','עניתי נכון','צדקת'],
admit:['טעיתי','אני טעיתי','רגע, טעיתי','סליחה, טעיתי','אופס, טעיתי','בעצם טעיתי','לא הבנתי את הקודם','טעות שלי'],
flip:['טעית','אבל טעית','לא, צדקתי','לא טעיתי','לא, טעיתי','לא אמרתי את זה','זה לא מה שאמרתי','לא, אמרתי נכון','זו הייתה טעות','טעות']};
    for (const [k, l] of Object.entries(want)) for (const t of l) assert.equal(command(t), k, t);
  },
  async 'real answers are never taken for commands'() {
    const none = ['העבודה שלי','אחותי גדולה ממני בהרבה','היינו עשרה בבית ועכשיו אנחנו פחות','לא היה לנו זמן ובכל זאת עזרנו להם','מה זה תואם','מה אתה עושה עכשיו אני מבשל','איך קוראים לאח שלך ובן כמה הוא','מה למדתם ומאיזו אוניברסיטה סיימתם','מחר אבקר אתכם אחר הצהריים','אני רוצה ללמוד ערבית','הבית הזה מוצא חן בעיניי','למה אומרים כאן נון','לא אהבתי את העבודה','פעם הייתי במכונית','הוא אמר לי','אמר לי','מה ההבדל בין שוב ועוד פעם','אני לא יודע איפה המפתח','איתו','לידנו','נהיינו'];
    for (const t of none) assert.equal(command(t), null, t);
    const w = await content.loadWeek(1);
    for (const d of w.days) for (const x of [...d.drill, ...d.s, ...d.s.flatMap((y) => y.f), ...d.part.s]) for (const m of [x.he, ...x.he.split(',')]) assert.equal(command(m), null, m);
    for (const p of w.story.p) assert.equal(command(p.a), null);
  },
  async 'a word form counts only when the ending is right'() {
    const w = await content.loadWeek(1);
    for (const d of w.days) for (const x of d.drill) { assert.ok(sameMeaning(x.he, x.he), x.he); for (const y of d.drill) if (y !== x) assert.ok(!sameMeaning(y.he, x.he), `${y.he} / ${x.he}`); }
    assert.ok(sameMeaning('אה, עבודה שלי', 'העבודה שלי')); assert.ok(sameMeaning('אצלנו', 'יש לנו, אצלנו')); assert.ok(!sameMeaning('שוב פעם', 'העבודה שלי')); assert.ok(!sameMeaning('', 'העבודה שלי')); assert.ok(!sameMeaning('העבודה', 'העבודה שלי'));
  },
  'two transcripts that disagree on whose it is are noticed'() {
    assert.notEqual(person('העבודה שלי'), person('העבודה שלו')); assert.equal(person('העבודה שלנו'), person('ההורים שלנו')); assert.equal(person('העבודה'), -1); assert.notEqual(person('איתי'), person('איתו'));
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
