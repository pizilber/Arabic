// What he is told when something goes wrong. The kinds come from ai/google.js and ai/claude.js, and two of them from
// the microphone.

const TROUBLE = {
  key: 'המפתח של Google לא התקבל. צריך להזין אותו שוב בהגדרות.',
  credit: 'נגמר הקרדיט בחשבון Google. אחרי טעינה ב-AI Studio אפשר להמשיך.',
  nofree: 'המסלול החינמי של Google לא כולל את הקול הזה. צריך להפעיל תשלום ב-AI Studio.',
  blocked: 'Google חסמה את הבקשה. ייתכן שהשירות לא פעיל בפרויקט של המפתח.',
  missing: 'הקול או המודל לא נמצאו. כדאי לבחור קול מחדש בהגדרות.',
  net: 'אין חיבור לאינטרנט.',
  slow: 'השירות של Google מגיב לאט כרגע.',
  busy: 'השירות של Google עמוס כרגע.',
  minute: 'יותר מדי בקשות בדקה האחרונה. ממשיך עוד רגע.',
  day: 'נגמרה המכסה היומית של Google.',
  bad: 'Google דחתה את הבקשה.',
  empty: 'Google החזירה תשובה ריקה.',
  mic: 'המיקרופון לא זמין, אז ממשיכים עם הכפתורים.',
  'mic-denied': 'אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות האתר בדפדפן.',
};
const CLAUDE_TROUBLE = {
  key: 'Claude לא קיבל את המפתח. כדאי להעתיק אותו שוב.',
  credit: 'המפתח תקין, אבל אין קרדיט בחשבון ה-API. מוסיפים אותו ב-Claude Console, בעמוד Billing.',
  blocked: 'החשבון ב-Claude Console לא מאפשר להשתמש במפתח ישירות מהטלפון.',
  net: 'לא הצלחתי להגיע ל-Claude.',
  slow: 'Claude מגיב לאט כרגע.',
  busy: 'Claude עמוס כרגע.',
  minute: 'יותר מדי בקשות ל-Claude בדקה האחרונה.',
};
export const trouble = (kind) => TROUBLE[kind] ?? 'משהו השתבש. הפרטים ביומן התקלות שבהגדרות.';
export const claudeTrouble = (kind) => CLAUDE_TROUBLE[kind] ?? 'Claude לא החזיר תשובה תקינה.';
