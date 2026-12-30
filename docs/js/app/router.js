// Which screen is shown. The address after # says it: #/words/cards is the screen "words" with "cards".
// A screen is a function that draws itself into "app" and may return another one, which runs when he leaves it.
import { unseen } from '../course/stories.js';
import { begin, inSession, quit } from '../lesson/screen.js';
import { settings } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { isRecorded } from '../recordings/studio.js';
import { askPage } from '../screens/ask.js';
import { cards } from '../screens/cards.js';
import { compare } from '../screens/compare.js';
import { game, isGame } from '../screens/games/index.js';
import { home } from '../screens/home.js';
import { myWords } from '../screens/my-words.js';
import { readIndex } from '../screens/read-index.js';
import { readPage } from '../screens/read-page.js';
import { roadPage } from '../screens/road.js';
import { rootsHome, rootsStory } from '../screens/roots.js';
import { settingsPage } from '../screens/settings.js';
import { setup } from '../screens/setup.js';
import { wordList } from '../screens/word-list.js';
import { wordsHome } from '../screens/words.js';
import { $ } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { closeSheet } from '../ui/overlay.js';

const TABS = [
  ['#/', 'ear', 'היום'],
  ['#/words', 'cards', 'מילים'],
  ['#/read', 'book', 'קריאה'],
  ['#/path', 'path', 'מסלול'],
  ['#/roots', 'roots', 'שורשים'],
];
const UNDER_HOME = ['ask', 'compare', 'settings']; // screens that are reached from the first tab

const SCREENS = {
  '': (app) => home(app, play),
  ask: askPage,
  compare,
  settings: settingsPage,
  setup: (app) =>
    setup(app, () => {
      prepare();
      location.hash = '#/';
    }),
  voice: (app) =>
    myWords(app, () => {
      location.hash = settings.ready ? '#/' : '#/setup';
    }),
  words(app, sub) {
    if (sub === 'cards') return cards(app, route);
    if (sub === 'all') return wordList(app);
    if (isGame(sub)) return game(app, sub, route);
    return wordsHome(app, (items) => play({ day: null, steps: [{ type: 'words', items }], minutes: 3 }));
  },
  read: (app, sub) => (sub ? readPage(app, sub) : readIndex(app)),
  path: roadPage,
  roots: (app, sub) => (sub ? rootsStory(app, sub) : rootsHome(app)),
};

let leave = null; // what the screen has left to do when he leaves it
function swap(show) {
  const app = $('#app');
  leave?.();
  closeSheet();
  app.onclick = app.oninput = app.onchange = null;
  document.body.classList.remove('full');
  leave = show(app) ?? null;
  scrollTo(0, 0);
}

export const hash = () => location.hash || '#/';
const isSetUp = () => settings.ready && settings.key && settings.voice;

let running = false;
/** False as long as the course is still being loaded, or could not be loaded. */
export const isRunning = () => running;
export function run() {
  running = true;
  route();
}

/** Shows the screen of the address. */
export function route() {
  if (!running) return;
  const h = hash();
  if (inSession()) {
    if (h !== '#/play') quit();
    return;
  }
  const [, page, sub] = h.split('/');
  if (!isSetUp() && page !== 'setup' && page !== 'voice') return location.replace('#/setup');
  if (page === 'play') return location.replace('#/');
  drawTabs(page, sub);
  swap((app) => SCREENS[page]?.(app, sub));
}

function drawTabs(page, sub) {
  const nav = $('#nav');
  // a round of cards or a game fills the whole screen
  nav.hidden = page === 'setup' || page === 'voice' || (page === 'words' && !!sub && sub !== 'all');
  const here = UNDER_HOME.includes(page) ? '#/' : `#/${page}`;
  const fresh = page !== 'roots' && unseen(); // new stories
  const tab = ([href, name, label]) => {
    const current = href === here ? 'aria-current="page"' : '';
    return `<a href="${href}" ${current} ${fresh && name === 'roots' ? 'class="new"' : ''}>${icon(name)}${label}</a>`;
  };
  nav.innerHTML = `<div>${TABS.map(tab).join('')}</div>`;
}

/** Begins a lesson. plan: see lesson/plan.js. */
export function play(plan) {
  // new pieces may still be recorded while he is learning. Old ones without a recording are left out
  const mayWait = (type) => ['new', 'grow', 'story'].includes(type);
  const steps = plan.steps.map((s) => ({ ...s, items: s.items.filter((x) => mayWait(s.type) || isRecorded(x)) }));
  plan.steps = steps.filter((s) => s.items.length);
  history.pushState({ play: 1 }, '', '#/play');
  swap(() => {
    begin(plan, () => {
      if (location.hash === '#/play') history.back();
      else route();
      prepare();
    });
  });
  $('#nav').hidden = true;
}
