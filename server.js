// Wristless local server: runs one reading at a time on this laptop.
//
// The SDK opens the webcam in this process; the page in your browser only shows the
// cards and the result. This program sends nothing anywhere. The SDK does, to Presage: the README's
// "Privacy" says what.
// A reading is saved to tmp/sessions (derived signals only, no video) with Wristless's
// answer written BEFORE the player is asked which card they wrote down.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARDS, BUFFER, TIMING, makeSchedule, showAgain } from './src/protocol.js';
import { read } from './src/reader.js';
import { faceSeen, hzNow } from './src/features.js';
import { asItWent, settledAfter } from './src/running.js';
import { buildSheet } from './src/sheet.js';
import { startSimulated, parseDrops, parseFail, parseClock } from './src/simulate.js';
import { publicView, newLibraryId } from './src/public.js';
import { eraseReading } from './src/erase.js';
import { cloudOf } from './src/cloud.js';
import { SHOWN_LATE_MS, clock, setClock, shownTime, clocksApart } from './src/clock.js';
import { SDK_DEAD, PULSE_WAIT_MS, note, standing, healthy, ready, lostHeart, onlyPulse, holdWords, settleHint, breathSure, endsReading, sdkStopped, cannotStart } from './src/status.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4747);
// SIMULATE=1 (or --simulate, `npm run rehearse`) runs every step of a reading on a
// simulated sensor (src/simulate.js): no camera, no key, readings saved apart in
// tmp/sim-sessions and marked `simulated`.
// SIM_TRUTH picks the card the simulated player "wrote" (random if unset), SIM_SEED the
// stream, SIM_DROP signal losses in seconds after start ("120-140,300-310"), SIM_WARN warnings
// about the chest, which cost only the pulse (same form), SIM_UNSURE breathing it marks as not sure
// (same form), SIM_FAIL an SDK error code and when it comes ("4@20": out of credits after 20 s; "4@card19": on the 19th card),
// SIM_CLOCK a correction of this computer's clock ("200:5700": 200 s in, 5.7 s forward), SIM_APART
// a jump of the sensor's own times (same form).
const SIMULATE = process.env.SIMULATE === '1' || process.argv.includes('--simulate');
// A rehearsal never touches the SDK, so it runs even where Windows blocks the SDK's library.
const sdk = SIMULATE ? null : await import('./src/sense.js').catch((e) => {
  console.error(`I couldn't load the SmartSpectra SDK: ${e.message}
On Windows 11 this is usually Smart App Control; the README says what to do ("If it says could not load packaged runtime").
Without the SDK you can still play the whole game on a made-up player: npm run rehearse`);
  process.exit(1);
});
const sdkVersion = () => sdk?.sdkVersion() ?? 'none (rehearsal)';
const RUN = `${process.pid}-${Date.now()}`;
const LIBRARY = path.resolve(ROOT, process.env.LIBRARY_DIR || 'library'); // what waits here to be published, if anything
const READINGS = path.resolve(ROOT, process.env.READINGS_DIR || (SIMULATE ? 'tmp/sim-sessions' : 'tmp/sessions'));
const CLOUD = SIMULATE ? null : cloudOf(READINGS); // a rehearsal's numbers are made up, so there is nothing to warn about
const KEY = process.env.PRESAGE_API_KEY ?? '';
const UI = path.resolve(ROOT, process.env.UI_DIR ?? 'ui');
// Design renders only (tools/shots): lets a script push events down the same SSE path.
const DESIGN = process.env.DESIGN === '1';
const SIM = SIMULATE ? { seed: Number(process.env.SIM_SEED ?? Date.now() >>> 0), drops: parseDrops(process.env.SIM_DROP), warns: parseDrops(process.env.SIM_WARN, 'SIM_WARN'), unsure: parseDrops(process.env.SIM_UNSURE, 'SIM_UNSURE'), fail: parseFail(process.env.SIM_FAIL), clock: parseClock(process.env.SIM_CLOCK), apart: parseClock(process.env.SIM_APART, 'SIM_APART'), truth: process.env.SIM_TRUTH || null } : null;
if (SIM?.truth && !CARDS.some((c) => c.id === SIM.truth)) throw new Error(`SIM_TRUTH must be one of ${CARDS.map((c) => c.id).join(', ')}`);
const cameras = () => (SIMULATE ? [{ id: -1, name: 'Simulated sensor' }] : sdk.listCameras());

