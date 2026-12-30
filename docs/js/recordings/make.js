// One recording session with Google: several texts are read in one go, cut apart, and proofread.
import { checkClips, checkWho } from '../ai/check.js';
import { ApiError } from '../ai/google.js';
import { speak } from '../ai/speech.js';
import { letters } from '../course/arabic.js';
import { clips, note } from '../phone/store.js';
import { encodeWav, polish, splitRecording } from './wav.js';

const PAUSE = ' <long pause>\n';
const said = (c) => c.say ?? c.text; // the text that is sent, when it is not the one that is shown

const wavOf = (x, sr) => new Blob([encodeWav(x, sr)], { type: 'audio/wav' });

/**
 * Records a group of texts of one language. Returns the recordings, or null when it is not clear where one ends and the
 * next begins.
 */
export async function recordGroup(group) {
  const { pcm, sr } = await speak(group.map(said).join(PAUSE), group[0].lang);
  const lengths = group.map((c) => letters(said(c)));
  const cuts = splitRecording(pcm, sr, lengths);
  if (!cuts) {
    note('studio.split', `unclear cut, ${group.length} texts, ${(pcm.length / sr).toFixed(1)} s`);
    if (group.length === 1) throw new ApiError('bad', 'silent or broken recording');
    return null;
  }
  return group.map((c, i) => {
    const x = polish(pcm, sr, cuts[i]);
    const { key, lang, text, size } = c;
    const rec = { key, lang, text, say: said(c), size, sec: x.length / sr, at: Date.now(), wav: wavOf(x, sr) };
    for (const k of ['redo', 'who', 'full']) if (c[k]) rec[k] = c[k];
    return rec;
  });
}

/** He says that a recording sounds wrong: another take of it, with this text. */
export async function recordAgain(old, say) {
  const { pcm, sr } = await speak(say, old.lang);
  const cuts = splitRecording(pcm, sr, [letters(say)]);
  if (!cuts) throw new ApiError('bad', 'silent recording');
  const x = polish(pcm, sr, cuts[0]);
  return { ...old, say, sec: x.length / sr, at: Date.now(), doubt: undefined, chosen: true, wav: wavOf(x, sr) };
}

/**
 * A second model listens to new Arabic recordings. Single words are too short to be transcribed reliably. Of those only
 * verbs are checked, for who is meant. What sounds wrong is marked. Returns { wrong: how many, again: what should be
 * recorded once more, verbs now with all their vowels }.
 */
export async function proofread(recordings) {
  const long = recordings[0]?.size === 'long';
  const list = long ? recordings : recordings.filter((r) => r.who);
  if (!list.length) return { wrong: 0, again: [] };
  const sounds = list.map(async (r) => ({ text: r.say, who: r.who, wav: await r.wav.arrayBuffer() }));
  const wrong = await (long ? checkClips : checkWho)(await Promise.all(sounds));
  const again = [];
  for (const { i, heard } of wrong) {
    const r = list[i];
    note('studio.check', `expected "${r.say}" heard "${heard}"`);
    await clips.set(r.key, { ...r, doubt: heard });
    if (r.redo) continue;
    again.push({
      key: r.key,
      lang: 'ar',
      text: r.text,
      say: r.full ?? r.say,
      size: r.size,
      redo: 1,
      who: r.who,
      full: r.full,
    });
  }
  return { wrong: wrong.length, again };
}
