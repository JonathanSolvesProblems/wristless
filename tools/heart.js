// How should I score "the heart slowed after this card" when the beats are timed off a webcam?
// Real beat-to-beat intervals of nine adults, with a slowing added after the true card and an
// error added to the time of every beat, as I see on my own camera. One signal alone, three
// passes of six cards: how often does it pick the true card, by what the heart is compared with?
//
//   node tools/heart.js      (a few seconds; fetches 9 recordings, 5 MB, into tmp/rr the first time)
//
// Run on 23 December 2026, before any live reading, to replace the three seconds before each card
// (WINDOWS.hrAround in src/features.js). The recordings: Irurzun et al., RR interval time series
// from healthy subjects, PhysioNet, 2021, https://doi.org/10.13026/51yd-d219
import fs from 'node:fs';
import { median, WINDOWS } from '../src/features.js';
import { rng } from '../src/protocol.js';

const DIR = 'tmp/rr', PEOPLE = ['000', '003', '005', '006', '007', '008', '009', '010', '013'];
fs.mkdirSync(DIR, { recursive: true });
await Promise.all(PEOPLE.map(async (p) => {
  if (fs.existsSync(`${DIR}/${p}.txt`)) return;
  const r = await fetch(`https://physionet.org/files/rr-interval-healthy-subjects/1.0.0/${p}.txt?download`);
  if (!r.ok) throw new Error(`PhysioNet answered ${r.status} for ${p}.txt`);
  fs.writeFileSync(`${DIR}/${p}.txt`, await r.text());
}));

const rand = rng(5), gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length, sd = (xs) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const LEN = 335000, STEP = 14000;

// up to 40 stretches of each person, the length of a reading, with no skipped or extra beats in them
const stretches = [];
for (const p of PEOPLE) {
  const rr = fs.readFileSync(`${DIR}/${p}.txt`, 'utf8').split(/\s+/).map(Number).filter((x) => x > 0), found = [];
  for (let i = 0; i < rr.length;) {
    let t = 0, j = i, ok = true;
    for (; t < LEN && j < rr.length; j++) { if (rr[j] < 500 || rr[j] > 1500 || (j > i && Math.abs(rr[j] - rr[j - 1]) > 0.25 * rr[j - 1])) { ok = false; break; } t += rr[j]; }
    if (ok && t >= LEN) found.push(rr.slice(i, j));
    i = j + 1;
  }
  stretches.push(...found.filter((_, k) => k % Math.ceil(found.length / 40) === 0));
}

const between = (beats, t0, spans) => spans.flatMap(([a, b]) => beats.filter((x) => x.t >= t0 + a && x.t <= t0 + b));
const rate = (beats) => 60000 / mean(beats.map((b) => b.ibi)), meanRate = (beats) => mean(beats.map((b) => 60000 / b.ibi));
const post = [WINDOWS.hrPost];
const AGAINST = {
  'the 3 s before it (as it was)': (b, t) => meanRate(between(b, t, [[-3000, 0]])) - meanRate(between(b, t, post)),
  'the 12 s before it': (b, t) => rate(between(b, t, [[-12000, 0]])) - rate(between(b, t, post)),
  'nothing': (b, t) => -rate(between(b, t, post)),
  '12 s before and 12 s after (now)': (b, t) => rate(between(b, t, WINDOWS.hrAround)) - rate(between(b, t, post)),
};

console.log(`${stretches.length} stretches of ${LEN / 1000} s from ${PEOPLE.length} people. Chance: 17%.`);
for (const { slowing, error, fall } of [{ slowing: 2, error: 40, fall: 0 }, { slowing: 3, error: 80, fall: 0 }, { slowing: 3, error: 80, fall: 10 }]) {
  const right = Object.fromEntries(Object.keys(AGAINST).map((k) => [k, 0]));
  let n = 0;
  for (const rr of stretches) for (let again = 0; again < 4; again++) {
    const cards = [];
    for (let pass = 0; pass < 3; pass++) { const at = Math.floor(rand() * 6); for (let c = 0; c < 6; c++) cards.push({ t: 40000 + STEP * (cards.length + 1), pass, mine: c === at }); }
    const end = cards.at(-1).t + STEP;
    const beats = [];
    let t = 0;
    for (const x of rr) {
      let hr = 60000 / x + fall * (0.5 - t / LEN);
      for (const c of cards) { const d = (t - c.t) / 1000; if (c.mine && d > 1 && d < 11) hr -= slowing * Math.sin(((d - 1) / 10) * Math.PI); }
      t += 60000 / hr;
      if (t + error * 4 < end) beats.push(t + error * gauss());
    }
    beats.sort((a, b) => a - b);
    // the intervals as src/features.js keeps them
    const all = beats.slice(1).map((x, i) => ({ t: x, ibi: x - beats[i] })).filter((b) => b.ibi >= 400 && b.ibi <= 1500);
    const kept = all.filter((b, i) => { const m = median(all.slice(Math.max(0, i - 3), i + 4).map((x) => x.ibi)); return Math.abs(b.ibi - m) <= 0.3 * m; });
    n++;
    for (const [k, slow] of Object.entries(AGAINST)) {
      const z = [0, 1, 2].map((pass) => { // the true card first; which of the others is which makes no difference
        const cs = cards.filter((c) => c.pass === pass).sort((a, b) => b.mine - a.mine), v = cs.map((c) => slow(kept, c.t)), m = mean(v), d = sd(v);
        return v.map((x) => (x - m) / d);
      });
      const card = [0, 1, 2, 3, 4, 5].map((c) => mean(z.map((x) => x[c])));
      if (card[0] === Math.max(...card)) right[k]++;
    }
  }
  console.log(`\nThe heart slows by up to ${slowing} beats a minute, beats are timed ${error} ms off${fall ? `, and it falls by ${fall} over the reading` : ''}. Compared with`);
  for (const [k, x] of Object.entries(right)) console.log(`  ${k.padEnd(34)} the true card ${Math.round((100 * x) / n)}% of the time`);
}
