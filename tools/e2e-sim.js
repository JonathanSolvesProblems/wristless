// End-to-end check of the server path a live reading takes, on the simulated sensor.
//
//   node tools/e2e-sim.js [--truth QH] [--seed 7] [--drop 70-80] [--warn 60-61,90-91] [--unsure 140-230] [--fail 4@card19] [--clock 200:5700] [--port 4799]
//
// Starts server.js with SIMULATE=1, opens the event stream as the page does, starts a
// reading, reports each card as shown (as the page does), waits for the answer, checks the
// answer is on disk before the card is entered, enters the card, and re-scores the saved
// file with tools/score.js. Takes the protocol's real time: about seven minutes.
// Exit code 0 only if every check passes. Nothing here touches tmp/sessions or results/.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asItWent, settledAfter } from '../src/running.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const TRUTH = arg('truth', 'QH');
const SEED = arg('seed', '7');
const WARN = arg('warn', ''); // warnings about the chest: they cost the pulse, never the breathing
const UNSURE = arg('unsure', ''); // seconds in which breathing comes, marked as not sure
const DROP = arg('drop', WARN ? '' : '70-80');
const PORT = Number(arg('port', '4799'));
const CLOCK = arg('clock', '200:5700'); // Windows corrected my clock by 5.7 s in the middle of this very run once: every run does it now
const FAIL = arg('fail', ''); // an SDK error that ends its session, timed to land on the last card
const NAME = `sim-e2e-${PORT}`; // two runs on two ports can go side by side
const DIR = `tmp/${NAME}`;
const base = `http://127.0.0.1:${PORT}`;

const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const t0 = performance.now();
const log = (m) => console.log(`[${((performance.now() - t0) / 1000).toFixed(1).padStart(6)} s] ${m}`);

// this run's one reading is a pilot before the git tag reading-freeze exists, graded after it
const counted = (sum) => (sum.graded.readings ? sum.graded : sum.pilot);

function request(method, p, body) {
  return new Promise((res, rej) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(base + p, { method, headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {} }, (r) => {
      let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => { try { res({ status: r.statusCode, body: JSON.parse(d) }); } catch (e) { rej(e); } });
    });
    req.on('error', rej);
    if (data) req.write(data);
    req.end();
  });
}

fs.rmSync(path.join(ROOT, DIR), { recursive: true, force: true }); // one reading per run, so the summary holds only it
const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, SIMULATE: '1', SIM_TRUTH: TRUTH, SIM_SEED: SEED, SIM_DROP: DROP, SIM_WARN: WARN, SIM_UNSURE: UNSURE, SIM_FAIL: FAIL, SIM_CLOCK: CLOCK, PORT: String(PORT), READINGS_DIR: DIR, NO_OPEN: '1', PRESAGE_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
server.stdout.on('data', (c) => { serverOut += c; });
server.stderr.on('data', (c) => { serverOut += c; });
const done = (code) => { server.kill(); console.log(`\n${checks.filter((c) => c.ok).length} of ${checks.length} checks passed.`); process.exit(code); };

