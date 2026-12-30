// Google's voices: finding one by its name, hearing it, and making a new one from a description.
import { settings } from '../phone/store.js';
import { decodeAudio, fromBase64 } from '../recordings/wav.js';
import { MODELS, call, patient } from './google.js';

const audioOf = (v) =>
  v.sample_audio?.data ? decodeAudio(fromBase64(v.sample_audio.data), v.sample_audio.mime_type) : null;

/** Voices that he made himself. */
export async function myVoices(key = settings.key) {
  const j = await patient(() => call('voices?type=prompted&page_size=100', { key, timeout: 20000 }), 2);
  return (j.voices ?? []).filter((v) => v.id);
}

/** Google's own voices, by the name shown in AI Studio. */
export async function findVoices(name) {
  const path = `voices?search=${encodeURIComponent(name)}&page_size=200`;
  const j = await patient(() => call(path, { timeout: 20000 }), 2);
  const all = (j.voices ?? []).filter((v) => v.id);
  const same = (v) => [v.display_name, v.id].some((x) => x?.toLowerCase() === name.toLowerCase());
  return { exact: all.filter(same), near: all.filter((v) => !same(v)) };
}

export async function voiceSample(id) {
  return audioOf(await patient(() => call(`voices/${encodeURIComponent(id)}`, { timeout: 30000 }), 2));
}

export async function designVoice(input, name) {
  const voice = { model: MODELS.ar[0], type: 'prompted', display_name: name, prompted: { input } };
  const v = await call('voices', { method: 'POST', timeout: 90000, body: { store: true, voice } });
  return { id: v.id, name: v.display_name ?? name, sample: audioOf(v) };
}
export const dropVoice = (id) => call(`voices/${encodeURIComponent(id)}`, { method: 'DELETE', timeout: 20000 });
