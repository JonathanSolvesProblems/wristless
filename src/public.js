// What of a saved reading may leave this laptop, and in what shape.
//
// The page on this laptop shows a reading through publicView (no raw samples, no camera,
// nothing but the answer, the sheet and the card once it is told). The public library
// carries the same view, plus the samples packed small so anyone can re-score it, with
// every time counted from the start of the reading: the date stays, the time of day goes.
import { randomBytes } from 'node:crypto';
import { buildSheet } from './sheet.js';

export function publicView(s, { library = false } = {}) {
  const sheet = s.sheet ?? buildSheet({ samples: s.samples, presentations: (s.presentations ?? []).filter(Boolean), rows: s.rows ?? [], guess: s.answer.guess, noPulseAt: s.noPulseAt });
  const player = library ? (s.share?.withName ? s.player || null : null) : s.player || null;
  if (library && !/^[0-9a-f]{10}$/.test(s.libraryId ?? '')) throw new Error(`Reading ${s.id} has no library id; share it again from the reveal.`);
  return {
    id: library ? s.libraryId : s.id,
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
    ...(s.outside ? { outside: true } : {}),
    shared: !!s.share,
    ...(library ? {} : { copied: !!s.libraryId }), // shared at least once, so a copy may be online
  };
}

/**
 * A short public name for a reading, drawn at random the first time its player shares it and
 * kept with the reading after that. It is not derived from the reading's own id, which is the
 * time it started: a hash of that could be reversed by trying every millisecond of the day.
 */
export const newLibraryId = () => randomBytes(5).toString('hex');

const round = (v, d = 5) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
// numbers inside a sample's own objects (expression scores) to the same precision
const roundIn = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? round(x) : x])) : v);

/**
 * Samples as columns, one set per channel: every field a sample has (v, on, stable, conf,
 * expression scores, head pose...) keeps its own column, and times are counted from t0 in
 * whole microseconds (the SDK stamps frames to the microsecond), stored as differences.
 * Hundredths of a millisecond, and onsets to the whole millisecond, moved a sample across a
 * window edge often enough to change the re-scored card in 2 to 3 of 300 simulated readings.
 * The head's `size`, the distance between the eye corners in pixels, is left out: the score never
 * reads it, and a measurement of someone's face has no place on a public page.
 */
export function packSamples(samples, t0) {
  const ch = {};
  const last = {};
  for (const x of samples) {
    const c = (ch[x.ch] ??= { n: 0, dt: [], cols: {} });
    const T = Math.round((x.t - t0) * 1000);
    c.dt.push(T - (last[x.ch] ?? 0)); last[x.ch] = T;
    for (const [k, v] of Object.entries(x)) {
      if (k === 'ch' || k === 't' || (x.ch === 'head' && k === 'size') || v === undefined) continue;
      (c.cols[k] ??= Array(c.n).fill(null)).push(typeof v === 'number' ? round(v) : roundIn(v));
    }
    c.n++;
    for (const col of Object.values(c.cols)) if (col.length < c.n) col.push(null);
  }
  return { unit: 'us', ch };
}

export function unpackSamples(packed) {
  if (packed.unit !== 'us') throw new Error(`Unknown time unit ${packed.unit}.`);
  const out = [];
  for (const [name, c] of Object.entries(packed.ch)) {
    let T = 0;
    for (let i = 0; i < c.n; i++) {
      T += c.dt[i];
      const x = { ch: name, t: T / 1000 };
      for (const [k, col] of Object.entries(c.cols)) if (col[i] != null) x[k] = col[i];
      out.push(x);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Presentations with their times counted from t0, to the microsecond like the samples. */
export function relativePresentations(presentations, t0) {
  return presentations.filter(Boolean).map((p) => {
    const q = { ...p };
    for (const k of ['sentAt', 'shownAt']) if (Number.isFinite(q[k])) q[k] = Math.round((q[k] - t0) * 1000) / 1000;
    return q;
  });
}
