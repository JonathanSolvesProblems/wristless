// The simulated sensor loses the pulse the way the real one did in my first live run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSimulated, parseDrops, PULSE_BACK_MS } from '../src/simulate.js';

test('a warning about the chest costs the pulse and the skin estimate, never the breathing', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_700_000_000_000 });
  const start = Date.now(), got = [], codes = [];
  const s = startSimulated({ truth: 'QH', warns: [{ from: 20, to: 20.5 }, { from: 30, to: 30.2 }], onSamples: (xs) => got.push(...xs.map((x) => ({ ...x, came: Date.now() }))), onValidation: (v) => codes.push([Date.now() - start, v.code]) });
  for (let k = 0; k < 600; k++) t.mock.timers.tick(100);
  s.stop();
  const of = (ch) => got.filter((x) => x.ch === ch).map((x) => ({ t: (x.t - start) / 1000, came: (x.came - start) / 1000 }));
  const longest = (xs) => Math.max(...xs.slice(1).map((x, i) => x.t - xs[i].t));
  assert.ok(longest(of('chest')) < 0.05, 'breathing goes on');
  const mesh = of('head'), hole = mesh.findIndex((x, i) => i > 0 && x.t - mesh[i - 1].t > 0.1);
  assert.ok(Math.abs(mesh[hole - 1].t - 20) < 0.1 && Math.abs(mesh[hole].t - 20.5) < 0.1, 'the face mesh pauses while the warning stands');
  for (const ch of ['ap', 'eda']) {
    const xs = of(ch), k = xs.findIndex((x, i) => i > 0 && x.t - xs[i - 1].t > 1);
    assert.ok(Math.abs(xs[k - 1].t - 20) < 0.1, `${ch} ends with the first warning`);
    // the second warning starts the wait again; then the block reaches back to when that one ended
    assert.ok(Math.abs(xs[k].t - 30.2) < 0.1, `${ch} begins again where the second warning ended (${xs[k].t})`);
    assert.ok(Math.abs(xs[k].came - 30.2 - PULSE_BACK_MS / 1000) < 0.2, `${ch} arrives late (${xs[k].came})`);
    assert.ok(longest(xs.slice(k)) < 0.05);
    assert.ok(xs.every((x, i) => i === 0 || x.t > xs[i - 1].t), 'in order');
  }
  assert.deepEqual([...new Set(codes.map(([, c]) => c))], [0, 7]);
  assert.throws(() => parseDrops('20', 'SIM_WARN'), /SIM_WARN/);
});