async function waitUp() {
  for (let i = 0; i < 100; i++) {
    try { return await request('GET', '/api/config'); } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error(`server did not start:\n${serverOut}`);
}

try {
  const cfg = await waitUp();
  check('config says simulated, needs no key', cfg.body.simulated === true && cfg.body.hasKey === true, cfg.body.cameras.join(', '));

  const page = await new Promise((res) => http.get(`${base}/watch`, (r) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => res({ status: r.statusCode, body: d })); }));
  check("the watchers' chart is served at /watch", page.status === 200 && page.body.includes('id="chart"'));

  // a watcher's screen, open the whole time: it sees every card and the skin trace, and never reports a card shown
  const watched = { cards: 0, skin: 0, holds: [], erased: null, needed: null, told: null };
  const watcher = http.get(`${base}/api/events?role=watch`, (r) => {
    let buf = '';
    r.on('data', (c) => {
      buf += c;
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, k); buf = buf.slice(k + 2);
        if (!chunk.startsWith('data: ')) continue;
        const ev = JSON.parse(chunk.slice(6));
        if (ev.type === 'card') watched.cards++;
        else if (ev.type === 'live' && ev.skin?.length) watched.skin++;
        else if (ev.type === 'hold') watched.holds.push(ev.lost);
        else if (ev.type === 'erased') watched.erased = ev.id;
        else if (ev.type === 'needed') watched.needed = ev.cards;
        else if (ev.type === 'told') watched.told = ev;
      }
    });
  });
  watcher.on('error', () => {});

  // the event stream, as the page opens it
  const events = [];
  let answer = null, lastCode = null, player = null;
  const gotAnswer = new Promise((resolve, reject) => {
    player = http.get(`${base}/api/events`, (r) => {
      let buf = '';
      r.on('data', (c) => {
        buf += c;
        let k;
        while ((k = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, k); buf = buf.slice(k + 2);
          if (!chunk.startsWith('data: ')) continue;
          const ev = JSON.parse(chunk.slice(6));
          if (ev.type === 'live') continue;
          if (ev.type === 'validation') { if (ev.code === lastCode) continue; lastCode = ev.code; }
          events.push({ ...ev, at: Date.now(), heard: performance.now() });
          if (ev.type === 'card') {
            log(`card ${ev.i + 1} of ${ev.of}: ${ev.card} (pass ${ev.series})`);
            // card 2 is first reported by a page whose clock runs 5 s ahead, which must not move it;
            // every card then gets the right report, and a second copy, which must not replace it
            const shown = () => request('POST', '/api/shown', { i: ev.i, t: Date.now() + 33 }).catch((e) => log(`the report for card ${ev.i + 1} did not get through: ${e.message}`));
            const ahead = ev.i === 1 ? request('POST', '/api/shown', { i: ev.i, t: Date.now() + 5000 }).catch(() => {}) : Promise.resolve();
            ahead.then(shown).then(() => setTimeout(() => request('POST', '/api/shown', { i: ev.i, t: Date.now() + 900 }).catch(() => {}), 200));
          } else if (ev.type === 'answer') { answer = ev; resolve(ev); } else if (ev.type === 'aborted') reject(new Error(`aborted: ${ev.reason}`));
          else if (ev.type !== 'blank') log(`${ev.type}${ev.hint ? `: ${ev.hint}` : ''}${ev.code != null ? ` ${ev.code}` : ''}`);
        }
      });
    }).on('error', reject);
  });

  const start = await request('POST', '/api/start', { consent: true, player: 'simulated' });
  check('reading starts', start.status === 200 && start.body.id?.startsWith('sim-'), start.body.id ?? start.body.error);
  const id = start.body.id;
  const busy = await request('POST', '/api/start', { consent: true });
  check('a second reading is refused while one runs', busy.status === 400, busy.body.error);
  const early = await request('POST', '/api/truth', { id, card: TRUTH });
  check('the card is refused while the reading runs', early.status === 400, early.body.error);

  await Promise.race([gotAnswer, new Promise((_, rej) => setTimeout(() => rej(new Error('no answer within 12 minutes')), 12 * 60000))]);
  log(`answer: ${answer.guess} (margin ${answer.margin?.toFixed?.(3)}), ranking ${answer.ranking.map((r) => r.card).join(' ')}`);

  const file = path.join(ROOT, DIR, `${id}.json`);
  const before = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('answer saved before the card is entered', before.answer?.savedAt && !before.truth, `saved ${new Date(before.answer.savedAt).toISOString()}`);
  check('saved file is marked simulated, card not in it', before.simulated?.seed != null && !JSON.stringify(before.simulated).includes(TRUTH));
  const cards = events.filter((e) => e.type === 'card');
  const passes = [1, 2, 3].map((n) => cards.filter((c) => c.series === n).length);
  check('three passes shown', passes.every((n) => n >= 6), `cards per pass ${passes.join(', ')}`);
  check('every card reported as shown', before.presentations.filter(Boolean).every((p) => Number.isFinite(p.shownAt) && p.shownAt > p.sentAt));
  const spread = before.presentations.filter(Boolean).map((p) => p.shownAt - p.sentAt);
  if (CLOCK) { // the times I kept for the cards, against when they reached this page on a clock nobody corrects
    const kept = before.presentations.filter(Boolean), off = kept.map((p, k) => Math.abs((p.sentAt - kept[0].sentAt) - (cards[k].heard - cards[0].heard)));
    check("a correction of the computer's clock moves no card", kept.length === cards.length && Math.max(...off) < 200, `clock moved ${CLOCK.split(':')[1]} ms after ${CLOCK.split(':')[0]} s, cards by ${Math.round(Math.max(...off))} ms at most`);
  }
  check('wrong and repeated reports do not move a card', Math.max(...spread) < 400, `shown ${Math.min(...spread)} to ${Math.max(...spread)} ms after sending`);
  const logged = (before.log ?? []).map(([, e]) => e.type);
  // the sensor may report the face before the settle screen opens, so validations can come first
  check('the reading keeps its own event log for replay', logged.find((t) => t !== 'validation') === 'settle' && logged.includes('reading') && logged.filter((t) => t === 'card').length === before.presentations.filter(Boolean).length && !logged.includes('live'), `${logged.length} events`);
  const settleAt = events.find((e) => e.type === 'settle')?.at, readingAt = events.find((e) => e.type === 'reading')?.at;
  check('settled no sooner than the protocol allows', settleAt && readingAt - settleAt >= before.timing.settleMs - 250, readingAt && `${((readingAt - settleAt) / 1000).toFixed(1)} s of settle`);
  const all = before.presentations.filter(Boolean), why = (p) => answer.voids.find((v) => v.i === p.i)?.why ?? [];
  const lostOnes = all.filter((p) => !p.buffer && !p.retry && why(p).some((w) => w === 'signal lost' || w === 'face lost'));
  check('every card I lost sight of was shown again', lostOnes.every((p) => all.some((q) => q.retry && q.card === p.card && q.series === p.series)), `${lostOnes.length} lost`);
  if (DROP) {
    const holds = events.filter((e) => e.type === 'hold').length, retries = before.presentations.filter((p) => p?.retry).length;
    const interrupted = before.presentations.filter((p) => p?.interrupted).length;
    check('the signal loss was caught (hold, or card marked and shown again)', holds + interrupted > 0 && (interrupted === 0 || retries > 0), `holds ${holds}, interrupted ${interrupted}, retries ${retries}, voids ${answer.voids.length}`);
  }
  if (FAIL) {
    const last = before.presentations.filter(Boolean).at(-1), code = Number(FAIL.split('@')[0]);
    check('an SDK that dies on the last card costs that card, not the reading', before.errors.some((e) => e.code === code) && !before.aborted && last.interrupted && answer.voids.some((v) => v.i === last.i && v.why.includes('signal lost')), `answered ${((before.answer.savedAt - last.sentAt) / 1000).toFixed(1)} s after the last card`);
  }
  if (WARN) {
    const shown = before.presentations.filter(Boolean), cut = shown.filter((p) => p.interrupted), waited = Math.round(before.pulseWaited / 1000);
    const said = events.filter((e) => e.type === 'hold' || e.type === 'advice').map((e) => e.lost);
    check('the cards waited for the pulse, a minute at most in all', cut.length > 0 && waited > 0 && waited <= 61 && !said.includes('breath') && !said.includes('both'), `${shown.length} cards, ${cut.length} shown again, ${(before.holds ?? []).length} holds, ${waited} s waiting for the pulse, ${((before.answer.savedAt - before.startedAt) / 60000).toFixed(1)} min in all`);
    check('once the minute is up they go on without it, and the reveal says so', before.noPulse === (waited >= 60) && !!before.sheet.noPulse === before.noPulse && said.includes('without') === before.noPulse && !cut.some((p) => before.noPulseAt && p.sentAt > before.noPulseAt && !why(p).includes('face lost')), `${before.sheet.noPulse ? `from ${before.sheet.noPulse}` : 'the minute was not used up'}`);
  }
  if (DROP && events.some((e) => e.type === 'hold')) {
    const told = events.filter((e) => e.type === 'hold' || e.type === 'advice');
    const last = told.at(-1);
    check('the hold says what is missing, then that it is back, before the cards go on', told[0].lost === 'face' && /face not found/.test(told[0].hint) && last.lost === 'back' && !last.hint, told.map((e) => e.lost).join(' > '));
  }
  check('sheet built for the reveal, three passes', before.sheet?.passes?.length === 3, `tell ${JSON.stringify(before.sheet?.tell)?.slice(0, 80)}`);
  check("the watchers' chart got every card and the skin trace", watched.cards === cards.length && watched.skin > 20, `${watched.cards} cards, ${watched.skin} skin lines`);

  for (let i = 0; i < 100 && watched.needed == null; i++) await new Promise((r) => setTimeout(r, 200));
  const needed = settledAfter(asItWent({ samples: before.samples, presentations: all, cards: before.cards }));
  check('the table hears how many cards I needed, the same as from the saved file', watched.needed === needed && needed > 0, `from card ${watched.needed} of ${all.filter((p) => !p.buffer).length} on`);

  // the player leaves without telling, and someone else sits down: their page must not open on this answer
  const refreshed = (await request('GET', '/api/config')).body.pending;
  await request('POST', '/api/next', {});
  check('a refresh goes back to an answer still waiting, "Read someone else" does not', refreshed === id && (await request('GET', '/api/config')).body.pending === null, `${refreshed}, then none`);
  if (UNSURE) {
    const left = before.sheet.passes.filter((p) => p.unsure?.includes('chest')).map((p) => p.series), scored = before.rows.filter((r) => r.valid), none = scored.filter((r) => r.values.chestSuppression == null); // a card I lost sight of has no breathing either
    check('breathing marked as not sure is left out of that pass, and only there', left.length > 0 && none.length > 0 && scored.every((r) => left.includes(r.series) === (r.values.chestSuppression == null)), `left out of pass ${left.join(', ')}, ${none.length} of ${scored.length} cards`);
  }
  const truth = await request('POST', '/api/truth', { id, card: TRUTH });
  check('card entered', truth.status === 200, JSON.stringify(truth.body));
  const again = await request('POST', '/api/truth', { id, card: TRUTH });
  for (let i = 0; i < 20 && !watched.told; i++) await new Promise((r) => setTimeout(r, 100));
  check('the table hears which card it was', watched.told?.card === TRUTH && watched.told.guess === answer.guess && watched.told.id === id);
  check('card cannot be entered twice', again.status === 400, again.body.error);
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('truth written after the answer', after.truth.at > after.answer.savedAt);
  const pub = await request('GET', `/api/readings/${encodeURIComponent(id)}`);
  check('public reading marked simulated, no raw samples', pub.body.simulated === true && pub.body.truth === TRUTH && !('samples' in pub.body) && pub.body.shared === false);
  const share = await request('POST', '/api/share', { id, share: true });
  check('a rehearsal cannot go into the public library', share.status === 400, share.body.error);

  // re-score: the real summary must ignore it, the simulated one must count it
  execFileSync(process.execPath, ['tools/score.js', DIR, `${NAME}-real`], { cwd: ROOT, encoding: 'utf8' });
  const realSum = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', `${NAME}-real.json`), 'utf8'));
  check('a real summary ignores simulated readings', realSum.graded.readings + realSum.pilot.readings === 0);
  for (const f of [`results/${NAME}-real.json`, `tmp/${NAME}-real-rows.json`]) fs.rmSync(path.join(ROOT, f), { force: true });
  const sim = execFileSync(process.execPath, ['tools/score.js', DIR, NAME, '--simulated'], { cwd: ROOT, encoding: 'utf8' });
  const summary = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp', `${NAME}-sim.json`), 'utf8'));
  const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp', `${NAME}-sim-rows.json`), 'utf8')), row = rows[0];
  check('the published summary holds totals, no line about one reading', counted(summary).readings === 1 && !('rows' in summary) && !JSON.stringify(summary).includes(TRUTH));
  check('re-scoring gives the same answer as the live one', rows.length === 1 && row.rescored?.sameAsLive, row && `live ${row.live}, re-scored ${row.rescored?.guess}, truth ${row.truth}`);
  console.log(sim.trim());

  // only this laptop's own page may call the server
  const raw = (headers) => new Promise((res) => {
    const req = http.request(`${base}/api/start`, { method: 'POST', headers }, (r) => { r.resume(); res(r.statusCode); });
    req.on('error', () => res(0)); req.end('{}');
  });
  const plain = await raw({ 'Content-Type': 'text/plain' });
  const foreign = await raw({ 'Content-Type': 'application/json', Origin: 'http://example.com' });
  check('a request from another site cannot start the camera', plain === 403 && foreign === 403, `text/plain ${plain}, other origin ${foreign}`);

  // the player erases the reading: a short record stays, and the miss or hit still counts
  const erase = await request('POST', '/api/erase', { id });
  const tomb = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('erasing keeps a short record: the answer and the card, no signals, no name', erase.status === 200 && tomb.erased && !('samples' in tomb) && !('player' in tomb) && tomb.answer.guess === answer.guess && tomb.truth.card === TRUTH, JSON.stringify(erase.body));
  await new Promise((r) => setTimeout(r, 200));
  check("the table's chart is told to wipe an erased reading", watched.erased === id);
  const gone = await request('GET', `/api/readings/${encodeURIComponent(id)}`);
  check('an erased reading cannot be opened again', gone.status === 400 && /erased/.test(gone.body.error), gone.body.error);
  execFileSync(process.execPath, ['tools/score.js', DIR, NAME, '--simulated'], { cwd: ROOT, encoding: 'utf8' });
  const t = counted(JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp', `${NAME}-sim.json`), 'utf8')));
  check('an erased reading still counts, with the answer said live', t.readings === 1 && t.erased === 1 && t.hits === (answer.guess === TRUTH ? 1 : 0));

  // a watcher's screen is not the player's page: with only the chart open, no card is shown and
  // the camera goes off by itself
  player.destroy();
  await new Promise((r) => setTimeout(r, 300));
  const shownBefore = watched.cards;
  watched.holds = [];
  const second = await request('POST', '/api/start', { consent: true, player: 'simulated' });
  const from = Date.now(), running = async () => (await request('GET', '/api/config')).body.busy;
  while (await running() && Date.now() - from < 60000) await new Promise((r) => setTimeout(r, 500));
  const off = (Date.now() - from) / 1000;
  check('with the page closed, no card is shown and the camera goes off within half a minute', second.status === 200 && off <= 30 && watched.cards === shownBefore, `off after ${off.toFixed(0)} s, cards ${watched.cards - shownBefore}`);
  const left = (await request('GET', '/api/kept')).body.readings;
  check('the stopped reading is on the list of kept ones, the erased one is not', left.some((r) => r.id === second.body.id && r.state === 'stopped') && !left.some((r) => r.id === id), left.map((r) => r.state).join(', '));
  await request('POST', '/api/erase', { id: second.body.id });
  check('a kept reading can be erased from the list', !(await request('GET', '/api/kept')).body.readings.some((r) => r.id === second.body.id));
  watcher.destroy();
  console.log(`\nSimulated player wrote ${TRUTH}; Wristless named ${answer.guess} (rank of the true card ${truth.body.rankOfTruth}). The simulation only checks the pipeline; it says nothing about real people.`);
  done(checks.every((c) => c.ok) ? 0 : 1);
} catch (e) {
  console.error(`ERROR ${e.message}`);
  console.error(serverOut.slice(-3000));
  done(2);
}
