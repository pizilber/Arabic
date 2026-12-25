// Google's Gemini API, with the key kept on this phone. The only other service is the optional one in claude.js.
import { settings, kv, note } from './store.js';
import { decodeAudio, fromBase64, toBase64 } from './wav.js';

const HOST = 'https://generativelanguage.googleapis.com/v1beta/';

// First available model wins; later names are fallbacks when Google retires or throttles one
export const MODELS = {
  ar: ['gemini-3.8-flash-tts'],
  he: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'],
  // Two listeners of different kinds write down what was said. Neither knows what the right answer is
  hear: ['gemini-transcribe-1', 'gemini-3.5-transcribe'],
  hear2: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  judge: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  explain: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
};

export class ApiError extends Error {
  // kind: key, day (daily quota), minute, nofree, credit, missing, blocked, net, slow, busy, empty, bad
  constructor(kind, message, extra = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, extra);
  }
}

// Daily quotas reset at midnight Pacific time
export function nextReset(now = Date.now()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, +x.value]));
  return now + (86400 - ((p.hour % 24) * 3600 + p.minute * 60 + p.second)) * 1000 + 60000;
}

export function readError(status, body) {
  const e = (Array.isArray(body) ? body[0] : body)?.error ?? {};
  const msg = String(e.message ?? e ?? ''), all = JSON.stringify(e);
  if (status === 429 || /RESOURCE_EXHAUSTED|rate_limit/i.test(all)) {
    let ms = 0;
    const m = /retry in ([\dhms. ]+)/i.exec(msg) ?? /"retryDelay":"([\d.]+s)"/.exec(all);
    if (m) for (const [, n, u] of m[1].matchAll(/([\d.]+)\s*(h|ms|m|s)/g)) ms += n * { h: 36e5, m: 6e4, s: 1e3, ms: 1 }[u];
    if (/limit: ?0\b/i.test(msg)) return new ApiError('nofree', msg);
    const day = /per ?day|daily|PerDay/i.test(all), limit = day && /request/i.test(msg) ? +(/limit: ?(\d+)/i.exec(msg)?.[1] ?? 0) : 0; // requests a day, when it says so
    return new ApiError(day ? 'day' : 'minute', msg, { limit, until: day ? (ms > 6e5 ? Date.now() + ms : nextReset()) : Date.now() + Math.max(ms, 15000) + 1500 });
  }
  if (status === 402) return new ApiError('credit', msg);
  if (/API key|API_KEY|UNAUTHENTICATED/i.test(all) || status === 401) return new ApiError('key', msg);
  if (status === 403) return new ApiError('blocked', msg);
  if (status === 404) return new ApiError('missing', msg);
  if (status >= 500) return new ApiError('busy', msg);
  return new ApiError('bad', msg || `HTTP ${status}`, { status });
}

async function call(path, { method = 'GET', body, signal, timeout = 60000, key = settings.key } = {}) {
  const t = AbortSignal.timeout(timeout);
  let r;
  try {
    r = await fetch(HOST + path, {
      method, signal: signal ? AbortSignal.any([signal, t]) : t,
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch (e) {
    if (signal?.aborted) throw signal.reason ?? e;
    throw t.aborted ? new ApiError('slow', 'timeout') : new ApiError('net', String(e.message));
  }
  let j = null;
  try { j = await r.json(); } catch { /* handled below */ }
  if (!r.ok) throw readError(r.status, j);
  return j;
}

async function patient(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (!(e instanceof ApiError) || !['net', 'busy', 'empty'].includes(e.kind) || i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 700 * i * i));
    }
  }
}

// ---------- usage counter, so the daily quota is visible ----------
const ptDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format();
// Always read from the phone, because the background worker counts here too
export async function usage() {
  const u = await kv.get('usage');
  return u?.day === ptDay() ? u : { day: ptDay(), n: {} };
}
let line = Promise.resolve();
const count = (model) => (line = line.then(async () => {
  const u = await usage();
  u.n[model] = (u.n[model] ?? 0) + 1;
  await kv.set('usage', u);
}).catch(() => {}));

// ---------- key, models, voices ----------
let known = null;
export async function checkKey(key) {
  const j = await patient(() => call('models?pageSize=1000', { key, timeout: 20000 }), 2);
  known = new Set((j.models ?? []).map((m) => m.name.replace('models/', '')));
  await kv.set('models', [...known]);
  return known;
}
async function pick(list) {
  known ??= new Set((await kv.get('models')) ?? []);
  const have = known.size ? list.filter((m) => known.has(m)) : list;
  return have.length ? have : list;
}

