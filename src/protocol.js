// The reading's script: which card shows when.
//
// Built the way a Concealed Information Test is run in a lab: one item the person knows
// (their card) among items they do not, shown one at a time in a fresh random order each
// series, several series, with a long enough gap after each item for breathing, heart
// rate and skin response to show a reaction and settle. A buffer card opens the reading
// so the first-item startle lands on a card nobody could have picked.

export const CARDS = [
  { id: 'AS', rank: 'A', suit: 'spades', name: 'Ace of Spades' },
  { id: '7D', rank: '7', suit: 'diamonds', name: 'Seven of Diamonds' },
  { id: 'QH', rank: 'Q', suit: 'hearts', name: 'Queen of Hearts' },
  { id: '4C', rank: '4', suit: 'clubs', name: 'Four of Clubs' },
  { id: '10S', rank: '10', suit: 'spades', name: 'Ten of Spades' },
  { id: 'KD', rank: 'K', suit: 'diamonds', name: 'King of Diamonds' },
];
export const BUFFER = { id: 'JK', rank: '', suit: 'joker', name: 'Joker' };

// Lab card tests leave 14 to 18 s between items (klein Selle et al., 2023) and police
// tests 20 to 30 s (Matsuda et al., 2019): breathing, heart rate and blinking need that
// long to react and settle. 14 s keeps a reading under five minutes.
export const TIMING = {
  settleMs: 35000, // the SDK's skin-response proxy needs about 35 s before its first value
  cardMs: 4000, // how long each card stays up
  stepMs: 14000, // onset to next onset
  series: 3,
};

// Small seeded PRNG (mulberry32) so a reading's order can be reproduced from its seed.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * One series per pass, each a fresh shuffle of the cards; the first card of a series is
 * never the last card of the one before it. Returns [{ i, series, card, buffer }].
 */
export function makeSchedule({ cards = CARDS, series = TIMING.series, seed = Date.now() } = {}) {
  const rand = rng(seed);
  const out = [{ i: 0, series: 0, card: BUFFER.id, buffer: true }];
  let prev = null;
  for (let s = 1; s <= series; s++) {
    let order = shuffle(cards.map((c) => c.id), rand);
    while (order[0] === prev) order = shuffle(order, rand);
    for (const id of order) out.push({ i: out.length, series: s, card: id, buffer: false });
    prev = order[order.length - 1];
  }
  return out;
}

/**
 * A lost card is shown once more at the end of its pass; if it was the pass's last card, next.
 * queue is changed in place, k is the next card to come up. If the pass after it would open with
 * the same card, its first two change places, so that no card opens a pass right after itself.
 */
export function showAgain(queue, k, p) {
  let at = k;
  for (let j = queue.length - 1; j >= k; j--) if (queue[j].series === p.series) { at = j + 1; break; }
  queue.splice(at, 0, { card: p.card, series: p.series, buffer: false, retry: true });
  const [a, b] = [queue[at + 1], queue[at + 2]];
  if (a?.card === p.card && b && b.series === a.series) { queue[at + 1] = b; queue[at + 2] = a; }
}

export function cardById(id) { return id === BUFFER.id ? BUFFER : CARDS.find((c) => c.id === id); }
