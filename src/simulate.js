// A simulated sensor with the same handle as startSensing, for running the whole server
// path (settle, holds, three passes, answer, truth, saved file) with no camera and no key.
//
// Only the server's SIMULATE=1 mode uses it. Its readings go to their own folder, carry
// `simulated` in the saved file, and tools/score.js skips them unless asked.
//
// The stream reacts to the cards the server really shows: step() calls handle.onset(card, t).
// drops: [{ from, to }] in seconds after start, when the face and chest are "lost": no pulse
// waveform or chest samples arrive and validation reports code 1, as the SDK does.
// fail: { code, at }, one SDK error that many seconds after start.
import { stream, HZ } from '../tools/synth.js';

const round = (v) => Math.round(v * 1e5) / 1e5;

export function startSimulated({ truth, seed = 1, drops = [], fail = null, onSamples, onValidation, onError, onFps }) {
  const start = Date.now();
  const gen = stream({ truth, seed, irregular: true, start });
  const lost = (t) => drops.some((d) => t >= start + d.from * 1000 && t < start + d.to * 1000);
  let t = start, lastRate = start, lastNag = 0, wasLost = false, stopped = false, failed = false;

  onFps?.(HZ);
  onValidation?.({ code: 0, hint: '' });
  const timer = setInterval(() => {
    if (stopped) return;
    const now = Date.now(), batch = [];
    if (fail && !failed && now - start >= fail.at * 1000) { failed = true; onError?.({ code: fail.code, message: 'Simulated error.', retryable: false }); }
    for (; t <= now; t += 1000 / HZ) {
      const off = lost(t);
      for (const x of gen.tick(t)) {
        if (off && (x.ch === 'ap' || x.ch === 'chest' || x.ch === 'belly' || x.ch === 'head')) continue;
        if (typeof x.v === 'number') x.v = round(x.v);
        if (typeof x.ear === 'number') x.ear = round(x.ear);
        batch.push(x);
      }
      if (off !== wasLost) { wasLost = off; onValidation?.(off ? { code: 1, hint: 'Simulated: face not found.' } : { code: 0, hint: '' }); }
      if (!off && t - lastRate >= 1000) {
        lastRate = t;
        const { hr, br } = gen.rates();
        batch.push({ ch: 'pulse', t, v: round(hr), stable: true, conf: 90 });
        batch.push({ ch: 'brate', t, v: round(br), stable: true, conf: 90 });
      }
    }
    // while lost, repeat the code twice a second: often enough to keep the server holding
    // (it wants no face trouble for 1.5 s), not so often it floods the page
    if (wasLost && now - lastNag >= 500) { lastNag = now; onValidation?.({ code: 1, hint: 'Simulated: face not found.' }); }
    if (batch.length) onSamples(batch);
  }, 100);

  return {
    onset: (card, at) => gen.onset(card, at),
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

// "4@20" -> { code: 4, at: 20 }
export function parseFail(text) {
  if (!text) return null;
  const m = /^(\d+)@(\d+(?:\.\d+)?)$/.exec(text);
  if (!m) throw new Error(`SIM_FAIL: "${text}" is not code@seconds`);
  return { code: Number(m[1]), at: Number(m[2]) };
}
