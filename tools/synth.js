// A synthetic reading for tests and for rendering the screens: pulse waveform, chest and
// belly breathing, skin proxy, blinks, expressions and head pose at 30 Hz, with an
// optional reaction after every onset of the true card (breathing amplitude drops, heart
// slows, skin proxy rises). Never used by a graded reading: the server uses `stream`
// only when it runs with SIMULATE=1, and those readings are saved apart and marked.
import { CARDS, TIMING, makeSchedule, rng } from '../src/protocol.js';

export const HZ = 30;

// irregular: slow drifts in breathing rate and depth, heart rate and skin level, and an
// occasional sigh, so a design render looks like a person and not a sine wave.
//
// A stream produces the samples for one time step with tick(t). onset(card, t) tells it a
// card went up at t; only onsets of the true card start a reaction.
export function stream({ truth, seed = 1, effect = 1, noise = 0.15, start = 1_700_000_000_000, irregular = false }) {
  const rand = rng(seed);
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rand(); return u - 3; };
  const truthOnsets = [];
  // irregular: each skin response has its own size and delay, a quick rise and a slow fall
  const scrs = [];
  const react = (t) => { // 0..1 bump from 1 s to 10 s after a true-card onset
    let r = 0;
    for (const o of truthOnsets) { const d = (t - o) / 1000; if (d > 1 && d < 10) r = Math.max(r, Math.sin(((d - 1) / 9) * Math.PI)); }
    return r * effect;
  };
  const scr = (t) => {
    let r = 0;
    for (const { o, gain, lat } of scrs) { const d = (t - o) / 1000 - lat; if (d > 0 && d < 20) r += gain * (1 - Math.exp(-d / 1.1)) * Math.exp(-d / 4.5) * 1.9; }
    return r * effect;
  };
  // irregular: a pulse wave with its systolic peak and dicrotic notch, not a sine
  const ppg = (ph) => { const x = (ph / (2 * Math.PI)) % 1; return Math.exp(-(((x - 0.16) / 0.075) ** 2)) + 0.38 * Math.exp(-(((x - 0.46) / 0.1) ** 2)) - 0.5; };
  let beatAmp = 1, lastBeat = 0, blinkLeft = 0;
  let phaseHeart = 0, phaseBreath = 0, eda = 0;
  let wRate = 0, wAmp = 0, wHr = 0, wEda = 0, sigh = 0, lastSigh = start;
  // irregular: every breath has its own length and depth, eased in so the line stays smooth
  let breathCycle = 0, cycRate = 1, cycAmp = 1, rateS = 1, ampS = 1;
  let lastHr = 72, lastBr = 15; // beats and breaths per minute right now, for a live display

  function onset(card, t) {
    if (card !== truth) return;
    truthOnsets.push(t);
    scrs.push({ o: t, gain: 0.45 + 0.7 * rand(), lat: 1.2 + 1.8 * rand() });
  }

  function tick(t) {
    const r = react(t);
    if (irregular) {
      wRate += 0.004 * gauss() - 0.002 * wRate; wAmp += 0.005 * gauss() - 0.002 * wAmp;
      wHr += 0.02 * gauss() - 0.003 * wHr; wEda += 0.0015 * gauss() - 0.001 * wEda;
      if (t - lastSigh > 30000 && rand() < 0.0015) { sigh = 1; lastSigh = t; }
      sigh *= 0.995;
      const bc = Math.floor(phaseBreath / (2 * Math.PI));
      if (bc !== breathCycle) { breathCycle = bc; cycRate = 0.78 + 0.44 * rand(); cycAmp = 0.68 + 0.64 * rand(); }
      rateS += (cycRate - rateS) * 0.04; ampS += (cycAmp - ampS) * 0.04;
    }
    const hr = 72 + (irregular ? 3 * wHr : 0) - 7 * r + 2 * gauss() * noise;
    phaseHeart += (hr / 60) * (2 * Math.PI) / HZ;
    const breathHz = 0.25 * rateS * (1 + 0.6 * wRate) * (1 - 0.35 * r) * (1 - 0.3 * sigh);
    phaseBreath += breathHz * (2 * Math.PI) / HZ;
    lastHr = hr; lastBr = breathHz * 60;
    const amp = ampS * (1 - 0.55 * r) * (1 + 0.8 * wAmp + 0.9 * sigh);
    eda = irregular
      ? 0.985 * eda + 0.015 * (0.6 * scr(t) + 0.5 * wEda) + 0.012 * gauss() * noise
      : 0.98 * eda + 0.02 * (0.6 * r) + 0.01 * gauss() * noise;
    const beat = Math.floor(phaseHeart / (2 * Math.PI));
    if (irregular && beat !== lastBeat) { lastBeat = beat; beatAmp = 0.8 + 0.4 * rand(); }
    const apV = irregular
      ? beatAmp * ppg(phaseHeart) * (1 + 0.15 * Math.sin(phaseBreath)) + 0.12 * Math.sin(phaseBreath + 1) + noise * 0.12 * gauss()
      : Math.sin(phaseHeart) + 0.25 * Math.sin(2 * phaseHeart) + noise * 0.3 * gauss();
    const brV = irregular ? Math.sin(phaseBreath) + 0.22 * Math.sin(2 * phaseBreath + 0.6) : Math.sin(phaseBreath);
    const out = [];
    out.push({ ch: 'ap', t, v: apV, stable: true, conf: 90 });
    out.push({ ch: 'chest', t, v: amp * brV + noise * 0.05 * gauss(), stable: true });
    out.push({ ch: 'belly', t, v: amp * 0.8 * Math.sin(phaseBreath + 0.3) + noise * 0.05 * gauss(), stable: true });
    out.push({ ch: 'eda', t, v: eda, stable: true });
    // a blink shuts the lids for about 150 ms (5 frames), and the eye opening dips with it
    if (blinkLeft === 0 && rand() < 0.01) blinkLeft = 5;
    const blinking = blinkLeft > 0;
    if (blinkLeft > 0) blinkLeft--;
    out.push({ ch: 'head', t, yaw: 0.5 + 0.01 * gauss(), pitch: 0.45 + 0.01 * gauss(), size: 80, ear: blinking ? 0.06 : 0.3 + 0.008 * gauss() });
    out.push({ ch: 'talk', t, on: false });
    out.push({ ch: 'blink', t, on: blinking });
    out.push({ ch: 'expr', t, scores: { neutral: 90, happy: 3 + 2 * rand(), surprise: 2 + 2 * rand(), fear: 1 } });
    return out;
  }

  return { onset, tick, rates: () => ({ hr: lastHr, br: lastBr }) };
}

// A whole reading at once, on the protocol's own schedule, for tests and design renders.
export function synth({ truth, seed = 1, effect = 1, noise = 0.15, start = 1_700_000_000_000, irregular = false }) {
  const schedule = makeSchedule({ seed });
  const onsets = schedule.map((p, k) => ({ ...p, shownAt: start + 40000 + k * TIMING.stepMs }));
  const end = onsets[onsets.length - 1].shownAt + TIMING.stepMs;
  const s = stream({ truth, seed, effect, noise, start, irregular });
  for (const p of onsets) s.onset(p.card, p.shownAt);
  const samples = [];
  for (let t = start; t < end; t += 1000 / HZ) samples.push(...s.tick(t));
  return { samples, presentations: onsets, cards: CARDS.map((c) => c.id) };
}
