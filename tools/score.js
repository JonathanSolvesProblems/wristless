// Score every saved reading and write a summary for the post and the video.
//
//   npm run results     tmp/sessions -> results/summary.json (totals), tmp/summary-rows.json
//   npm run pilot       tmp/sessions -> results/pilot.json (totals), tmp/pilot-rows.json
//   node tools/score.js <folder> <name> [--simulated]     both in tmp/ if simulated, as <name>-sim
//
// The headline is what Wristless said live, saved before the player told their card, so no
// later change to the code can move it. Readings taken after the git tag reading-freeze are
// the graded ones; readings before it are the pilot, reported apart.
//
// The current code also scores each reading again, for what each signal alone would have
// named (the ablation) and Lykken's points. Those numbers are labelled "rescored".
//
// A planted control (results/controls.md), started under the name "control C1" and so on, is
// declared before the first card and reported apart: its guess is never in the count.
//
// A reading its player erased (src/erase.js) counts with the answer it saved live; it has no
// signals left, so it is not in the rescored numbers.
//
// results/ is public, so it gets totals only: nothing there describes one reading, because its
// player may never have said yes to that. The line per reading, planted controls included, stays
// in tmp/, on this laptop.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { read } from '../src/reader.js';
import { FEATURE_KEYS } from '../src/features.js';
import { freezeTime } from '../src/freeze.js';
import { controlOf } from '../src/erase.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Simulated readings never count unless --simulated is given, and then only simulated ones
// do, so the two can never be mixed in one summary.
const args = process.argv.slice(2);
const SIMULATED = args.includes('--simulated');
const [dir = 'tmp/sessions', name = 'summary'] = args.filter((a) => !a.startsWith('--'));
if (!fs.existsSync(dir)) { console.error(`No folder ${dir}`); process.exit(1); }

const frozenAt = freezeTime(ROOT);
const localDate = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const rows = [], controlRows = [];
let unreadable = 0; // a file cut off halfway: named, never counted
let untold = 0; // I named a card, and the player never told me theirs
let outside = 0; // I named a card, and the player had written one that isn't among the six
let stopped = 0; // ended before I named anything: the player, a closed page, a lost signal, or too many cards set aside
const names = new Set();
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  let s;
  try { s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
  catch (e) { unreadable++; console.error(`Could not read ${f} (${e.message}): not in these totals.`); continue; }
  if (!!s.simulated !== SIMULATED) continue;
  if (!s.answer?.guess) { stopped++; continue; }
  // nothing to grade, but said out loud: walking away from a miss must not hide it
  if (s.outside) { outside++; continue; } // no right answer was possible, so it is neither a hit nor a miss
  if (!s.truth) { untold++; continue; }
  const truth = s.truth.card;
  const control = controlOf(s);
  if (control) {
    const voids = (s.answer.voids ?? []).map((v) => ({ card: v.card, own: v.card === truth, why: v.why }));
    const own = voids.filter((v) => v.own);
    controlRows.push({ date: localDate(s.startedAt), simulated: SIMULATED, control, erased: !!s.erased, ownCardVoids: own.length, why: [...new Set(own.flatMap((v) => v.why))], otherVoids: voids.length - own.length });
    continue;
  }
  const order = s.erased ? (s.answer.order ?? []) : (s.answer.ranking ?? []).map((r) => r.card);
  const rankOf = order.indexOf(truth) + 1;
  const row = {
    date: localDate(s.startedAt),
    simulated: SIMULATED,
    graded: frozenAt ? s.startedAt > frozenAt : false,
    erased: !!s.erased,
    truth,
    live: s.answer.guess,
    hit: s.answer.guess === truth,
    top2: rankOf > 0 && rankOf <= 2,
    rankOfTruth: rankOf || null,
    holds: s.erased ? null : (s.holds ?? []).length,
    rescored: null,
  };
  if (!s.erased && Array.isArray(s.samples)) {
    const pres = s.presentations.filter(Boolean).map((p) => ({ ...p, shownAt: Number.isFinite(p.shownAt) ? p.shownAt : p.sentAt }));
    const r = read({ samples: s.samples, presentations: pres, cards: s.cards });
    row.rescored = {
      guess: r.guess,
      sameAsLive: r.guess === s.answer.guess,
      lykkenHit: r.lykkenGuess === truth,
      voids: r.voids.length,
      bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, r.bySignal[k] === truth])),
    };
  }
  if (s.player && !s.erased) names.add(s.player.trim().toLowerCase());
  rows.push(row);
}

