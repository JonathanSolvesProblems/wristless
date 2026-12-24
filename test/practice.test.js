// The practice sheets on the public page: made up, marked as such everywhere, and never on the shelf.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(ROOT, 'tmp/practice-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function build(name, library) {
  const lib = path.join(dir, `${name}-library`), site = path.join(dir, `${name}-site`);
  fs.mkdirSync(lib, { recursive: true });
  for (const [f, text] of Object.entries(library)) fs.writeFileSync(path.join(lib, f), text);
  const r = spawnSync(process.execPath, ['tools/build-site.js'], { cwd: ROOT, env: { ...process.env, LIBRARY_DIR: lib, SITE_DIR: site }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { lib, site, said: r.stdout, index: json(path.join(site, 'library/index.json')) };
}

test('the page gets practice sheets, listed apart from the shelf and marked as made up', () => {
  const { site, index, lib } = build('empty', {});
  assert.deepEqual(index.readings, [], 'an empty shelf stays empty');
  assert.equal(index.practice.length, 3);
  let missed = 0;
  for (const p of index.practice) {
    assert.deepEqual(Object.keys(p).sort(), ['id', 'level', 'n'], 'the list gives neither card away');
    const s = json(path.join(site, `library/${p.id}.json`));
    assert.equal(s.practice, true); assert.equal(s.simulated, true); assert.equal(s.player, null);
    assert.ok(!('date' in s), 'nobody sat, so there is no day');
    assert.equal(s.sheet.passes.length, 3);
    assert.equal(s.went.length, 18); assert.equal(s.went.at(-1), s.guess);
    if (s.guess !== s.truth) missed++;
  }
  assert.ok(missed >= 1, 'one of them is a card I get wrong, so nobody takes me for a sure thing');
  assert.deepEqual(fs.readdirSync(lib), [], 'and the library itself never holds one');
});

test('with readings on the shelf, the practice sheets change nothing about them', () => {
  const readings = [{ id: 'a0b1c2d3e4', n: 1, player: null, date: '2026-12-24' }];
  const { site, index, said } = build('one', { 'index.json': JSON.stringify({ cards: [], readings }), 'a0b1c2d3e4.json': '{"id":"a0b1c2d3e4"}' });
  assert.deepEqual(index.readings, readings);
  assert.equal(index.practice.length, 3);
  assert.ok(fs.existsSync(path.join(site, 'library/a0b1c2d3e4.json')));
  assert.match(said, /1 reading on the shelf and 3 practice sheets/);
});
