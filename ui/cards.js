// The cards, their four pips and the stylus nib, drawn once and used by the player's page,
// the sheet and the watchers' chart (charter law 6).
const SVGNS = 'http://www.w3.org/2000/svg';

export const PIPS = {
  hearts: 'M50 90C47 85 38 77 26 66C12 54 4 44 4 30C4 16 14 6 27 6C37 6 45 12 50 21C55 12 63 6 73 6C86 6 96 16 96 30C96 44 88 54 74 66C62 77 53 85 50 90Z',
  diamonds: 'M50 3C58 20 70 36 86 50C70 64 58 80 50 97C42 80 30 64 14 50C30 36 42 20 50 3Z',
  spades: 'M50 4C56 16 70 28 82 38C92 46 97 54 97 63C97 75 88 83 77 83C68 83 60 78 55 71C56 82 60 90 68 96L32 96C40 90 44 82 45 71C40 78 32 83 23 83C12 83 3 75 3 63C3 54 8 46 18 38C30 28 44 16 50 4Z',
  clubs: 'M50 8a19 19 0 1 1 0 38a19 19 0 1 1 0-38ZM27 38a19 19 0 1 1 0 38a19 19 0 1 1 0-38ZM73 38a19 19 0 1 1 0 38a19 19 0 1 1 0-38ZM43 40L57 40L61 60L39 60ZM46 58C46 78 42 88 32 96L68 96C58 88 54 78 54 58Z',
};
// the stylus point of Marey's lever: rounded shoulder, long writing point
export const NIB = { d: 'M20 0Q31 9 36 30Q28 62 20 100Q12 62 4 30Q9 9 20 0Z', w: 40, h: 100 };
export const isRed = (c) => c.suit === 'hearts' || c.suit === 'diamonds';

function svg(viewBox, d, cls) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', viewBox); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'currentColor');
  s.append(p); return s;
}
export const svgPip = (suit, cls = 'pip') => svg('0 0 100 100', PIPS[suit], cls);

// Every card carries the same ink: two indices and one central emblem (charter law 5).
export function cardEl(card, cls = '', tag = 'div') {
  const el = document.createElement(tag);
  el.className = `card ${isRed(card) ? 'red' : ''} ${card.suit === 'joker' ? 'joker' : ''} ${cls}`.trim();
  el.dataset.id = card.id;
  el.setAttribute('aria-label', card.name);
  if (tag !== 'button') el.setAttribute('role', 'img');
  if (card.suit === 'joker') {
    el.append(svg(`0 0 ${NIB.w} ${NIB.h}`, NIB.d, 'emblem'));
    const j = document.createElement('span'); j.className = 'jk'; j.textContent = 'Joker'; el.append(j);
    return el;
  }
  for (const pos of ['tl', 'br']) {
    const i = document.createElement('span'); i.className = `idx ${pos}${card.rank.length > 1 ? ' two' : ''}`;
    const r = document.createElement('span'); r.textContent = card.rank;
    i.append(r, svgPip(card.suit));
    el.append(i);
  }
  el.append(svgPip(card.suit, 'emblem'));
  return el;
}