// BROLL=1 (`npm run start:broll`) films the screen during each reading into broll/<id>.mp4,
// from the start through the reveal, for the demo video. That includes the camera picture on
// the settle screen, so the page tells the player before they agree (config.filming). The file
// stays on this laptop (broll/ is not in git). Windows only (gdigrab); it uses the NVIDIA
// encoder so the reading keeps its frame rate, or BROLL_CODEC=libx264 on other graphics cards.
const BROLL = process.env.BROLL === '1' || process.argv.includes('--broll');
const BROLL_DIR = path.join(ROOT, 'broll');
const brolls = new Map(); // reading id -> the film of it, until its stop is due
const filmOf = new Map(); // reading id -> its film, until ffmpeg has let go of the file
const films = new Set(); // every ffmpeg still writing a file, stopped or not
function startBroll(id) {
  fs.mkdirSync(BROLL_DIR, { recursive: true });
  const file = path.join(BROLL_DIR, `${id}.mp4`);
  const codec = process.env.BROLL_CODEC ?? 'h264_nvenc';
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '30', '-i', 'desktop',
    '-c:v', codec, ...(codec === 'h264_nvenc' ? ['-preset', 'p5', '-cq', '21'] : ['-preset', 'veryfast', '-crf', '20']), '-pix_fmt', 'yuv420p', '-t', '900', '-y', file], // never more than 15 minutes, even if this server dies
  { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '', stopping = false, discard = false;
  films.add(p);
  p.stdin.on('error', () => {}); // ffmpeg may close its end first
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', (e) => { films.delete(p); filmOf.delete(id); console.log(`B-roll: could not start ffmpeg (${e.message}).`); });
  p.on('exit', (code, signal) => {
    films.delete(p);
    filmOf.delete(id);
    if (discard) {
      // another program can still hold the film open: say where it is, never stop the server over it
      try { fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 200 }); console.log(`B-roll: erased ${path.relative(ROOT, file)}, as its player asked`); }
      catch (e) { console.error(`B-roll: COULD NOT erase ${path.relative(ROOT, file)} (${e.code}). Close the program that has it open and delete the file.`); }
      return;
    }
    console.log(code === 0 ? `B-roll saved: ${path.relative(ROOT, file)}` : `B-roll: ffmpeg stopped (${signal ?? `code ${code}`}), ${path.relative(ROOT, file)} may not play. ${err.slice(-300)}`);
  });
  console.log(`B-roll: filming the screen to ${path.relative(ROOT, file)}`);
  const film = {
    stop() {
      if (stopping || p.exitCode != null) return;
      stopping = true;
      p.stdin.end('q'); // ffmpeg finishes the file and exits
      setTimeout(() => { if (p.exitCode == null) p.kill(); }, 8000).unref();
    },
    discard() { discard = true; film.stop(); }, // the file goes as soon as ffmpeg lets go of it
  };
  filmOf.set(id, film);
  return film;
}
// the player erased their reading: the film of it goes too, now or once ffmpeg has closed it
function eraseBroll(id) {
  const b = brolls.get(id);
  if (b) { clearTimeout(b.timer); brolls.delete(id); }
  const film = filmOf.get(id);
  if (film) film.discard();
  else {
    try { fs.rmSync(path.join(BROLL_DIR, `${id}.mp4`), { force: true }); }
    catch { throw new Error('Nothing is erased yet: the film of this reading is open in another program. Close it and erase again.'); }
  }
}
// a later call moves the stop: the reveal sets one a minute out, telling the card brings it closer
function stopBroll(id, afterMs = 0) {
  const b = brolls.get(id);
  if (!b) return;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { brolls.delete(id); b.stop(); }, afterMs);
}

const clients = new Set();
// the player's own page; a watcher's screen (/watch) gets every event but never counts as one
const players = new Set();
// Every event the page acts on is also written into the reading with its time, so a saved
// reading can be replayed screen by screen later. Camera frames are never kept, and
// the 'live' lines are rebuilt from the saved samples instead of stored twice.
const LOGGED = new Set(['settle', 'validation', 'reading', 'card', 'blank', 'hold', 'advice', 'resume', 'progress', 'cue']);
const send = (obj) => {
  const line = `data: ${JSON.stringify(obj)}\n\n`;
  // the camera picture is the player's framing guide: it goes to their page only
  for (const c of obj.type === 'frame' ? players : clients) c.write(line);
  if (session && LOGGED.has(obj.type)) session.log.push([clock(), obj]);
};

let session = null; // the reading in progress
let simRuns = 0; // simulated readings started since the server started

function sessionFile(id) { return path.join(READINGS, `${id}.json`); }
// written beside the file, then put in its place, so a reading is never left cut off halfway
function writeWhole(f, obj) {
  const part = `${f}.part`;
  fs.writeFileSync(part, JSON.stringify(obj));
  fs.renameSync(part, f);
}
function save(s) {
  fs.mkdirSync(READINGS, { recursive: true });
  const { handle, timers, nextStep, closed, stopped, ...rest } = s; // eslint-disable-line no-unused-vars
  writeWhole(sessionFile(s.id), rest);
}