function tally(rs) {
  const n = rs.length, count = (fn) => rs.filter(fn).length;
  const re = rs.filter((r) => r.rescored);
  return {
    readings: n,
    hits: count((r) => r.hit),
    top2: count((r) => r.top2),
    chance: { hit: n / 6, top2: (2 * n) / 6 },
    meanRankOfTruth: n ? Math.round((rs.reduce((p, r) => p + (r.rankOfTruth ?? 3.5), 0) / n) * 100) / 100 : null,
    erased: count((r) => r.erased),
    rescored: {
      readings: re.length,
      sameAsLive: re.filter((r) => r.rescored.sameAsLive).length,
      lykkenHits: re.filter((r) => r.rescored.lykkenHit).length,
      voidedPasses: re.reduce((p, r) => p + r.rescored.voids, 0),
      bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, re.filter((r) => r.rescored.bySignal[k]).length])),
    },
  };
}

// each kind of control, all its readings together: how many, and which passes were set aside
const sum = (rs, k) => rs.reduce((p, r) => p + r[k], 0);
const controls = [...new Set(controlRows.map((r) => r.control))].sort().map((control) => {
  const rs = controlRows.filter((r) => r.control === control);
  // an erased one keeps no signals, so nothing to say about its passes
  return { control, readings: rs.length, erased: rs.filter((r) => r.erased).length, ownCardVoids: sum(rs, 'ownCardVoids'), why: [...new Set(rs.flatMap((r) => r.why))].sort(), otherVoids: sum(rs, 'otherVoids') };
});

const summary = {
  scoredOn: localDate(Date.now()),
  simulated: SIMULATED,
  frozenAt: frozenAt ? new Date(frozenAt).toISOString() : null,
  namedPlayers: names.size, // distinct first names given; readings without a name are not counted here
  graded: tally(rows.filter((r) => r.graded)),
  pilot: tally(rows.filter((r) => !r.graded)),
  untold, // answered readings, erased ones included, whose card was never told: not graded, not hidden
  outside, // answered readings whose player had written a card outside the six: never gradable, said out loud
  stopped, // ended before I named a card, erased ones included: nothing to grade
  controls,
  ...(unreadable && { unreadable }), // session files I could not read, left out of every line above
};

// a simulated summary is a check on the pipeline, not a result: it stays out of results/, and
// its name says so, or it would take the place of the real readings' lines in tmp/
const outDir = SIMULATED ? 'tmp' : 'results', base = SIMULATED ? `${name}-sim` : name;
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${base}.json`);
fs.writeFileSync(out, JSON.stringify(summary, null, 1));
fs.mkdirSync('tmp', { recursive: true });
const rowsOut = path.join('tmp', `${base}-rows.json`);
fs.writeFileSync(rowsOut, JSON.stringify([...rows, ...controlRows], null, 1));

const line = (label, t) => {
  if (!t.readings) { console.log(`${label}: no readings.`); return; }
  console.log(`${label}: named the card live in ${t.hits} of ${t.readings} readings (chance ${t.chance.hit.toFixed(1)}), top two ${t.top2} (chance ${t.chance.top2.toFixed(1)}), mean rank of the true card ${t.meanRankOfTruth} (chance 3.5).${t.erased ? ` ${t.erased} erased by their players, counted with the answer saved live.` : ''}`);
  const r = t.rescored;
  if (r.readings) console.log(`  rescored with today's code (${r.readings} with signals): same answer as live in ${r.sameAsLive}; Lykken points named it ${r.lykkenHits}; each signal alone: ${Object.entries(r.bySignal).map(([k, v]) => `${k} ${v}`).join(', ')}; ${r.voidedPasses} passes not counted.`);
};
console.log(frozenAt ? `Scoring frozen ${summary.frozenAt} (tag reading-freeze).` : 'No reading-freeze tag yet: every reading is pilot.');
line('Graded', summary.graded);
line('Pilot', summary.pilot);
console.log(untold ? `${untold} more where I named a card and the player never told me theirs: not graded.` : 'Every player I named a card for told me theirs.');
if (outside) console.log(`${outside} more where the player had written a card that isn't one of the six: neither a hit nor a miss.`);
if (stopped) console.log(`${stopped} ended without my naming a card.`);
for (const c of controls) console.log(`Control ${c.control}, ${c.readings} reading${c.readings === 1 ? '' : 's'}: ${c.ownCardVoids} passes of their own card set aside (${c.why.join(', ') || 'none'}), ${c.otherVoids} of other cards${c.erased ? `, and ${c.erased} erased` : ''}. Not in the count.`);
console.log(`${summary.namedPlayers} named players. Wrote ${out} (totals) and ${rowsOut} (one line per reading, stays here).`);
