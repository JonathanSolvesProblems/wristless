// What to tell the player about the camera, from what the SDK is saying now.
//
// The SDK repeats its status with every frame, about 30 times a second, and near the edge of
// the picture it flips between "chest not in view" and "fine" several times in one second
// (results/sdk-notes.md). Said as it comes, that would flicker; kept for good, it would be
// stale advice. So a complaint stands for a moment after the SDK last made it, then goes.

export const CODE = { ok: 0, noFace: 1, manyFaces: 2, tooDark: 5, chest: 7, faceTurned: 17 };
// the complaints that mean the traces are about to stop, or have
export const TROUBLE = new Set([CODE.noFace, CODE.manyFaces, CODE.chest, CODE.faceTurned]);
export const SAID_MS = 1500;
export const GONE_MS = 3000; // a trace that has sent nothing for this long has stopped
const FRAMING = 'Sit back so I can see your face and the top of your chest.';

// said: the SDK's last complaint, { code, hint, at }. The one that still stands, or null.
export const standing = (said, now) => (said && now - said.at <= SAID_MS ? said : null);

export const lostHeart = (arrival, now) => now - (arrival.ap ?? 0) >= GONE_MS;
export const lostBreath = (arrival, now) => now - (arrival.chest ?? 0) >= GONE_MS;

// Everything a card needs: the pulse waveform and the chest trace arriving, and no complaint
// that says they are about to stop.
export function healthy({ arrival, trouble }, now) {
  return !lostHeart(arrival, now) && !lostBreath(arrival, now) && !standing(trouble, now);
}

// While the cards wait: what is missing, and what to do about it. Asked again twice a second,
// so the words change as the player moves.
export function holdWords({ arrival, trouble, said }, now, hasPage = true) {
  if (!hasPage) return { lost: 'page', hint: '' };
  if (healthy({ arrival, trouble }, now)) return { lost: 'back', hint: '' };
  const seen = standing(trouble, now), heart = lostHeart(arrival, now), breath = lostBreath(arrival, now);
  const lost = seen ? (seen.code === CODE.chest ? 'chest' : 'face') : heart && breath ? 'both' : breath ? 'breath' : 'heart';
  return { lost, hint: (seen ?? standing(said, now))?.hint || FRAMING };
}

// SDK errors that end a reading, in words the player can act on. The others are shown and the
// reading goes on: if the traces stop, the cards wait for them anyway.
const ENDS = {
  2: 'Presage did not accept the key in .env. Check it there, then start me again.',
  4: 'The Presage key has no credits left. Add some to your Presage account, then try again.',
  7: 'The camera stopped sending its picture. If another app took it, close that app and try again.',
  14: 'The camera sent its picture too slowly to read you. More light helps, and so does closing whatever else is keeping the laptop busy.',
};
const UNREACHED = "I couldn't reach Presage to check the key. Check the internet connection, then try again.";
export function endsReading({ code, retryable }) {
  return ENDS[code] ?? ((code === 5 || code === 6) && !retryable ? UNREACHED : null);
}
