import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beats, lineLength } from '../src/features.js';
import { read } from '../src/reader.js';
import { CARDS } from '../src/protocol.js';
import { synth } from '../tools/synth.js';
import { buildSheet } from '../src/sheet.js';

test('beats recovers the heart rate of a clean pulse waveform', () => {
  const ap = [];
  for (let i = 0; i < 30 * 30; i++) { const t = i * (1000 / 30); ap.push({ t, v: Math.sin((2 * Math.PI * 72 * t) / 60000) }); }
  const b = beats(ap);
  const bpm = 60000 / (b.reduce((p, x) => p + x.ibi, 0) / b.length);
  assert.ok(Math.abs(bpm - 72) < 1.5, `got ${bpm}`);
});

test('line length is larger for a deeper breath', () => {
  const mk = (a) => Array.from({ length: 300 }, (_, i) => ({ t: i * 33, v: a * Math.sin(i / 20) }));
  assert.ok(lineLength(mk(1)) > lineLength(mk(0.5)));
});

test('the reader names the card that drew the reaction', () => {
  let hits = 0;
  const seeds = [1, 2, 3, 4, 5, 6];
  for (const seed of seeds) {
    const truth = CARDS[seed % CARDS.length].id;
    const r = read(synth({ truth, seed }));
    if (r.guess === truth) hits++;
  }
  assert.ok(hits >= 5, `hits ${hits} of ${seeds.length}`);
});

test('with no reaction the reader is not better than chance on average', () => {
  let hits = 0;
  const n = 18;
  for (let seed = 100; seed < 100 + n; seed++) {
    const truth = CARDS[seed % CARDS.length].id;
    const r = read(synth({ truth, seed, effect: 0, noise: 1 }));
    if (r.guess === truth) hits++;
  }
  assert.ok(hits <= 8, `hits ${hits} of ${n} with no signal`);
});

test('the sheet has one strip per pass and its tell names a moment of the named card', () => {
  const d = synth({ truth: 'QH', seed: 3 });
  const r = read(d);
  const sheet = buildSheet({ samples: d.samples, presentations: d.presentations, rows: r.rows, guess: r.guess });
  assert.equal(sheet.passes.length, 3);
  assert.equal(sheet.passes[0].marks.length, 7, 'the Joker opens the first strip');
  assert.ok(sheet.passes[0].marks[0].buffer);
  for (const p of sheet.passes) {
    assert.ok(p.breath.filter((x) => x != null).length > 100, 'breathing ink on every strip');
    assert.ok(p.heart.length > 50, 'heart rate on every strip');
  }
  assert.equal(r.guess, 'QH');
  assert.ok(sheet.tell, 'a tell for the named card');
  const mark = sheet.passes.find((p) => p.series === sheet.tell.series).marks.find((m) => m.i === sheet.tell.i);
  assert.equal(mark.card, 'QH');
  assert.match(sheet.tell.sentence, /^When the Queen of Hearts came up in the (first|second|third) pass, /);
});

test('a pass where the player talked is void and does not count', () => {
  const d = synth({ truth: '7D', seed: 9 });
  const o = d.presentations.find((p) => p.card === 'QH' && p.series === 2).shownAt;
  for (const s of d.samples) if (s.ch === 'talk' && s.t >= o && s.t <= o + 8000) s.on = true;
  const r = read(d);
  assert.ok(r.voids.some((v) => v.card === 'QH' && v.why.includes('talking')));
});
