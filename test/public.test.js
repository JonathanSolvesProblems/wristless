import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packSamples, unpackSamples, relativePresentations, publicView, libraryId } from '../src/public.js';
import { read } from '../src/reader.js';
import { synth } from '../tools/synth.js';

test('packed samples come back the same, every field, counted from the start', () => {
  const t0 = 1797156366650.53;
  const samples = [
    { ch: 'ap', t: t0, v: -0.342751, stable: true, conf: 90 },
    { ch: 'chest', t: t0, v: 0.19484, stable: true },
    { ch: 'ap', t: t0 + 33.27, v: -0.1, stable: false, conf: 88 },
    { ch: 'blink', t: t0 + 40.1, on: true, stable: true },
    { ch: 'expr', t: t0 + 41, scores: { neutral: 90, happy: 3.5 }, stable: true },
    { ch: 'head', t: t0 + 42, yaw: 0.51, pitch: 0.45, size: 80, ear: 0.3 },
    { ch: 'chest', t: t0 + 66.5, v: 0.2 },
  ];
  const back = unpackSamples(packSamples(samples, t0));
  assert.deepEqual(back.map((x) => [x.ch, x.t]), [['ap', 0], ['chest', 0], ['ap', 33.27], ['blink', 40.1], ['expr', 41], ['head', 42], ['chest', 66.5]]);
  assert.equal(back[0].v, -0.34275);
  assert.deepEqual(back[2], { ch: 'ap', t: 33.27, v: -0.1, stable: false, conf: 88 });
  assert.deepEqual(back[3], { ch: 'blink', t: 40.1, on: true, stable: true });
  assert.deepEqual(back[4].scores, { neutral: 90, happy: 3.5 });
  assert.deepEqual(back[5], { ch: 'head', t: 42, yaw: 0.51, pitch: 0.45, size: 80, ear: 0.3 });
  assert.deepEqual(back[6], { ch: 'chest', t: 66.5, v: 0.2 });
});

test('a reading scored from its packed copy names the same card', () => {
  const s = synth({ truth: '7D', seed: 3 });
  const t0 = s.samples[0].t;
  const live = read({ samples: s.samples, presentations: s.presentations, cards: s.cards ?? undefined });
  const pres = relativePresentations(s.presentations, t0);
  const again = read({ samples: unpackSamples(packSamples(s.samples, t0)), presentations: pres, cards: s.cards ?? undefined });
  assert.equal(again.guess, live.guess);
  assert.deepEqual(again.ranking.map((r) => r.card), live.ranking.map((r) => r.card));
});

test('the library leaves out the name unless the player ticked it', () => {
  const base = { id: '2026-12-14T10-00-00-000Z', player: 'Maya', cards: [], answer: { guess: 'QH', ranking: [], margin: 1, bySignal: {}, voids: [] }, sheet: { passes: [], tell: null }, truth: { card: 'QH' } };
  assert.equal(publicView({ ...base, share: { withName: false } }, { library: true }).player, null);
  assert.equal(publicView({ ...base, share: { withName: true } }, { library: true }).player, 'Maya');
  assert.equal(publicView(base).player, 'Maya'); // on the player's own laptop the name stays
  const id = publicView(base, { library: true }).id;
  assert.equal(id, libraryId(base.id));
  assert.match(id, /^[0-9a-f]{10}$/);
});
