// A question that is not about the lesson of the moment, spoken or written, and the last answers.
import { ask, sayParts } from '../lesson/question.js';
import { note, progress } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { $, ar, esc } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { toast } from '../ui/overlay.js';
import { button, header, soft, wayBack } from '../ui/parts.js';
import { mic, micTrouble } from '../voice/mic.js';

const LABELS = { '': 'לשאול בקול', listen: 'מקשיב… הקש כדי לבטל', think: 'חושב…', say: 'עונה…' };

function entry(q, i) {
  const parts = q.parts.map((p) => (p.lang === 'ar' ? ar(p.text) : `<p>${esc(p.text)}</p>`));
  const say = button('say', `${icon('play')} השמעה`, 'small', `data-i="${i}"`);
  return `<div class="chat"><b>${esc(q.q)}</b>${parts.join('')}<div class="bar">${say}</div></div>`;
}

export function askPage(app) {
  let busy = ''; // listen, think or say
  let ctl = null;
  const draw = () => {
    const typed = $('#q')?.value ?? '';
    const asks = progress.asks.slice(0, 20).map(entry).join('');
    app.innerHTML = `${header(wayBack('#/', 'חזרה'), 'שאלה')}
      <div class="gap">${button('mic', `${icon('mic')} ${LABELS[busy]}`, 'main', busy && busy !== 'listen' ? 'disabled' : '')}
      <form id="qf" class="gap-s"><textarea id="q" style="min-height:76px" placeholder="למשל: מה ההבדל בין بعد ל-بعدين?" aria-label="שאלה בכתב">${esc(typed)}</textarea><button class="btn" type="submit" ${busy ? 'disabled' : ''}>לשלוח</button></form>
      <div>${asks || soft('שאלות על מילה, על משפט או על ההגייה. התשובה בעברית, עם דוגמאות בקול הערבי.')}</div></div>`;
    $('#qf').onsubmit = (e) => {
      e.preventDefault();
      const text = $('#q').value.trim();
      if (!text || busy) return;
      $('#q').value = '';
      answer({ text });
    };
  };
  const now = (what) => {
    busy = what;
    draw();
  };

  // question: { text } or { wav }
  const answer = async (question) => {
    ctl = new AbortController();
    try {
      now('think');
      const r = await ask({ ...question, signal: ctl.signal });
      if (!r) return toast('לא הצלחתי להבין את השאלה. נסה שוב, או כתוב אותה.', 5000);
      now('say');
      await sayParts(r.parts, ctl.signal);
    } catch (e) {
      if (ctl.signal.aborted) return;
      note('ask.fail', e.message);
      toast(trouble(e.kind));
    } finally {
      busy = '';
      if (location.hash === '#/ask') draw();
    }
  };
  const listen = async () => {
    ctl = new AbortController();
    try {
      await mic.start();
      now('listen');
      player.cue('listen').catch(() => {});
      const heard = await mic.listen({ wait: 9000, max: 20000, signal: ctl.signal });
      mic.stop();
      if (heard.spoke) return answer({ wav: heard.wav });
      toast('לא שמעתי שאלה.');
    } catch (e) {
      if (!ctl.signal.aborted) toast(trouble(micTrouble(e)));
    }
    mic.stop();
    now('');
  };

  const actions = {
    say(b) {
      ctl?.abort();
      ctl = new AbortController();
      sayParts(progress.asks[+b.dataset.i].parts, ctl.signal).catch(() => {});
    },
    mic() {
      if (busy === 'listen') ctl.abort();
      else listen();
    },
  };
  app.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) actions[b.dataset.act]?.(b);
  };
  draw();
  return () => {
    ctl?.abort();
    mic.stop();
  };
}
