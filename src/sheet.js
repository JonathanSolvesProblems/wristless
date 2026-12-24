// The sheet: what the reveal draws, and the sentence that says where the card gave itself away.
//
// One strip per pass through the cards, like a polygraph chart of the card test: the
// breathing trace (chest, or belly when the chest was not seen), the heart rate beat by
// beat, and a mark at the moment each card reached the screen. The tell is the one
// presentation of the named card with the strongest combined reaction, scored the same way
// the reader scores (standardised within its pass, weighted), told in plain words from the
// raw values.
import { channels, readingContext, inWindow, median, FEATURE_KEYS } from './features.js';
import { WEIGHTS } from './reader.js';
import { TIMING, cardById } from './protocol.js';

const BIN_MS = 200;
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth'];
const mean = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;
const sd = (xs) => { const m = mean(xs); return Math.sqrt(xs.reduce((p, c) => p + (c - m) ** 2, 0) / xs.length); };
const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Mean of a trace in fixed bins from t0 to t1, scaled to 0..1 between its 2nd and 98th
// percentiles. Empty bins are null (a gap in the ink).
function binned(trace, t0, t1) {
  const n = Math.ceil((t1 - t0) / BIN_MS);
  const sum = new Array(n).fill(0), cnt = new Array(n).fill(0);
  for (const s of trace) {
    if (s.t < t0 || s.t >= t1 || !Number.isFinite(s.v)) continue;
    const k = Math.floor((s.t - t0) / BIN_MS);
    sum[k] += s.v; cnt[k]++;
  }
  const raw = sum.map((x, k) => (cnt[k] ? x / cnt[k] : null));
  const vals = raw.filter((x) => x != null).sort((a, b) => a - b);
  if (vals.length < 5) return raw.map(() => null);
  const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
  const span = hi - lo || 1;
  return raw.map((x) => (x == null ? null : Math.round(Math.min(1, Math.max(0, (x - lo) / span)) * 1000) / 1000));
}

/** Standardised, weighted score of every scored presentation, within its own pass. */
function presentationScores(rows, weights) {
  const z = new Map(rows.map((r) => [r, {}]));
  for (const s of new Set(rows.map((r) => r.series))) {
    for (const k of FEATURE_KEYS) {
      const rs = rows.filter((r) => r.series === s && r.valid && r.values[k] != null);
      if (rs.length < 3) continue;
      const vals = rs.map((r) => r.values[k]);
      const m = mean(vals), d = sd(vals);
      if (!(d > 0)) continue;
      for (const r of rs) z.get(r)[k] = (r.values[k] - m) / d;
    }
  }
  return rows.map((r) => {
    const zs = z.get(r);
    let s = 0, w = 0, lead = null, leadV = -Infinity;
    for (const [k, wk] of Object.entries(weights)) {
      if (zs[k] == null || !wk) continue;
      s += wk * zs[k]; w += wk;
      if (wk * zs[k] > leadV) { leadV = wk * zs[k]; lead = k; }
    }
    return { row: r, score: w ? s / w : null, lead, z: zs };
  });
}

// The plain-words clause for the signal that moved most, from raw values in that pass. How it
// compares with the other cards is said only as far as it is true of these numbers.
function clause(lead, row, others) {
  const v = row.values[lead];
  const peers = others.map((o) => o.values[lead]).filter((x) => x != null);
  const beaten = peers.filter((x) => v > x).length;
  const than = beaten === peers.length ? 'than for any other card in that pass' : beaten * 2 > peers.length ? 'than for most of the other cards in that pass' : 'than for some of the other cards in that pass';
  switch (lead) {
    case 'chestSuppression':
    case 'bellySuppression': {
      const mine = -v, theirs = median(peers.map((x) => -x));
      const pct = theirs > 0 ? Math.round((1 - mine / theirs) * 100) : null;
      return pct != null && pct > 0
        ? `you breathed ${pct}% less than for a typical card in that pass`
        : `your breathing went quieter ${than}`;
    }
    case 'heartSlowing':
      // it is a difference from both sides of the card, so it is said as one: before the card the heart may have been as slow
      if (v >= 1) return `your heart ran ${Math.round(v) === 1 ? 'a beat' : `${Math.round(v)} beats`} a minute slower over the next twelve seconds than just before and after them`;
      return v > 0 ? `your heart rate dipped more ${than}` : `your heart rate stayed lower ${than}`;
    case 'skinRise':
      return `your skin response rose higher ${than}`;
    case 'blinkHold': {
      const onsets = -v;
      return onsets === 0
        ? 'you stopped blinking from five to ten seconds after it appeared'
        : `you blinked less ${than}`;
    }
    case 'faceFlicker':
      return 'something crossed your face in the first four seconds';
    default:
      return 'you reacted more than for the other cards in that pass';
  }
}

