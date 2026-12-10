import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beats, lineLength } from '../src/features.js';
import { read } from '../src/reader.js';
import { CARDS, TIMING, makeSchedule, rng } from '../src/protocol.js';

const HZ = 30;

// A synthetic reading: pulse waveform, chest and belly breathing, skin proxy, blinks,
// expressions and head pose at 30 Hz, with an optional reaction after every onset of
// the true card (breathing amplitude drops, heart slows, skin proxy rises).
function synth({ truth, seed = 1, effect = 1, noise = 0.15 }) {
  const rand = rng(seed);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rand(); return u - 3; };
  const schedule = makeSchedule({ seed });
  const start = 1_700_000_000_000;
  const onsets = schedule.map((p, k) => ({ ...p, shownAt: start + 40000 + k * TIMING.stepMs }));
  const end = onsets[onsets.length - 1].shownAt + TIMING.stepMs;
  const truthOnsets = onsets.filter((p) => p.card === truth).map((p) => p.shownAt);
  const react = (t) => { // 0..1 bump from 1 s to 10 s after a true-card onset
    let r = 0;
    for (const o of truthOnsets) { const d = (t - o) / 1000; if (d > 1 && d < 10) r = Math.max(r, Math.sin(((d - 1) / 9) * Math.PI)); }
    return r * effect;
  };
  const samples = [];
  let phaseHeart = 0, phaseBreath = 0, eda = 0;
  for (let t = start; t < end; t += 1000 / HZ) {
    const r = react(t);
    const hr = 72 - 7 * r + 2 * gauss() * noise;
    phaseHeart += (hr / 60) * (2 * Math.PI) / HZ;
    phaseBreath += (0.25 * (1 - 0.35 * r)) * (2 * Math.PI) / HZ;
    const amp = 1 - 0.55 * r;
    eda = 0.98 * eda + 0.02 * (0.6 * r) + 0.01 * gauss() * noise;
    samples.push({ ch: 'ap', t, v: Math.sin(phaseHeart) + 0.25 * Math.sin(2 * phaseHeart) + noise * 0.3 * gauss(), stable: true, conf: 90 });
    samples.push({ ch: 'chest', t, v: amp * Math.sin(phaseBreath) + noise * 0.05 * gauss(), stable: true });
    samples.push({ ch: 'belly', t, v: amp * 0.8 * Math.sin(phaseBreath + 0.3) + noise * 0.05 * gauss(), stable: true });
    samples.push({ ch: 'eda', t, v: eda, stable: true });
    samples.push({ ch: 'head', t, yaw: 0.5 + 0.01 * gauss(), pitch: 0.45 + 0.01 * gauss(), size: 80 });
    samples.push({ ch: 'talk', t, on: false });
    samples.push({ ch: 'blink', t, on: rand() < 0.01 });
    samples.push({ ch: 'expr', t, scores: { neutral: 90, happy: 3 + 2 * rand(), surprise: 2 + 2 * rand(), fear: 1 } });
  }
  return { samples, presentations: onsets, cards: CARDS.map((c) => c.id) };
}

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

test('a pass where the player talked is void and does not count', () => {
  const d = synth({ truth: '7D', seed: 9 });
  const o = d.presentations.find((p) => p.card === 'QH' && p.series === 2).shownAt;
  for (const s of d.samples) if (s.ch === 'talk' && s.t >= o && s.t <= o + 8000) s.on = true;
  const r = read(d);
  assert.ok(r.voids.some((v) => v.card === 'QH' && v.why.includes('talking')));
});
