// The public library: readings their players chose to share, and the check that re-scores them.
//
//   node tools/library.js          copy every shared reading from tmp/sessions into library/
//   node tools/library.js --prune  the same, and remove library entries with no reading left here
//   node tools/library.js check    fetch the published library, re-score every reading in it and compare
//                                  (npm run check), then delete that copy; --local checks library/
//   node tools/library.js fetch    copy the published library (branch `library`) into library/
//   node tools/library.js publish  export first, so what was taken back or erased is gone, then push
//                                  library/ as the branch `library` and rebuild the page. A reading that
//                                  scores differently now is left out, so nothing holds up a removal
//
// The published library lives on its own branch, one commit that each publish replaces, never
// in main's history. A reading its player takes back (or erases) is gone from GitHub at the
// next publish, not kept in an old commit. library/ is not in main (see .gitignore).
//
// A reading goes in only if its player said yes after the reveal (the share question), told
// their card first, and it was not a rehearsal. Each one becomes two files:
//   library/<id>.json            what the page shows: the sheet, my answer, the card they wrote
//   library/data/<id>.json.gz    the samples and card times, so anyone can score it again
// Times count from the start of the reading; the date stays (this laptop's own calendar day),
// the time of day does not. Each reading is filed under a random id drawn when it was first
// shared, never under its own id, which is its start time. A first name goes only if the
// player ticked that too. Taking a reading back before the next export removes it here.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { publicView, packSamples, unpackSamples, relativePresentations } from '../src/public.js';
import { read } from '../src/reader.js';
import { asItWent, settledAfter } from '../src/running.js';
import { FEATURE_KEYS } from '../src/features.js';
import { CARDS, BUFFER, TIMING } from '../src/protocol.js';
import { freezeTime as freezeAt } from '../src/freeze.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ownFolder = !process.env.LIBRARY_DIR;
let LIB = path.resolve(ROOT, process.env.LIBRARY_DIR || 'library');
let DATA = path.join(LIB, 'data');
const useFolder = (dir) => { LIB = path.resolve(ROOT, dir); DATA = path.join(LIB, 'data'); };
const SRC = path.resolve(ROOT, process.env.READINGS_DIR || 'tmp/sessions');

// When the scoring was frozen (git tag reading-freeze). Readings before it are the pilot:
// re-scoring them with later code may differ, and that is reported, not failed.
const freezeTime = () => freezeAt(ROOT);

// Anything that looks like a clock time from 2020 on: epoch seconds, milliseconds or
// microseconds as a whole number (not the decimals of a small one), or an ISO time of day in
// either form ("T14:07:31", or "T14-07-31" as reading ids have it). A bare date is fine.
const CLOCK = /(?<![\d.])1[6-9]\d{8}(?:\d{3}){0,2}(?!\d)|T\d{2}[:-]\d{2}[:-]\d{2}/;
function noClockTimes(obj, where) {
  const bad = JSON.stringify(obj).match(CLOCK);
  if (bad) throw new Error(`${where} still holds a clock time (${bad[0]}); refusing to publish it.`);
}

