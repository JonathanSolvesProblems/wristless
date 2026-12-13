// How often does packing change the re-scored card? The old packing (0.01 ms, whole-ms onsets)
// against the current one (microseconds), on simulated readings with no real reaction.
//   node tools/pack-sweep.js [readings]   (120 take about 75 s; the last run: old 7, new 0)
import { synth } from './synth.js';
import { read } from '../src/reader.js';
import { packSamples, unpackSamples, relativePresentations } from '../src/public.js';

const N = Number(process.argv[2] ?? 60);
const jitter = (s) => ({
  samples: s.samples.map((x, k) => ({ ...x, t: x.t + ((k * 7919) % 997) / 1000 })),
  presentations: s.presentations.map((p) => ({ ...p, shownAt: p.shownAt + 0.1234 + ((p.i * 0.3117) % 1) })),
  cards: s.cards,
});
const oldPack = (samples, t0) => samples.map((x) => ({ ...x, t: Math.round((x.t - t0) * 100) / 100 }));
const oldPres = (ps, t0) => ps.map((p) => ({ ...p, shownAt: Math.round(p.shownAt - t0) }));
const same = (a, b) => a.guess === b.guess && a.ranking.map((r) => r.card).join() === b.ranking.map((r) => r.card).join();

let oldDiff = 0, newDiff = 0;
const started = Date.now();
for (let seed = 1; seed <= N; seed++) {
  const s = jitter(synth({ truth: '7D', seed, effect: 0, irregular: true }));
  const t0 = s.samples[0].t;
  const live = read(s);
  const a = read({ samples: oldPack(s.samples, t0), presentations: oldPres(s.presentations, t0), cards: s.cards });
  const b = read({ samples: unpackSamples(packSamples(s.samples, t0)), presentations: relativePresentations(s.presentations, t0), cards: s.cards });
  if (!same(live, a)) { oldDiff++; console.log(`seed ${seed}: old packing differs (${live.guess} -> ${a.guess})`); }
  if (!same(live, b)) { newDiff++; console.log(`seed ${seed}: NEW packing differs (${live.guess} -> ${b.guess})`); }
}
console.log(`${N} readings in ${((Date.now() - started) / 1000).toFixed(1)} s: old packing changed ${oldDiff}, new packing changed ${newDiff}`);
