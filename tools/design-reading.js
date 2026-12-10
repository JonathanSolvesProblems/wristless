// Writes a synthetic reading and the events that walk the page through every screen, for
// design renders only (tools/shots.py). Nothing here is used by a live reading, and the
// files go to tmp/, never to the readings a player makes.
//   node tools/design-reading.js [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { synth } from './synth.js';
import { read } from '../src/reader.js';
import { buildSheet } from '../src/sheet.js';
import { CARDS, BUFFER, TIMING } from '../src/protocol.js';

const out = process.argv[2] ?? 'tmp/design-readings';
fs.mkdirSync(out, { recursive: true });

const truth = 'QH';
const d = synth({ truth, seed: 3, noise: 0.35, irregular: true });
const r = read(d);
const { rows, ...answer } = r;
const sheet = buildSheet({ samples: d.samples, presentations: d.presentations, rows, guess: answer.guess });
const id = 'design-reading';
const saved = {
  id, player: 'Ada', cards: d.cards, timing: TIMING, presentations: d.presentations,
  answer: { ...answer, savedAt: Date.now() }, rows: rows.map((x) => ({ i: x.i, series: x.series, card: x.card, values: x.values, valid: x.valid, why: x.why })), sheet,
};
fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify(saved));

// a few seconds of live traces, as the settle screen receives them
const t0 = d.presentations[0].shownAt - 30000;
const live = (from, secs) => {
  const pick = (ch) => d.samples.filter((s) => s.ch === ch && s.t >= from && s.t < from + secs * 1000).map((s) => [s.t, s.v]);
  return { type: 'live', ap: pick('ap'), chest: pick('chest'), eda: d.samples.find((s) => s.ch === 'eda')?.v ?? 0 };
};
const events = {
  config: { cards: CARDS, buffer: BUFFER },
  settle: [{ type: 'settle' }, { type: 'validation', code: 0 }, live(t0, 18)],
  // then every quarter second the same overlapping tails the server sends (6 s of pulse
  // waveform, 12 s of chest), so the pen is still writing when the shot is taken
  settleTail: Array.from({ length: 16 }, (_, k) => {
    const end = t0 + 18000 + k * 250;
    const win = (ch, ms) => d.samples.filter((s) => s.ch === ch && s.t > end - ms && s.t <= end).map((s) => [s.t, s.v]);
    return { type: 'live', ap: win('ap', 6000), chest: win('chest', 12000), eda: true };
  }),
  hold: [{ type: 'reading', of: 19 }, { type: 'hold', hint: 'Sit back a little: I need to see the top of your chest.' }],
  reading: [{ type: 'reading', of: 19 }, ...Array.from({ length: 9 }, (_, i) => ({ type: 'card', i, card: d.presentations[i].card })), { type: 'card', i: 9, card: 'QH' }],
  answer: [{ type: 'answer', id, guess: answer.guess, ranking: answer.ranking, margin: answer.margin, bySignal: answer.bySignal, lykkenGuess: answer.lykkenGuess, voids: answer.voids, signal: answer.signal, sheet }],
};
fs.writeFileSync(path.join(out, 'events.json'), JSON.stringify(events));
console.log(`guess ${answer.guess} (truth ${truth}); tell: ${sheet.tell?.sentence}`);