// Turns the camera off. With a reason it also ends the reading there. The SDK can take seconds
// to stop, and in that time the player, a closed page and the SDK itself may all ask again: the
// first reason stands, everyone waits for the same stop, and the next reading waits for it too.
function stopSession(reason) {
  const s = session;
  if (!s) return Promise.resolve();
  for (const t of s.timers) clearTimeout(t);
  s.timers = [];
  if (reason && !s.aborted) { s.aborted = reason; save(s); } // on disk before the camera is off
  s.closed ??= Promise.resolve(s.handle?.stop()).catch(() => {});
  if (!s.aborted) return s.closed;
  return s.stopped ??= s.closed.then(() => {
    save(s);
    session = null;
    stopBroll(s.id);
    const end = { type: 'aborted', reason: s.aborted, id: s.id };
    unheard = players.size ? null : { ...end, late: true };
    send(end);
  });
}
let unheard = null; // how the last reading stopped, if no page was open to hear it

// The signals are gone for good: the SDK's session is over, or a hold never ended. Once every
// card has been shown in all three passes (only repeats are left, or nothing), what I have is a
// whole reading, so I answer it. Before that there is nothing fair to answer.
function sensorLost(s, why) {
  if (session !== s || s.aborted || s.phase === 'reading-done') return;
  if (s.phase !== 'reading' || !s.queue.slice(s.k).every((q) => q.retry)) { stopSession(why); return; }
  const last = s.presentations[s.k - 1];
  if (clock() - last.sentAt < TIMING.stepMs - 1000) last.interrupted = true; // its window was cut short
  finish(s);
}