export async function myVoices(key = settings.key) {
  const j = await patient(() => call('voices?type=prompted&page_size=100', { key, timeout: 20000 }), 2);
  return (j.voices ?? []).filter((v) => v.id);
}
// Google's own voices, by the name shown in AI Studio
export async function findVoices(name) {
  const j = await patient(() => call(`voices?search=${encodeURIComponent(name)}&page_size=200`, { timeout: 20000 }), 2);
  const rank = (v) => [v.display_name, v.id].some((x) => x?.toLowerCase() === name.toLowerCase());
  const all = (j.voices ?? []).filter((v) => v.id);
  return { exact: all.filter(rank), near: all.filter((v) => !rank(v)) };
}
export async function voiceSample(id) {
  const v = await patient(() => call(`voices/${encodeURIComponent(id)}`, { timeout: 30000 }), 2);
  return v.sample_audio?.data ? decodeAudio(fromBase64(v.sample_audio.data), v.sample_audio.mime_type) : null;
}
export async function designVoice(input, name) {
  const v = await call('voices', { method: 'POST', timeout: 90000, body: { store: true, voice: { model: MODELS.ar[0], type: 'prompted', display_name: name, prompted: { input } } } });
  return { id: v.id, name: v.display_name ?? name, sample: v.sample_audio?.data ? decodeAudio(fromBase64(v.sample_audio.data), v.sample_audio.mime_type) : null };
}
export const dropVoice = (id) => call(`voices/${encodeURIComponent(id)}`, { method: 'DELETE', timeout: 20000 });

// ---------- speech ----------
const outputs = (j, type) => (j?.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).filter((c) => c.type === type);
const partsOf = (j) => j?.candidates?.[0]?.content?.parts ?? [];

function speechAttempts(model, text, voice, style) {
  const content = [{ type: 'text', text, ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}) }];
  const base = { model, input: [{ type: 'user_input', content }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] } };
  return [
    ['interactions', { ...base, store: false }],
    ['interactions', base],
    [`models/${model}:generateContent`, { contents: [{ role: 'user', parts: [{ text, ...(style ? { speechMetadata: { style } } : {}) }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice } } } }],
  ];
}

// Tries the documented request first and simpler shapes only if Google rejects its form
async function ladder(name, attempts, read, opt) {
  const saved = (await kv.get('ladder')) ?? {};
  let from = Math.min(saved[name] ?? 0, attempts.length - 1), last;
  for (let i = from; i < attempts.length; i++) {
    try {
      const out = read(await patient(() => call(attempts[i][0], { method: 'POST', body: attempts[i][1], ...opt }), opt.tries ?? 2));
      if (i !== (saved[name] ?? 0)) await kv.set('ladder', { ...saved, [name]: i });
      return out;
    } catch (e) {
      if (!(e instanceof ApiError) || e.kind !== 'bad') throw e;
      note('api.shape', `${name}#${i} ${e.message}`);
      last = e;
    }
  }
  if (from) await kv.set('ladder', { ...saved, [name]: 0 });
  throw last;
}

// only: the first model alone. Hebrew that can wait must not use up the quota of the Arabic voice
export async function speak(text, lang, { signal, only = false } = {}) {
  const voice = lang === 'ar' ? settings.voice?.id : settings.heVoice;
  if (!voice) throw new ApiError('missing', 'no voice chosen');
  const style = lang === 'ar' ? settings.style : '';
  let last;
  for (const model of (await pick(MODELS[lang])).slice(0, only ? 1 : 9)) {
    const t0 = Date.now();
    try {
      const out = await ladder(`tts.${lang}`, speechAttempts(model, text, voice, style), (j) => {
        const a = outputs(j, 'audio').at(-1), g = partsOf(j).find((p) => p.inlineData)?.inlineData;
        if (a?.data) return decodeAudio(fromBase64(a.data), a.mime_type);
        if (g?.data) return decodeAudio(fromBase64(g.data), g.mimeType);
        throw new ApiError('empty', 'no audio in the answer');
      }, { signal, timeout: 120000 });
      await count(model);
      note('tts', { model, chars: text.length, sec: +(out.pcm.length / out.sr).toFixed(1), took: Date.now() - t0 });
      return out;
    } catch (e) {
      note('tts.fail', `${model} ${e.kind ?? e.name} ${e.message}`);
      last = e;
      if (!['day', 'minute', 'missing'].includes(e.kind) || lang === 'ar') throw e;
    }
  }
  throw last;
}

// ---------- hearing ----------
const BLIND = `Transcribe the recording word for word. The speaker is an Israeli talking Hebrew, possibly with a word of Arabic. There may be running water or other noise. Write only words that are really spoken, in Hebrew letters. If there is no clear speech, return an empty string. Never guess, complete or correct.`;

