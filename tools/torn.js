// When should I say I'm torn between two cards? Simulated readings only: no reaction at all, then
// faint ones, scored by the reader itself. For each cut-off: how often the named card was right
// when it led the second by less than that, and when it led by more.
//
//   node tools/torn.js      (about half a minute)
//
// Run on 23 December 2026, before any live reading, to set TORN in ui/app.js. It changes what I say,
// never which card I name.
import { synth } from './synth.js';
import { read } from '../src/reader.js';
import { CARDS } from '../src/protocol.js';

const cards = CARDS.map((c) => c.id), all = [];
for (const effect of [0, 0.03, 0.06, 0.1, 0.2]) {
  for (let seed = 1; seed <= 60; seed++) {
    const truth = cards[seed % 6];
    const { samples, presentations } = synth({ truth: effect ? truth : null, effect, seed: seed * 7 + 1, irregular: true });
    const r = read({ samples, presentations, cards });
    all.push({ hit: r.guess === truth, margin: r.margin });
  }
}
const right = (xs) => `${xs.filter((x) => x.hit).length} of ${xs.length} right (${Math.round((100 * xs.filter((x) => x.hit).length) / xs.length)}%)`;
for (const cut of [0.1, 0.2, 0.3]) console.log(`led by under ${cut}: ${right(all.filter((x) => x.margin < cut))}; by more: ${right(all.filter((x) => x.margin >= cut))}`);
