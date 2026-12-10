// Wristless local server: runs one reading at a time on this laptop.
//
// The SDK opens the webcam in this process; the page in your browser only shows the
// cards and the result. Nothing is sent anywhere except the SDK's own key check.
// A reading is saved to readings/ (derived signals only, no video) with Wristless's
// answer written BEFORE the player is asked which card they wrote down.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startSensing, listCameras, sdkVersion } from './src/sense.js';
import { CARDS, BUFFER, TIMING, makeSchedule } from './src/protocol.js';
import { read } from './src/reader.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4747);
const READINGS = path.join(ROOT, process.env.READINGS_DIR ?? 'tmp/sessions');
const KEY = process.env.PRESAGE_API_KEY ?? '';

const clients = new Set();
const send = (obj) => { const line = `data: ${JSON.stringify(obj)}\n\n`; for (const c of clients) c.write(line); };

let session = null; // the reading in progress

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
  if (reason) { s.aborted = reason; save(s); session = null; send({ type: 'aborted', reason }); }
}

function startReading({ cameraIndex = 0, player = '' }) {
  if (session) throw new Error('A reading is already running.');
  if (!KEY) throw new Error('No PRESAGE_API_KEY in .env');
  const cams = listCameras();
  const cam = cams[cameraIndex] ?? cams[0];
  if (!cam) throw new Error('No camera found.');
  const seed = Date.now() >>> 0;
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  const s = {
    id, player: String(player).slice(0, 40), sdk: sdkVersion(), camera: cam.name, seed,
    cards: CARDS.map((c) => c.id), timing: TIMING, startedAt: Date.now(),
    schedule: makeSchedule({ seed }), presentations: [], samples: [], validation: [], errors: [], status: [],
    timers: [], handle: null, phase: 'settle',
  };
  session = s;
  let lastLive = 0, fps = 0;
  const counts = {};
  s.handle = startSensing({
    apiKey: KEY,
    cameraId: cam.id,
    onSamples: (arr) => {
      for (const x of arr) { s.samples.push(x); counts[x.ch] = (counts[x.ch] ?? 0) + 1; }
      const now = Date.now();
      if (now - lastLive > 500) {
        lastLive = now;
        const last = (ch) => { for (let i = s.samples.length - 1; i >= 0; i--) if (s.samples[i].ch === ch) return s.samples[i]; return null; };
        const p = last('pulse'), b = last('brate'), e = last('eda');
        // a short tail of the pulse waveform and chest trace for the settle screen
        const tail = (ch, ms) => s.samples.filter((x) => x.ch === ch && x.t > now - ms).map((x) => [x.t, x.v]);
        send({ type: 'live', fps, pulse: p && { v: p.v, conf: p.conf, stable: p.stable }, breath: b && { v: b.v, conf: b.conf }, eda: !!e, counts, ap: tail('ap', 6000), chest: tail('chest', 12000), t: now - s.startedAt });
      }
    },
    onValidation: (v) => { s.validation.push(v); send({ type: 'validation', code: v.code, hint: v.hint }); },
    onStatus: (st) => s.status.push({ t: Date.now(), st }),
    onError: (e) => { s.errors.push({ t: Date.now(), ...e }); send({ type: 'sdkError', ...e }); },
    onFps: (f) => { fps = f; },
  });

  // settle: wait at least settleMs, then until pulse and breathing have arrived (max +25 s)
  const settleUntil = Date.now() + TIMING.settleMs;
  const ready = () => s.samples.some((x) => x.ch === 'ap') && s.samples.some((x) => x.ch === 'chest');
  const waitReady = () => {
    if (session !== s) return;
    if (Date.now() >= settleUntil && (ready() || Date.now() >= settleUntil + 25000)) runSchedule(s);
    else s.timers.push(setTimeout(waitReady, 500));
  };
  s.timers.push(setTimeout(waitReady, 500));
  send({ type: 'settle', settleMs: TIMING.settleMs });
  return s;
}

function runSchedule(s) {
  s.phase = 'reading';
  const t0 = Date.now() + 1500;
  s.schedule.forEach((p, k) => {
    const at = t0 + k * TIMING.stepMs;
    s.timers.push(setTimeout(() => {
      s.presentations[p.i] = { ...p, sentAt: Date.now() };
      send({ type: 'card', i: p.i, card: p.card, series: p.series, of: s.schedule.length });
    }, at - Date.now()));
    s.timers.push(setTimeout(() => send({ type: 'blank', i: p.i }), at + TIMING.cardMs - Date.now()));
  });
  const end = t0 + s.schedule.length * TIMING.stepMs + 1000;
  s.timers.push(setTimeout(() => finish(s), end - Date.now()));
  send({ type: 'reading', of: s.schedule.length });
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
  s.phase = 'answered';
  save(s); // the answer is on disk before the player is asked for their card
  session = null;
  send({ type: 'answer', id: s.id, guess: answer.guess, ranking: answer.ranking, margin: answer.margin, bySignal: answer.bySignal, lykkenGuess: answer.lykkenGuess, voids: answer.voids, signal: answer.signal });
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
  return { hit: s.answer.guess === card, topTwo: s.answer.ranking.slice(0, 2).some((r) => r.card === card), rankOfTruth: s.answer.ranking.findIndex((r) => r.card === card) + 1 };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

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
    if (url.pathname === '/api/config') return json(res, 200, { cards: CARDS, buffer: BUFFER, timing: TIMING, cameras: listCameras().map((c) => c.name), sdk: sdkVersion(), hasKey: !!KEY, busy: !!session });
    if (req.method === 'POST' && url.pathname === '/api/start') { const b = await body(req); const s = startReading(b); return json(res, 200, { id: s.id }); }
    if (req.method === 'POST' && url.pathname === '/api/shown') {
      const b = await body(req);
      const p = session?.presentations?.[b.i];
      if (p && Number.isFinite(b.t)) p.shownAt = b.t;
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/abort') { await stopSession('stopped by player'); return json(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/truth') { const b = await body(req); return json(res, 200, recordTruth(b.id, b.card)); }
    // static files from ui/
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.normalize(path.join(ROOT, 'ui', p));
    if (!file.startsWith(path.join(ROOT, 'ui'))) return json(res, 403, { error: 'forbidden' });
    if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    json(res, 400, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}/`;
  console.log(`Wristless is running at ${url} (SmartSpectra SDK ${sdkVersion()}${KEY ? '' : ', no API key: add PRESAGE_API_KEY to .env'})`);
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
});

process.on('SIGINT', async () => { await stopSession('server stopped'); process.exit(0); });
