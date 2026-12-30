// Small drawing helpers shared by all screens.
import { bare, WORD } from './content.js';

export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const ar = (s, cls = 'ar') => `<div class="${cls}" lang="ar" dir="rtl">${esc(s)}</div>`;
export const arIn = (s) => `<bdi lang="ar" dir="rtl">${esc(s)}</bdi>`;
// Notes mix Hebrew and Arabic; wrap each Arabic run so it gets its own font and direction
export const mixed = (s) => esc(s).replace(/[\u0621-\u064A][\u0621-\u0670 ]*[\u0621-\u0670]|[\u0621-\u064A]/g, (m) => arIn(m));

const I = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  again: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>', slow: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h9"/>', next: '<path d="M18 5 8 12l10 7zM5 5v14" fill="currentColor"/>', prev: '<path d="M6 5l10 7-10 7zM19 5v14" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  ear: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
  book: '<path d="M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14"/>',
  path: '<path d="M5 20c6 0 3-8 8-8s2-8 6-8"/><circle cx="5" cy="20" r="1.6"/><circle cx="19" cy="4" r="1.6"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
  ask: '<path d="M9 9a3 3 0 1 1 4 2.8c-.8.4-1 .9-1 1.7M12 17.5v.01"/><circle cx="12" cy="12" r="9.5"/>',
  cards: '<rect x="3.5" y="7.5" width="12" height="13" rx="2.5"/><path d="M8 4h9.5A2.5 2.5 0 0 1 20 6.5V17"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  pic: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 3.5 3 3-2.5 4.5 4"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pairs: '<rect x="3.5" y="4" width="7" height="7" rx="2"/><rect x="13.5" y="13" width="7" height="7" rx="2"/><path d="M10.5 7.5h4a2.5 2.5 0 0 1 2.5 2.5v3"/>',
  bricks: '<rect x="3.5" y="13" width="8" height="6" rx="1.5"/><rect x="13.5" y="13" width="7" height="6" rx="1.5"/><rect x="8" y="5" width="9" height="6" rx="1.5"/>', gap: '<path d="M4 8h16M4 16h3M17 16h3"/><path d="M9 18h6" stroke-width="3"/>',
  roots: '<path d="M12 21v-9.5M12 12c-.4-3.6-2.4-5.6-6.5-6 .2 4 2.4 6 6.5 6zM12 9c.3-3.2 2.2-5 6-5.4C17.9 7.2 15.8 9 12 9zM12 14.5c-.6 2.6-3 2.8-5 5.5M12 14.5c.6 2.6 3 2.8 5 5.5"/>',
  yes: '<path d="M5 13l4.5 4.5L19 7"/>', no: '<path d="M7 7l10 10M17 7 7 17"/>', almost: '<path d="M5 10.5c2.4-3 4.6-3 7 0s4.6 3 7 0M5 16.5c2.4-3 4.6-3 7 0s4.6 3 7 0"/>', back: '<path d="M9 5l7 7-7 7"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
};
// Something finished, or not reached yet: one line that opens
export const fold = (title, inner, done) => `<details class="fold"><summary><span>${esc(title)}</span>${done ? '<i class="dot y"></i>' : ''}</summary>${inner}</details>`;
export const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

export const star = `<svg class="star" viewBox="0 0 132 132" aria-hidden="true"><g class="a"><rect class="a" x="28" y="28" width="76" height="76"/></g><g class="b"><rect class="b" x="28" y="28" width="76" height="76" transform="rotate(45 66 66)"/></g><g><circle cx="66" cy="66" r="11"/></g></svg>`;

