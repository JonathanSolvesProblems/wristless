// A simulated sensor with the same handle as startSensing, for running the whole server
// path (settle, holds, three passes, answer, truth, saved file) with no camera and no key.
//
// Only the server's SIMULATE=1 mode uses it. Its readings go to their own folder, carry
// `simulated` in the saved file, and tools/score.js skips them unless asked.
//
// The stream reacts to the cards the server really shows: step() calls handle.onset(card, t).
// drops: [{ from, to }] in seconds after start, when the face and chest are "lost": no pulse
// waveform or chest samples arrive and validation reports code 1. Like the SDK, it repeats its
// status all the time, not only when it changes.
// warns: [{ from, to }], when the SDK asks for more of the chest, the way it did in my first live
// run (results/sdk-notes.md): breathing goes on, the face mesh pauses, and the pulse waveform and
// skin estimate stop. They come back after PULSE_BACK_MS without a warning, in one block.
// unsure: [{ from, to }], when the sensor sends breathing but marks it as not sure (stable: false).
// fail: { code, at } is one SDK error that many seconds after start; { code, card } is one two
// seconds after that many cards, and no sample comes after it.
import { stream, HZ } from '../tools/synth.js';

export const PULSE_BACK_MS = 13400;
const FROM_PULSE = new Set(['ap', 'eda', 'pulse']);
const round = (v) => Math.round(v * 1e5) / 1e5;

export function startSimulated({ truth, seed = 1, drops = [], warns = [], unsure = [], fail = null, step = null, apart = null, now: read = Date.now, onSamples, onValidation, onError, onFps }) {
  const start = read();
  // a correction of the computer's clock, which the sensor's own times do not follow
  const correct = step && setTimeout(() => { const real = Date.now; Date.now = () => real() + step.ms; }, step.at * 1000);
  // a jump of the sensor's own times, which nothing of mine follows
  const own = (t) => (apart && t >= start + apart.at * 1000 ? t + apart.ms : t);
  const gen = stream({ truth, seed, irregular: true, start });
  const during = (spans, t) => spans.some((d) => t >= start + d.from * 1000 && t < start + d.to * 1000);
  const lost = (t) => during(drops, t);
  let restart = false, cleanFrom = null, held = []; // after a warning: the block the SDK sends once it has the pulse again
  let t = start, lastRate = start, stopped = false, failed = false, cards = 0, cardAt = 0;
  const failDue = (now) => (fail.card ? cards >= fail.card && now - cardAt >= 2000 : now - start >= fail.at * 1000);

  onFps?.(HZ);
  const timer = setInterval(() => {
    if (stopped) return;
    const now = read(), batch = [];
    if (fail && !failed && failDue(now)) { failed = true; onError?.({ code: fail.code, message: 'Simulated error.', retryable: false }); }
    if (failed && fail.card) return;
    for (; t <= now; t += 1000 / HZ) {
      const off = lost(t), warned = during(warns, t);
      if (warned) { restart = true; cleanFrom = null; held = []; }
      else if (restart && t - (cleanFrom ??= t) >= PULSE_BACK_MS) { restart = false; batch.push(...held); held = []; }
      for (const x of gen.tick(t)) {
        if (warned && (x.ch === 'head' || x.ch === 'expr' || FROM_PULSE.has(x.ch))) continue;
        if (off && (x.ch === 'ap' || x.ch === 'chest' || x.ch === 'belly' || x.ch === 'head')) continue;
        if ((x.ch === 'chest' || x.ch === 'belly') && during(unsure, t)) x.stable = false;
        if (typeof x.v === 'number') x.v = round(x.v);
        if (typeof x.ear === 'number') x.ear = round(x.ear);
        (restart && FROM_PULSE.has(x.ch) ? held : batch).push(x);
      }
      if (!off && t - lastRate >= 1000) {
        lastRate = t;
        const { hr, br } = gen.rates();
        if (!restart) batch.push({ ch: 'pulse', t, v: round(hr), stable: true, conf: 90 });
        batch.push({ ch: 'brate', t, v: round(br), ...(during(unsure, t) ? { stable: false, conf: 20 } : { stable: true, conf: 90 }) });
      }
    }
    onValidation?.({ t: own(now), ...(lost(now) ? { code: 1, hint: 'Simulated: face not found.' } : during(warns, now) ? { code: 7, hint: 'Simulated: place more of the chest in view.' } : { code: 0, hint: '' }) });
    if (batch.length) onSamples(apart ? batch.map((x) => ({ ...x, t: own(x.t) })) : batch);
  }, 100);

  return {
    onset: (card) => { cards++; cardAt = read(); gen.onset(card, cardAt); },
    preview() {},
    async stop() { stopped = true; clearInterval(timer); clearTimeout(correct); },
  };
}

// "120-140,300-310" -> [{ from: 120, to: 140 }, { from: 300, to: 310 }]
export function parseDrops(text, name = 'SIM_DROP') {
  return String(text ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(x);
    if (!m || Number(m[2]) <= Number(m[1])) throw new Error(`${name}: "${x}" is not from-to in seconds`);
    return { from: Number(m[1]), to: Number(m[2]) };
  });
}

// "4@20" -> { code: 4, at: 20 }, "4@card19" -> { code: 4, card: 19 }
export function parseFail(text) {
  if (!text) return null;
  const m = /^(\d+)@(?:(\d+(?:\.\d+)?)|card(\d+))$/.exec(text);
  if (!m) throw new Error(`SIM_FAIL: "${text}" is not code@seconds or code@card19`);
  return m[3] ? { code: Number(m[1]), card: Number(m[3]) } : { code: Number(m[1]), at: Number(m[2]) };
}

// "200:5700" -> { at: 200, ms: 5700 }: 200 s in, this computer's clock jumps 5.7 s forward
export function parseClock(text, name = 'SIM_CLOCK') {
  if (!text) return null;
  const m = /^(\d+(?:\.\d+)?):(-?\d+)$/.exec(text);
  if (!m) throw new Error(`${name}: "${text}" is not seconds:milliseconds`);
  return { at: Number(m[1]), ms: Number(m[2]) };
}
