// What each signal did after each card appeared.
//
// Every feature is measured in a window after the card's onset (t = 0 when the card was
// drawn on screen). The skin, the face and the heart are measured against the seconds around
// it, so slow drift over the reading cancels out. Each is signed so that a bigger number means "more like the
// reaction a person shows to an item they recognise", following the Concealed
// Information Test literature: breathing goes shallower and slower (shorter respiration
// line length), the heart slows, the skin response rises, blinking drops 5 to 10 s
// after the item (klein Selle et al., 2023), and a face may flicker. Heart, breathing
// and blinks separate the known item mainly when the person is trying to hide it,
// which is why the game asks the player to keep their card from Wristless.

export const WINDOWS = {
  breath: [1000, 13000],
  hrAround: [[-12000, 0], [14000, 26000]],
  hrPost: [1000, 13000],
  edaPre: [-1000, 1000],
  edaPost: [1500, 9000],
  blink: [5000, 10000],
  exprPre: [-2000, 0],
  expr: [0, 4000],
  talk: [0, 10000],
  look: [0, 4000],
};

// Eyes down with the head still (planted control C5): the lids sit below `ratio` of the
// player's own median eye opening in runs of at least `minRunMs`, adding up to more
// than `frac` of the time the card is up. Runs that short are blinks and do not count.
// Set, and frozen with the rest of the scoring at tag reading-freeze, before any live reading
// (results/controls.md).
export const EYES_DOWN = { ratio: 0.7, minRunMs: 600, frac: 0.4 };

/** Total ms inside runs of samples whose eye opening stays under `bar` for minRunMs or more. */
export function eyesDownMs(head, bar, minRunMs = EYES_DOWN.minRunMs) {
  let total = 0, start = null, last = null;
  const close = () => { if (start != null && last - start >= minRunMs) total += last - start; start = null; };
  for (const s of head) {
    if (s.ear == null) continue;
    if (s.ear < bar) { if (start == null) start = s.t; last = s.t; } else close();
  }
  close();
  return total;
}

export function inWindow(arr, t0, a, b) {
  const lo = t0 + a, hi = t0 + b;
  return arr.filter((s) => s.t >= lo && s.t <= hi);
}

const mean = (xs) => (xs.length ? xs.reduce((p, c) => p + c, 0) / xs.length : null);
export const median = (xs) => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Heartbeats from the SDK's pulse waveform (cardio.arterialPressureTrace).
 * A beat is a local maximum above the 1.2 s moving average, at least 330 ms
 * (180 bpm) after the previous beat. Returns [{ t, ibi }] where ibi is the
 * interval to the previous accepted beat; intervals outside 400 to 1500 ms
 * (150 to 40 bpm) or more than 30% off their neighbours' median are dropped.
 */
export function beats(ap) {
  if (ap.length < 10) return [];
  const peaks = [];
  const avg = [];
  // moving average over +-600 ms, two-pointer
  let sum = 0, lo = 0, hi = 0;
  for (let i = 0; i < ap.length; i++) {
    while (hi < ap.length && ap[hi].t <= ap[i].t + 600) { sum += ap[hi].v; hi++; }
    while (lo < hi && ap[lo].t < ap[i].t - 600) { sum -= ap[lo].v; lo++; }
    avg.push(sum / (hi - lo));
  }
  for (let i = 1; i < ap.length - 1; i++) {
    const v = ap[i].v;
    if (v > ap[i - 1].v && v >= ap[i + 1].v && v > avg[i]) {
      const last = peaks[peaks.length - 1];
      if (!last || ap[i].t - last.t >= 330) peaks.push({ t: ap[i].t, v });
      else if (v > last.v) peaks[peaks.length - 1] = { t: ap[i].t, v };
    }
  }
  const out = [];
  for (let i = 1; i < peaks.length; i++) {
    const ibi = peaks[i].t - peaks[i - 1].t;
    if (ibi >= 400 && ibi <= 1500) out.push({ t: peaks[i].t, ibi });
  }
  // neighbour check
  return out.filter((b, i) => {
    const nb = out.slice(Math.max(0, i - 3), i + 4).map((x) => x.ibi);
    const m = median(nb);
    return Math.abs(b.ibi - m) <= 0.3 * m;
  });
}

