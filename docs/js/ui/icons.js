// The drawings: small icons in one line width, and the star that stands on a tile as long as he only listens.

const I = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  again: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>',
  slow: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h9"/>',
  prev: '<path d="M6 5l10 7-10 7zM19 5v14" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  ear: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
  book: '<path d="M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14"/>',
  path: '<path d="M5 20c6 0 3-8 8-8s2-8 6-8"/><circle cx="5" cy="20" r="1.6"/><circle cx="19" cy="4" r="1.6"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
  ask: '<path d="M9 9a3 3 0 1 1 4 2.8c-.8.4-1 .9-1 1.7M12 17.5v.01"/><circle cx="12" cy="12" r="9.5"/>',
  cards: '<rect x="3.5" y="7.5" width="12" height="13" rx="2.5"/><path d="M8 4h9.5A2.5 2.5 0 0 1 20 6.5V17"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pic: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 3.5 3 3-2.5 4.5 4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pairs:
    '<rect x="3.5" y="4" width="7" height="7" rx="2"/><rect x="13.5" y="13" width="7" height="7" rx="2"/><path d="M10.5 7.5h4a2.5 2.5 0 0 1 2.5 2.5v3"/>',
  bricks:
    '<rect x="3.5" y="13" width="8" height="6" rx="1.5"/><rect x="13.5" y="13" width="7" height="6" rx="1.5"/><rect x="8" y="5" width="9" height="6" rx="1.5"/>',
  gap: '<path d="M4 8h16M4 16h3M17 16h3"/><path d="M9 18h6" stroke-width="3"/>',
  roots:
    '<path d="M12 21v-9.5M12 12c-.4-3.6-2.4-5.6-6.5-6 .2 4 2.4 6 6.5 6zM12 9c.3-3.2 2.2-5 6-5.4C17.9 7.2 15.8 9 12 9zM12 14.5c-.6 2.6-3 2.8-5 5.5M12 14.5c.6 2.6 3 2.8 5 5.5"/>',
  yes: '<path d="M5 13l4.5 4.5L19 7"/>',
  no: '<path d="M7 7l10 10M17 7 7 17"/>',
  almost: '<path d="M5 10.5c2.4-3 4.6-3 7 0s4.6 3 7 0M5 16.5c2.4-3 4.6-3 7 0s4.6 3 7 0"/>',
  back: '<path d="M9 5l7 7-7 7"/>',
  flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
};
export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;

const square = (cls, turn = '') =>
  `<g class="${cls}"><rect class="${cls}" x="28" y="28" width="76" height="76"${turn}/></g>`;
export const star = `<svg class="star" viewBox="0 0 132 132" aria-hidden="true">${square('a')}${square('b', ' transform="rotate(45 66 66)"')}<g><circle cx="66" cy="66" r="11"/></g></svg>`;
