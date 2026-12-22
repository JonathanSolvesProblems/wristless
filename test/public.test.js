import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { packSamples, unpackSamples, relativePresentations, publicView, newLibraryId } from '../src/public.js';
import { read } from '../src/reader.js';
import { synth } from '../tools/synth.js';

test('packed samples come back the same, every field but the size of the face, counted from the start to the microsecond', () => {
  const t0 = 1797156366650.53;
  const samples = [
    { ch: 'ap', t: t0, v: -0.342751, stable: true, conf: 90 },
    { ch: 'chest', t: t0 + 0.001, v: 0.19484, stable: true },
    { ch: 'ap', t: t0 + 33.271, v: -0.1, stable: false, conf: 88 },
    { ch: 'blink', t: t0 + 40.1, on: true, stable: true },
    { ch: 'expr', t: t0 + 41, scores: { neutral: 90, happy: 3.5 }, stable: true },
    { ch: 'head', t: t0 + 42, yaw: 0.51, pitch: 0.45, size: 80, ear: 0.3 },
    { ch: 'chest', t: t0 + 66.5, v: 0.2 },
  ];
  const back = unpackSamples(packSamples(samples, t0));
  assert.deepEqual(back.map((x) => [x.ch, x.t]), [['ap', 0], ['chest', 0.001], ['ap', 33.271], ['blink', 40.1], ['expr', 41], ['head', 42], ['chest', 66.5]]);
  assert.equal(back[0].v, -0.34275);
  assert.deepEqual(back[2], { ch: 'ap', t: 33.271, v: -0.1, stable: false, conf: 88 });
  assert.deepEqual(back[3], { ch: 'blink', t: 40.1, on: true, stable: true });
  assert.deepEqual(back[4].scores, { neutral: 90, happy: 3.5 });
  assert.deepEqual(back[5], { ch: 'head', t: 42, yaw: 0.51, pitch: 0.45, ear: 0.3 }); // the eye-corner distance stays on the laptop
  assert.deepEqual(back[6], { ch: 'chest', t: 66.5, v: 0.2 });
  assert.deepEqual(relativePresentations([{ i: 0, sentAt: t0 + 10.25, shownAt: t0 + 43.0007 }], t0), [{ i: 0, sentAt: 10.25, shownAt: 43.001 }]);
});

// Readings with no real reaction, card times with fractions of a millisecond and sample times
// to the microsecond, as the page and the SDK give them. These three seeds re-scored to a
// different ranking (98: a different card) when times were kept to 0.01 ms and onsets to the
// whole millisecond. A sweep over more seeds: node tools/pack-sweep.js (0 of 120 now).
test('a reading scored from its packed copy names the same card, ranking and all', () => {
  for (const seed of [3, 12, 39, 98]) {
    const s = synth({ truth: '7D', seed, effect: seed === 3 ? 1 : 0, irregular: seed !== 3 });
    s.samples = s.samples.map((x, k) => ({ ...x, t: x.t + ((k * 7919) % 997) / 1000 }));
    s.presentations = s.presentations.map((p) => ({ ...p, shownAt: p.shownAt + 0.1234 + ((p.i * 0.3117) % 1) }));
    const t0 = s.samples[0].t;
    const live = read(s);
    const again = read({ samples: unpackSamples(packSamples(s.samples, t0)), presentations: relativePresentations(s.presentations, t0), cards: s.cards });
    assert.equal(again.guess, live.guess, `seed ${seed}`);
    assert.deepEqual(again.ranking.map((r) => r.card), live.ranking.map((r) => r.card), `seed ${seed}`);
  }
});

