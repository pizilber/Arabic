// Runs in every page of the browser tests, before the app does.

// All that the app exports, whichever file it stands in: app.then((m) => m.studio.have.size)
Object.defineProperty(window, 'app', { get: () => import('/Arabic/all.js') });

/** Writes down every step of the lesson that is going on: a line a step in window.T, with the seconds since now. */
window.follow = async () => {
  const { session } = await window.app;
  const start = performance.now();
  let last = '';
  window.T = [];
  const look = () => {
    const v = session.view;
    const words = [
      v.phase,
      v.item?.id ?? v.intro ?? '',
      v.type ?? '',
      v.rate ?? '',
      v.shown ? 'shown' : '',
      v.score === null ? '' : `[${v.score}]`,
      v.voice ? '' : 'buttons',
      v.reply ? 'reply' : '',
      v.line >= 0 ? `line${v.line}` : '',
      v.extra ? 'extra' : '',
      v.paused ? 'PAUSED' : '',
      v.trouble ?? '',
    ];
    const step = words.filter((w) => w !== '').join(' | ');
    if (step !== last) window.T.push(`${((performance.now() - start) / 1000).toFixed(1)} ${step}`);
    last = step;
  };
  session.addEventListener('view', look);
  look();
};

/** Writes down the key of every recording that is played, in window.K. */
window.writeSounds = async () => {
  const { player } = await window.app;
  const play = player.clip.bind(player);
  window.K = [];
  player.clip = (key, ...more) => {
    window.K.push(key);
    return play(key, ...more);
  };
};

/** As if he had recorded his words. Whatever comes through the microphone is none of them. */
window.knowsHim = async (net) => {
  const { kv, saveSettings, WORDS, loadTakes } = await window.app;
  const row = () => {
    const r = Float32Array.from({ length: 96 }, () => Math.random() - 0.5);
    const size = Math.hypot(...r);
    return r.map((v) => v / size);
  };
  const take = () => {
    const sound = { x: new Int16Array(16), a: 0, b: 16, loud: 0.05 };
    return { ...sound, at: Date.now(), net, rows: [0, 1, 2, 3].map(row) };
  };
  const words = WORDS.filter((w) => !w.extra);
  await kv.set('ear', Object.fromEntries(words.map((w) => [w.id, [take(), take(), take()]])));
  await saveSettings({ knowsWords: true });
  await loadTakes();
};

/** A lesson of these pieces, as if nothing had been learned yet. steps: [[type, [id, …]], …]. out: where it leads. */
window.lessonOf = async ([steps, out, day]) => {
  const { begin, byId, days, progress } = await window.app;
  Object.assign(progress, { items: {}, parts: {}, log: [] });
  history.pushState({ play: 1 }, '', '#/play');
  document.getElementById('nav').hidden = true;
  const d = days.find((x) => x.id === day);
  const plan = steps.map(([type, ids]) => ({ type, items: ids.map((i) => byId.get(i)), day: d }));
  begin({ steps: plan, minutes: 1 }, () => {
    location.hash = out;
  });
};
