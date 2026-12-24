import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdWords, healthy, ready, note, onlyPulse, settleHint, standing, endsReading, sdkStopped, cannotStart, SAID_MS, GONE_MS, PULSE_LATE_MS, UNSURE_LATE_MS, breathSure } from '../src/status.js';

const now = 1_000_000;
const flowing = { ap: now - 100, chest: now - 100 };
const silent = { ap: now - 9000, chest: now - 9000 };
const said = (code, hint, ago) => ({ code, hint, at: now - ago });

test('the hold gives the advice the SDK is giving now, not the last one it ever gave', () => {
  const light = said(5, 'Increase light on face.', 40000), chest = said(7, 'Place more of the chest in view.', 100);
  // forty seconds ago it asked for more light; now it cannot see the chest
  assert.deepEqual(holdWords({ arrival: silent, trouble: chest, said: chest }, now), { lost: 'chest', hint: 'Place more of the chest in view.' });
  // nothing said lately: my own framing advice, not the stale line about the light
  assert.deepEqual(holdWords({ arrival: silent, trouble: null, said: light }, now), { lost: 'both', hint: 'Sit back so I can see your face and the top of your chest.' });
  // a dark room, said just now, with the traces stopped
  assert.equal(holdWords({ arrival: silent, trouble: null, said: said(5, 'Increase light on face.', 200) }, now).hint, 'Increase light on face.');
});

test('the hold names what is missing, and says when it is back', () => {
  const none = { trouble: null, said: null };
  assert.equal(holdWords({ arrival: { ...flowing, ap: 0 }, ...none }, now).lost, 'heart');
  assert.equal(holdWords({ arrival: { ...flowing, chest: 0 }, ...none }, now).lost, 'breath');
  const face = said(1, 'No face.', 0);
  assert.equal(holdWords({ arrival: flowing, trouble: face, said: face }, now).lost, 'face');
  assert.deepEqual(holdWords({ arrival: flowing, ...none }, now), { lost: 'back', hint: '' });
  assert.deepEqual(holdWords({ arrival: silent, ...none }, now, false), { lost: 'page', hint: '' });
});

// the SDK's reports, one every 33 ms, as [code, how many]; what I make of them at the end
const reports = (...runs) => {
  const all = runs.flatMap(([code, n]) => Array(n).fill(code));
  return all.reduce((t, code, k) => note(t, { code, hint: 'x' }, now - (all.length - 1 - k) * 33), null);
};

test('a warning about the chest never costs a card while the traces go on', () => {
  // as in my first live run: on and off for half a minute, then for three seconds without a break
  assert.equal(healthy({ arrival: flowing, trouble: reports([7, 1]) }, now), true);
  assert.equal(healthy({ arrival: flowing, trouble: reports([7, 9], [0, 4], [7, 200]) }, now), true);
  // once a trace has stopped the card is lost, warning or no warning
  assert.equal(healthy({ arrival: { ...flowing, ap: now - GONE_MS }, trouble: null }, now), false);
  assert.equal(healthy({ arrival: { ...flowing, chest: now - GONE_MS }, trouble: null }, now), false);
});

test('a warning about the face counts once it has lasted, not when it flickers', () => {
  for (const code of [1, 2, 17]) {
    assert.equal(healthy({ arrival: flowing, trouble: reports([code, 80]) }, now), true, 'two and a half seconds');
    assert.equal(healthy({ arrival: flowing, trouble: reports([code, 100]) }, now), false, 'over three');
    assert.equal(healthy({ arrival: flowing, trouble: reports([code, 90], [0, 1], [code, 90]) }, now), true, 'one report without it starts the count again');
    assert.equal(healthy({ arrival: flowing, trouble: reports([code, 100], [0, 1]) }, now), true, 'over');
  }
  // the SDK said "no face" once, then nothing at all
  assert.equal(healthy({ arrival: flowing, trouble: note(null, { code: 1 }, now - GONE_MS) }, now), false);
});

test('the cards can go on without the pulse, never without the breathing or the face', () => {
  const noHeart = { ap: 0, chest: now - 100 };
  assert.equal(onlyPulse({ arrival: noHeart, trouble: null }, now), true);
  assert.equal(onlyPulse({ arrival: silent, trouble: null }, now), false);
  assert.equal(onlyPulse({ arrival: noHeart, trouble: reports([1, 100]) }, now), false);
  assert.equal(healthy({ arrival: noHeart, trouble: null, noPulse: true }, now), true);
  assert.equal(healthy({ arrival: silent, trouble: null, noPulse: true }, now), false);
  assert.equal(healthy({ arrival: noHeart, trouble: reports([1, 100]), noPulse: true }, now), false);
  assert.deepEqual(holdWords({ arrival: noHeart, trouble: null, said: null, noPulse: true }, now), { lost: 'without', hint: '' });
});