// the calendar day on this laptop, not in UTC: an evening reading in Ontario is still that day
const localDate = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function exportLibrary() {
  if (!fs.existsSync(SRC)) { console.log(`No readings in ${path.relative(ROOT, SRC)} yet.`); return; }
  fs.mkdirSync(DATA, { recursive: true });
  const frozenAt = freezeTime();
  const sessions = fs.readdirSync(SRC).filter((f) => f.endsWith('.json')).flatMap((f) => {
    // a file cut off halfway must not keep an erased reading online
    try { return [JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'))]; }
    catch (e) { console.error(`Could not read ${path.relative(ROOT, path.join(SRC, f))} (${e.message}), so I went on without it. If it was shared, its copy in the library stays until --prune.`); return []; }
  });
  let added = 0, removed = 0;
  const known = new Set();
  const filesOf = (pid) => [path.join(LIB, `${pid}.json`), path.join(DATA, `${pid}.json.gz`)];
  const drop = (pid) => { for (const f of filesOf(pid)) if (fs.existsSync(f)) { fs.rmSync(f); removed += f.endsWith('.json') ? 1 : 0; } };
  for (const s of sessions) {
    const pid = s.libraryId; // drawn when the player first said yes, kept if they take it back
    if (!pid) continue; // never shared
    known.add(pid);
    const ok = s.share && s.truth && s.answer && !s.simulated && Array.isArray(s.samples);
    if (!ok) { drop(pid); continue; } // taken back: make sure it is not in the library
    const files = filesOf(pid);
    const t0 = s.startedAt;
    const view = { ...publicView(s, { library: true }), date: localDate(t0), sdk: s.sdk, frozen: frozenAt ? t0 > frozenAt : false };
    delete view.shared; delete view.simulated;
    const data = {
      id: pid, sdk: s.sdk, cards: s.cards, timing: s.timing, frozen: view.frozen,
      settledAt: Number.isFinite(s.settledAt) ? Math.round(s.settledAt - t0) : null,
      holds: (s.holds ?? []).map((h) => ({ at: Math.round(h.at - t0), ms: h.ms })),
      presentations: relativePresentations(s.presentations ?? [], t0),
      samples: packSamples(s.samples, t0),
      live: { guess: s.answer.guess, ranking: s.answer.ranking, margin: s.answer.margin },
      truth: s.truth.card,
    };
    // for the race on the page: the card I would have said after each one, scored from the very
    // samples published here, so the check below can say the same
    const went = wentOf(data);
    if (went.at(-1) === view.guess) view.went = went;
    noClockTimes(view, `reading ${pid}`); noClockTimes(data, `reading ${pid} data`);
    if (!fs.existsSync(files[0])) added++;
    fs.writeFileSync(files[0], JSON.stringify(view));
    fs.writeFileSync(files[1], zlib.gzipSync(JSON.stringify(data), { level: 9 }));
  }
  // A library entry whose reading is no longer in tmp/sessions cannot be taken back from the
  // reveal any more. Say so, and remove it only when asked.
  const orphans = listLibrary().map((f) => f.slice(0, 10)).filter((pid) => !known.has(pid));
  for (const pid of orphans) {
    if (process.argv.includes('--prune')) drop(pid);
    else console.log(`Kept library/${pid}.json, but no reading in ${path.relative(ROOT, SRC)} has that id, so its player cannot take it back from here. Run with --prune to remove it.`);
  }
  writeIndex();
  console.log(`Library: ${added} added, ${removed} taken out, ${listLibrary().length} in all. npm run publish-library puts them on the page.`);
  const unnamed = listLibrary().filter((pid) => !JSON.parse(fs.readFileSync(path.join(LIB, pid), 'utf8')).player).length;
  if (unnamed) console.log(`${unnamed} of them ${unnamed === 1 ? 'has' : 'have'} no name, so the page says "A sitter". The player can tick their first name on the reveal.`);
}

const shownOf = (data) => data.presentations.map((p) => ({ ...p, shownAt: Number.isFinite(p.shownAt) ? p.shownAt : p.sentAt }));
const wentOf = (data) => asItWent({ samples: unpackSamples(data.samples), presentations: shownOf(data), cards: data.cards }).map((x) => x.guess);

const listLibrary = () => (fs.existsSync(LIB) ? fs.readdirSync(LIB).filter((f) => /^[0-9a-f]{10}\.json$/.test(f)) : []);

function writeIndex(without = []) {
  fs.mkdirSync(LIB, { recursive: true });
  const views = listLibrary().filter((f) => !without.includes(f.slice(0, 10))).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, f), 'utf8')));
  views.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  // the index never says who I got right: that is the game
  const readings = views.map((v, k) => ({ id: v.id, n: k + 1, player: v.player, date: v.date }));
  // how many were left out for scoring differently now is said in public, by the check below
  fs.writeFileSync(path.join(LIB, 'index.json'), JSON.stringify({ cards: CARDS, buffer: BUFFER, timing: TIMING, ...(without.length ? { leftOut: without.length } : {}), readings }, null, 1));
}

