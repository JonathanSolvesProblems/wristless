// Wristless local server: runs one reading at a time on this laptop.
//
// The SDK opens the webcam in this process; the page in your browser only shows the
// cards and the result. Nothing is sent anywhere except the SDK's own key check.
// A reading is saved to readings/ (derived signals only, no video) with Wristless's
// answer written BEFORE the player is asked which card they wrote down.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startSensing, listCameras, sdkVersion } from './src/sense.js';
import { CARDS, BUFFER, TIMING, makeSchedule } from './src/protocol.js';
import { read } from './src/reader.js';
import { buildSheet } from './src/sheet.js';
import { startSimulated, parseDrops } from './src/simulate.js';
import { publicView, newLibraryId } from './src/public.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4747);
// SIMULATE=1 (or --simulate, `npm run rehearse`) runs every step of a reading on a
// simulated sensor (src/simulate.js): no camera, no key, readings saved apart in
// tmp/sim-sessions and marked `simulated`.
// SIM_TRUTH picks the card the simulated player "wrote" (random if unset), SIM_SEED the
// stream, SIM_DROP signal losses in seconds after start ("120-140,300-310").
const SIMULATE = process.env.SIMULATE === '1' || process.argv.includes('--simulate');
const READINGS = path.join(ROOT, process.env.READINGS_DIR ?? (SIMULATE ? 'tmp/sim-sessions' : 'tmp/sessions'));
const KEY = process.env.PRESAGE_API_KEY ?? '';
const UI = path.join(ROOT, process.env.UI_DIR ?? 'ui');
// Design renders only (tools/shots): lets a script push events down the same SSE path.
const DESIGN = process.env.DESIGN === '1';
const SIM = SIMULATE ? { seed: Number(process.env.SIM_SEED ?? Date.now() >>> 0), drops: parseDrops(process.env.SIM_DROP), truth: process.env.SIM_TRUTH || null } : null;
if (SIM?.truth && !CARDS.some((c) => c.id === SIM.truth)) throw new Error(`SIM_TRUTH must be one of ${CARDS.map((c) => c.id).join(', ')}`);
const cameras = () => (SIMULATE ? [{ id: -1, name: 'Simulated sensor' }] : listCameras());

// BROLL=1 (`npm run start:broll`) films the screen during each reading into broll/<id>.mp4,
// from the start through the reveal, for the demo video. That includes the camera picture on
// the settle screen, so the page tells the player before they agree (config.filming). The file
// stays on this laptop (broll/ is not in git). Windows only (gdigrab); it uses the NVIDIA
// encoder so the reading keeps its frame rate, or BROLL_CODEC=libx264 on other graphics cards.
const BROLL = process.env.BROLL === '1' || process.argv.includes('--broll');
const BROLL_DIR = path.join(ROOT, 'broll');
const brolls = new Map(); // reading id -> the film of it, until its stop is due
const films = new Set(); // every ffmpeg still writing a file, stopped or not
function startBroll(id) {
  fs.mkdirSync(BROLL_DIR, { recursive: true });
  const file = path.join(BROLL_DIR, `${id}.mp4`);
  const codec = process.env.BROLL_CODEC ?? 'h264_nvenc';
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '30', '-i', 'desktop',
    '-c:v', codec, ...(codec === 'h264_nvenc' ? ['-preset', 'p5', '-cq', '21'] : ['-preset', 'veryfast', '-crf', '20']), '-pix_fmt', 'yuv420p', '-t', '900', '-y', file], // never more than 15 minutes, even if this server dies
  { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '', stopping = false;
  films.add(p);
  p.stdin.on('error', () => {}); // ffmpeg may close its end first
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', (e) => { films.delete(p); console.log(`B-roll: could not start ffmpeg (${e.message}).`); });
  p.on('exit', (code, signal) => {
    films.delete(p);
    console.log(code === 0 ? `B-roll saved: ${path.relative(ROOT, file)}` : `B-roll: ffmpeg stopped (${signal ?? `code ${code}`}), ${path.relative(ROOT, file)} may not play. ${err.slice(-300)}`);
  });
  console.log(`B-roll: filming the screen to ${path.relative(ROOT, file)}`);
  return {
    stop() {
      if (stopping || p.exitCode != null) return;
      stopping = true;
      p.stdin.end('q'); // ffmpeg finishes the file and exits
      setTimeout(() => { if (p.exitCode == null) p.kill(); }, 8000).unref();
    },
  };
}
// a later call moves the stop: the reveal sets one a minute out, telling the card brings it closer
function stopBroll(id, afterMs = 0) {
  const b = brolls.get(id);
  if (!b) return;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { brolls.delete(id); b.stop(); }, afterMs);
}

