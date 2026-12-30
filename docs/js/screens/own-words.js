// His own words: a single new one, or a whole list from a file.
import { note, saveProgress } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { $, count } from '../ui/html.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, field, soft } from '../ui/parts.js';
import { bank } from '../words/bank.js';
import { addOwn, card, readList } from '../words/own.js';
import { sooner } from '../words/schedule.js';

/** changed(): there are other words in the bank now. */
export function addWord(changed) {
  const input = (id, more) => `<input type="text" id="${id}" ${more} autocomplete="off">`;
  const box = sheet(
    `<h2>מילה חדשה</h2><form class="gap-s" id="nw">${field('בערבית', input('na', 'lang="ar" dir="rtl" style="font-size:22px"'))}${field('בעברית', input('nh', ''))}<button class="btn main" type="submit">להוסיף</button></form>`,
  );
  $('#nw', box).onsubmit = async (e) => {
    e.preventDefault();
    const text = $('#na', box).value.trim();
    const he = $('#nh', box).value.trim();
    if (!/[\u0621-\u064A]/.test(text) || !/[\u05D0-\u05EA]/.test(he)) {
      return toast('צריך מילה בערבית ופירוש בעברית.');
    }
    const w = card(text, he);
    const known = bank.has(w.id);
    if (!known) await addOwn([w], 'learn');
    sooner(w.id);
    await saveProgress();
    prepare();
    closeSheet();
    toast(known ? 'המילה כבר במאגר. היא תבוא היום.' : 'נוספה. היא ראשונה בתור של המילים החדשות.');
    changed?.();
  };
}

export function loadList(changed) {
  const accept = '.json,.txt,.csv,.tsv,application/json,text/*';
  const input = Object.assign(document.createElement('input'), { type: 'file', accept });
  input.onchange = async () => {
    let list = [];
    try {
      list = readList(await input.files[0].text());
    } catch (e) {
      note('list', e.message);
    }
    if (!list.length) return toast('לא מצאתי בקובץ מילים בערבית עם פירוש בעברית.', 5000);
    howToBegin(list, changed);
  };
  input.click();
}
function howToBegin(list, changed) {
  const add = async (how) => {
    closeSheet();
    const { all } = await addOwn(list, how);
    toast(`נטענו ${count(all, 'מילה אחת', 'מילים')}.`);
    prepare();
    changed?.();
  };
  const actions = { know: () => add('know'), learn: () => add('learn') };
  sheet(
    `<h2>${count(list.length, 'מילה אחת', 'מילים')} בקובץ</h2><p>איך להתחיל איתן?</p>
    ${button('know', 'אני כבר יודע אותן', 'main')}${soft('כל מילה תחזור לבדיקה פעם אחת בשבועות הקרובים, בערך 20 ביום. לפי התשובות יתברר מה באמת ידוע.')}
    ${button('learn', 'ללמוד מההתחלה')}${soft('הן ייכנסו לתור של המילים החדשות.')}`,
    (act) => actions[act]?.(),
  );
}