// the ids of the graded readings that score differently from what I said live: none, if all is well.
// GitHub keeps a build's log long after a reading is taken back, so there it says no more than totals.
const PUBLIC_LOG = !!process.env.GITHUB_ACTIONS;
function check() {
  const files = listLibrary();
  const rows = [], failed = [];
  for (const f of files) {
    const view = JSON.parse(fs.readFileSync(path.join(LIB, f), 'utf8'));
    const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, f.replace(/\.json$/, '.json.gz')))).toString('utf8'));
    const r = read({ samples: unpackSamples(data.samples), presentations: shownOf(data), cards: data.cards });
    const truth = data.truth, rankOf = view.ranking.findIndex((x) => x.card === truth) + 1;
    const agrees = r.guess === data.live.guess;
    // what the page says about when I'd have had it must come out the same too
    const wentAgrees = !view.went || JSON.stringify(wentOf(data)) === JSON.stringify(view.went);
    if ((!agrees || !wentAgrees) && data.frozen) failed.push(view.id);
    rows.push({
      id: view.id, date: view.date, frozen: data.frozen, truth,
      liveGuess: data.live.guess, hit: data.live.guess === truth, top2: rankOf > 0 && rankOf <= 2, rankOfTruth: rankOf || null,
      rescored: r.guess, agrees, settledAfter: view.went ? settledAfter(view.went.map((guess) => ({ guess }))) : null, wentAgrees,
      bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, r.bySignal[k] === truth])),
    });
    if (!PUBLIC_LOG) console.log(`${agrees && wentAgrees ? 'same' : data.frozen ? 'DIFF' : 'diff'}  ${view.id} ${view.date}  wrote ${truth}, I said ${data.live.guess}${agrees ? '' : `, re-scored now ${r.guess}`}${wentAgrees ? '' : ', and the card-by-card scores differ'}${data.frozen ? '' : '  (pilot, before the freeze)'}`);
  }
  const n = rows.length, count = (fn) => rows.filter(fn).length;
  const index = path.join(LIB, 'index.json'), leftOut = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')).leftOut ?? 0 : 0;
  const graded = rows.filter((r) => r.frozen);
  const summary = {
    checkedAt: new Date().toISOString(),
    readings: n,
    graded: { readings: graded.length, hits: graded.filter((r) => r.hit).length, top2: graded.filter((r) => r.top2).length, chance: { hit: graded.length / 6, top2: graded.length / 3 } },
    all: { hits: count((r) => r.hit), top2: count((r) => r.top2), chance: { hit: n / 6, top2: n / 3 } },
    rescoredAgree: count((r) => r.agrees),
    leftOut, // shared readings kept off the page because today's code scores them differently
    bySignal: Object.fromEntries(FEATURE_KEYS.map((k) => [k, count((r) => r.bySignal[k])])),
    rows,
  };
  // a check of some other folder (the tests, a trial) never touches the project's own results
  const out = path.join(ownFolder ? path.join(ROOT, 'results') : LIB, 'library.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 1));
  if (PUBLIC_LOG) console.log(`${n} readings in the library, ${summary.rescoredAgree} score the same as they did live.`);
  else console.log(`\n${n} readings in the library (${graded.length} after the freeze). I named the card ${summary.all.hits} of ${n} times (chance ${summary.all.chance.hit.toFixed(1)}), top two ${summary.all.top2} (chance ${summary.all.chance.top2.toFixed(1)}). Re-scoring agrees on ${summary.rescoredAgree} of ${n}. Wrote ${path.relative(ROOT, out)}`);
  if (leftOut) console.log(`${leftOut} more ${leftOut === 1 ? 'was' : 'were'} left out when this was published, because today's code scores ${leftOut === 1 ? 'it' : 'them'} differently from what I said live.`);
  if (failed.length) { console.error(`${failed.length} graded reading(s) re-score differently from what I said live: ${failed.join(', ')}`); process.exitCode = 1; }
  return failed;
}

// ---------- the branch the page is built from ----------
// The published readings hold people's signals, and git keeps what it is given. So they pass through
// a git folder of their own, deleted as soon as this is done, and never into this project's .git,
// where erasing a reading could not reach them.
const GIT_DIR = path.join(ROOT, 'tmp/library-git');
const own = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (args, opts = {}) => {
  if (!fs.existsSync(GIT_DIR)) {
    own('init', '-q', '--bare', GIT_DIR);
    const set = (...a) => own(`--git-dir=${GIT_DIR}`, ...a);
    for (const k of ['user.name', 'user.email']) { let v = ''; try { v = own('config', k); } catch { /* not set here: git says so when it needs it */ } if (v) set('config', k, v); }
    set('remote', 'add', 'origin', own('remote', 'get-url', 'origin'));
  }
  return execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_DIR, GIT_WORK_TREE: ROOT }, ...opts });
};