function startReading({ consent = false, cameraIndex = 0, player = '', simCard = null }) {
  if (session) throw new Error('A reading is already running.');
  // the page won't ask without the ticked box, and neither will I turn a camera on without it
  if (consent !== true) throw new Error('Tick the box first, so I know you agree to be read.');
  if (!KEY && !SIMULATE) throw new Error('No PRESAGE_API_KEY in .env');
  const cams = cameras();
  const cam = cams[cameraIndex] ?? cams[0];
  if (!cam) throw new Error('No camera found.');
  setClock();
  lastAnswered = null; // whoever sat before, their answer stays on the list of kept readings
  const seed = SIMULATE ? (SIM.seed + simRuns++) >>> 0 : Date.now() >>> 0;
  const id = (SIMULATE ? 'sim-' : '') + new Date(clock()).toISOString().replace(/[:.]/g, '-');
  const s = {
    id, player: String(player).slice(0, 40), sdk: sdkVersion(), camera: cam.name, seed,
    cards: CARDS.map((c) => c.id), timing: TIMING, startedAt: clock(),
    schedule: makeSchedule({ seed }), presentations: [], samples: [], validation: [], errors: [], status: [],
    log: [], fps: [], timers: [], handle: null, phase: 'settle',
  };
  // the simulated player's card stays out of the file until it is entered like a real one
  let simTruth = null;
  if (SIMULATE) {
    s.simulated = { seed, drops: SIM.drops, ...(SIM.warns.length ? { warns: SIM.warns } : {}) };
    // the page asks which card you wrote, so the made-up player can hide the same one
    simTruth = SIM.truth ?? CARDS.find((c) => c.id === simCard)?.id ?? CARDS[Math.floor(Math.random() * CARDS.length)].id;
    console.log(`Simulated reading ${id}: the simulated player wrote down ${simTruth}.`);
  }
  session = s; unheard = null;
  let lastLive = 0, fps = 0, talkSince = null, lastCue = 0;
  const counts = {}, lags = []; // lags: how far the SDK's clock is from mine, over the last few seconds (src/clock.js)
  s.arrival = {}; // when each channel last delivered a sample (wall clock)
  s.said = null; s.trouble = null; s.heard = 0; // the SDK's last complaint, the last one about the face or chest, and when it last said anything
  s.pulseWaited = 0; s.noPulse = false; // how long the cards have waited for the pulse alone, and whether they have stopped waiting
  const sensor = SIMULATE
    ? (h) => startSimulated({ truth: simTruth, seed, drops: SIM.drops, warns: SIM.warns, unsure: SIM.unsure, fail: SIM.fail, step: SIM.clock, apart: SIM.apart, now: clock, ...h })
    : (h) => sdk.startSensing({ apiKey: KEY, cameraId: cam.id, ...h });
  try {
    s.handle = sensor({
      onFrame: (f) => send({ type: 'frame', w: f.w, h: f.h, rgb: f.rgb.toString('base64') }),
      onSamples: (arr) => {
        const now = clock();
        for (const x of arr) { s.samples.push(x); counts[x.ch] = (counts[x.ch] ?? 0) + 1; s.arrival[x.ch] = now; if (x.ch === 'chest' && x.stable) s.sureAt = now; }
        // talking voids the card on screen, so the moment the SDK sees it, the page says so
        for (const x of arr) if (x.ch === 'talk') talkSince = x.on ? (talkSince ?? x.t) : null;
        if (s.phase === 'reading' && !s.holding && talkSince != null && now - talkSince > 800 && now - lastCue > 6000) { lastCue = now; send({ type: 'cue', cue: 'talk' }); }
        if (now - lastLive > 500) {
          lastLive = now;
          const last = (ch) => { for (let i = s.samples.length - 1; i >= 0; i--) if (s.samples[i].ch === ch) return s.samples[i]; return null; };
          const p = lostHeart(s.arrival, now) ? null : last('pulse'), b = last('brate'), e = last('eda');
          // a short tail of the pulse waveform and chest trace for the settle screen, and of the
          // skin response for the watchers' chart, which joins the tails into one record
          const tail = (ch, ms) => s.samples.filter((x) => x.ch === ch && x.t > now - ms).map((x) => (x.stable === false ? [x.t, x.v, 0] : [x.t, x.v])); // 0: Presage was not sure of this one
          send({ type: 'live', fps, pulse: p && { v: p.v, conf: p.conf, stable: p.stable }, breath: b && { v: b.v, conf: b.conf }, sure: breathSure(s, now), eda: !!e, counts, ap: tail('ap', 6000), chest: tail('chest', 12000), skin: tail('eda', 6000), t: now - s.startedAt, now });
        }
      },
      onValidation: (v) => {
        s.validation.push(v);
        s.heard = clock();
        s.trouble = note(s.trouble, v, s.heard);
        if (clocksApart(lags, v.t, s.heard)) s.timers.push(setTimeout(() => sensorLost(s, "The camera's clock and mine no longer agree, so I can't tell which card a signal belongs to. Close me, start me again, and we'll begin afresh."), 0));
        if (v.code !== 0) s.said = { code: v.code, hint: v.hint ?? '', at: s.heard };
      },
      onStatus: (st) => {
        s.status.push({ t: clock(), st });
        // its session is over; the error that says why may come just before this or just after
        if (st === SDK_DEAD) s.timers.push(setTimeout(() => sensorLost(s, sdkStopped(s.errors.findLast((e) => clock() - e.t < 5000) ?? {})), 500));
      },
      onError: (e) => {
        s.errors.push({ t: clock(), ...e });
        const why = endsReading(e);
        // on the next tick, since the SDK may say so before it has handed me its handle
        if (why) s.timers.push(setTimeout(() => sensorLost(s, why), 0));
        else send({ type: 'sdkError', ...e });
      },
      onInsight: () => { s.insights = (s.insights ?? 0) + 1; }, // counted, never read
      onFps: (f) => { fps = f; if (s.fps.length < 2000) s.fps.push([clock(), f]); },
    });
  } catch (e) {
    // the camera did not open (another app holding it, a bad index): free the server for the next try
    session = null;
    for (const t of s.timers) clearTimeout(t);
    throw new Error(cannotStart(e));
  }
  if (BROLL) {
    for (const old of [...brolls.keys()]) stopBroll(old); // the last reveal's film ends before this player sits down
    brolls.set(id, startBroll(id));
  }

  // Settle: at least settleMs, then until the signals have flowed cleanly for SETTLE_CLEAN_MS
  // the skin estimate has started (the SDK sent its first ones after about 40 s) and Presage is
  // sure of the breathing. Past SETTLE_SKIN_MS the cards go without those two rather than keep the
  // player waiting; a signal it is not sure of is then left out, pass by pass (src/features.js).
  const settleUntil = clock() + TIMING.settleMs;
  let cleanSince = null;
  const waitReady = () => {
    if (session !== s) return;
    const now = clock();
    if (now - s.startedAt > SETTLE_GIVE_UP_MS) { stopSession("I couldn't get a steady pulse and breathing in three minutes. More light on your face helps, and so does sitting back so the top of your chest is in view."); return; }
    if (ready(s, now)) cleanSince ??= now; else cleanSince = null;
    const rest = (!!s.arrival.eda && breathSure(s, now)) || now - s.startedAt >= SETTLE_SKIN_MS;
    if (now >= settleUntil && cleanSince && now - cleanSince >= SETTLE_CLEAN_MS && rest) {
      s.settledAt = now;
      s.handle?.preview(false);
      runSchedule(s);
    } else s.timers.push(setTimeout(waitReady, 500));
  };
  s.timers.push(setTimeout(waitReady, 500));
  // The camera is on for the player's page only. A refresh is back within seconds; a page that
  // stays closed ends the reading and turns the camera off.
  let alone = null;
  s.timers.push(setInterval(() => {
    if (session !== s || s.phase === 'reading-done') return;
    if (players.size) alone = null; else alone ??= clock();
    if (alone && clock() - alone >= PAGE_GONE_MS) stopSession('page closed');
  }, 1000));
  send({ type: 'settle', settleMs: TIMING.settleMs });
  // The page hears the SDK's status when it changes, steadied (src/status.js), not 30 times a second.
  s.timers.push(setInterval(() => {
    if (session !== s || !s.validation.length) return;
    const now = statusOf(s);
    if (now.code !== s.told?.code || now.hint !== s.told.hint) { s.told = now; send({ type: 'validation', ...now }); }
  }, 250));
  return s;
}
const statusOf = (s) => { const now = clock(), v = standing(s.said, now, s.heard); return { code: v?.code ?? 0, hint: v?.hint || (s.phase === 'settle' ? settleHint(s, now) : '') }; };

