// What lies above a screen: a short message (toast), and a sheet that slides in from below.
import { $ } from './html.js';

let toastTimer = 0;
export function toast(text, ms = 3200) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
export function hideToast() {
  $('#toast').hidden = true;
}

let shut = null;
/**
 * onAct(act, button): what a button with data-act does; "close" closes the sheet by itself. Returns the inside of the
 * sheet.
 */
export function sheet(html, onAct, onClose) {
  const s = $('#sheet');
  const from = document.activeElement;
  closeSheet();
  s.innerHTML = `<div>${html}</div>`;
  s.hidden = false;
  s.onclick = (e) => {
    if (e.target === s) return closeSheet();
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.dataset.act === 'close') closeSheet();
    else onAct?.(b.dataset.act, b);
  };
  shut = () => {
    s.hidden = true;
    s.innerHTML = '';
    s.onclick = null;
    onClose?.();
    if (from?.isConnected) from.focus?.({ preventScroll: true });
  };
  $('button,input,textarea,select', s)?.focus({ preventScroll: true });
  return $('div', s);
}
export function closeSheet() {
  const f = shut;
  shut = null;
  f?.();
}
export const sheetOpen = () => !!shut;
