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
// heard: when the SDK last said anything. If it has said nothing since the complaint, the
// complaint still stands: silence is not "I can see you".
export const standing = (said, now, heard = Infinity) => (said && (now - said.at <= SAID_MS || heard <= said.at) ? said : null);

export const lostHeart = (arrival, now) => now - (arrival.ap ?? 0) >= GONE_MS;
export const lostBreath = (arrival, now) => now - (arrival.chest ?? 0) >= GONE_MS;

// Everything a card needs: the pulse waveform and the chest trace arriving, and no complaint
// that says they are about to stop.
export function healthy({ arrival, trouble }, now) {
  return !lostHeart(arrival, now) && !lostBreath(arrival, now) && !standing(trouble, now);
}

// While the cards wait: what is missing, and what to do about it. Asked again twice a second,
// so the words change as the player moves.
export function holdWords({ arrival, trouble, said, heard }, now, hasPage = true) {
  if (!hasPage) return { lost: 'page', hint: '' };
  const seen = standing(trouble, now, heard);
  if (!seen && healthy({ arrival, trouble }, now)) return { lost: 'back', hint: '' };
  const heart = lostHeart(arrival, now), breath = lostBreath(arrival, now);
  const lost = seen ? (seen.code === CODE.chest ? 'chest' : 'face') : heart && breath ? 'both' : breath ? 'breath' : 'heart';
  return { lost, hint: (seen ?? standing(said, now, heard))?.hint || FRAMING };
}

// SDK errors that end a reading, in words the player can act on. The others are shown and the
// reading goes on: if the traces stop, the cards wait for them anyway. Whatever the code, the
// SDK's processingStatus says when its session is over for good (SDK_DEAD).
export const SDK_DEAD = 5; // ProcessingStatus.kError: only a new session gets out of it
const ENDS = {
  2: 'Presage did not accept the key in .env. Check it there, then start me again.',
  4: 'The Presage key has no credits left. Add some to your Presage account, then try again.',
  7: 'The camera stopped sending its picture. If another app took it, close that app and try again.',
  14: 'The camera sent its picture too slowly to read you. More light helps, and so does closing whatever else is keeping the laptop busy.',
};
const UNREACHED = "I couldn't reach Presage to check the key. Check the internet connection, then try again.";
const unreached = (code) => code === 5 || code === 6;
const inItsWords = (message) => String(message ?? '').trim().replace(/\.$/, '');
// the SDK's session is over and no code above says why: give its own words
export const sdkStopped = (e) => endsReading({ ...e, retryable: false }) ?? `The camera reader stopped working${inItsWords(e.message) ? ` (${inItsWords(e.message)})` : ''}. Try again, and if it happens twice, close me and start me again.`;
export function endsReading(e) {
  if (e.code === 8) return sdkStopped({ message: e.message }); // processing failed: the session is over
  return ENDS[e.code] ?? (unreached(e.code) && !e.retryable ? UNREACHED : null);
}
// what the SDK threw instead of starting. A camera that never opened is not one that stopped.
export function cannotStart({ code, message }) {
  if (code === 2 || code === 4) return ENDS[code];
  if (unreached(code)) return UNREACHED;
  return `I couldn't open the camera: ${inItsWords(message)}. If another app is using it, close that app and try again.`;
}