// The reading depends on the pulse waveform and the chest trace. When the SDK loses the chest or
// the face, one or both stop and take a while to come back, so a card shown then would be wasted
// (src/status.js says when they are fit to use).
const SETTLE_CLEAN_MS = 8000;
const SETTLE_GIVE_UP_MS = 180000;
const SETTLE_SKIN_MS = 60000;
const PAGE_GONE_MS = 20000; // I promise half a minute; a busy laptop can add a few seconds
const LOST_MS = 90000; // a hold this long, not counting the time it waited for the pulse alone, ends the reading

// The run: cards in schedule order, one every stepMs. Before each card the reader checks
// the signals. If they are down it holds (and shows the framing preview) until they have
// been back for 3 s, or until it has waited a minute in all for the pulse alone: then the
// cards go on without it, and it counts again wherever it comes back. A card whose window was
// interrupted by a drop, or that came up while the face was out of the picture, is marked and shown
// once more at the end of its pass; its window is already lost, so once it is off the screen
// the hold starts there and then, and the next card still comes no sooner than stepMs after it.
function runSchedule(s) {
  s.phase = 'reading';
  s.queue = s.schedule.map((p) => ({ ...p }));
  s.k = 0;
  s.holds = [];
  send({ type: 'reading', of: s.queue.length, series: s.queue.map((q) => q.series) });
  let faceChecked = null;
  const watch = setInterval(() => {
    if (session !== s) return clearInterval(watch);
    const cur = s.presentations[s.k - 1];
    if (!cur || s.holding) return;
    const age = clock() - cur.sentAt;
    if (cur.interrupted) {
      if (!cur.unseen && s.k < s.queue.length && age > TIMING.cardMs + 300 && age < TIMING.stepMs - 1000 && !ready(s, clock())) { clearTimeout(s.nextStep); hold(s); }
      return;
    }
    if (age < TIMING.stepMs - 1000 && !healthy(s, clock())) markInterrupted(s, cur);
    // no page put it on screen (closed, refreshed, in the background): show it again later
    else if (age > SHOWN_LATE_MS + 300 && age < TIMING.stepMs && !Number.isFinite(cur.shownAt)) { cur.unseen = true; markInterrupted(s, cur); }
    // it is off the screen: was the face there while it was up? The scorer will ask the same
    else if (faceChecked !== cur && Number.isFinite(cur.shownAt) && clock() - cur.shownAt > TIMING.cardMs + 500) {
      faceChecked = cur;
      const head = s.samples.filter((x) => x.ch === 'head');
      if (!faceSeen(head, cur.shownAt, hzNow(head))) markInterrupted(s, cur);
    }
  }, 500);
  s.timers.push(watch);
  s.timers.push(setTimeout(() => step(s), 1500));
}

function markInterrupted(s, p) {
  p.interrupted = true;
  if (p.buffer || p.retry) return;
  showAgain(s.queue, s.k, p);
  send({ type: 'progress', of: s.queue.length, series: s.queue.map((q) => q.series) });
}

function step(s) {
  if (session !== s) return;
  if (s.k >= s.queue.length) { finish(s); return; }
  if (!ready(s, clock()) || !players.size) { hold(s); return; }
  const p = s.queue[s.k];
  const i = s.k;
  s.presentations[i] = { ...p, i, sentAt: clock() };
  s.handle?.onset?.(p.card, s.presentations[i].sentAt); // the simulated sensor reacts; the real one has no onset
  send({ type: 'card', i, card: p.card, series: p.series, of: s.queue.length });
  s.timers.push(setTimeout(() => send({ type: 'blank', i }), TIMING.cardMs));
  s.k++;
  s.nextStep = setTimeout(() => step(s), TIMING.stepMs);
  s.timers.push(s.nextStep);
}

function hold(s) {
  const started = clock();
  let backSince = null, asked = started, forPulse = 0;
  s.holding = true;
  s.handle?.preview(true);
  let words = holdWords(s, started, !!players.size);
  send({ type: 'hold', ...words });
  const check = () => {
    if (session !== s) return;
    const now = clock();
    if (players.size && !s.noPulse && onlyPulse(s, now)) {
      forPulse += now - asked; s.pulseWaited += now - asked;
      if (s.pulseWaited >= PULSE_WAIT_MS) { s.noPulse = true; s.noPulseAt = now; }
    }
    asked = now;
    if (ready(s, now) && players.size) backSince ??= now; else backSince = null;
    // what is missing changes as the player moves, and so does what the page tells them
    const w = holdWords(s, now, !!players.size);
    if (w.lost !== words.lost || w.hint !== words.hint) { words = w; send({ type: 'advice', ...w }); }
    if (backSince && now - backSince >= 3000) {
      s.holding = false;
      s.holds.push({ at: started, ms: now - started });
      s.handle?.preview(false);
      send({ type: 'resume' });
      const last = s.presentations[s.k - 1];
      s.timers.push(setTimeout(() => step(s), Math.max(1500, last ? last.sentAt + TIMING.stepMs - now : 0)));
    } else if (now - started - forPulse > LOST_MS) sensorLost(s, 'I lost your signals for more than a minute and a half.');
    else s.timers.push(setTimeout(check, 500));
  };
  s.timers.push(setTimeout(check, 500));
}

