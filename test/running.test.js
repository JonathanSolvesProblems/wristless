import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../src/reader.js';
import { asItWent, settledAfter } from '../src/running.js';
import { synth } from '../tools/synth.js';

test('scored again after every card: one entry each, nothing before three cards, the answer at the end', () => {
  const s = synth({ truth: 'QH', seed: 4, irregular: true });
  const w = asItWent(s);
  assert.equal(w.length, s.presentations.filter((p) => !p.buffer).length);
  assert.deepEqual(w.slice(0, 2).map((x) => x.guess), [null, null]);
  assert.ok(w[2].guess, 'three cards can be compared');
  assert.equal(w.at(-1).guess, read(s).guess);
});

test('what I would have said after a card never uses anything recorded later', () => {
  const s = synth({ truth: '7D', seed: 2, irregular: true });
  const counted = s.presentations.filter((p) => !p.buffer);
  const cut = counted[7].shownAt + 14000;
  // the rest of the reading replaced by a wildly different one
  const other = { ...s, samples: s.samples.map((x) => (x.t > cut && typeof x.v === 'number' ? { ...x, v: -9 * x.v + 3 } : x)) };
  assert.deepEqual(asItWent(other).slice(0, 8), asItWent(s).slice(0, 8));
});

test('I needed as many cards as it took my answer to stop changing', () => {
  const w = (...xs) => xs.map((guess) => ({ guess }));
  assert.equal(settledAfter(w(null, null, 'KD', 'QH', 'QH')), 4);
  assert.equal(settledAfter(w(null, null, 'QH', 'KD', 'QH')), 5, 'an early lucky card does not count');
  assert.equal(settledAfter(w(null, null, 'QH', 'QH', 'QH')), 3);
  assert.equal(settledAfter(w(null, null)), null);
  assert.equal(settledAfter([]), null);
});
