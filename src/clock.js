// The clock a reading runs on.
//
// A computer's clock is corrected while it runs. Over a month mine was moved by a second or more
// about once a day, and once by 5.7 s in the middle of a test. The SDK's times don't move with it:
// in my first live run its frames were spaced as evenly as the camera takes them, however late
// they arrived. So a correction during a reading would put every later card seconds away from the
// signals it caused. This clock is set from the computer's when a reading starts, and after that
// it only counts.
let base = Date.now() - performance.now();
export const setClock = () => { base = Date.now() - performance.now(); };
export const clock = () => Math.round(base + performance.now());

export const SHOWN_LATE_MS = 1500; // a page that tells me about a card later than this was not showing it
const AGREE_MS = 50;

// When a card came up on the screen. The page says so in its own time, which is mine too unless
// the computer's clock was corrected since. It can only have happened between my sending the card
// and my hearing about it, so a stamp from outside that is on another clock, and the moment I
// heard stands (a few ms later). null: I heard too late for the page to have been showing it.
export function shownTime(sentAt, said, heard) {
  if (heard - sentAt > SHOWN_LATE_MS) return null;
  return Number.isFinite(said) && said >= sentAt - AGREE_MS && said <= heard + AGREE_MS ? said : heard;
}

// Have the SDK's clock and mine come apart? It should not happen, but if it did every later card
// would be scored on the wrong seconds. Every frame's status message carries the SDK's own time,
// and in my first live run each of the 1,644 reached me within 0.3 s of it. So when every one of
// them, for five seconds, is off by more than a second either way, it is the clock and not a delay.
// `lags` is this reading's own list, [when I heard it, how far off it was].
export const APART_MS = 1000, APART_FOR_MS = 5000;
export function clocksApart(lags, t, heard) {
  if (!Number.isFinite(t)) return false;
  lags.push([heard, heard - t]);
  while (lags[0][0] < heard - APART_FOR_MS) lags.shift();
  return heard - lags[0][0] >= APART_FOR_MS * 0.9 && lags.every(([, off]) => Math.abs(off) > APART_MS);
}
