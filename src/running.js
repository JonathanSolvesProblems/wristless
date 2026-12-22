// What I would have said after each card, had I stopped there.
//
// The answer is given once, after the last pass. This looks back at the same reading and
// scores it again after every counted card, with only the samples that had arrived by the
// end of that card's fourteen seconds, by the same reader and the same weights. The library
// uses it for the race: a visitor calls a card while the sheet is still being written, and
// this says how many cards I would have needed.
import { read } from './reader.js';
import { TIMING } from './protocol.js';

/**
 * One entry per counted card, in the order they came up: { i, guess }. guess is null until a
 * pass has three cards to compare. The last entry is the answer itself.
 */
export function asItWent({ samples, presentations, cards, weights }) {
  const shown = presentations.filter((p) => p && Number.isFinite(p.shownAt)).sort((a, b) => a.shownAt - b.shownAt);
  const sorted = samples.slice().sort((a, b) => a.t - b.t);
  const counted = shown.filter((p) => !p.buffer);
  let upTo = 0;
  return counted.map((p, k) => {
    const last = k === counted.length - 1;
    const end = p.shownAt + TIMING.stepMs;
    while (upTo < sorted.length && sorted[upTo].t <= end) upTo++;
    const seen = last ? samples : sorted.slice(0, upTo);
    const r = read({ samples: seen, presentations: last ? presentations.filter(Boolean) : shown.filter((q) => q.shownAt <= p.shownAt), cards, ...(weights ? { weights } : {}) });
    return { i: p.i, guess: r.guess };
  });
}

/** How many cards I needed: the first count from which the guess never changed again. */
export function settledAfter(went) {
  if (!went?.length || went.at(-1).guess == null) return null;
  let n = went.length;
  while (n > 1 && went[n - 2].guess === went.at(-1).guess) n--;
  return n;
}