const clients = new Set();
// Every event the page acts on is also written into the reading with its time, so a saved
// reading can be replayed screen by screen later. Camera frames are never kept, and
// the 'live' lines are rebuilt from the saved samples instead of stored twice.
const LOGGED = new Set(['settle', 'validation', 'reading', 'card', 'blank', 'hold', 'resume', 'progress']);
const send = (obj) => {
  const line = `data: ${JSON.stringify(obj)}\n\n`;
  for (const c of clients) c.write(line);
  if (session && LOGGED.has(obj.type)) session.log.push([Date.now(), obj]);
};

let session = null; // the reading in progress
let simRuns = 0; // simulated readings started since the server started

function sessionFile(id) { return path.join(READINGS, `${id}.json`); }
function save(s) {
  fs.mkdirSync(READINGS, { recursive: true });
  const { handle, timers, ...rest } = s; // eslint-disable-line no-unused-vars
  fs.writeFileSync(sessionFile(s.id), JSON.stringify(rest));
}

async function stopSession(reason) {
  const s = session;
  if (!s) return;
  for (const t of s.timers) clearTimeout(t);
  s.timers = [];
  if (s.handle) { const h = s.handle; s.handle = null; await h.stop().catch(() => {}); }
  if (reason) { s.aborted = reason; save(s); session = null; stopBroll(s.id); send({ type: 'aborted', reason }); }
}