// Sum of absolute changes in a breathing trace, per second of covered time.
export function lineLength(trace) {
  if (trace.length < 3) return null;
  let L = 0;
  for (let i = 1; i < trace.length; i++) L += Math.abs(trace[i].v - trace[i - 1].v);
  const dur = (trace[trace.length - 1].t - trace[0].t) / 1000;
  return dur > 0 ? L / dur : null;
}

/**
 * Whether the face was in the picture while the card was up: at least 40% of the face-mesh frames
 * this reading gets in that time (head: the mesh samples by time, hz: how many a second). Without
 * it I can't tell a look at the card from a look away, so the card does not count. The live
 * server asks the same question, so that such a card is shown again.
 */
export function faceSeen(head, t0, hz) {
  const [a, b] = WINDOWS.look;
  return !(hz > 0) || inWindow(head, t0, a, b).length >= 0.4 * ((b - a) / 1000) * hz;
}
// How many samples a second a trace brings while it runs, its gaps left out. Over a whole reading
// the rate can only come out lower, so what this lets through live, the score lets through too.
export function hzNow(arr) {
  const gaps = arr.slice(-300).map((x, i, a) => (i ? x.t - a[i - 1].t : 0)).filter((g) => g > 0);
  return gaps.length ? 1000 / median(gaps) : 0;
}

function coverage(arr, a, b, expectedHz) {
  if (!expectedHz) return 1;
  return Math.min(1, arr.length / (((b - a) / 1000) * expectedHz));
}

/** Split a reading's samples by channel, sorted by time. */
export function channels(samples) {
  const by = { pulse: [], ap: [], chest: [], belly: [], brate: [], eda: [], blink: [], talk: [], expr: [], head: [] };
  for (const s of samples) (by[s.ch] ??= []).push(s);
  for (const k of Object.keys(by)) by[k].sort((a, b) => a.t - b.t);
  return by;
}

// Samples per second actually delivered, measured on this reading (used for coverage).
export function rates(by) {
  const r = {};
  for (const [k, arr] of Object.entries(by)) {
    if (arr.length < 2) { r[k] = 0; continue; }
    r[k] = (arr.length - 1) / ((arr[arr.length - 1].t - arr[0].t) / 1000);
  }
  return r;
}

/**
 * Features for one presentation at onset t0. Returns { values, valid, why } where
 * values holds each signed feature (null when the signal was missing), valid is false
 * when the pass should not count for this card, and why says what went wrong.
 */
