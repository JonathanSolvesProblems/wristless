// The reader: from per-card reactions to a named card.
//
// Scoring follows the Concealed Information Test: reactions are compared only within
// one pass through the cards (so a calm minute and a tense minute do not mix), each
// signal is standardised across the cards in that pass, averaged over passes, and the
// signals are combined with fixed weights. The card with the strongest combined reaction
// is named. Lykken's original points (2 for the biggest reaction in a pass, 1 for the
// second) are computed alongside as a check.
import { channels, readingContext, presentationFeatures, leaveOutUnsure, FEATURE_KEYS } from './features.js';

// The signals come from the published studies (post/sources.md). The weights are my own plain choice,
// not fitted to anyone: 1 each, half for blinks and the face. Frozen at tag reading-freeze before any
// live reading; a change after that moves the tag, and every reading before it becomes pilot.
export const WEIGHTS = {
  chestSuppression: 1,
  bellySuppression: 1,
  heartSlowing: 1,
  skinRise: 1,
  blinkHold: 0.5,
  faceFlicker: 0.5,
};

const mean = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;
const sd = (xs) => { const m = mean(xs); return Math.sqrt(xs.reduce((p, c) => p + (c - m) ** 2, 0) / xs.length); };

/** Features for every scored presentation of a reading. */
export function featureRows({ samples, presentations }) {
  const by = channels(samples);
  const ctx = readingContext(by);
  const rows = presentations
    .filter((p) => !p.buffer && Number.isFinite(p.shownAt))
    .map((p) => {
      const f = presentationFeatures(by, p.shownAt, ctx);
      // the live reader saw the pulse waveform or chest trace drop during this card's window
      // or no page put it on screen (closed, refreshed, in the background)
      if (p.interrupted) { f.valid = false; f.why = [...f.why, p.unseen ? 'not on screen' : 'signal lost']; }
      return { i: p.i, series: p.series, card: p.card, shownAt: p.shownAt, retry: !!p.retry, ...f };
    });
  leaveOutUnsure(rows, by);
  return { rows, ctx, by };
}

/**
 * Per-card standardised scores. Returns { perFeature: {key: {card: meanZ}}, lykken: {key: {card: points}} }.
 * A presentation marked invalid contributes nothing; a feature with fewer than three valid
 * cards in a pass, or no spread, is skipped for that pass.
 */
export function cardScores(rows, cards) {
  const perFeature = {}, lykken = {};
  for (const k of FEATURE_KEYS) {
    const acc = Object.fromEntries(cards.map((c) => [c, []]));
    const pts = Object.fromEntries(cards.map((c) => [c, 0]));
    const seriesIds = [...new Set(rows.map((r) => r.series))];
    for (const s of seriesIds) {
      const rs = rows.filter((r) => r.series === s && r.valid && r.values[k] != null);
      if (rs.length < 3) continue;
      const vals = rs.map((r) => r.values[k]);
      const m = mean(vals), d = sd(vals);
      if (!(d > 0)) continue;
      for (const r of rs) acc[r.card]?.push((r.values[k] - m) / d);
      const sorted = rs.slice().sort((a, b) => b.values[k] - a.values[k]);
      if (sorted[0]) pts[sorted[0].card] += 2;
      if (sorted[1]) pts[sorted[1].card] += 1;
    }
    perFeature[k] = Object.fromEntries(cards.map((c) => [c, acc[c].length ? mean(acc[c]) : null]));
    lykken[k] = pts;
  }
  return { perFeature, lykken };
}

/** Combine features with weights; features with no score for a card are left out of its sum. */
export function combine(perFeature, cards, weights = WEIGHTS) {
  const out = {};
  for (const c of cards) {
    let s = 0, w = 0;
    for (const [k, wk] of Object.entries(weights)) {
      const z = perFeature[k]?.[c];
      if (z == null || !wk) continue;
      s += wk * z; w += wk;
    }
    out[c] = w ? s / w : null;
  }
  return out;
}

export function rank(scores) {
  return Object.entries(scores).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]).map(([card, score]) => ({ card, score }));
}

/**
 * Read a finished reading. Returns the named card, the ranking, the margin over the
 * runner-up, what each signal alone would have said, and the void passes with reasons.
 */
export function read({ samples, presentations, cards, weights = WEIGHTS }) {
  const { rows, ctx } = featureRows({ samples, presentations });
  const { perFeature, lykken } = cardScores(rows, cards);
  const combined = combine(perFeature, cards, weights);
  const ranking = rank(combined);
  const bySignal = Object.fromEntries(FEATURE_KEYS.map((k) => [k, rank(perFeature[k])[0]?.card ?? null]));
  const lykkenTotal = Object.fromEntries(cards.map((c) => [c, FEATURE_KEYS.reduce((p, k) => p + (weights[k] ?? 0) * (lykken[k][c] ?? 0), 0)]));
  return {
    guess: ranking[0]?.card ?? null,
    margin: ranking.length > 1 ? ranking[0].score - ranking[1].score : null,
    ranking,
    bySignal,
    lykkenGuess: rank(lykkenTotal)[0]?.card ?? null,
    perFeature,
    voids: rows.filter((r) => !r.valid).map((r) => ({ i: r.i, card: r.card, why: r.why })),
    signal: { beats: ctx.beats.length, rates: Object.fromEntries(Object.entries(ctx.rates).map(([k, v]) => [k, Math.round(v * 10) / 10])) },
    rows,
  };
}
