// What to tell the player about the camera, from what the SDK is saying now.
//
// The SDK repeats its status with every frame, about 30 times a second, and near the edge of
// the picture it flips between "chest not in view" and "fine" several times in one second
// (results/sdk-notes.md). Said as it comes, that would flicker; kept for good, it would be
// stale advice. So a complaint stands for a moment after the SDK last made it, then goes.

export const CODE = { ok: 0, noFace: 1, manyFaces: 2, tooDark: 5, chest: 7, faceTurned: 17 };
// the complaints that say what to fix when a trace has stopped
export const TROUBLE = new Set([CODE.noFace, CODE.manyFaces, CODE.chest, CODE.faceTurned]);
export const SAID_MS = 1500;
export const GONE_MS = 3000; // a trace that has sent nothing for this long has stopped
const FRAMING = 'Sit back so I can see your face and the top of your chest.';

// said: the SDK's last complaint, { code, hint, at }. The one that still stands, or null.
// heard: when the SDK last said anything. If it has said nothing since the complaint, the
// complaint still stands: silence is not "I can see you".
export const standing = (said, now, heard = Infinity) => (said && (now - said.at <= SAID_MS || heard <= said.at) ? said : null);

// The last such complaint, and how long the SDK has kept it up: `since` is the first report of a
// run with no other report in between, `over` is true once something else was said.
export function note(trouble, { code, hint }, now) {
  if (TROUBLE.has(code)) return { code, hint: hint ?? '', at: now, since: trouble && !trouble.over ? trouble.since : now };
  return trouble && { ...trouble, over: true };
}

export const lostHeart = (arrival, now) => now - (arrival.ap ?? 0) >= GONE_MS;
export const lostBreath = (arrival, now) => now - (arrival.chest ?? 0) >= GONE_MS;
// The face mesh, once there has been one. A warning about the chest pauses it too for as long as
// it stands (results/sdk-notes.md), and a card shown without it is never scored.
export const lostFace = (arrival, now) => arrival.head != null && now - arrival.head >= GONE_MS;

// A warning is not a loss. In my first live run the SDK asked for more of my chest on and off for
// 20 s while the chest trace never paused, and it was the pulse that such a warning cost
// (results/sdk-notes.md). So the traces decide, and a warning only does when it is about the face
// and the SDK has kept it up for as long as a trace may be silent.
export const lasting = (trouble, now) => !!trouble && !trouble.over && trouble.code !== CODE.chest && now - trouble.since >= GONE_MS;

// What the card on the screen needs to its last second: the chest trace arriving, the pulse
// waveform too unless the cards have waited for it long enough (noPulse), and no standing
// complaint about the face. The mesh matters only while the card is up, so the server checks that
// once, by the scorer's own rule (faceSeen in src/features.js).
export function healthy({ arrival, trouble, noPulse }, now) {
  return (!!noPulse || !lostHeart(arrival, now)) && !lostBreath(arrival, now) && !lasting(trouble, now);
}

// What the next card needs before it comes up: all of that, and the face mesh.
export const ready = (s, now) => healthy(s, now) && !lostFace(s.arrival, now);

// One warning can cost the pulse for a quarter of a minute, breathing going on all the while. The
// cards wait for it, for up to this long over the whole reading. After that they go on without it:
// a reading with a gap in its pulse beats no reading.
export const PULSE_WAIT_MS = 60000;
export const onlyPulse = ({ arrival, trouble }, now) => lostHeart(arrival, now) && !lostBreath(arrival, now) && !lostFace(arrival, now) && !lasting(trouble, now);

// While the cards wait: what is missing, and what to do about it. Asked again twice a second,
// so the words change as the player moves.
export function holdWords({ arrival, trouble, said, heard, noPulse }, now, hasPage = true) {
  if (!hasPage) return { lost: 'page', hint: '' };
  const seen = standing(trouble, now, heard), fit = ready({ arrival, trouble, noPulse }, now);
  if (fit && lostHeart(arrival, now)) return { lost: 'without', hint: '' };
  if (!seen && fit) return { lost: 'back', hint: '' };
  const heart = lostHeart(arrival, now), breath = lostBreath(arrival, now);
  const lost = seen ? (seen.code === CODE.chest ? 'chest' : 'face') : lostFace(arrival, now) ? 'face' : heart && breath ? 'both' : breath ? 'breath' : 'heart';
  return { lost, hint: (seen ?? standing(said, now, heard))?.hint || FRAMING };
}

// Before the first card: the pulse needs an unbroken stretch of face and chest to begin, and
// nothing on the screen says so while the SDK has no complaint.
export const PULSE_LATE_MS = 45000;
export const settleHint = (s, now) => {
  const since = now - s.startedAt;
  if (since >= PULSE_LATE_MS && lostHeart(s.arrival, now)) return 'I need your face and the top of your chest in view for about fifteen seconds without a break before I can find your pulse. A little more light helps too.';
  if (since >= UNSURE_LATE_MS && !lostBreath(s.arrival, now) && !breathSure(s, now)) return "I can see your chest move, but I'm not sure yet that it's your breathing. Keep still and breathe as you usually do.";
  return '';
};
// Presage marks every breathing sample with whether it is sure of it. Settling waits for that too.
export const UNSURE_LATE_MS = 30000;
export const breathSure = ({ sureAt }, now) => sureAt != null && now - sureAt < GONE_MS;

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
