import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WINDOWS } from '../src/features.js';
import { cloudOf } from '../src/cloud.js';

// The page can't import src/, so the reveal keeps its own copy of the windows it may ring in.
test('the reveal rings a moment only where the score looked for one', () => {
  const m = fs.readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8').match(/const RING = \{ skin: (\[\d+, \d+\]), heart: (\[\d+, \d+\]) \};/);
  assert.ok(m, 'RING not found in ui/app.js');
  assert.deepEqual(JSON.parse(m[1]), WINDOWS.edaPost);
  assert.deepEqual(JSON.parse(m[2]), WINDOWS.hrPost);
});

// the consent box says where the numbers are saved, so it has to know when that folder is copied away
test('a folder inside a cloud drive is named, any other is not', () => {
  assert.equal(cloudOf('C:\\Users\\a\\OneDrive\\Desktop\\wristless\\tmp\\sessions'), 'OneDrive');
  assert.equal(cloudOf('C:\\Users\\a\\OneDrive - Some Company\\wristless'), 'OneDrive');
  assert.equal(cloudOf('/Users/a/Library/Mobile Documents/com~apple~CloudDocs/wristless'), 'iCloud Drive');
  assert.equal(cloudOf('G:\\My Drive\\wristless'), 'Google Drive');
  assert.equal(cloudOf('/Users/a/Library/CloudStorage/OneDrive-Personal/wristless'), 'OneDrive');
  assert.equal(cloudOf('C:\\Users\\a\\Dropbox (Personal)\\wristless'), 'Dropbox');
  assert.equal(cloudOf('/home/a/projects/onedrive-client/tmp'), null);
  assert.equal(cloudOf('C:\\dev\\wristless\\tmp\\sessions'), null);
});

// The line above the cards says which pass this is. A line that changed inside a pass would give one card a
// different screen from the other five, so it may only follow the pass, never the card.
test('the line above the cards follows the pass and nothing else', () => {
  const page = fs.readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const body = page.match(/const PASS_LINE = [\s\S]*?\n\}\n/)?.[0];
  assert.ok(body, 'setLine not found in ui/app.js');
  const still = { textContent: '' };
  const setLine = new Function('$', 'cueTimer', `${body}; return setLine;`)(() => still, 0);
  const seen = [0, 1, 1, 2, 2, 3, 3, undefined].map((series) => { setLine(series); return still.textContent; });
  assert.deepEqual(seen, ['Give nothing away. Stay still.', 'Give nothing away. Stay still.', 'Give nothing away. Stay still.', 'Second pass. Same six cards, new order.', 'Second pass. Same six cards, new order.', "Last pass. Then it's my turn.", "Last pass. Then it's my turn.", 'Give nothing away. Stay still.']);
  assert.deepEqual([...page.matchAll(/(?<!function )setLine\((.*?)\);/g)].map((m) => m[1]), ['ev.series?.[ev.done ?? 0]', 'ev.series']);
});
