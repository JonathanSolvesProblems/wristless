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
// fail: { code, at } is one SDK error that many seconds after start; { code, card } is one two
// seconds after that many cards, and no sample comes after it.
import { stream, HZ } from '../tools/synth.js';

const round = (v) => Math.round(v * 1e5) / 1e5;

export function startSimulated({ truth, seed = 1, drops = [], fail = null, onSamples, onValidation, onError, onFps }) {
  const start = Date.now();
  const gen = stream({ truth, seed, irregular: true, start });
  const lost = (t) => drops.some((d) => t >= start + d.from * 1000 && t < start + d.to * 1000);
  let t = start, lastRate = start, stopped = false, failed = false, cards = 0, cardAt = 0;
  const failDue = (now) => (fail.card ? cards >= fail.card && now - cardAt >= 2000 : now - start >= fail.at * 1000);

  onFps?.(HZ);
  const timer = setInterval(() => {
    if (stopped) return;
    const now = Date.now(), batch = [];
    if (fail && !failed && failDue(now)) { failed = true; onError?.({ code: fail.code, message: 'Simulated error.', retryable: false }); }
    if (failed && fail.card) return;
    for (; t <= now; t += 1000 / HZ) {
      const off = lost(t);
      for (const x of gen.tick(t)) {
        if (off && (x.ch === 'ap' || x.ch === 'chest' || x.ch === 'belly' || x.ch === 'head')) continue;
        if (typeof x.v === 'number') x.v = round(x.v);
        if (typeof x.ear === 'number') x.ear = round(x.ear);
        batch.push(x);
      }
      if (!off && t - lastRate >= 1000) {
        lastRate = t;
        const { hr, br } = gen.rates();
        batch.push({ ch: 'pulse', t, v: round(hr), stable: true, conf: 90 });
        batch.push({ ch: 'brate', t, v: round(br), stable: true, conf: 90 });
      }
    }
    onValidation?.(lost(now) ? { t: now, code: 1, hint: 'Simulated: face not found.' } : { t: now, code: 0, hint: '' });
    if (batch.length) onSamples(batch);
  }, 100);

  return {
    onset: (card, at) => { cards++; cardAt = at; gen.onset(card, at); },
    preview() {},
    async stop() { stopped = true; clearInterval(timer); },
  };
}

// "120-140,300-310" -> [{ from: 120, to: 140 }, { from: 300, to: 310 }]
export function parseDrops(text) {
  return String(text ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(x);
    if (!m || Number(m[2]) <= Number(m[1])) throw new Error(`SIM_DROP: "${x}" is not from-to in seconds`);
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
