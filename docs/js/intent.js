// Understands short spoken commands on the phone itself, from the plain transcript.
// A command is recognised only when every word belongs to it, so a real answer is never swallowed.
export const plainHe = (s) => String(s ?? '').replace(/[\u0591-\u05C7]/g, '').replace(/['"׳״`]/g, '').replace(/[^\u05D0-\u05EA\u0621-\u064Aa-zA-Z0-9]+/g, ' ').trim();

const set = (s) => new Set(s.split(/\s+/));
const FILLER = set('אה אהה אמ אמם אממ הממ המ טוב אוקיי אוקי קיי או נו אז כן סליחה בבקשה וואלה יאללה רגע אני רוצה תן תני לי את זה זאת על אותו אותה המשפט המילה אפשר לשמוע להשמיע תשמיע תשמיעי תגיד תגידי אתה יכול בוא נשמע עכשיו בעצם אופס אוי רק קצת גם יותר אחת עוד פעם הפעם ממש אבל שוב');

const has = (w, ...keys) => keys.some((k) => w.has(k));
const COMMANDS = [
  ['slow', 'לאט איטי באיטיות אט', (w) => has(w, 'לאט', 'איטי', 'באיטיות')],
  // flip: the last mark is not right, whichever way it went. "No, I was wrong" and "I was not wrong" are written the same
  ['flip', 'לא טעית טעות טעיתי צדקתי אמרתי שאמרתי עניתי שעניתי מה נכון זו הייתה היה', (w) => has(w, 'טעית', 'טעות') || (w.has('לא') && has(w, 'טעיתי', 'צדקתי', 'אמרתי', 'שאמרתי', 'עניתי', 'שעניתי'))],
  ['admit', 'טעיתי תעיתי טעות שלי זו הייתה היה לא הבנתי הקודם הקודמת באמת', (w) => has(w, 'טעיתי', 'תעיתי', 'טעות') || (w.has('לא') && w.has('הבנתי') && has(w, 'הקודם', 'הקודמת'))],
  ['back', 'הקודם הקודמת אחורה למשפט למילה תחזור חזור נחזור לחזור', (w) => has(w, 'הקודם', 'הקודמת', 'אחורה')],
  ['claim', 'צדקתי צדקת אמרתי עניתי מה שאמרתי שעניתי נכון בדיוק הבנתי ככה באמת', (w) => has(w, 'צדקתי', 'צדקת', 'שאמרתי', 'שעניתי') || (has(w, 'אמרתי', 'עניתי') && has(w, 'נכון', 'ככה', 'בדיוק', 'זה')) || (w.has('הבנתי') && w.has('נכון'))],
  ['dont_know', 'לא יודע הבנתי מבין הצלחתי להבין ברור זוכר קלטתי תפסתי פספסתי אין מושג כלום בכלל שום דבר מאומה', (w) => has(w, 'מושג', 'פספסתי') || (w.has('לא') && has(w, 'יודע', 'הבנתי', 'מבין', 'הצלחתי', 'ברור', 'זוכר', 'קלטתי', 'תפסתי'))],
  ['translate', 'תרגם תתרגם תרגום התרגום פירוש הפירוש מה אומר המשמעות זה אומרת משמעות', (w) => has(w, 'תרגם', 'תתרגם', 'תרגום', 'התרגום', 'פירוש', 'הפירוש', 'המשמעות') || (w.has('מה') && w.has('אומר'))],
  ['next', 'הלאה הבא הבאה תמשיך נמשיך להמשיך המשך דלג תדלג לדלג תעבור נעבור לעבור עבור קדימה למשפט', (w) => has(w, 'הלאה', 'הבא', 'הבאה', 'תמשיך', 'נמשיך', 'להמשיך', 'המשך', 'דלג', 'תדלג', 'לדלג', 'קדימה')],
  ['again', 'שוב תחזור חזור לחזור נוספת שנייה שניה לא שמעתי טוב מה אמרת הוא אמר היא אמרה', (w, n) => has(w, 'שוב', 'תחזור', 'חזור', 'לחזור') || (has(w, 'פעם', 'הפעם') && has(w, 'עוד', 'נוספת', 'שנייה', 'שניה')) || (w.has('לא') && w.has('שמעתי')) || (w.has('מה') && (n === 1 || w.has('אמרת')))],
  ['stop', 'מספיק סיימנו סיימתי לסיים תסיים די להיום זהו', (w) => has(w, 'מספיק', 'סיימנו', 'סיימתי', 'לסיים', 'תסיים', 'די') || (w.has('זהו') && w.has('להיום'))],
  ['pause', 'עצור תעצור לעצור הפסקה חכה תחכה רגע שנייה שניה', (w, n) => has(w, 'עצור', 'תעצור', 'לעצור', 'הפסקה', 'חכה', 'תחכה') || (n <= 2 && has(w, 'רגע', 'שנייה', 'שניה'))],
].map(([kind, words, test]) => ({ kind, words: set(words), test }));

export function command(text) {
  const all = plainHe(text).split(' ').filter(Boolean);
  if (!all.length || all.length > 7) return null;
  const w = new Set(all);
  return COMMANDS.find((c) => all.every((x) => c.words.has(x) || FILLER.has(x)) && c.test(w, all.length))?.kind ?? null;
}

// After he has heard how a word is said in Arabic: had he known it? Null when he said something else
export function knew(text) {
  const all = plainHe(text).split(' ').filter(Boolean), w = new Set(all);
  if (!all.length || all.length > 6 || has(w, 'מה', 'למה', 'איך', 'איפה', 'מתי', 'שמעתי')) return null;
  if (has(w, 'לא', 'טעיתי', 'פספסתי', 'שכחתי', 'כמעט', 'חלקית', 'קשה')) return false;
  return has(w, 'ידעתי', 'יודע', 'כן', 'נכון', 'צדקתי', 'הצלחתי', 'אמרתי', 'זכרתי', 'בדיוק', 'קל') ? true : null;
}

// For single word forms: he said exactly the meaning, give or take the article and filler words
// card: a word of the bank. Its meanings may be separated by a full stop too, and a verb may come with "he"
export function sameMeaning(text, meaning, card = false) {
  const skip = new Set(['אה', 'אמ', 'אמם', 'אז', 'זה', 'כאילו', 'כלומר', 'אולי', ...(card ? ['הוא'] : [])]);
  if (card) { skip.delete(meaning); meaning = meaning.replace(/גם:/g, ''); }
  const bones = (s) => plainHe(s).split(' ').filter((x) => x && !skip.has(x)).map((x) => (x.length > 3 ? x.replace(/^ה/, '') : x)).join(' ');
  const said = bones(text);
  return !!said && [meaning, ...meaning.split(card ? /[,.()]/ : ',')].some((m) => bones(m) === said);
}

// Who is it about, in the order of speaking? Two transcripts that disagree on this cannot both be right
const PERSONS = [
  'אני שלי איתי ממני אותי לי עליי עלי לידי אצלי בי אליי אלי בעיניי עצמי', 'אתה שלך איתך ממך אותך לך עליך לידך אצלך בך אליך עצמך',
  'הוא שלו איתו ממנו אותו לו עליו לידו אצלו בו אליו עצמו', 'היא שלה איתה ממנה אותה לה עליה לידה אצלה בה אליה עצמה',
  'אנחנו שלנו איתנו מאיתנו אותנו לנו עלינו לידנו אצלנו בנו אלינו כולנו', 'אתם שלכם איתכם מכם אתכם לכם עליכם לידכם אצלכם כולכם', 'הם שלהם איתם מהם אותם להם עליהם לידם אצלם כולם',
].map((s) => set(s));
export function persons(text) {
  // את is "you" only at the very beginning. Later it just marks the object
  return plainHe(text).split(' ').map((w, i) => (w === 'את' && !i ? 1 : PERSONS.findIndex((x) => x.has(w)))).filter((p) => p >= 0);
}