/**
 * Build the sheet for a finished reading.
 * @param {{samples: object[], presentations: object[], rows: object[], guess: string|null, weights?: object, noPulseAt?: number}} a
 */
export function buildSheet({ samples, presentations, rows, guess, weights = WEIGHTS, noPulseAt = null }) {
  const by = channels(samples);
  const ctx = readingContext(by);
  const shown = presentations.filter((p) => p && Number.isFinite(p.shownAt)).sort((a, b) => a.shownAt - b.shownAt);
  if (!shown.length) return { passes: [], tell: null, binMs: BIN_MS };
  const start = shown[0].shownAt;
  const breathCh = by.chest.length >= by.belly.length * 0.5 ? 'chest' : 'belly';
  const rowByI = new Map(rows.map((r) => [r.i, r]));

  // the buffer card (series 0) opens the first strip
  const strip = (p) => Math.max(1, p.series);
  const passes = [...new Set(shown.map(strip))].sort((a, b) => a - b).map((series) => {
    const ps = shown.filter((p) => strip(p) === series);
    const t0 = ps[0].shownAt - 2000, t1 = ps[ps.length - 1].shownAt + TIMING.stepMs;
    return {
      series,
      start: t0 - start,
      dur: t1 - t0,
      ...(rows.find((r) => r.series === series)?.unsure ? { unsure: rows.find((r) => r.series === series).unsure } : {}), // the signals Presage was not sure of, left out of this pass
      breath: binned(by[breathCh], t0, t1),
      skin: binned(by.eda, t0, t1),
      blinks: by.blink.filter((s, k, a) => s.on && s.t >= t0 && s.t < t1 && !(a[k - 1]?.on)).map((s) => Math.round((s.t - t0) / 10) * 10),
      heart: inWindow(ctx.beats, t0, 0, t1 - t0).map((b) => [Math.round((b.t - t0) / 10) * 10, Math.round(600000 / b.ibi) / 10]),
      marks: ps.map((p) => {
        const r = rowByI.get(p.i);
        return { i: p.i, card: p.card, at: p.shownAt - t0, buffer: !!p.buffer, retry: !!p.retry, valid: p.buffer ? false : (r?.valid ?? false), why: r?.why ?? [] };
      }),
    };
  });

  let tell = null;
  if (guess) {
    const scored = presentationScores(rows, weights);
    const mine = scored.filter((x) => x.row.card === guess && x.score != null).sort((a, b) => b.score - a.score)[0];
    if (mine) {
      const r = mine.row;
      const others = rows.filter((o) => o.series === r.series && o.valid && o.card !== guess);
      const pass = passes.find((p) => p.series === r.series);
      const name = cardById(guess)?.name ?? guess;
      tell = {
        i: r.i,
        series: r.series,
        at: r.shownAt - (pass ? start + pass.start : start),
        clock: clock(r.shownAt - start),
        signal: mine.lead,
        sentence: `When the ${name} came up in the ${ORDINAL[r.series - 1] ?? `pass ${r.series}`} pass, ${clause(mine.lead, r, others)}.`,
      };
    }
  }
  // noPulse: when, on the sheet's clock, the cards stopped waiting for a pulse that kept stopping
  return { passes, tell, binMs: BIN_MS, breath: breathCh, ...(noPulseAt ? { noPulse: clock(noPulseAt - start) } : {}) };
}
