// A pretend Google, and a pretend Claude: they answer in the documented form, at once or after a moment.
import { encodeWav } from '../../docs/js/recordings/wav.js';

const RATE = 8000;
const letters = (text) => (text.match(/[\u0621-\u064A\u05D0-\u05EA]/g) ?? []).length;

/**
 * Speech without words: a tone for every text, as long as it would take to say, and a pause between two. run: read on
 * without a pause.
 */
export function tones(texts, run = false) {
  const parts = texts.map((t) => Math.round(RATE * (0.25 + letters(t) * 0.07)));
  const gap = Math.round(RATE * (run ? 0.15 : 1.1));
  const edge = Math.round(RATE * 0.2);
  const x = new Float32Array(2 * edge + parts.reduce((sum, n) => sum + n, 0) + gap * (texts.length - 1));
  let at = edge;
  for (const n of parts) {
    for (let i = 0; i < n; i++) x[at + i] = Math.sin(i * 0.4) * 0.3 * (0.7 + 0.3 * Math.sin(i / 300));
    at += n + gap;
  }
  return x;
}

const base64 = (buffer) => Buffer.from(buffer).toString('base64');
const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
const output = (content) => reply(200, { status: 'completed', steps: [{ type: 'model_output', content: [content] }] });
export const refusal = (status, message, more = {}) => reply(status, { error: { code: status, message, ...more } });
export const overQuota = (n = 10) =>
  refusal(429, `Rate limit exceeded (limit: ${n} requests per day on Free Tier). Please retry in 5h10m.`, {
    status: 'RESOURCE_EXHAUSTED',
  });

const VOICES = [
  { id: 'en-us-kira-3', type: 'prebuilt', display_name: 'Kira', language_code: 'en-US', persona: 'Warm, Friendly' },
  { id: 'Kore', type: 'prebuilt', display_name: 'Kore', language_code: 'en-US', persona: 'Firm' },
];
const MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-transcribe-1',
  'gemini-3.5-transcribe',
];
export const ANSWER = {
  heard: 'מה ההבדל בין אחרי לאחר כך',
  parts: [
    { lang: 'he', text: 'אחרי בא לפני שם עצם.' },
    { lang: 'ar', text: 'بعد الشغل' },
    { lang: 'he', text: 'ואחר כך עומד לבד.' },
  ],
};

/**
 * asked: what the listeners write down when he asks something. wait(): how long an answer takes, in milliseconds.
 * fail(request): a refusal instead of an answer, 'offline' for no connection, or nothing. log: every request that came
 * in.
 * mumble(request): true when the texts of a recording run into each other. doubt(i): what the proofreader hears instead
 * of text i, and who is meant by verb i, or nothing when it is right.
 */
export function makeGoogle({
  asked = 'מה זה אומר',
  wait = () => 300,
  fail = () => null,
  mumble = () => false,
  doubt = () => null,
  log = [],
} = {}) {
  const google = async (url, { method = 'GET', body, signal } = {}) => {
    const path = url.replace(/^https:\/\/[^/]+\/v1(beta)?\//, '');
    const b = body ? JSON.parse(body) : null;
    const request = { path, method, body: b, model: b?.model ?? '', texts: null };
    if (request.model.includes('tts')) {
      request.texts = b.input[0].content[0].text.split('<long pause>').map((t) => t.trim());
    }
    log.push(request);
    await new Promise((ok, no) => {
      if (signal?.aborted) return no(signal.reason);
      const timer = setTimeout(ok, wait(request));
      signal?.addEventListener('abort', () => (clearTimeout(timer), no(signal.reason)), { once: true });
    });
    const failure = google.fail(request);
    if (failure === 'offline') throw new TypeError('no connection');
    if (failure) return failure;
    return answer(request);
  };

  const sample = (text) => ({ data: base64(encodeWav(tones([text]), RATE)), mime_type: 'audio/wav' });
  function answer(request) {
    const { path, method, body: b, model, texts } = request;
    if (forClaude(path)) {
      return reply(200, {
        content: [{ type: 'text', text: JSON.stringify(ANSWER) }],
        usage: { input_tokens: 900, output_tokens: 80 },
      });
    }
    if (path.startsWith('models?')) return reply(200, { models: MODELS.map((m) => ({ name: `models/${m}` })) });
    if (path.startsWith('voices?')) {
      const search = new URLSearchParams(path.split('?')[1]).get('search')?.toLowerCase();
      return reply(200, { voices: search ? VOICES.filter((v) => v.display_name.toLowerCase().includes(search)) : [] });
    }
    if (path === 'voices') {
      return reply(200, { id: 'voice_new', display_name: b.voice.display_name, sample_audio: sample('مرحبا كيفك') });
    }
    if (path.startsWith('voices/')) {
      return reply(200, method === 'DELETE' ? {} : { id: path.slice(7), sample_audio: sample('مرحبا كيفك') });
    }
    if (texts) {
      return output({
        type: 'audio',
        mime_type: 'audio/wav',
        data: base64(encodeWav(tones(texts, google.mumble(request)), RATE)),
      });
    }
    if (model.includes('transcribe')) return output({ type: 'text', text: google.asked });
    const { schema } = b.response_format;
    if (schema.properties?.text) return output({ type: 'text', text: JSON.stringify({ text: google.asked }) });
    if (schema.type === 'array') {
      const recordings = b.input.filter((x) => x.type === 'audio');
      const who = 'who' in schema.items.properties;
      const verdict = (_, i) => {
        const other = google.doubt(i, who);
        if (who) return { i, who: other ?? 'unsure' };
        return { i, heard: other ?? 'x', same: !other };
      };
      return output({ type: 'text', text: JSON.stringify(recordings.map(verdict)) });
    }
    return output({ type: 'text', text: JSON.stringify(ANSWER) });
  }
  const forClaude = (path) => path === 'messages';
  return Object.assign(google, { log, asked, fail, mumble, doubt });
}
