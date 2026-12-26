import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { eraseReading } from '../src/erase.js';
import { read } from '../src/reader.js';
import { synth } from '../tools/synth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function reading({ truth, seed, told = true, shared = false }) {
  const s = synth({ truth, seed });
  const startedAt = s.samples[0].t - 1500;
  const answer = { ...read(s), savedAt: startedAt + 300000 };
  return {
    id: new Date(startedAt).toISOString().replace(/[:.]/g, '-'), player: 'Ana', sdk: '3.5.0', cards: s.cards, startedAt,
    samples: s.samples, presentations: s.presentations, holds: [], answer, sheet: { passes: [] }, log: [[startedAt, { type: 'settle' }]],
    ...(told ? { truth: { card: truth, at: startedAt + 320000 } } : {}),
    ...(shared ? { libraryId: 'f0e1d2c3b4', share: { at: startedAt + 330000, withName: true } } : {}),
  };
}

test('erasing keeps one line, the card I named and the card they wrote, and nothing about their body', () => {
  const s = reading({ truth: 'QH', seed: 4, shared: true });
  const e = eraseReading(s, 123);
  assert.deepEqual(Object.keys(e).sort(), ['answer', 'erased', 'id', 'libraryId', 'share', 'simulated', 'startedAt', 'truth']);
  assert.equal(e.answer.guess, s.answer.guess);
  assert.deepEqual(e.answer.order, s.answer.ranking.map((r) => r.card));
  assert.equal(e.truth.card, 'QH');
  assert.equal(e.share, null, 'a shared reading leaves the library at the next export');
  assert.equal(e.libraryId, 'f0e1d2c3b4', 'so the export knows which entry to take out');
  const text = JSON.stringify(e);
  for (const gone of ['samples', 'presentations', 'sheet', 'player', 'Ana', 'log', 'ranking']) assert.ok(!text.includes(gone), `${gone} is erased`);
  // a stopped reading has no answer: only that it happened is left
  assert.equal(eraseReading({ id: 'x', startedAt: 1, aborted: 'stopped by player', samples: [1] }).answer, null);
});