test('the next card waits while the face mesh is silent, as it is through a standing warning about the chest', () => {
  const noMesh = { ap: now - 100, chest: now - 100, head: now - GONE_MS }, chest = said(7, 'Place more of the chest in view.', 50);
  assert.equal(healthy({ arrival: noMesh, trouble: chest }, now), true, 'the card already shown keeps its breathing and pulse');
  assert.equal(ready({ arrival: noMesh, trouble: chest }, now), false, 'the next one would never be scored');
  assert.equal(ready({ arrival: noMesh, trouble: chest, noPulse: true }, now), false, 'nor would it without the pulse');
  assert.equal(holdWords({ arrival: noMesh, trouble: chest, said: chest, noPulse: true }, now).lost, 'chest', 'said as what the SDK asks for');
  assert.equal(holdWords({ arrival: noMesh, trouble: null, said: null }, now).lost, 'face');
  assert.equal(onlyPulse({ arrival: { ...noMesh, ap: 0 }, trouble: null }, now), false, 'the minute for the pulse does not run meanwhile');
  assert.equal(ready({ arrival: { ...noMesh, head: now - 2500 }, trouble: chest }, now), true);
  assert.equal(ready({ arrival: flowing, trouble: null }, now), true, 'a camera that never gave a mesh is not held for one');
});

test('before the first card, a pulse that is late gets a reason', () => {
  const s = { arrival: { chest: now }, startedAt: now - PULSE_LATE_MS };
  assert.match(settleHint(s, now), /fifteen seconds without a break/);
  assert.equal(settleHint({ ...s, startedAt: now - PULSE_LATE_MS + 1, sureAt: now }, now), '');
  assert.equal(settleHint({ ...s, arrival: flowing, sureAt: now }, now), '');
});

test('before the first card, breathing Presage is not sure of is not breathing I have', () => {
  const s = { arrival: flowing, startedAt: now - UNSURE_LATE_MS };
  assert.equal(breathSure(s, now), false, 'it never was sure');
  assert.equal(breathSure({ ...s, sureAt: now - GONE_MS }, now), false, 'not any more');
  assert.equal(breathSure({ ...s, sureAt: now - GONE_MS + 1 }, now), true);
  assert.match(settleHint(s, now), /not sure yet that it's your breathing/);
  assert.equal(settleHint({ ...s, startedAt: now - UNSURE_LATE_MS + 1 }, now), '', 'it needs half a minute in any case');
  assert.equal(settleHint({ ...s, arrival: { ...flowing, chest: now - GONE_MS } }, now), '', 'no chest trace at all: the SDK says what to do');
});

test('a complaint stands for as long as the SDK says nothing after it', () => {
  const face = said(1, 'No face found.', SAID_MS + 500);
  assert.equal(standing(face, now, now), null, 'it has gone on reporting, without the complaint');
  assert.equal(standing(face, now, face.at), face, 'it has said nothing since');
  // both traces still inside their three seconds, the SDK silent since "no face": not "I have you again"
  assert.equal(holdWords({ arrival: flowing, trouble: face, said: face, heard: face.at }, now).lost, 'face');
  assert.equal(holdWords({ arrival: flowing, trouble: face, said: face, heard: now }, now).lost, 'back');
});

test('whatever the SDK gave as its reason, the player is told something they can act on', () => {
  assert.match(sdkStopped({ code: 4 }), /credits/);
  assert.match(sdkStopped({ code: 5, retryable: true }), /internet/, 'its session is over, so there is no retry to wait for');
  assert.match(sdkStopped({ code: 3, message: 'Bad model.' }), /stopped working \(Bad model\)\. Try again/);
  assert.match(sdkStopped({}), /stopped working\. Try again/);
  // a camera that never opened is not one that stopped
  assert.match(cannotStart({ code: 7, message: 'Device is busy.' }), /couldn't open the camera: Device is busy\. If/);
  assert.match(cannotStart({ code: 2, message: 'x' }), /key/);
  assert.match(cannotStart({ code: 6, message: 'x', retryable: true }), /couldn't reach Presage/);
});

test('an SDK error that ends the session ends the reading, in words the player can act on', () => {
  assert.match(endsReading({ code: 2 }), /key/);
  assert.match(endsReading({ code: 4 }), /credits/);
  assert.match(endsReading({ code: 5, retryable: false }), /internet/);
  assert.match(endsReading({ code: 8, message: 'Pipeline failed.' }), /stopped working \(Pipeline failed\)/);
  assert.equal(endsReading({ code: 5, retryable: true }), null);
  assert.equal(endsReading({ code: 11, retryable: false }), null, 'a gap in the timestamps is not the end');
});
