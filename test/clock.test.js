// A computer's clock gets corrected, now and then by seconds, and a reading must not notice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, setClock, shownTime, clocksApart, SHOWN_LATE_MS } from '../src/clock.js';

test('a correction of the computer\'s clock does not move the reading\'s clock', (t) => {
  const real = Date.now, from = real();
  setClock();
  const before = clock(), to = real(); // a busy computer can pause for a while between any two of these
  t.after(() => { Date.now = real; setClock(); });
  assert.ok(before >= from - 50 && before <= to + 50, 'it starts from the computer\'s time');
  Date.now = () => real() + 5700;
  assert.ok(clock() - before < 3000, 'and then only counts');
  setClock(); // the next reading starts from the corrected time
  assert.ok(Math.abs(clock() - real() - 5700) < 3000);
});

test('a card came up between my sending it and my hearing of it, whatever the page\'s clock says', () => {
  const sent = 1_000_000, heard = sent + 40;
  assert.equal(shownTime(sent, sent + 33, heard), sent + 33, 'clocks that agree: the page knows best');
  assert.equal(shownTime(sent, sent + 33 + 5700, heard), heard, 'the page\'s clock was corrected forward');
  assert.equal(shownTime(sent, sent + 33 - 1500, heard), heard, 'or back');
  assert.equal(shownTime(sent, undefined, heard), heard);
  assert.equal(shownTime(sent, sent + 33, sent + SHOWN_LATE_MS + 1), null, 'a tab that was asleep was not showing it');
});

test('the SDK\'s clock and mine coming apart is noticed, either way, and a delay is not that', () => {
  const T = 1_000_000;
  // 30 frames a second for 20 s; off(ms) says how far behind the frame's own time I hear it. When is it noticed?
  const run = (off) => { const lags = []; for (let ms = 0; ms < 20_000; ms += 32) { const d = off(ms); if (clocksApart(lags, T + ms - d, T + ms)) return ms; } return null; };
  assert.equal(run(() => 17), null);
  assert.equal(run((ms) => (ms % 320 ? 17 : 270)), null);
  assert.equal(run((ms) => (ms > 8000 && ms < 11_000 ? 3000 : 17)), null, 'three seconds of a busy computer');
  for (const jump of [2300, -2300, 5700]) { const at = run((ms) => (ms < 8000 ? 17 : 17 + jump)); assert.ok(at >= 12_000 && at <= 13_100, `${jump}: ${at}`); }
  const start = run(() => 2300); assert.ok(start >= 4000 && start <= 5100, 'apart from the very start');
  assert.equal(clocksApart([], null, T), false, 'a message with no time on it says nothing');
});