function startReading({ cameraIndex = 0, player = '' }) {
  if (session) throw new Error('A reading is already running.');
  if (!KEY && !SIMULATE) throw new Error('No PRESAGE_API_KEY in .env');
  const cams = cameras();
  const cam = cams[cameraIndex] ?? cams[0];
  if (!cam) throw new Error('No camera found.');
  const seed = SIMULATE ? (SIM.seed + simRuns++) >>> 0 : Date.now() >>> 0;
  const id = (SIMULATE ? 'sim-' : '') + new Date().toISOString().replace(/[:.]/g, '-');
  const s = {
    id, player: String(player).slice(0, 40), sdk: sdkVersion(), camera: cam.name, seed,
    cards: CARDS.map((c) => c.id), timing: TIMING, startedAt: Date.now(),
    schedule: makeSchedule({ seed }), presentations: [], samples: [], validation: [], errors: [], status: [],
    log: [], fps: [], timers: [], handle: null, phase: 'settle',
  };
  // the simulated player's card stays out of the file until it is entered like a real one
  let simTruth = null;
  if (SIMULATE) {
    s.simulated = { seed, drops: SIM.drops };
    simTruth = SIM.truth ?? CARDS[Math.floor(Math.random() * CARDS.length)].id;
    console.log(`Simulated reading ${id}: the simulated player wrote down ${simTruth}.`);
  }
  session = s;
  let lastLive = 0, fps = 0;
  const counts = {};
  s.arrival = {}; // when each channel last delivered a sample (wall clock)
  s.lastFaceTrouble = 0; s.lastHint = '';
  const sensor = SIMULATE
    ? (h) => startSimulated({ truth: simTruth, seed, drops: SIM.drops, ...h })
    : (h) => startSensing({ apiKey: KEY, cameraId: cam.id, ...h });
  s.handle = sensor({
    onFrame: (f) => send({ type: 'frame', w: f.w, h: f.h, rgb: f.rgb.toString('base64') }),
    onSamples: (arr) => {
      const now = Date.now();
      for (const x of arr) { s.samples.push(x); counts[x.ch] = (counts[x.ch] ?? 0) + 1; s.arrival[x.ch] = now; }
      if (now - lastLive > 500) {
        lastLive = now;
        const last = (ch) => { for (let i = s.samples.length - 1; i >= 0; i--) if (s.samples[i].ch === ch) return s.samples[i]; return null; };
        const p = last('pulse'), b = last('brate'), e = last('eda');
        // a short tail of the pulse waveform and chest trace for the settle screen
        const tail = (ch, ms) => s.samples.filter((x) => x.ch === ch && x.t > now - ms).map((x) => [x.t, x.v]);
        send({ type: 'live', fps, pulse: p && { v: p.v, conf: p.conf, stable: p.stable }, breath: b && { v: b.v, conf: b.conf }, eda: !!e, counts, ap: tail('ap', 6000), chest: tail('chest', 12000), t: now - s.startedAt });
      }
    },
    onValidation: (v) => {
      s.validation.push(v);
      if (v.code !== 0) { s.lastHint = v.hint ?? ''; if (FACE_TROUBLE.has(v.code)) s.lastFaceTrouble = Date.now(); }
      send({ type: 'validation', code: v.code, hint: v.hint });
    },
    onStatus: (st) => s.status.push({ t: Date.now(), st }),
    onError: (e) => { s.errors.push({ t: Date.now(), ...e }); send({ type: 'sdkError', ...e }); },
    onFps: (f) => { fps = f; if (s.fps.length < 2000) s.fps.push([Date.now(), f]); },
  });
  if (BROLL) {
    for (const old of [...brolls.keys()]) stopBroll(old); // the last reveal's film ends before this player sits down
    brolls.set(id, startBroll(id));
  }

  // Settle: at least settleMs, then until the signals have flowed cleanly for SETTLE_CLEAN_MS.
  const settleUntil = Date.now() + TIMING.settleMs;
  let cleanSince = null;
  const waitReady = () => {
    if (session !== s) return;
    const now = Date.now();
    if (healthy(s, now)) cleanSince ??= now; else cleanSince = null;
    if (now >= settleUntil && cleanSince && now - cleanSince >= SETTLE_CLEAN_MS) {
      s.settledAt = now;
      s.handle?.preview(false);
      runSchedule(s);
    } else s.timers.push(setTimeout(waitReady, 500));
  };
  s.timers.push(setTimeout(waitReady, 500));
  send({ type: 'settle', settleMs: TIMING.settleMs });
  return s;
}

// The reading depends on the pulse waveform and the chest trace. The SDK stops both
// when it loses the chest or the face (validation 7, 1, 17), and they take a while to
// come back, so a card shown then would be wasted.
const FACE_TROUBLE = new Set([1, 2, 7, 17]);
const SETTLE_CLEAN_MS = 8000;
const SHOWN_LATE_MS = 1500; // a page that reports a card later than this was not showing it
function healthy(s, now = Date.now()) {
  return now - (s.arrival.ap ?? 0) < 3000
    && now - (s.arrival.chest ?? 0) < 3000
    && now - s.lastFaceTrouble > 1500;
}

// The run: cards in schedule order, one every stepMs. Before each card the reader checks
// the signals. If they are down it holds (and shows the framing preview) until they have
// been back for 3 s. A card whose window was interrupted by a drop is marked and shown
// once more at the end of its pass.
function runSchedule(s) {
  s.phase = 'reading';
  s.queue = s.schedule.map((p) => ({ ...p }));
  s.k = 0;
  s.holds = [];
  send({ type: 'reading', of: s.queue.length });
  const watch = setInterval(() => {
    if (session !== s) return clearInterval(watch);
    const cur = s.presentations[s.k - 1];
    if (cur && !cur.interrupted && Date.now() - cur.sentAt < TIMING.stepMs - 1000 && !healthy(s)) markInterrupted(s, cur);
  }, 500);
  s.timers.push(watch);
  s.timers.push(setTimeout(() => step(s), 1500));
}

