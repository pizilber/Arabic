// Pieces of HTML that several screens share. They return text; what a button does stands in the screen, by its
// data-act.
import { esc } from './html.js';
import { icon } from './icons.js';

/** look: main, small, quiet, wide, in any combination. more: other attributes. */
export const button = (act, label, look = '', more = '') =>
  `<button class="btn ${look}" data-act="${act}" ${more}>${label}</button>`;
/** A link that looks like a button. */
export const link = (href, label, look = '') => `<a class="btn ${look}" href="${href}">${label}</a>`;
/** Only an icon. label: what it does, for a screen reader. */
export const iconButton = (act, name, label, more = '') =>
  `<button class="icon" data-act="${act}" aria-label="${label}" ${more}>${icon(name)}</button>`;
/** Two or more things next to each other. */
export const two = (...cells) => `<div class="two">${cells.join('')}</div>`;

/** The way out of a screen. where: what it leads to. */
export const wayBack = (href, where, name = 'back') =>
  `<a class="icon" href="${href}" aria-label="${where}" style="color:inherit">${icon(name)}</a>`;
/** The top of a screen: the way back, its name, and what else belongs there. */
export const header = (back, title, more = '') =>
  `<div class="top">${back}<h1 style="flex:1">${title}</h1>${more}</div>`;

/** A bar that fills up. share: from 0 to 1. */
export const meter = (share) => `<div class="meter"><i style="width:${100 * share}%"></i></div>`;
/** The top of a lesson, a round or a game: the way out, how far he is, and what else belongs there. */
export const progressBar = (out, share, text, more = '') =>
  `<div class="top">${out}<div class="prog">${meter(share)}<span class="soft" id="pos">${text}</span></div>${more}</div>`;

/** A choice of a few. options: [[value, label, chosen], …]. attribute: what the buttons carry their value in. */
export const segments = (name, attribute, options) => {
  const one = ([value, label, chosen]) =>
    `<button ${attribute}="${value}" aria-pressed="${!!chosen}">${label}</button>`;
  return `<div class="seg" role="group" aria-label="${name}">${options.map(one).join('')}</div>`;
};
/** Something finished, or not reached yet: one line that opens. */
export const fold = (title, inner, done) =>
  `<details class="fold"><summary><span>${esc(title)}</span>${done ? '<i class="dot y"></i>' : ''}</summary>${inner}</details>`;
export const rows = (list, row) => `<div class="rows">${list.map((x) => row(x)).join('')}</div>`;
export const section = (title, inner, cls = '') =>
  `<section${cls ? ` class="${cls}"` : ''}><h2>${title}</h2>${inner}</section>`;
export const soft = (text) => `<p class="soft">${text}</p>`;
/** The picture of a word. */
export const wordPicture = (w) => (w.p ? `<div class="pic" aria-hidden="true">${w.p}</div>` : '');
/** A label and a field that belongs to it. */
export const field = (label, input, more = '') => `<label class="field"${more}><span>${label}</span>${input}</label>`;
/** A link to another site. */
export const outside = (href, label) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
