// From his voice to text: what he asked, written down by two different listeners at the same time.
import { note } from '../phone/store.js';
import { toBase64 } from '../recordings/wav.js';
import { anyModel, countRequest, ladder, loose, textOf } from './google.js';

const BLIND = `Transcribe the recording word for word. The speaker is an Israeli talking Hebrew, possibly with a word of Arabic. There may be running water or other noise. Write only words that are really spoken, in Hebrew letters. If there is no clear speech, return an empty string. Never guess, complete or correct.`;
// Names and grammar are hard to catch
const HINTS = [
  'מה ההבדל',
  'איך אומרים',
  'מה הפירוש',
  'סיומת',
  'שורש',
  'פועל',
  'זכר',
  'נקבה',
  'ספרותית',
  'מדוברת',
  'ראמי',
  'מוניר',
  "ח'אלד",
  'עמאן',
  'שכם',
];
const SCHEMA = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] };

// A model that only writes down what it hears
function transcriber(model, audio, part) {
  const language = { language_codes: ['he-IL'] };
  const config = (c) => ({ model, input: [audio], generation_config: { transcription_config: c } });
  const before = { languageCodes: ['he-IL'], customVocabulary: HINTS };
  return [
    ['interactions', { ...config({ ...language, custom_vocabulary: HINTS }), store: false }],
    ['interactions', config(language)],
    ['interactions', { model, input: [audio] }],
    [
      `models/${model}:generateContent`,
      { contents: [{ role: 'user', parts: [part] }], generationConfig: { audioTranscriptionConfig: before } },
    ],
  ];
}
// A model that can do anything, and is asked to write down what it hears
function allRounder(model, audio, part) {
  const intro = 'The recording:';
  return [
    [
      'interactions',
      {
        model,
        system_instruction: BLIND,
        input: [{ type: 'text', text: intro }, audio],
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA },
      },
    ],
    [
      `models/${model}:generateContent`,
      {
        systemInstruction: { parts: [{ text: BLIND }] },
        contents: [{ role: 'user', parts: [{ text: intro }, part] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SCHEMA },
      },
    ],
  ];
}

async function transcribe(role, wav, { signal, timeout = 9000 } = {}) {
  const data = toBase64(wav);
  const audio = { type: 'audio', data, mime_type: 'audio/wav' };
  const part = { inlineData: { mimeType: 'audio/wav', data } };
  const ask = async (model) => {
    const own = model.includes('transcribe');
    const read = (answer) => {
      const s = textOf(answer, ' ');
      return own || !s ? s.trim() : String(loose(s).text ?? '').trim();
    };
    const t0 = Date.now();
    try {
      const shapes = (own ? transcriber : allRounder)(model, audio, part);
      const text = await ladder(`hear.${model}`, shapes, read, { signal, timeout });
      await countRequest(model);
      note('hear', { model, took: Date.now() - t0, text });
      return text;
    } catch (e) {
      if (!signal?.aborted) note('hear.fail', `${model} ${e.kind ?? e.name} ${e.message}`);
      throw e;
    }
  };
  return anyModel(role, ask, (e) => signal?.aborted || ['key', 'credit', 'net', 'blocked'].includes(e.kind));
}

const same = (a, b) => {
  const plain = (s) => s.replace(/[^\u05D0-\u05EA\u0621-\u064Aa-zA-Z0-9]+/g, ' ').trim();
  return plain(a) === plain(b);
};
/** Returns one or two different transcripts. Never waits long for the slower listener. */
export function hear(wav, signal) {
  return new Promise((ok, no) => {
    const got = [null, null];
    let left = 2;
    let timer = 0;
    let error = null;
    const finish = () => {
      clearTimeout(timer);
      if (got.every((t) => t === null)) return no(error);
      ok(got.filter((t, i) => t && got.findIndex((x) => x && same(x, t)) === i));
    };
    ['hear', 'hear2'].forEach((role, i) =>
      transcribe(role, wav, { signal }).then(
        (text) => {
          got[i] = text;
          if (--left === 0) finish();
          else timer = setTimeout(finish, 2500);
        },
        (e) => {
          error = i === 0 || !error ? e : error;
          if (--left === 0 || signal?.aborted) finish();
        },
      ),
    );
  });
}