async function finish(s) {
  if (session !== s) return;
  s.phase = 'reading-done';
  await stopSession();
  if (s.aborted || session !== s) return; // stopped while the SDK was closing
  try {
    // a card no page confirmed on screen is drawn at its send time and not scored
    for (const p of s.presentations) if (p && !Number.isFinite(p.shownAt)) { p.shownAt = p.sentAt; if (!p.buffer) { p.interrupted = true; p.unseen = true; } }
    const r = read({ samples: s.samples, presentations: s.presentations.filter(Boolean), cards: s.cards });
    const { rows, ...answer } = r;
    s.answer = { ...answer, savedAt: clock() };
    s.rows = rows.map((x) => ({ i: x.i, series: x.series, card: x.card, values: x.values, valid: x.valid, why: x.why, ...(x.unsure ? { unsure: x.unsure } : {}) }));
    s.sheet = buildSheet({ samples: s.samples, presentations: s.presentations.filter(Boolean), rows, guess: answer.guess, noPulseAt: s.noPulseAt });
    s.phase = 'answered';
    save(s); // the answer is on disk before the player is asked for their card
    session = null;
    lastAnswered = s.id;
    stopBroll(s.id, 60000); // keep filming through the reveal, or until the card is told
    send({ type: 'answer', id: s.id, guess: answer.guess, ranking: answer.ranking, margin: answer.margin, bySignal: answer.bySignal, lykkenGuess: answer.lykkenGuess, voids: answer.voids, signal: answer.signal, sheet: s.sheet });
    // the table's race: how many cards I needed. Working it out takes a second or two, so not before the reveal has landed
    if (answer.guess) setTimeout(() => {
      if (session) return; // the next player has sat down
      try { send({ type: 'needed', id: s.id, cards: settledAfter(asItWent({ samples: s.samples, presentations: s.presentations.filter(Boolean), cards: s.cards })) }); } catch (e) { console.log(`Reading ${s.id}: could not work out how many cards I needed (${e.message}).`); }
    }, 4000);
  } catch (e) {
    console.log(`Reading ${s.id}: could not finish (${e.stack ?? e.message}).`);
    s.aborted = `I couldn't finish the reading (${e.message})`;
    try { save(s); } catch { /* the samples are lost with the file */ }
    session = null; stopBroll(s.id);
    send({ type: 'aborted', reason: s.aborted, id: s.id });
  }
}

// The last answer whose card was never told: a page opened after the reveal (refreshed, or
// the tab was closed) goes back to it, so the player can still tell their card.
let lastAnswered = null;
function pendingReveal() {
  if (!lastAnswered) return null;
  try {
    const s = JSON.parse(fs.readFileSync(sessionFile(lastAnswered), 'utf8'));
    return s.answer?.guess && !s.truth && !s.outside && !s.erased && clock() - (s.answer?.savedAt ?? 0) < 30 * 60000 ? s.id : null;
  } catch { return null; }
}

// one saved reading by its id, and never any other file
function openSaved(id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Bad reading id.');
  const f = sessionFile(id);
  if (!fs.existsSync(f)) throw new Error('No such reading.');
  return { f, s: JSON.parse(fs.readFileSync(f, 'utf8')) };
}

// A card that isn't one of the six (card: 'other') can't be a hit or a miss, whatever I named: it is
// kept as its own kind of reading, counted in the results under its own name (tools/score.js).
const OUTSIDE = 'other';
function recordTruth(id, card) {
  const { f, s } = openSaved(id);
  if (s.erased) throw new Error('This reading was erased.');
  if (!s.answer) throw new Error('This reading has no answer yet.');
  if (s.truth || s.outside) throw new Error('The card for this reading was already recorded.');
  if (card !== OUTSIDE && !CARDS.some((c) => c.id === card)) throw new Error('Unknown card.');
  if (card === OUTSIDE) {
    s.outside = { at: clock() };
    writeWhole(f, s);
    stopBroll(id, 10000);
    if (s.answer.guess) send({ type: 'told', id, guess: s.answer.guess, outside: true });
    return { outside: true };
  }
  s.truth = { card, at: clock() };
  writeWhole(f, s);
  stopBroll(id, 10000); // the verdict lands, then the filming stops
  if (s.answer.guess) send({ type: 'told', id, guess: s.answer.guess, card }); // so the table knows who won
  return { hit: s.answer.guess === card, topTwo: s.answer.ranking.slice(0, 2).some((r) => r.card === card), rankOfTruth: s.answer.ranking.findIndex((r) => r.card === card) + 1 };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };

