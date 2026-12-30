// "This recording sounds wrong": another take, with the text changed if need be, and he chooses between the two.
import { arKey } from '../course/clips.js';
import { clips, settings } from '../phone/store.js';
import { recordAgain } from '../recordings/make.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { $, ar, esc } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, field, soft, two } from '../ui/parts.js';

export async function soundsWrong(item) {
  if (!item || item.kind === 'p') {
    toast('אפשר לתקן משפט בודד במסך הקריאה.');
    return;
  }
  const old = await clips.get(arKey(item));
  if (!old) return;
  let take = null;
  const play = (rec) => player.blob(rec.wav, { rate: settings.rate });

  const record = async (b) => {
    b.disabled = true;
    b.textContent = 'מקליט…';
    try {
      take = await recordAgain(old, $('#say', box).value.trim() || old.say);
      const both = $('#cmp', box);
      both.hidden = false;
      both.innerHTML =
        two(button('new', `${icon('play')} החדשה`), button('old', `${icon('play')} הקודמת`)) +
        two(button('keep', 'לשמור את החדשה', 'main'), button('close', 'להשאיר את הקודמת'));
      b.classList.remove('main');
      play(take);
    } catch (e) {
      toast(trouble(e.kind));
    }
    b.disabled = false;
    b.textContent = 'להקליט שוב';
  };

  const box = sheet(
    `<h2>ההקלטה נשמעת לא נכון?</h2>${ar(item.ar)}
    ${field('הטקסט שנשלח להקלטה', `<input type="text" lang="ar" dir="rtl" id="say" value="${esc(old.say)}" style="font-size:22px">`)}
    ${soft('אפשר להקליט שוב כמו שזה, להוסיף ניקוד, או לשנות את הכתיב לפי השמיעה.')}
    ${two(button('vowels', 'להוסיף ניקוד', 'small wide'), button('old', `${icon('play')} ההקלטה עכשיו`, 'small wide'))}
    ${button('rec', 'להקליט מחדש', 'main')}<div id="cmp" hidden class="gap-s"></div>`,
    async (act, b) => {
      if (act === 'vowels') $('#say').value = item.ar;
      if (act === 'old') play(old);
      if (act === 'new') play(take);
      if (act === 'rec') record(b);
      if (act === 'keep') {
        await studio.keep(take);
        closeSheet();
        toast('ההקלטה החדשה נשמרה.');
      }
    },
  );
}
