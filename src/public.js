// What of a saved reading may leave this laptop, and in what shape.
//
// The page on this laptop shows a reading through publicView (no raw samples, no camera,
// nothing but the answer, the sheet and the card once it is told). The public library
// carries the same view, plus the samples packed small so anyone can re-score it, with
// every time counted from the start of the reading: the date stays, the time of day goes.
import { createHash } from 'node:crypto';
import { buildSheet } from './sheet.js';

export function publicView(s, { library = false } = {}) {
  const sheet = s.sheet ?? buildSheet({ samples: s.samples, presentations: (s.presentations ?? []).filter(Boolean), rows: s.rows ?? [], guess: s.answer.guess });
  const player = library ? (s.share?.withName ? s.player || null : null) : s.player || null;
  return {
    id: library ? libraryId(s.id) : s.id,
    simulated: !!s.simulated,
    player,
    cards: s.cards,
    guess: s.answer.guess,
    ranking: s.answer.ranking,
    margin: s.answer.margin,
    bySignal: s.answer.bySignal,
    voids: s.answer.voids,
    sheet,
    truth: s.truth?.card ?? null,
    shared: !!s.share,
  };
}

/** A short public name for a reading that does not give away when it was taken. */
export const libraryId = (id) => createHash('sha256').update(String(id)).digest('hex').slice(0, 10);

const round = (v, d = 5) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
// numbers inside a sample's own objects (expression scores) to the same precision
const roundIn = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? round(x) : x])) : v);

/**
 * Samples as columns, one set per channel: every field a sample has (v, on, stable, conf,
 * expression scores, head pose...) keeps its own column, and times are counted from t0 in
 * hundredths of a millisecond, the SDK's own precision, stored as differences.
 */
export function packSamples(samples, t0) {
  const ch = {};
  const last = {};
  for (const x of samples) {
    const c = (ch[x.ch] ??= { n: 0, dt: [], cols: {} });
    const T = Math.round((x.t - t0) * 100);
    c.dt.push(T - (last[x.ch] ?? 0)); last[x.ch] = T;
    for (const [k, v] of Object.entries(x)) {
      if (k === 'ch' || k === 't' || v === undefined) continue;
      (c.cols[k] ??= Array(c.n).fill(null)).push(typeof v === 'number' ? round(v) : roundIn(v));
    }
    c.n++;
    for (const col of Object.values(c.cols)) if (col.length < c.n) col.push(null);
  }
  return { unit: 'ms/100', ch };
}

export function unpackSamples(packed) {
  const out = [];
  for (const [name, c] of Object.entries(packed.ch)) {
    let T = 0;
    for (let i = 0; i < c.n; i++) {
      T += c.dt[i];
      const x = { ch: name, t: T / 100 };
      for (const [k, col] of Object.entries(c.cols)) if (col[i] != null) x[k] = col[i];
      out.push(x);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Presentations with their times counted from t0. */
export function relativePresentations(presentations, t0) {
  return presentations.filter(Boolean).map((p) => {
    const q = { ...p };
    for (const k of ['sentAt', 'shownAt']) if (Number.isFinite(q[k])) q[k] = Math.round(q[k] - t0);
    return q;
  });
}
