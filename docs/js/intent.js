// Understands short spoken commands on the phone itself, from the plain transcript.
// A command is recognised only when every word belongs to it, so a real answer is never swallowed.
export const plainHe = (s) => String(s ?? '').replace(/[\u0591-\u05C7]/g, '').replace(/['"׳״`]/g, '').replace(/[^\u05D0-\u05EA\u0621-\u064Aa-zA-Z0-9]+/g, ' ').trim();

const set = (s) => new Set(s.split(/\s+/));
const FILLER = set('אה אהה אמ אמם אממ הממ המ טוב אוקיי אוקי קיי או נו אז כן סליחה בבקשה וואלה יאללה רגע אני רוצה תן תני לי את זה זאת על אותו אותה המשפט המילה אפשר לשמוע להשמיע תשמיע תשמיעי תגיד תגידי אתה יכול בוא נשמע עכשיו רק קצת גם יותר אחת עוד פעם הפעם ממש אבל שוב');

const has = (w, ...keys) => keys.some((k) => w.has(k));
const COMMANDS = [
  ['slow', 'לאט איטי באיטיות אט', (w) => has(w, 'לאט', 'איטי', 'באיטיות')],
  ['back', 'הקודם הקודמת אחורה למשפט למילה תחזור חזור נחזור לחזור', (w) => has(w, 'הקודם', 'הקודמת', 'אחורה')],
  ['claim', 'צדקתי אמרתי מה שאמרתי נכון בדיוק הבנתי ככה טעית', (w) => w.has('צדקתי') || w.has('טעית') || w.has('שאמרתי') || (w.has('אמרתי') && has(w, 'נכון', 'ככה', 'בדיוק', 'זה')) || (w.has('הבנתי') && w.has('נכון'))],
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

// For single word forms: he said exactly the meaning, give or take the article and filler words
export function sameMeaning(text, meaning) {
  const skip = new Set(['אה', 'אמ', 'אמם', 'אז', 'זה', 'כאילו', 'כלומר', 'אולי']);
  const bones = (s) => plainHe(s).split(' ').filter((x) => x && !skip.has(x)).map((x) => (x.length > 3 ? x.replace(/^ה/, '') : x)).join(' ');
  const said = bones(text);
  return !!said && [meaning, ...meaning.split(',')].some((m) => bones(m) === said);
}