test('the library leaves out the name unless the player ticked it, and files the reading under its random id', () => {
  const base = { id: '2026-12-14T10-00-00-000Z', libraryId: newLibraryId(), player: 'Maya', cards: [], answer: { guess: 'QH', ranking: [], margin: 1, bySignal: {}, voids: [] }, sheet: { passes: [], tell: null }, truth: { card: 'QH' } };
  assert.equal(publicView({ ...base, share: { withName: false } }, { library: true }).player, null);
  assert.equal(publicView({ ...base, share: { withName: true } }, { library: true }).player, 'Maya');
  assert.equal(publicView(base).player, 'Maya'); // on the player's own laptop the name stays
  assert.equal(publicView(base).id, base.id);
  assert.equal(publicView(base, { library: true }).id, base.libraryId);
  assert.match(base.libraryId, /^[0-9a-f]{10}$/);
  assert.notEqual(newLibraryId(), newLibraryId());
  assert.throws(() => publicView({ ...base, libraryId: undefined }, { library: true }), /no library id/);
});

test('export publishes a shared reading with no clock time, and takes it out when the player takes it back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wristless-lib-'));
  const src = path.join(dir, 'sessions'), lib = path.join(dir, 'library');
  fs.mkdirSync(src);
  const s = synth({ truth: 'QH', seed: 5 });
  const startedAt = s.samples[0].t - 1500;
  const live = read(s);
  const id = new Date(startedAt).toISOString().replace(/[:.]/g, '-');
  const reading = {
    id, libraryId: 'a1b2c3d4e5', player: 'Sam', sdk: '3.5.0', cards: s.cards, timing: {}, startedAt, settledAt: startedAt + 35000,
    samples: s.samples, presentations: s.presentations, holds: [{ at: startedAt + 60000, ms: 4000 }],
    answer: live, rows: [], truth: { card: 'QH', at: startedAt + 400000 }, share: { at: startedAt + 410000, withName: false },
  };
  const file = path.join(src, `${id}.json`);
  const run = (...args) => execFileSync(process.execPath, ['tools/library.js', ...args], { env: { ...process.env, READINGS_DIR: src, LIBRARY_DIR: lib }, encoding: 'utf8' });

  fs.writeFileSync(file, JSON.stringify(reading));
  run();
  const view = JSON.parse(fs.readFileSync(path.join(lib, 'a1b2c3d4e5.json'), 'utf8'));
  const data = zlib.gunzipSync(fs.readFileSync(path.join(lib, 'data', 'a1b2c3d4e5.json.gz'))).toString('utf8');
  const local = new Date(startedAt);
  assert.equal(view.date, `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`);
  assert.equal(view.player, null);
  // the race: a card for every counted presentation, ending on the answer, and `check` agrees
  assert.equal(view.went.length, s.presentations.filter((p) => !p.buffer).length);
  assert.equal(view.went.at(-1), live.guess);
  assert.match(run('check'), /1 readings in the library/);
  for (const text of [JSON.stringify(view), data, fs.readFileSync(path.join(lib, 'index.json'), 'utf8')]) {
    assert.ok(!text.includes(id), 'the reading id is its start time');
    assert.ok(!text.includes(String(Math.floor(startedAt))), 'no epoch milliseconds');
    assert.ok(!/T\d{2}[:-]\d{2}[:-]\d{2}/.test(text), 'no time of day');
  }

  fs.writeFileSync(file, JSON.stringify({ ...reading, share: null }));
  run();
  assert.ok(!fs.existsSync(path.join(lib, 'a1b2c3d4e5.json')));
  assert.ok(!fs.existsSync(path.join(lib, 'data', 'a1b2c3d4e5.json.gz')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(lib, 'index.json'), 'utf8')).readings, []);

  // a library entry whose reading is gone from this laptop is kept, with a warning, until --prune
  fs.writeFileSync(file, JSON.stringify(reading));
  run();
  fs.rmSync(file);
  assert.match(run(), /Kept library\/a1b2c3d4e5\.json/);
  assert.ok(fs.existsSync(path.join(lib, 'a1b2c3d4e5.json')));
  run('--prune');
  assert.ok(!fs.existsSync(path.join(lib, 'a1b2c3d4e5.json')));
  fs.rmSync(dir, { recursive: true, force: true });
});
