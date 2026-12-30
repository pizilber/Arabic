// Optional: with a key for the Claude API, Claude answers his questions.
// It only ever gets text. Listening and speaking stay with Google, because Claude does not accept audio.
import { settings, kv, note } from './store.js';
import { ApiError } from './gemini.js';

const URL = 'https://api.anthropic.com/v1/messages';
// First available model wins. Prices are dollars per million tokens, in and out, for the estimate in the settings
const PRICE = { 'claude-sonnet-5-6': [2, 10], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
const PATIENCE = 30000; // how long he can be kept waiting before Gemini takes over, in milliseconds

// Claude takes plain schemas only: closed objects, no limits on list length
export function strict(s) {
  if (Array.isArray(s)) return s.map(strict);
  if (!s || typeof s !== 'object') return s;
  const out = Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'minItems' && k !== 'maxItems').map(([k, v]) => [k, strict(v)]));
  return s.type === 'object' ? { ...out, additionalProperties: false } : out;
}

export function readError(status, body) {
  const e = body?.error ?? {}, msg = String(e.message ?? `HTTP ${status}`);
  if (status === 402 || e.details?.error_code === 'enforced_spend_limit_reached' || /credit balance|usage limits|spend limit/i.test(msg)) return new ApiError('credit', msg);
  if (/CORS/.test(msg)) return new ApiError('blocked', msg);
  return new ApiError({ 401: 'key', 403: 'blocked', 404: 'missing', 429: 'minute' }[status] ?? (status >= 500 ? 'busy' : 'bad'), msg);
}

async function call(model, { system, prompt, schema, signal, key = settings.claudeKey }) {
  const t = AbortSignal.timeout(PATIENCE);
  const broken = (e) => { if (signal?.aborted) throw signal.reason ?? e; throw new ApiError(t.aborted ? 'slow' : 'net', t.aborted ? 'timeout' : String(e.message)); };
  const r = await fetch(URL, {
    method: 'POST', signal: signal ? AbortSignal.any([signal, t]) : t,
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model, max_tokens: 6000, system, messages: [{ role: 'user', content: prompt }], output_config: { effort: 'medium', format: { type: 'json_schema', schema: strict(schema) } } }),
  }).catch(broken);
  const j = await r.json().catch((e) => (signal?.aborted || t.aborted ? broken(e) : null));
  if (!r.ok) throw readError(r.status, j);
  await spend(model, j?.usage);
  const text = (j?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  try { return JSON.parse(text); } catch { throw new ApiError('empty', `unusable answer, ${j?.stop_reason}`); }
}

export async function askClaude(opt) {
  let last;
  for (const model of Object.keys(PRICE)) {
    const t0 = Date.now();
    try {
      const out = await call(model, opt);
      note('think', { role: 'explain', model, took: Date.now() - t0 });
      return out;
    } catch (e) {
      if (opt.signal?.aborted) throw e;
      note('think.fail', `explain ${model} ${e.kind ?? e.name} ${e.message}`);
      last = e;
      if (e.kind !== 'missing') break;
    }
  }
  throw last;
}

// ---------- taking turns with Gemini ----------
export const claude = { trouble: null, until: 0 };
export const claudeOn = () => !!settings.claudeKey && Date.now() >= claude.until && navigator.onLine !== false;
export function claudeOk() { claude.trouble = null; claude.until = 0; }
// A wrong key or an empty account will not mend itself; anything else deserves another try soon
export function claudeFailed(kind) {
  claude.trouble = kind ?? 'bad';
  claude.until = Date.now() + (['key', 'credit', 'blocked', 'missing', 'bad'].includes(claude.trouble) ? 30 : 1) * 60000;
}

// ---------- what it costs ----------
const month = () => new Date().toISOString().slice(0, 7);
export async function claudeUse() {
  const u = await kv.get('claude');
  return u?.month === month() ? u : { month: month(), n: 0, usd: 0 };
}
async function spend(model, used) {
  const u = await claudeUse(), [i, o] = PRICE[model];
  u.n++;
  u.usd += ((used?.input_tokens ?? 0) * i + (used?.output_tokens ?? 0) * o) / 1e6;
  await kv.set('claude', u);
}
