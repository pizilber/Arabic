// Where a piece comes from: who wrote the text, and whose voice it is. Shown in small print above every piece.
import { settings } from './store.js';
import { real } from './real.js';
import { arKey } from './content.js';

// x: an item, { ar } for any other text, or { k } for a recording by its key
export function voiceOf(x) {
  const r = real.get(arKey(x));
  return r ? r.he : `Google${settings.voice?.name ? `, ${settings.voice.name}` : ''}`;
}

export function origin(x) {
  const talk = [x.of, x.part?.of].find((t) => t?.who);
  if (talk) return `שיחה אמיתית: ${talk.speaker}. מתוך ריאיון של LangMedia`;
  // a word of the bank: only the voice, and where the word came from when that is not the lessons
  if (x.kind === 'v' || x.kind === 'o') return `${x.own || x.mine ? 'מהרשימה שלך. ' : ''}הקול: ${voiceOf(x)}`;
  const voice = `הקול: ${x.kind === 'p' ? voiceOf(x.s[0]) : voiceOf(x)}`;
  if (x.kind === 'p' || x.kind === 'l') return `סיפור שנכתב לאפליקציה. ${voice}`;
  if (x.kind === 's' || x.kind === 'x') return `${x.src === 'lex' ? 'משפט מהמילון הפלסטיני Maknuune' : 'משפט שנכתב לאפליקציה'}. ${voice}`;
  return voice;
}
