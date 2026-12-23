// "Say something": shows what the microphone picks up and what the app understands from it.
import { note } from './store.js';
import { mic } from './mic.js';
import { player } from './player.js';
import { hear } from './brain.js';
import { $, esc, sheet, sheetOpen, trouble } from './ui.js';

export function micCheck() {
  return new Promise((done) => {
    let ctl = null, last = { spoke: false, text: '' };
    const box = sheet(`<h2>בדיקת מיקרופון</h2><p id="mcs"></p><div class="meter"><i style="width:0;transition:none"></i></div><div id="mcr" class="gap-s"></div>
      <div class="two"><button class="btn" data-act="again" disabled>עוד פעם</button><button class="btn main" data-act="close">סיום</button></div>`,
    (a) => { if (a === 'again') run(); }, () => { ctl?.abort(); mic.stop(); done(last); });
    const say = (t) => { if (sheetOpen()) $('#mcs', box).textContent = t; };
    const bar = (v) => { const b = $('.meter i', box); if (b) b.style.width = `${Math.min(100, v * 100)}%`; };
    const run = async () => {
      ctl = new AbortController();
      const again = $('[data-act=again]', box), out = $('#mcr', box);
      again.disabled = true;
      out.innerHTML = '';
      say('דבר עכשיו, כל משפט בעברית.');
      try {
        await mic.start();
        const a = await mic.listen({ wait: 9000, signal: ctl.signal, onState: (l, s) => bar(s ? 0.35 + l * 6 : l * 4) });
        mic.stop();
        bar(0);
        if (!a.spoke) { say('לא נקלט דיבור. נסה לקרב את הטלפון, או לבחור מיקרופון אחר בהגדרות.'); return; }
        last = { spoke: true, text: '' };
        say(a.level < 0.012 ? 'הקול הגיע חלש. כדאי לקרב את הטלפון או לבחור מיקרופון אחר.' : 'ככה זה נשמע, וזה מה שהבנתי:');
        out.innerHTML = '<p class="soft">רגע…</p>';
        const [text] = await Promise.all([
          hear(a.wav, ctl.signal).catch((e) => { if (ctl.signal.aborted) throw e; note('miccheck', e.message); out.innerHTML = `<p class="red">${esc(trouble(e.kind))}</p>`; return null; }),
          player.blob(new Blob([a.wav], { type: 'audio/wav' }), { signal: ctl.signal }),
        ]);
        if (text) { last.text = text[0] ?? ''; out.innerHTML = text.length ? text.map((t, i) => `<p ${i ? 'class="soft"' : 'style="font-size:21px;font-weight:700"'}>${i ? 'או: ' : ''}${esc(t)}</p>`).join('') : '<p>לא הצלחתי לזהות מילים.</p>'; }
      } catch (e) {
        if (ctl.signal.aborted) return;
        note('mic.fail', `${e.name} ${e.message}`);
        say(trouble(e.name === 'NotAllowedError' ? 'mic-denied' : 'mic'));
      } finally { mic.stop(); if (again.isConnected) again.disabled = false; }
    };
    run();
  });
}
