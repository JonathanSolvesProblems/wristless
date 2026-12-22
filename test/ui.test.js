import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WINDOWS } from '../src/features.js';

// The page can't import src/, so the reveal keeps its own copy of the windows it may ring in.
test('the reveal rings a moment only where the score looked for one', () => {
  const m = fs.readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8').match(/const RING = \{ skin: (\[\d+, \d+\]), heart: (\[\d+, \d+\]) \};/);
  assert.ok(m, 'RING not found in ui/app.js');
  assert.deepEqual(JSON.parse(m[1]), WINDOWS.edaPost);
  assert.deepEqual(JSON.parse(m[2]), WINDOWS.hrPost);
});
