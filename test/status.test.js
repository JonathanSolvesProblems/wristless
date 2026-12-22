import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdWords, healthy, standing, endsReading, sdkStopped, cannotStart, SAID_MS } from '../src/status.js';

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

test('a warning that flickers with every frame stands until it has been quiet for a moment', () => {
  const blip = said(7, 'Place more of the chest in view.', SAID_MS - 1);
  assert.equal(healthy({ arrival: flowing, trouble: blip }, now), false);
  assert.equal(healthy({ arrival: flowing, trouble: { ...blip, at: now - SAID_MS - 1 } }, now), true);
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
