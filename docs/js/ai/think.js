// A question to one of Google's language models, with text and recordings, and an answer that follows a schema.
import { note } from '../phone/store.js';
import { toBase64 } from '../recordings/wav.js';
import { ApiError, anyModel, countRequest, ladder, loose, textOf } from './google.js';

/** role: check or explain. prompt: text. wavs: [{ label, wav }]. Returns parsed JSON that follows the schema. */
export async function think(role, { system, prompt, wavs = [], schema, signal, timeout = 25000, level = 'minimal' }) {
  const input = [{ type: 'text', text: prompt }];
  const parts = [{ text: prompt }];
  for (const w of wavs) {
    const data = toBase64(w.wav);
    if (w.label) {
      input.push({ type: 'text', text: w.label });
      parts.push({ text: w.label });
    }
    input.push({ type: 'audio', data, mime_type: 'audio/wav' });
    parts.push({ inlineData: { mimeType: 'audio/wav', data } });
  }
  const shapes = (model) => {
    const base = { model, system_instruction: system, input };
    const json = { response_format: { type: 'text', mime_type: 'application/json', schema } };
    const before = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
    };
    const inWords = `${system}\nAnswer with JSON only, following this schema: ${JSON.stringify(schema)}`;
    return [
      ['interactions', { ...base, store: false, ...json, generation_config: { thinking_level: level } }],
      ['interactions', { ...base, ...json }],
      [`models/${model}:generateContent`, before],
      ['interactions', { ...base, system_instruction: inWords }],
    ];
  };
  const read = (answer) => {
    const text = textOf(answer);
    if (!text) throw new ApiError('empty', 'no text in the answer');
    return loose(text);
  };
  const ask = async (model) => {
    const t0 = Date.now();
    try {
      const out = await ladder(`think.${role}`, shapes(model), read, { signal, timeout });
      await countRequest(model);
      note('think', { role, model, took: Date.now() - t0 });
      return out;
    } catch (e) {
      if (!signal?.aborted) note('think.fail', `${role} ${model} ${e.kind ?? e.name} ${e.message}`);
      throw e;
    }
  };
  return anyModel(role, ask, (e) => signal?.aborted || ['key', 'credit', 'net', 'busy', 'blocked'].includes(e.kind));
}