// The public library takes a reading only when its player says so, after they have seen
// the answer and told their card (so a stranger can check me against it). The first name
// goes with it only if they tick that too. Until the library is next built, they can
// change their mind.
// The library is published from one laptop, mine; a file named .library-owner in the folder
// (kept out of git) marks it. On a clone, the reveal never offers to share.
const libraryOwner = () => fs.existsSync(path.join(ROOT, '.library-owner'));

function setShare(id, { share, withName }) {
  const { f, s } = openSaved(id);
  if (s.erased) throw new Error('This reading was erased.');
  if (s.simulated) throw new Error('A rehearsal stays out of the library: its signals are made up.');
  if (share === true && !libraryOwner()) throw new Error('This laptop does not publish the library, so there is nowhere to send this reading.');
  if (!s.truth) throw new Error('Tell me your card first, so whoever reads this can check me.');
  if (share === true) s.libraryId ??= newLibraryId(); // kept if they take it back, so the export can remove it
  s.share = share === true ? { at: clock(), withName: withName === true && !!s.player } : null;
  writeWhole(f, s);
  return { shared: !!s.share, withName: !!s.share?.withName };
}

// A saved reading as the reveal shows it: no raw samples, no video, nothing but the
// answer, the sheet and (once told) the card the player wrote.
function publicReading(id) {
  const { s } = openSaved(id);
  if (s.erased) throw new Error('This reading was erased.');
  if (!s.answer) throw new Error('This reading has no answer yet.');
  return publicView(s);
}

// Every reading still kept on this laptop, newest first, so each can be opened again or erased
// long after its screen is gone. Only when it was and how far it got: no name, no card.
const keptRows = new Map(); // file -> { mtimeMs, row }, since a reading's file is several MB
function keptReadings() {
  if (session) return []; // a running reading has the laptop to itself
  const files = fs.existsSync(READINGS) ? fs.readdirSync(READINGS).filter((f) => /^[\w-]+\.json$/.test(f)) : [];
  for (const f of files) {
    const { mtimeMs } = fs.statSync(path.join(READINGS, f));
    if (keptRows.get(f)?.mtimeMs === mtimeMs) continue;
    let row = null;
    try {
      const s = JSON.parse(fs.readFileSync(path.join(READINGS, f), 'utf8'));
      if (s.id && !s.erased) row = { id: s.id, at: s.startedAt, state: !s.answer ? 'stopped' : s.truth ? 'told' : s.outside ? 'outside' : s.answer.guess ? 'untold' : 'unread', shared: !!s.share, copied: !!s.libraryId, simulated: !!s.simulated };
    } catch { /* not a reading, or one being written */ }
    keptRows.set(f, { mtimeMs, row });
  }
  return files.map((f) => keptRows.get(f)?.row).filter(Boolean).sort((a, b) => b.at - a.at);
}

// the copy made for the library on this laptop; the one online goes at the next publish
function eraseCopy(pid) {
  for (const f of [`${pid}.json`, `data/${pid}.json.gz`]) fs.rmSync(path.join(LIBRARY, f), { force: true });
  const index = path.join(LIBRARY, 'index.json');
  if (!fs.existsSync(index)) return;
  const all = JSON.parse(fs.readFileSync(index, 'utf8'));
  fs.writeFileSync(index, JSON.stringify({ ...all, readings: all.readings.filter((r) => r.id !== pid).map((r, k) => ({ ...r, n: k + 1 })) }, null, 1));
}

// The player can erase a finished or stopped reading from this laptop, film included. One
// line stays (src/erase.js): the card I named and the card they wrote, so a miss still counts.
function eraseSaved(id) {
  if (session?.id === id) throw new Error('This reading is still running. Stop it first.');
  const { f, s } = openSaved(id);
  // the film and the library copy first: if one can't go, the reading stays on the list to try again
  eraseBroll(id);
  if (s.libraryId) eraseCopy(s.libraryId);
  if (!s.erased) writeWhole(f, eraseReading(s));
  if (unheard?.id === id) unheard = null;
  send({ type: 'erased', id }); // the table's chart wipes the traces it still shows
  const kept = s.erased ? s : eraseReading(s);
  return { erased: true, copied: !!s.libraryId, guess: kept.answer?.guess ?? null, truth: kept.truth?.card ?? null };
}

function body(req) {
  return new Promise((res, rej) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e5) rej(new Error('too big')); }); req.on('end', () => { try { res(d ? JSON.parse(d) : {}); } catch (e) { rej(e); } }); });
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }

