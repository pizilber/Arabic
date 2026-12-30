// The answer to a question of his: what the language model is told, and which one is asked.
import { weeks } from '../course/content.js';
import { currentWeek } from '../course/srs.js';
import { askClaude, claudeFailed, claudeOk, claudeOn } from './claude.js';
import { think } from './think.js';

const LEARNER = `The learner is a native Hebrew speaker who is training his ear for spoken Palestinian Arabic (urban, Jerusalem area). He knows about 1000 words on their own but struggles to catch them inside a sentence. Address him in the masculine singular. He listens hands-free, often with housework or traffic around him, so expect running water, noise, pauses and half sentences in his recordings.`;
const SPOKEN = `Everything you write in Hebrew is read aloud to him. Use short natural spoken Hebrew, without parentheses, quotation marks, slashes, lists or emojis, and never write Arabic in Hebrew letters.`;
const TASK = `You are a patient teacher of spoken Palestinian Arabic. ${LEARNER}
Answer his question in Hebrew, in at most 45 words. Say the answer first.
Return "parts" in the order they should be heard. A part with lang "he" is spoken by a Hebrew voice. A part with lang "ar" is spoken by a Palestinian voice: put there only a word or a short sentence worth hearing, in Palestinian dialect and Arabic script, without vowel marks, six words at most, no more than two such parts.
Prefer words he already knows. Describe Palestinian usage, not Standard Arabic. If you are not sure, say so instead of guessing.
His question was written down by speech recognition: Arabic words may appear in Hebrew letters or slightly wrong. Work out from the item which word he means. A slash separates two versions of the same question.
${SPOKEN}`;
const SCHEMA = {
  type: 'object',
  properties: {
    heard: { type: 'string', description: 'His question in Hebrew, cleaned up' },
    parts: {
      type: 'array',
      minItems: 1,
      maxItems: 5,
      items: {
        type: 'object',
        properties: { lang: { type: 'string', enum: ['he', 'ar'] }, text: { type: 'string' } },
        required: ['lang', 'text'],
      },
    },
  },
  required: ['heard', 'parts'],
};

// Claude when he has given a key for it, otherwise Gemini. When Claude cannot answer, Gemini does, so the lesson goes
// on
async function reason(opt) {
  if (claudeOn()) {
    try {
      const out = await askClaude(opt);
      claudeOk();
      return out;
    } catch (e) {
      if (opt.signal?.aborted) throw e;
      claudeFailed(e.kind);
    }
  }
  return think('explain', opt);
}

// The words of the weeks so far, each with its first meaning
function wordsUntil(week) {
  const glosses = weeks.filter((w) => w.week <= week.week).flatMap((w) => Object.entries(w.gloss));
  return glosses.map(([ar, he]) => `${ar}=${he.split('.')[0]}`).join(', ');
}
function about(item) {
  if (!item) return '';
  const what = { w: 'form', v: 'word', o: 'word' }[item.kind] ?? 'sentence';
  const all = (key) => item[key] ?? item.s.map((x) => x[key]).join(' ');
  const forms = (item.f ?? []).map((x) => `${x.ar} = ${x.he}`).join('; ');
  return `He is asking while working on this ${what}: ${all('ar')}\nMeaning: ${all('he')}\nCourse notes: ${item.n ?? ''} ${forms}\n`;
}

/**
 * text: his question, or two versions of it. item: what he has just heard. Returns { heard, parts: [{ lang, text }] }.
 */
export function explain({ text, item, signal }) {
  const now = item?.day?.week ?? currentWeek();
  const focus = now.focus ?? 'attached endings';
  return reason({
    system: TASK,
    schema: SCHEMA,
    signal,
    timeout: 40000,
    level: 'low',
    prompt: `This week he is learning ${focus}.\nWords he knows: ${wordsUntil(now)}\n${about(item)}His question: ${text}`,
  });
}

/** A real question, to see that a new key works. Returns how long the answer took. */
export async function tryClaude(key) {
  const t0 = Date.now();
  await askClaude({ key, system: TASK, schema: SCHEMA, prompt: 'His question: מה ההבדל בין بعد ל-بعدين?' });
  claudeOk();
  return Date.now() - t0;
}
