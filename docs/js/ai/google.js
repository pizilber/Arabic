// The way to Google's Gemini API, with the key that is kept on this phone: requests, errors, and how many were sent
// today. What is asked stands in speech.js, voices.js, listen.js and think.js.
import { kv, note, settings } from '../phone/store.js';

const HOST = 'https://generativelanguage.googleapis.com/v1beta/';

// The first available model wins; later names are for the day on which Google retires or throttles one
export const MODELS = {
  ar: ['gemini-3.8-flash-tts'],
  he: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'],
  // Two listeners of different kinds write down his questions
  hear: ['gemini-transcribe-1', 'gemini-3.5-transcribe'],
  hear2: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  check: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
  explain: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
};

// ---------- errors ----------
/**
 * kind: key, day (daily quota), minute, nofree, credit, missing, blocked, net, slow, busy, empty, bad. The words for
 * them stand in ui/messages.js.
 */
export class ApiError extends Error {
  constructor(kind, message, extra = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, extra);
  }
}

/** When the daily quotas start again: at midnight Pacific time. */
export function nextReset(now = Date.now()) {
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(clock.formatToParts(now).map((x) => [x.type, +x.value]));
  const gone = (p.hour % 24) * 3600 + p.minute * 60 + p.second;
  return now + (86400 - gone) * 1000 + 60000;
}

const UNITS = { h: 36e5, m: 6e4, s: 1e3, ms: 1 };
// "Please retry in 1h28m19s", or a field for it. In milliseconds, 0 when it does not say
function retryAfter(message, all) {
  const m = /retry in ([\dhms. ]+)/i.exec(message) ?? /"retryDelay":"([\d.]+s)"/.exec(all);
  if (!m) return 0;
  return [...m[1].matchAll(/([\d.]+)\s*(h|ms|m|s)/g)].reduce((sum, [, n, unit]) => sum + n * UNITS[unit], 0);
}

export function readGoogleError(status, body) {
  const e = (Array.isArray(body) ? body[0] : body)?.error ?? {};
  const message = String(e.message ?? e ?? '');
  const all = JSON.stringify(e);
  if (status === 429 || /RESOURCE_EXHAUSTED|rate_limit/i.test(all)) {
    if (/limit: ?0\b/i.test(message)) return new ApiError('nofree', message);
    const ms = retryAfter(message, all);
    if (!/per ?day|daily|PerDay/i.test(all)) {
      return new ApiError('minute', message, { limit: 0, until: Date.now() + Math.max(ms, 15000) + 1500 });
    }
    // how many requests a day there are, when it says so
    const limit = /request/i.test(message) ? +(/limit: ?(\d+)/i.exec(message)?.[1] ?? 0) : 0;
    return new ApiError('day', message, { limit, until: ms > 6e5 ? Date.now() + ms : nextReset() });
  }
  if (status === 402) return new ApiError('credit', message);
  if (/API key|API_KEY|UNAUTHENTICATED/i.test(all) || status === 401) return new ApiError('key', message);
  if (status === 403) return new ApiError('blocked', message);
  if (status === 404) return new ApiError('missing', message);
  if (status >= 500) return new ApiError('busy', message);
  return new ApiError('bad', message || `HTTP ${status}`, { status });
}

// ---------- requests ----------
export async function call(path, { method = 'GET', body, signal, timeout = 60000, key = settings.key } = {}) {
  const late = AbortSignal.timeout(timeout);
  let r;
  try {
    r = await fetch(HOST + path, {
      method,
      signal: signal ? AbortSignal.any([signal, late]) : late,
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch (e) {
    if (signal?.aborted) throw signal.reason ?? e;
    throw late.aborted ? new ApiError('slow', 'timeout') : new ApiError('net', String(e.message));
  }
  let answer = null;
  try {
    answer = await r.json();
  } catch {
    /* handled below */
  }
  if (!r.ok) throw readGoogleError(r.status, answer);
  return answer;
}

/** Tries again after trouble that may pass by itself. */
export async function patient(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ApiError) || !['net', 'busy', 'empty'].includes(e.kind) || i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 700 * i * i));
    }
  }
}

/**
 * Tries the documented request first, and simpler shapes only if Google rejects its form. The shape that worked is
 * remembered under "name".
 * shapes: [[path, body], …]. read: takes what is needed out of the answer.
 */
export async function ladder(name, shapes, read, opt) {
  const saved = (await kv.get('ladder')) ?? {};
  const first = saved[name] ?? 0;
  const from = Math.min(first, shapes.length - 1);
  let last;
  for (let i = from; i < shapes.length; i++) {
    const [path, body] = shapes[i];
    try {
      const out = read(await patient(() => call(path, { method: 'POST', body, ...opt }), opt.tries ?? 2));
      if (i !== first) await kv.set('ladder', { ...saved, [name]: i });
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

/**
 * Goes through the models of a role until one answers. ask(model) sends the request. stop(kind): trouble that another
 * model will not help with.
 */
export async function anyModel(role, ask, stop) {
  let last;
  for (const model of await available(MODELS[role])) {
    try {
      const out = await ask(model);
      return out;
    } catch (e) {
      last = e;
      if (stop(e)) throw e;
    }
  }
  throw last;
}

// ---------- the answers ----------
/** The parts of an answer that are "text" or "audio", in the new form of the API. */
export const outputs = (answer, type) =>
  (answer?.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.type === type);
/** All parts of an answer in the older form. */
export const partsOf = (answer) => answer?.candidates?.[0]?.content?.parts ?? [];
/** The text of an answer in either form, without what the model only thought. */
export function textOf(answer, between = '') {
  const texts = outputs(answer, 'text').map((c) => c.text ?? '');
  const old = partsOf(answer).filter((p) => !p.thought);
  return texts.join(between) || old.map((p) => p.text ?? '').join(between);
}

/** JSON that may be wrapped in a code block or in prose. */
export function loose(text) {
  const s = text.replace(/^```(?:json)?|```$/gm, '').trim();
  try {
    return JSON.parse(s);
  } catch {
    /* maybe wrapped in prose */
  }
  const from = s.search(/[[{]/);
  const to = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (from >= 0 && to > from) return JSON.parse(s.slice(from, to + 1));
  throw new ApiError('empty', 'answer was not JSON');
}

// ---------- how many requests were sent today, for each model ----------
const quotaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(Date.now());
/** Always read from the phone, because the background worker counts here too. */
export async function usage() {
  const u = await kv.get('usage');
  return u?.day === quotaDay() ? u : { day: quotaDay(), n: {} };
}
let line = Promise.resolve();
export function countRequest(model) {
  line = line
    .then(async () => {
      const u = await usage();
      u.n[model] = (u.n[model] ?? 0) + 1;
      await kv.set('usage', u);
    })
    .catch(() => {});
  return line;
}

// ---------- which models this key can use ----------
let known = null;
/** Throws when Google does not take the key. */
export async function checkKey(key) {
  const j = await patient(() => call('models?pageSize=1000', { key, timeout: 20000 }), 2);
  known = new Set((j.models ?? []).map((m) => m.name.replace('models/', '')));
  await kv.set('models', [...known]);
  return known;
}
async function available(list) {
  known ??= new Set((await kv.get('models')) ?? []);
  const have = known.size ? list.filter((m) => known.has(m)) : list;
  return have.length ? have : list;
}