// Only this laptop's own page may talk to me. A web page elsewhere could otherwise send a
// request here and start the camera with nobody ticking the box: its Host or Origin is not
// mine, and a plain form or no-cors fetch cannot send JSON.
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
function refused(req) {
  if (!HOSTS.has(req.headers.host ?? '')) return 'Wrong host.';
  const origin = req.headers.origin;
  if (origin && !HOSTS.has(origin.replace(/^http:\/\//, ''))) return 'Wrong origin.';
  if (req.method === 'POST' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return 'Send JSON.';
  return null;
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, `http://127.0.0.1:${PORT}`); } catch { return json(res, 400, { error: 'Bad address.' }); }
  const no = url.pathname.startsWith('/api/') && refused(req);
  if (no) return json(res, 403, { error: no });
  try {
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 1000\n\n'); // Firefox waits 5 s by itself, longer than the page waits before it says I was closed
      const watcher = url.searchParams.get('role') === 'watch';
      clients.add(res);
      if (!watcher) players.add(res);
      req.on('close', () => { clients.delete(res); players.delete(res); });
      // a page opened mid-reading (refreshed, or a new tab) picks up where the reading is
      const s = session;
      const one = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      one({ type: 'program', run: RUN }); // a page left open from an earlier run of me begins afresh
      if (!watcher && unheard && !s) { one(unheard); unheard = null; }
      if (s?.phase === 'settle') {
        one({ type: 'settle', settleMs: TIMING.settleMs });
        if (s.told) one({ type: 'validation', ...s.told });
      }
      else if (s?.phase === 'reading') {
        one({ type: 'reading', of: s.queue.length, series: s.queue.map((q) => q.series), done: s.k });
        if (s.holding) one({ type: 'hold', ...holdWords(s, clock(), !!players.size) });
      }
      return;
    }
    if (url.pathname === '/api/kept') return json(res, 200, { readings: keptReadings() });
    if (url.pathname === '/api/config') return json(res, 200, { cards: CARDS, buffer: BUFFER, timing: TIMING, cameras: cameras().map((c) => c.name), sdk: sdkVersion(), hasKey: !!KEY || SIMULATE, simulated: SIMULATE, cloud: CLOUD, simAsks: SIMULATE && !SIM.truth, filming: BROLL, owner: libraryOwner(), busy: !!session, pending: session ? null : pendingReveal() });
    if (req.method === 'POST' && url.pathname === '/api/start') { const b = await body(req); const s = startReading(b); return json(res, 200, { id: s.id }); }
    if (req.method === 'POST' && url.pathname === '/api/shown') {
      const b = await body(req);
      const p = session?.presentations?.[b.i];
      // First report wins, and only if it comes in time: a second open tab, or a tab that was in
      // the background, reports late and would move the card's onset (src/clock.js).
      if (p && !Number.isFinite(p.shownAt)) {
        const heard = clock(), at = shownTime(p.sentAt, b.t, heard);
        if (at != null) p.shownAt = at;
        else if (!p.shownRefused) { p.shownRefused = heard - p.sentAt; console.log(`Card ${b.i + 1}: the page told me ${heard - p.sentAt} ms after I sent it, too late to have been showing it.`); }
      }
      return json(res, 200, { ok: true });
    }
    // "Read someone else": the next player's page must not open on the last one's answer
    if (req.method === 'POST' && url.pathname === '/api/next') { lastAnswered = null; return json(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/abort') { await stopSession('stopped by player'); return json(res, 200, { ok: true }); }
    if (req.method === 'POST' && url.pathname === '/api/truth') { const b = await body(req); return json(res, 200, recordTruth(String(b.id ?? ''), b.card)); }
    if (req.method === 'POST' && url.pathname === '/api/erase') { const b = await body(req); return json(res, 200, eraseSaved(String(b.id ?? ''))); }
    if (req.method === 'POST' && url.pathname === '/api/share') { const b = await body(req); return json(res, 200, setShare(String(b.id ?? ''), b)); }
    if (req.method === 'GET' && url.pathname.startsWith('/api/readings/')) return json(res, 200, publicReading(decodeURIComponent(url.pathname.slice('/api/readings/'.length))));
    if (DESIGN && req.method === 'POST' && url.pathname === '/api/design/emit') { send(await body(req)); return json(res, 200, { ok: true }); }
    // static files from ui/
    let p = url.pathname === '/' ? '/index.html' : url.pathname === '/watch' ? '/watch.html' : url.pathname;
    const file = path.normalize(path.join(UI, p));
    if (!file.startsWith(UI + path.sep)) return json(res, 403, { error: 'forbidden' });
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return json(res, 404, { error: 'not found' });
    // a file that cannot be read must cost its own request, never the reading in progress
    fs.createReadStream(file)
      .on('open', () => res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }))
      .on('error', () => (res.headersSent ? res.destroy() : json(res, 404, { error: 'not found' })))
      .pipe(res);
  } catch (e) {
    json(res, 400, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}/`;
  console.log(SIMULATE
    ? `Wristless is running at ${url} on a SIMULATED sensor (no camera, no key). Readings go to ${path.relative(ROOT, READINGS)}.`
    : `Wristless is running at ${url} (SmartSpectra SDK ${sdkVersion()}${KEY ? '' : ', no API key: add PRESAGE_API_KEY to .env'})${BROLL ? '. Filming the screen into broll/ during each reading.' : ''}`);
  if (CLOUD) console.log(`These readings are saved in a folder that ${CLOUD} may copy to the cloud: ${READINGS}. To keep them on this laptop, move the project out of it or pause its syncing.`);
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