export async function transcribe(role, wav, { hints = [], signal, timeout = 9000 } = {}) {
  const data = toBase64(wav), audio = { type: 'audio', data, mime_type: 'audio/wav' }, part = { inlineData: { mimeType: 'audio/wav', data } };
  let last;
  for (const model of await pick(MODELS[role])) {
    const own = model.includes('transcribe'), schema = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] };
    const attempts = own ? [
      ['interactions', { model, input: [audio], store: false, generation_config: { transcription_config: { language_codes: ['he-IL'], custom_vocabulary: hints } } }],
      ['interactions', { model, input: [audio], generation_config: { transcription_config: { language_codes: ['he-IL'] } } }],
      ['interactions', { model, input: [audio] }],
      [`models/${model}:generateContent`, { contents: [{ role: 'user', parts: [part] }], generationConfig: { audioTranscriptionConfig: { languageCodes: ['he-IL'], customVocabulary: hints } } }],
    ] : [
      ['interactions', { model, system_instruction: BLIND, input: [{ type: 'text', text: 'The recording:' }, audio], store: false, response_format: { type: 'text', mime_type: 'application/json', schema } }],
      [`models/${model}:generateContent`, { systemInstruction: { parts: [{ text: BLIND }] }, contents: [{ role: 'user', parts: [{ text: 'The recording:' }, part] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } }],
    ];
    const t0 = Date.now();
    try {
      const text = await ladder(`hear.${model}`, attempts, (j) => {
        const s = outputs(j, 'text').map((c) => c.text ?? '').join(' ') || partsOf(j).filter((p) => !p.thought).map((p) => p.text ?? '').join(' ');
        return own || !s ? s.trim() : String(loose(s).text ?? '').trim();
      }, { signal, timeout });
      await count(model);
      note('hear', { model, took: Date.now() - t0, text });
      return text;
    } catch (e) {
      if (signal?.aborted) throw e;
      note('hear.fail', `${model} ${e.kind ?? e.name} ${e.message}`);
      last = e;
      if (['key', 'credit', 'net', 'blocked'].includes(e.kind)) throw e;
    }
  }
  throw last;
}

// ---------- understanding ----------
function loose(text) {
  const s = text.replace(/^```(?:json)?|```$/gm, '').trim();
  try { return JSON.parse(s); } catch { /* maybe wrapped in prose */ }
  const a = s.search(/[[{]/), z = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (a >= 0 && z > a) return JSON.parse(s.slice(a, z + 1));
  throw new ApiError('empty', 'answer was not JSON');
}

// prompt: text, wavs: [{label, wav}], returns parsed JSON that follows the schema
export async function think(role, { system, prompt, wavs = [], schema, signal, timeout = 25000, level = 'minimal' }) {
  let last;
  for (const model of await pick(MODELS[role])) {
    const input = [{ type: 'text', text: prompt }], parts = [{ text: prompt }];
    for (const w of wavs) {
      const data = toBase64(w.wav);
      if (w.label) { input.push({ type: 'text', text: w.label }); parts.push({ text: w.label }); }
      input.push({ type: 'audio', data, mime_type: 'audio/wav' });
      parts.push({ inlineData: { mimeType: 'audio/wav', data } });
    }
    const base = { model, system_instruction: system, input };
    const attempts = [
      ['interactions', { ...base, store: false, response_format: { type: 'text', mime_type: 'application/json', schema }, generation_config: { thinking_level: level } }],
      ['interactions', { ...base, response_format: { type: 'text', mime_type: 'application/json', schema } }],
      [`models/${model}:generateContent`, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } }],
      ['interactions', { ...base, system_instruction: `${system}\nAnswer with JSON only, following this schema: ${JSON.stringify(schema)}` }],
    ];
    const t0 = Date.now();
    try {
      const out = await ladder(`think.${role}`, attempts, (j) => {
        const text = outputs(j, 'text').map((c) => c.text ?? '').join('') || partsOf(j).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
        if (!text) throw new ApiError('empty', 'no text in the answer');
        return loose(text);
      }, { signal, timeout });
      await count(model);
      note('think', { role, model, took: Date.now() - t0 });
      return out;
    } catch (e) {
      if (signal?.aborted) throw e;
      note('think.fail', `${role} ${model} ${e.kind ?? e.name} ${e.message}`);
      last = e;
      if (['key', 'credit', 'net', 'busy', 'blocked'].includes(e.kind)) throw e;
    }
  }
  throw last;
}
