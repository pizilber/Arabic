// Optional: with a key for the Claude API, Claude answers his questions.
// It only ever gets text. Listening and speaking stay with Google, because Claude does not accept audio.
import { kv, note, settings } from '../phone/store.js';
import { ApiError } from './google.js';

const URL = 'https://api.anthropic.com/v1/messages';
// The first available model wins. Prices are dollars per million tokens, in and out, for the estimate in the settings
const PRICE = { 'claude-sonnet-5-6': [2, 10], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
const PATIENCE = 30000; // how long he can be kept waiting before Gemini takes over, in milliseconds

/** Claude takes plain schemas only: closed objects, no limits on list length. */
export function strict(schema) {
  if (Array.isArray(schema)) return schema.map(strict);
  if (!schema || typeof schema !== 'object') return schema;
  const kept = Object.entries(schema).filter(([k]) => k !== 'minItems' && k !== 'maxItems');
  const out = Object.fromEntries(kept.map(([k, v]) => [k, strict(v)]));
  return schema.type === 'object' ? { ...out, additionalProperties: false } : out;
}

const KINDS = { 401: 'key', 403: 'blocked', 404: 'missing', 429: 'minute' };
export function readClaudeError(status, body) {
  const e = body?.error ?? {};
  const message = String(e.message ?? `HTTP ${status}`);
  const noMoney =
    status === 402 ||
    e.details?.error_code === 'enforced_spend_limit_reached' ||
    /credit balance|usage limits|spend limit/i.test(message);
  if (noMoney) return new ApiError('credit', message);
  if (/CORS/.test(message)) return new ApiError('blocked', message);
  return new ApiError(KINDS[status] ?? (status >= 500 ? 'busy' : 'bad'), message);
}

async function send(model, { system, prompt, schema, signal, key = settings.claudeKey }) {
  const late = AbortSignal.timeout(PATIENCE);
  const broken = (e) => {
    if (signal?.aborted) throw signal.reason ?? e;
    throw late.aborted ? new ApiError('slow', 'timeout') : new ApiError('net', String(e.message));
  };
  const r = await fetch(URL, {
    method: 'POST',
    signal: signal ? AbortSignal.any([signal, late]) : late,
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: 6000,
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: strict(schema) } },
    }),
  }).catch(broken);
  const answer = await r.json().catch((e) => (signal?.aborted || late.aborted ? broken(e) : null));
  if (!r.ok) throw readClaudeError(r.status, answer);
  await spend(model, answer?.usage);
  const texts = (answer?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text);
  try {
    return JSON.parse(texts.join(''));
  } catch {
    throw new ApiError('empty', `unusable answer, ${answer?.stop_reason}`);
  }
}

export async function askClaude(opt) {
  let last;
  for (const model of Object.keys(PRICE)) {
    const t0 = Date.now();
    try {
      const out = await send(model, opt);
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
export function claudeOk() {
  claude.trouble = null;
  claude.until = 0;
}
/** A wrong key or an empty account will not mend itself; anything else deserves another try soon. */
export function claudeFailed(kind) {
  claude.trouble = kind ?? 'bad';
  const minutes = ['key', 'credit', 'blocked', 'missing', 'bad'].includes(claude.trouble) ? 30 : 1;
  claude.until = Date.now() + minutes * 60000;
}

// ---------- what it costs ----------
const month = () => new Date().toISOString().slice(0, 7);
export async function claudeUse() {
  const u = await kv.get('claude');
  return u?.month === month() ? u : { month: month(), n: 0, usd: 0 };
}
async function spend(model, used) {
  const u = await claudeUse();
  const [input, output] = PRICE[model];
  u.n++;
  u.usd += ((used?.input_tokens ?? 0) * input + (used?.output_tokens ?? 0) * output) / 1e6;
  await kv.set('claude', u);
}