// the published library, copied file by file from origin/library (no checkout, so nothing of
// it is ever staged on main). Returns false when nothing is published yet, and stops when GitHub
// cannot be reached: an empty answer then would look like an empty library.
function fetchLibrary({ quiet = false } = {}) {
  try { git(['fetch', '--depth', '1', 'origin', 'library']); }
  catch (e) {
    if (!/couldn't find remote ref/i.test(String(e.stderr))) throw new Error('I could not reach the published library on GitHub.');
    if (!quiet) console.log('Nothing published yet: no library branch on origin.');
    return false;
  }
  const files = git(['ls-tree', '-r', '--name-only', 'FETCH_HEAD', '--', 'library'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  fs.rmSync(LIB, { recursive: true, force: true });
  for (const f of files) {
    const out = path.resolve(LIB, path.relative('library', f));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, git(['show', `FETCH_HEAD:${f}`], { maxBuffer: 64 * 1024 * 1024 }));
  }
  if (!quiet) console.log(`Fetched ${listLibrary().length} published readings into ${path.relative(ROOT, LIB) || '.'}.`);
  return true;
}

// one commit holding library/ and nothing else, with no parent, forced onto the branch
function publishLibrary(without = []) {
  if (path.relative(ROOT, LIB) !== 'library') throw new Error('Publish only from the project\'s own library/ folder.');
  // an ordinary `git fetch` here would bring that branch, signals and all, into this project's .git
  const fetched = own('config', '--get-all', 'remote.origin.fetch').split('\n');
  if (!fetched.includes('^refs/heads/library')) own('config', '--add', 'remote.origin.fetch', '^refs/heads/library');
  if (fs.existsSync(LIB)) {
    writeIndex(without);
    git(['add', '--force', '--', 'library']);
    if (without.length) git(['update-index', '--force-remove', '--', ...without.flatMap((id) => [`library/${id}.json`, `library/data/${id}.json.gz`])]);
    if (without.length) writeIndex(); // left out of what is published, still here
  }
  const tree = git(['write-tree'], { encoding: 'utf8' }).trim();
  const n = listLibrary().length - without.length;
  const commit = git(['commit-tree', tree, '-m', `Library: ${n} shared reading${n === 1 ? '' : 's'}`], { encoding: 'utf8' }).trim();
  git(['push', '--force', 'origin', `${commit}:refs/heads/library`], { stdio: 'inherit' });
  console.log(`Published ${n} reading${n === 1 ? '' : 's'} as branch library (${commit.slice(0, 7)}), replacing the last one.`);
  try {
    execFileSync('gh', ['workflow', 'run', 'pages.yml', '--ref', 'main'], { cwd: ROOT, stdio: 'inherit' });
    console.log('Started the page rebuild: https://jonathansolvesproblems.github.io/wristless/ updates in about a minute.');
  } catch { console.log('Could not start the page rebuild with gh. Run the "Library page" workflow on GitHub by hand.'); }
}

// A check's copy of the published readings holds people's signals, so it never outlives the check,
// and one left by a check that was cut short goes as soon as this runs again.
const CHECK = 'tmp/library-check';
const wipe = () => { for (const d of [path.join(ROOT, CHECK), GIT_DIR]) fs.rmSync(d, { recursive: true, force: true }); };
function checkPublished() {
  useFolder(CHECK); // beside library/ and never into it: library/ may hold readings waiting to go up
  try { if (fetchLibrary()) check(); } finally { wipe(); }
}
function publish() {
  exportLibrary();
  const differ = check();
  publishLibrary(differ);
  if (differ.length) console.error(`I left ${differ.join(', ')} out of what is published. Everything taken back or erased came down all the same.`);
}

const cmd = process.argv[2];
try {
  if (ownFolder) wipe();
  // start from what is published, so an entry made on another laptop is never dropped unseen
  if (ownFolder && !['fetch', 'check'].includes(cmd) && !fs.existsSync(LIB)) fetchLibrary({ quiet: true });
  if (cmd === 'fetch') fetchLibrary();
  else if (cmd === 'publish') publish();
  else if (cmd !== 'check') exportLibrary();
  else if (ownFolder && !process.argv.includes('--local')) checkPublished();
  else check();
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { if (ownFolder) wipe(); }