function markInterrupted(s, p) {
  p.interrupted = true;
  if (p.buffer || p.retry) return;
  // show this card once more at the end of its pass
  let at = s.queue.length;
  for (let j = s.queue.length - 1; j >= s.k; j--) if (s.queue[j].series === p.series) { at = j + 1; break; }
  if (at <= s.k) at = s.k;
  s.queue.splice(at, 0, { card: p.card, series: p.series, buffer: false, retry: true });
  send({ type: 'progress', of: s.queue.length });
}

function step(s) {
  if (session !== s) return;
  if (s.k >= s.queue.length) { finish(s); return; }
  if (!healthy(s)) { hold(s); return; }
  const p = s.queue[s.k];
  const i = s.k;
  s.presentations[i] = { ...p, i, sentAt: Date.now() };
  s.handle?.onset?.(p.card, s.presentations[i].sentAt); // the simulated sensor reacts; the real one has no onset
  send({ type: 'card', i, card: p.card, series: p.series, of: s.queue.length });
  s.timers.push(setTimeout(() => send({ type: 'blank', i }), TIMING.cardMs));
  s.k++;
  s.timers.push(setTimeout(() => step(s), TIMING.stepMs));
}

function hold(s) {
  const started = Date.now();
  let backSince = null;
  s.handle?.preview(true);
  send({ type: 'hold', hint: s.lastHint || 'Sit back so I can see your face and the top of your chest.' });
  const check = () => {
    if (session !== s) return;
    const now = Date.now();
    if (healthy(s, now)) backSince ??= now; else backSince = null;
    if (backSince && now - backSince >= 3000) {
      s.holds.push({ at: started, ms: now - started });
      s.handle?.preview(false);
      send({ type: 'resume' });
      s.timers.push(setTimeout(() => step(s), 1500));
    } else if (now - started > 90000) stopSession('I lost your signals for more than a minute and a half.');
    else s.timers.push(setTimeout(check, 500));
  };
  s.timers.push(setTimeout(check, 500));
}

async function finish(s) {
  if (session !== s) return;
  s.phase = 'reading-done';
  await stopSession();
  // fall back to the server's send time if the page never confirmed a card on screen
  for (const p of s.presentations) if (p && !Number.isFinite(p.shownAt)) p.shownAt = p.sentAt;
  const r = read({ samples: s.samples, presentations: s.presentations.filter(Boolean), cards: s.cards });
  const { rows, ...answer } = r;
  s.answer = { ...answer, savedAt: Date.now() };
  s.rows = rows.map((x) => ({ i: x.i, series: x.series, card: x.card, values: x.values, valid: x.valid, why: x.why }));
  s.sheet = buildSheet({ samples: s.samples, presentations: s.presentations.filter(Boolean), rows, guess: answer.guess });
  s.phase = 'answered';
  save(s); // the answer is on disk before the player is asked for their card
  session = null;
  stopBroll(s.id, 60000); // keep filming through the reveal, or until the card is told
  send({ type: 'answer', id: s.id, guess: answer.guess, ranking: answer.ranking, margin: answer.margin, bySignal: answer.bySignal, lykkenGuess: answer.lykkenGuess, voids: answer.voids, signal: answer.signal, sheet: s.sheet });
}

function recordTruth(id, card) {
  const f = sessionFile(id);
  if (!fs.existsSync(f)) throw new Error('No such reading.');
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!s.answer) throw new Error('This reading has no answer yet.');
  if (s.truth) throw new Error('The card for this reading was already recorded.');
  if (!CARDS.some((c) => c.id === card)) throw new Error('Unknown card.');
  s.truth = { card, at: Date.now() };
  fs.writeFileSync(f, JSON.stringify(s));
  stopBroll(id, 10000); // the verdict lands, then the filming stops
  return { hit: s.answer.guess === card, topTwo: s.answer.ranking.slice(0, 2).some((r) => r.card === card), rankOfTruth: s.answer.ranking.findIndex((r) => r.card === card) + 1 };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };

// The public library takes a reading only when its player says so, after they have seen
// the answer and told their card (so a stranger can check me against it). The first name
// goes with it only if they tick that too. Until the library is next built, they can
// change their mind.
function setShare(id, { share, withName }) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Bad reading id.');
  const f = sessionFile(id);
  if (!fs.existsSync(f)) throw new Error('No such reading.');
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (s.simulated) throw new Error('A rehearsal stays out of the library: its signals are made up.');
  if (!s.truth) throw new Error('Tell me your card first, so whoever reads this can check me.');
  if (share === true) s.libraryId ??= newLibraryId(); // kept if they take it back, so the export can remove it
  s.share = share === true ? { at: Date.now(), withName: withName === true && !!s.player } : null;
  fs.writeFileSync(f, JSON.stringify(s));
  return { shared: !!s.share, withName: !!s.share?.withName };
}

// A saved reading as the reveal shows it: no raw samples, no video, nothing but the
// answer, the sheet and (once told) the card the player wrote.
function publicReading(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Bad reading id.');
  const f = sessionFile(id);
  if (!fs.existsSync(f)) throw new Error('No such reading.');
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!s.answer) throw new Error('This reading has no answer yet.');
  return publicView(s);
}

function body(req) {
  return new Promise((res, rej) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e5) rej(new Error('too big')); }); req.on('end', () => { try { res(d ? JSON.parse(d) : {}); } catch (e) { rej(e); } }); });
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(': hello\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/api/config') return json(res, 200, { cards: CARDS, buffer: BUFFER, timing: TIMING, cameras: cameras().map((c) => c.name), sdk: sdkVersion(), hasKey: !!KEY || SIMULATE, simulated: SIMULATE, filming: BROLL, busy: !!session });
    if (req.method === 'POST' && url.pathname === '/api/start') { const b = await body(req); const s = startReading(b); return json(res, 200, { id: s.id }); }
    if (req.method === 'POST' && url.pathname === '/api/shown') {
      const b = await body(req);
      const p = session?.presentations?.[b.i];
      // First report wins, and only if it is plausible: a second open tab, or a tab that
      // was in the background, reports late and would move the card's onset. The page stamps
      // it with Date.now(), the same clock as mine. A refused report keeps the send time.
      if (p && !Number.isFinite(p.shownAt) && Number.isFinite(b.t)) {
        const after = b.t - p.sentAt;
        if (after >= -50 && after <= SHOWN_LATE_MS) p.shownAt = b.t;
        else if (!p.shownRefused) { p.shownRefused = Math.round(after); console.log(`Card ${b.i + 1}: the page said it showed ${Math.round(after)} ms after I sent it, so I kept the send time.`); }
      }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/abort') { await stopSession('stopped by player'); return json(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/truth') { const b = await body(req); return json(res, 200, recordTruth(b.id, b.card)); }
    if (req.method === 'POST' && url.pathname === '/api/share') { const b = await body(req); return json(res, 200, setShare(String(b.id ?? ''), b)); }
    if (req.method === 'GET' && url.pathname.startsWith('/api/readings/')) return json(res, 200, publicReading(decodeURIComponent(url.pathname.slice('/api/readings/'.length))));
    if (DESIGN && req.method === 'POST' && url.pathname === '/api/design/emit') { send(await body(req)); return json(res, 200, { ok: true }); }
    // static files from ui/
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.normalize(path.join(UI, p));
    if (!file.startsWith(UI)) return json(res, 403, { error: 'forbidden' });
    if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    json(res, 400, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}/`;
  console.log(SIMULATE
    ? `Wristless is running at ${url} on a SIMULATED sensor (no camera, no key). Readings go to ${path.relative(ROOT, READINGS)}.`
    : `Wristless is running at ${url} (SmartSpectra SDK ${sdkVersion()}${KEY ? '' : ', no API key: add PRESAGE_API_KEY to .env'})${BROLL ? '. Filming the screen into broll/ during each reading.' : ''}`);
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
});

let closing = false;
process.on('SIGINT', async () => {
  if (closing) process.exit(0); // a second Ctrl+C: stop now
  closing = true;
  await stopSession('server stopped');
  for (const b of brolls.values()) { clearTimeout(b.timer); b.stop(); }
  brolls.clear();
  // let every ffmpeg close its file, including one whose stop was already under way
  const until = Date.now() + 9000;
  while (films.size && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
  process.exit(0);
});