// The street-sign frame: a tile with notched corners, a thick line and a thin one inside it
function frame(line, fill) {
  const box = (o, r) => { const a = o, z = 90 - o; return `M${a + r} ${a}H${z - r}A${r} ${r} 0 0 0 ${z} ${a + r}V${z - r}A${r} ${r} 0 0 0 ${z - r} ${z}H${a + r}A${r} ${r} 0 0 0 ${a} ${z - r}V${a + r}A${r} ${r} 0 0 0 ${a + r} ${a}Z`; };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90" viewBox="0 0 90 90"><path d="${box(2, 13)}" fill="${fill}" stroke="${line}" stroke-width="3.5"/><path d="${box(9, 11)}" fill="none" stroke="${line}" stroke-width="1.2"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
export function paintFrames() {
  const root = document.documentElement, probe = document.createElement('i');
  document.body.append(probe);
  const col = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const fill = col('--glaze');
  for (const [name, v] of [['--frame', '--kiln'], ['--frame-turq', '--turq'], ['--frame-red', '--red']]) root.style.setProperty(name, frame(col(v), fill));
  probe.remove();
}

let toastT = 0;
export function toast(text, ms = 3200) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, ms);
}

let shut = null;
export function sheet(html, onAct, onClose) {
  const s = $('#sheet'), from = document.activeElement;
  closeSheet();
  s.innerHTML = `<div>${html}</div>`;
  s.hidden = false;
  s.onclick = (e) => {
    if (e.target === s) return closeSheet();
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled) b.dataset.act === 'close' ? closeSheet() : onAct?.(b.dataset.act, b);
  };
  shut = () => { s.hidden = true; s.innerHTML = ''; s.onclick = null; onClose?.(); if (from?.isConnected) from.focus?.({ preventScroll: true }); };
  $('button,input,textarea,select', s)?.focus({ preventScroll: true });
  return $('div', s);
}
export function closeSheet() { const f = shut; shut = null; f?.(); }
export const sheetOpen = () => !!shut;

export const tappable = (s, vowels) => esc(s).replace(WORD, (m) => `<button type="button" data-w="${m}">${vowels ? m : bare(m)}</button>`);
// "ב-10:01", or "מחר ב-10:01"
export const when = (t) => `${new Date(t).toDateString() === new Date().toDateString() ? '' : 'מחר '}ב-${new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(t)}`;
export const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

export const TROUBLE = {
  key: 'המפתח של Google לא התקבל. צריך להזין אותו שוב בהגדרות.',
  credit: 'נגמר הקרדיט בחשבון Google. אחרי טעינה ב-AI Studio אפשר להמשיך.',
  nofree: 'המסלול החינמי של Google לא כולל את הקול הזה. צריך להפעיל תשלום ב-AI Studio.',
  blocked: 'Google חסמה את הבקשה. ייתכן שהשירות לא פעיל בפרויקט של המפתח.',
  missing: 'הקול או המודל לא נמצאו. כדאי לבחור קול מחדש בהגדרות.',
  net: 'אין חיבור לאינטרנט.', slow: 'השירות של Google מגיב לאט כרגע.', busy: 'השירות של Google עמוס כרגע.', minute: 'יותר מדי בקשות בדקה האחרונה. ממשיך עוד רגע.',
  day: 'נגמרה המכסה היומית של Google.', bad: 'Google דחתה את הבקשה.', empty: 'Google החזירה תשובה ריקה.',
  mic: 'המיקרופון לא זמין, אז ממשיכים עם הכפתורים.', 'mic-denied': 'אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות האתר בדפדפן.',
};
export const CLAUDE_TROUBLE = {
  key: 'Claude לא קיבל את המפתח. כדאי להעתיק אותו שוב.',
  credit: 'המפתח תקין, אבל אין קרדיט בחשבון ה-API. מוסיפים אותו ב-Claude Console, בעמוד Billing.',
  blocked: 'החשבון ב-Claude Console לא מאפשר להשתמש במפתח ישירות מהטלפון.',
  net: 'לא הצלחתי להגיע ל-Claude.', slow: 'Claude מגיב לאט כרגע.', busy: 'Claude עמוס כרגע.', minute: 'יותר מדי בקשות ל-Claude בדקה האחרונה.',
};
export const claudeTrouble = (k) => CLAUDE_TROUBLE[k] ?? 'Claude לא החזיר תשובה תקינה.';
export const trouble = (k) => TROUBLE[k] ?? 'משהו השתבש. הפרטים ביומן התקלות שבהגדרות.';