test('a miss its player erased still counts as a miss, scored with the answer saved live', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wristless-score-'));
  const src = path.join(dir, 'sessions');
  fs.mkdirSync(src);
  const kept = reading({ truth: '7D', seed: 3 });
  const gone = reading({ truth: 'KD', seed: 9 });
  gone.answer = { ...gone.answer, guess: 'AS' }; // make it a miss, as said live
  gone.id += '-2';
  const untold = reading({ truth: '4C', seed: 11, told: false });
  untold.id += '-3';
  fs.writeFileSync(path.join(src, `${kept.id}.json`), JSON.stringify(kept));
  fs.writeFileSync(path.join(src, `${gone.id}.json`), JSON.stringify(eraseReading(gone)));
  fs.writeFileSync(path.join(src, `${untold.id}.json`), JSON.stringify(untold));
  fs.writeFileSync(path.join(src, 'walked-away.json'), JSON.stringify(eraseReading({ ...untold, id: 'walked-away' })));
  // one the player stopped, and one they stopped and erased: no answer, so nothing to grade
  const stopped = { ...untold, id: 'stopped', answer: null, aborted: 'stopped by player' };
  fs.writeFileSync(path.join(src, 'stopped.json'), JSON.stringify(stopped));
  fs.writeFileSync(path.join(src, 'stopped-2.json'), JSON.stringify(eraseReading({ ...stopped, id: 'stopped-2' })));
  // two whose player had written a card outside the six, one of them erased since
  const other = { ...untold, id: 'other', outside: { at: untold.startedAt + 320000 } };
  fs.writeFileSync(path.join(src, 'other.json'), JSON.stringify(other));
  fs.writeFileSync(path.join(src, 'other-2.json'), JSON.stringify(eraseReading({ ...other, id: 'other-2' })));
  // two planted controls: their voids are published as one total, with nothing about either reading
  // a third was erased: still a control, not a miss
  for (const [n, seed] of [[1, 13], [2, 17], [3, 19]]) {
    const c = reading({ truth: '10S', seed });
    c.player = 'Control C1'; c.id += `-c${n}`;
    c.answer = { ...c.answer, voids: [{ i: 3, card: '10S', why: ['talking'] }, { i: 9, card: 'AS', why: ['looked away'] }] };
    fs.writeFileSync(path.join(src, `${c.id}.json`), JSON.stringify(n === 3 ? eraseReading(c) : c));
  }
  // made-up readings in the same folder, scored under the same name, stay out of the real files
  fs.writeFileSync(path.join(src, 'sim-1.json'), JSON.stringify({ ...reading({ truth: 'QH', seed: 21 }), id: 'sim-1', simulated: { seed: 21, drops: [] } }));
  const score = (...more) => execFileSync(process.execPath, [path.join(ROOT, 'tools/score.js'), src, 'erase-test', ...more], { cwd: dir, encoding: 'utf8' });
  fs.writeFileSync(path.join(src, 'cut.json'), '{"id":"cut","samples":['); // cut off halfway: named, and the rest still counts
  score();
  score('--simulated');
  const sum = JSON.parse(fs.readFileSync(path.join(dir, 'results', 'erase-test.json'), 'utf8'));
  const all = sum.pilot; // no freeze in these synthetic readings' time
  assert.equal(all.readings, 2, 'the untold readings are not graded');
  assert.equal(sum.untold, 2, 'but they are counted, erased or not, so walking away hides no miss');
  assert.equal(sum.outside, 2, 'and so are the ones whose card was not one of the six, erased or not');
  assert.equal(sum.stopped, 2, 'and so are the ones that ended before I named anything');
  assert.equal(all.erased, 1);
  assert.equal(sum.unreadable, 1);
  assert.equal(all.hits, kept.answer.guess === '7D' ? 1 : 0, 'the erased miss is not a hit');
  assert.equal(all.rescored.readings, 1, 'only the kept reading has signals to score again');
  const text = fs.readFileSync(path.join(dir, 'results', 'erase-test.json'), 'utf8');
  assert.deepEqual(sum.controls, [{ control: 'C1', readings: 3, erased: 1, ownCardVoids: 2, why: ['talking'], otherVoids: 2 }]);
  assert.ok(!text.includes('Ana'), 'no names in the results file');
  assert.ok(!text.includes(kept.id) && !text.includes(String(kept.startedAt)), 'no reading ids or start times');
  // results/ is public, and nobody said yes to a line about their reading there
  assert.ok(!('rows' in sum) && !text.includes(kept.truth.card) && !text.includes(gone.truth.card) && !text.includes('10S'), 'totals only: no card anyone wrote');
  const sat = new Date(kept.startedAt); // the synthetic readings are years old, so their month is theirs alone
  assert.ok(!text.includes(`${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}`), 'and no day anyone sat');
  const lines = (name) => JSON.parse(fs.readFileSync(path.join(dir, 'tmp', name), 'utf8'));
  assert.equal(lines('erase-test-rows.json').filter((r) => !r.control).length, 2, 'the line per reading stays in tmp/');
  assert.equal(lines('erase-test-rows.json').filter((r) => r.control === 'C1').length, 3);
  assert.ok(lines('erase-test-rows.json').every((r) => !r.simulated), 'scoring a rehearsal leaves the real lines alone');
  assert.deepEqual(lines('erase-test-sim-rows.json').map((r) => r.simulated), [true]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the next library export takes an erased reading out of the library', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wristless-lib-'));
  const src = path.join(dir, 'sessions'), lib = path.join(dir, 'library');
  fs.mkdirSync(src);
  const s = reading({ truth: 'QH', seed: 5, shared: true });
  const file = path.join(src, `${s.id}.json`);
  const run = () => execFileSync(process.execPath, [path.join(ROOT, 'tools/library.js')], { env: { ...process.env, READINGS_DIR: src, LIBRARY_DIR: lib }, encoding: 'utf8' });
  fs.writeFileSync(file, JSON.stringify(s));
  run();
  assert.ok(fs.existsSync(path.join(lib, 'f0e1d2c3b4.json')));
  fs.writeFileSync(file, JSON.stringify(eraseReading(s)));
  run();
  assert.ok(!fs.existsSync(path.join(lib, 'f0e1d2c3b4.json')));
  assert.ok(!fs.existsSync(path.join(lib, 'data', 'f0e1d2c3b4.json.gz')));
  fs.rmSync(dir, { recursive: true, force: true });
});
