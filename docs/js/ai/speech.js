// From text to sound: one request to Google's speech model.
import { note, settings } from '../phone/store.js';
import { decodeAudio, fromBase64 } from '../recordings/wav.js';
import { ApiError, anyModel, countRequest, ladder, outputs, partsOf } from './google.js';

function shapes(model, text, voice, style) {
  const words = { type: 'text', text, ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}) };
  const now = {
    model,
    input: [{ type: 'user_input', content: [words] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice }] },
  };
  const before = {
    contents: [{ role: 'user', parts: [{ text, ...(style ? { speechMetadata: { style } } : {}) }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice } } },
  };
  return [
    ['interactions', { ...now, store: false }],
    ['interactions', now],
    [`models/${model}:generateContent`, before],
  ];
}

function soundOf(answer) {
  const now = outputs(answer, 'audio').at(-1);
  if (now?.data) return decodeAudio(fromBase64(now.data), now.mime_type);
  const before = partsOf(answer).find((p) => p.inlineData)?.inlineData;
  if (before?.data) return decodeAudio(fromBase64(before.data), before.mimeType);
  throw new ApiError('empty', 'no audio in the answer');
}

/** Returns { pcm, sr }. lang: ar or he. */
export async function speak(text, lang, { signal } = {}) {
  const voice = lang === 'ar' ? settings.voice?.id : settings.heVoice;
  if (!voice) throw new ApiError('missing', 'no voice chosen');
  const style = lang === 'ar' ? settings.style : '';
  const ask = async (model) => {
    const t0 = Date.now();
    try {
      const opt = { signal, timeout: 120000 };
      const out = await ladder(`tts.${lang}`, shapes(model, text, voice, style), soundOf, opt);
      await countRequest(model);
      const sec = +(out.pcm.length / out.sr).toFixed(1);
      note('tts', { model, chars: text.length, sec, took: Date.now() - t0 });
      return out;
    } catch (e) {
      note('tts.fail', `${model} ${e.kind ?? e.name} ${e.message}`);
      throw e;
    }
  };
  // The next model is for the day on which Google retires this one. Hebrew must not use up the daily quota of the
  // Arabic voice
  return anyModel(lang, ask, (e) => e.kind !== 'missing');
}
