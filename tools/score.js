// Re-score every saved reading with the current reader and write a summary.
//
//   node tools/score.js                     readings/  -> results/summary.json
//   node tools/score.js tmp/sessions pilot  tmp/sessions -> results/pilot.json
//
// Only readings with a recorded truth count. For each: the named card, the player's own
// card, whether it hit, the rank of the true card, and what each signal alone would have
// named (the ablation). Chance is 1 in 6 for a hit and 2 in 6 for the top two.
import fs from 'node:fs';
import path from 'node:path';
import { read } from '../src/reader.js';
import { FEATURE_KEYS } from '../src/features.js';

// Simulated readings (SIMULATE=1) never count unless --simulated is given, and then only
// simulated ones do, so the two can never be mixed in one summary.
const args = process.argv.slice(2);
const SIMULATED = args.includes('--simulated');
const [dir = 'readings', name = 'summary'] = args.filter((a) => !a.startsWith('--'));
if (!fs.existsSync(dir)) { console.error(`No folder ${dir}`); process.exit(1); }

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
const rows = [];
for (const f of files) {
  const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (!s.truth || !s.samples) continue;
  if (!!s.simulated !== SIMULATED) continue;
  const pres = s.presentations.filter(Boolean).map((p) => ({ ...p, shownAt: Number.isFinite(p.shownAt) ? p.shownAt : p.sentAt }));
  const r = read({ samples: s.samples, presentations: pres, cards: s.cards });
  const truth = s.truth.card;
  const rankOf = r.ranking.findIndex((x) => x.card === truth) + 1;
  rows.push({
    id: s.id,
    player: s.player || null,
    truth,
    guess: r.guess,
    savedGuess: s.answer?.guess ?? null, // what the app said live, before the truth was entered
    hit: r.guess === truth,
    top2: rankOf > 0 && rankOf <= 2,
    rankOfTruth: rankOf || null,
    margin: r.margin == null ? null : Math.round(r.margin * 1000) / 1000,
    lykkenHit: r.lykkenGuess === truth,
    bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, r.bySignal[k] === truth])),
    voids: r.voids.length,
    beats: r.signal.beats,
    rates: r.signal.rates,
  });
}

const n = rows.length;
const count = (fn) => rows.filter(fn).length;
const summary = {
  scoredAt: new Date().toISOString(),
  folder: dir,
  simulated: SIMULATED,
  readings: n,
  players: [...new Set(rows.map((r) => r.player ?? 'anonymous'))].length,
  hits: count((r) => r.hit),
  top2: count((r) => r.top2),
  chance: { hit: n / 6, top2: (2 * n) / 6 },
  liveAnswerHits: count((r) => r.savedGuess === r.truth),
  lykkenHits: count((r) => r.lykkenHit),
  bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, count((r) => r.bySignal[k])])),
  meanRankOfTruth: n ? Math.round((rows.reduce((p, r) => p + (r.rankOfTruth ?? 3.5), 0) / n) * 100) / 100 : null,
  rows,
};

// a simulated summary is a check on the pipeline, not a result, so it stays out of results/
const outDir = SIMULATED ? 'tmp' : 'results';
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${name}.json`);
fs.writeFileSync(out, JSON.stringify(summary, null, 1));
console.log(`${n} readings, ${summary.players} players: named the card ${summary.hits} times (chance ${summary.chance.hit.toFixed(1)}), top two ${summary.top2} (chance ${summary.chance.top2.toFixed(1)}), mean rank of the true card ${summary.meanRankOfTruth} (chance 3.5).`);
console.log('Each signal alone:', Object.entries(summary.bySignal).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`Lykken points: ${summary.lykkenHits}. Live answers that matched: ${summary.liveAnswerHits}. Wrote ${out}`);