export function presentationFeatures(by, t0, ctx) {
  const W = WINDOWS;
  const values = {};
  const notes = [];

  for (const ch of ['chest', 'belly']) {
    const w = inWindow(by[ch], t0, ...W.breath);
    const cov = coverage(w, ...W.breath, ctx.rates[ch]);
    const ll = cov >= 0.6 ? lineLength(w) : null;
    values[`${ch}Suppression`] = ll == null ? null : -ll;
  }

  // The heart after the card, against the twelve seconds before it and the twelve after its
  // window. The few beats just before a card are too few to compare with: a breath in or one beat
  // timed badly off the picture moves their average more than a card does (results/sdk-notes.md).
  const around = W.hrAround.flatMap(([a, b]) => inWindow(ctx.beats, t0, a, b));
  const bpost = inWindow(ctx.beats, t0, ...W.hrPost);
  if (around.length >= 6 && bpost.length >= 6) {
    const hr = (bs) => 60000 / mean(bs.map((b) => b.ibi)); // over the mean interval, so one beat timed early and the next late cancel out
    values.heartSlowing = hr(around) - hr(bpost);
  } else values.heartSlowing = null;

  const epre = inWindow(by.eda, t0, ...W.edaPre);
  const epost = inWindow(by.eda, t0, ...W.edaPost);
  values.skinRise = epre.length && epost.length ? Math.max(...epost.map((s) => s.v)) - mean(epre.map((s) => s.v)) : null;

  const bl = inWindow(by.blink, t0, ...W.blink);
  values.blinkHold = bl.length ? -bl.filter((s, i) => s.on && (i === 0 ? true : !bl[i - 1].on)).length : null;

  const flick = (s) => (s.scores?.surprise ?? 0) + (s.scores?.happy ?? 0) + (s.scores?.fear ?? 0);
  const xpre = inWindow(by.expr, t0, ...W.exprPre);
  const xpost = inWindow(by.expr, t0, ...W.expr);
  values.faceFlicker = xpost.length ? Math.max(...xpost.map(flick)) - (xpre.length ? mean(xpre.map(flick)) : 0) : null;

  // validity: talking, looking away from the screen, face lost
  const tk = inWindow(by.talk, t0, ...W.talk);
  const talkFrac = tk.length ? tk.filter((s) => s.on).length / tk.length : 0;
  if (talkFrac > 0.3) notes.push('talking');
  const hd = inWindow(by.head, t0, ...W.look);
  if (!faceSeen(by.head, t0, ctx.rates.head)) notes.push('face lost');
  else if (hd.length) {
    const away = ctx.headRef
      ? hd.filter((s) => Math.abs(s.yaw - ctx.headRef.yaw) > 0.12 || Math.abs(s.pitch - ctx.headRef.pitch) > 0.12).length / hd.length
      : 0;
    const down = ctx.earRef ? eyesDownMs(hd, ctx.earRef * EYES_DOWN.ratio) / (W.look[1] - W.look[0]) : 0;
    if (away > 0.4 || down > EYES_DOWN.frac) notes.push('looked away');
  }
  return { values, valid: notes.length === 0, why: notes };
}

/** Context shared by all presentations of one reading: beats, rates, head reference. */
export function readingContext(by) {
  const r = rates(by);
  const yaw = median(by.head.map((s) => s.yaw));
  const pitch = median(by.head.map((s) => s.pitch));
  const earRef = median(by.head.filter((s) => s.ear != null).map((s) => s.ear));
  return { beats: beats(by.ap), rates: r, headRef: yaw == null ? null : { yaw, pitch }, earRef };
}

export const FEATURE_KEYS = ['chestSuppression', 'bellySuppression', 'heartSlowing', 'skinRise', 'blinkHold', 'faceFlicker'];

// Presage marks every sample with whether it is sure of that signal (`stable`; the breathing traces
// carry the breathing rate's mark). A signal counts in a pass only if Presage was sure of it for at
// least half of the time I look at there. By the pass and not by the card, for two reasons: the
// cards of a pass are compared with each other, so on the same signals, and a held breath, which is
// just the reaction I'm looking for, can make Presage less sure for a moment.
export const SURE_SHARE = 0.5;
const FROM = { chestSuppression: 'chest', bellySuppression: 'belly', heartSlowing: 'ap', skinRise: 'eda', blinkHold: 'blink', faceFlicker: 'expr' };
export function leaveOutUnsure(rows, by) {
  for (const series of new Set(rows.map((r) => r.series))) {
    const pass = rows.filter((r) => r.series === series);
    for (const k of FEATURE_KEYS) {
      let sure = 0, all = 0;
      for (const r of pass) for (const x of inWindow(by[FROM[k]], r.shownAt, ...WINDOWS.breath)) { all++; if (x.stable !== false) sure++; }
      if (sure >= SURE_SHARE * all) continue;
      for (const r of pass) { r.values[k] = null; (r.unsure ??= []).push(FROM[k]); }
    }
  }
}
