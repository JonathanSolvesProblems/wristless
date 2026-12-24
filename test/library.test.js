// The library tool against a throwaway repository and its own remote: no network, nothing of this project's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { read } from '../src/reader.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(ROOT, 'tmp/library-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
// a project folder with this tool in it, and a remote with `published` on its library branch
function project(name, published) {
  const work = path.join(dir, name), remote = path.join(dir, `${name}.git`);
  fs.mkdirSync(path.join(work, 'tools'), { recursive: true });
  for (const f of ['package.json', 'tools/library.js']) fs.copyFileSync(path.join(ROOT, f), path.join(work, f));
  fs.cpSync(path.join(ROOT, 'src'), path.join(work, 'src'), { recursive: true });
  git(dir, 'init', '-q', '--bare', remote);
  git(work, 'init', '-q');
  git(work, 'config', 'user.name', 'Test'); git(work, 'config', 'user.email', 'test@example.invalid'); // this throwaway repository only
  git(work, 'remote', 'add', 'origin', remote);
  for (const [f, text] of Object.entries(published)) put(work, f, text);
  git(work, 'checkout', '-q', '-b', 'library'); git(work, 'add', '--force', 'library'); git(work, 'commit', '-q', '-m', 'Library: published'); git(work, 'push', '-q', 'origin', 'library');
  const env = {}, tool = (...args) => { const r = spawnSync(process.execPath, ['tools/library.js', ...args], { cwd: work, env: { ...process.env, LIBRARY_DIR: '', READINGS_DIR: '', GITHUB_ACTIONS: '', ...env }, encoding: 'utf8' }); return { code: r.status, said: r.stdout + r.stderr }; };
  return { work, remote, tool, env, online: () => git(remote, 'ls-tree', '-r', '--name-only', 'library').trim().split('\n') };
}
const put = (work, f, text) => { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), text); };

test('checking the published library never touches the copy waiting to be published, and keeps no copy of its own', () => {
  const { work, tool } = project('check', { 'library/index.json': '{"readings":[],"copy":"published"}' });
  put(work, 'library/index.json', '{"readings":[],"copy":"waiting to be published"}');
  put(work, 'tmp/library-check/a0b1c2d3e4.json', '{}'); // left by a check that was cut short
  const r = tool('check');
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /Fetched 0 published readings/, 'it did look at the published one');
  assert.match(fs.readFileSync(path.join(work, 'library/index.json'), 'utf8'), /waiting to be published/, 'library/ is as I left it');
  assert.equal(fs.existsSync(path.join(work, 'tmp/library-check')), false, "nobody's signals stay behind");
});

test('a check or a fetch that cannot reach GitHub fails, and leaves the last result alone', () => {
  const { work, remote, tool } = project('offline', { 'library/index.json': '{"readings":[]}' });
  put(work, 'results/library.json', '{"readings":4}');
  fs.renameSync(remote, `${remote}.away`);
  for (const cmd of ['check', 'fetch']) { const r = tool(cmd); assert.equal(r.code, 1, cmd); assert.match(r.said, /could not reach the published library/); }
  assert.equal(fs.readFileSync(path.join(work, 'results/library.json'), 'utf8'), '{"readings":4}');
});

test('a session file cut off halfway is named, and what was taken back still comes down', () => {
  const { work, tool, online } = project('cut', { 'library/index.json': '{"readings":[]}', 'library/bbbbbbbbbb.json': '{"id":"bbbbbbbbbb","date":"2026-12-24","player":null}', 'library/data/bbbbbbbbbb.json.gz': 'signals' });
  git(work, 'tag', '-a', 'reading-freeze', '-m', 'frozen');
  put(work, 'tmp/sessions/cut.json', '{"id":"cut","samples":[');
  put(work, 'tmp/sessions/back.json', JSON.stringify({ id: 'back', libraryId: 'bbbbbbbbbb', share: null, startedAt: 1, answer: { guess: 'QH', ranking: [], savedAt: 2 }, truth: { card: 'QH', at: 3 }, samples: [], presentations: [] }));
  const r = tool('publish');
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /Could not read .*cut\.json/, 'it says which file');
  assert.deepEqual(online(), ['library/index.json'], 'the one taken back is gone');
});

test('a reading that scores differently is left out of what is published, and what was taken back still comes down', () => {
  const { work, remote, tool, env, online } = project('publish', { 'library/index.json': '{"readings":[]}', 'library/bbbbbbbbbb.json': '{"id":"bbbbbbbbbb","date":"2026-12-24","player":null}', 'library/data/bbbbbbbbbb.json.gz': 'signals' });
  git(work, 'tag', '-a', 'reading-freeze', '-m', 'frozen');
  const samples = [], cards = ['AS', '7D', 'QH', '4C', '10S', 'KD'];
  const guess = read({ samples, presentations: [], cards }).guess;
  const reading = (libraryId, said, share) => ({ id: libraryId, libraryId, share, startedAt: Date.now() + 60_000, cards, samples, presentations: [], sdk: 'test', truth: { card: 'QH', at: 3 }, answer: { guess: said, ranking: cards.map((card) => ({ card, score: 0 })), margin: 0, savedAt: 2 } });
  for (const s of [reading('aaaaaaaaaa', guess, { at: 1 }), reading('bbbbbbbbbb', guess, null), reading('cccccccccc', cards.find((c) => c !== guess), { at: 1 })]) put(work, `tmp/sessions/${s.id}.json`, JSON.stringify(s));
  const r = tool('publish');
  assert.equal(r.code, 1, 'and it says so');
  assert.match(r.said, /left cccccccccc out/);
  assert.deepEqual(online(), ['library/aaaaaaaaaa.json', 'library/data/aaaaaaaaaa.json.gz', 'library/index.json']);
  assert.ok(fs.existsSync(path.join(work, 'library/cccccccccc.json')), 'the one left out is still here');
  // erasing a reading must be enough: its signals never went into this project's own .git
  const blob = git(work, 'hash-object', 'library/data/aaaaaaaaaa.json.gz').trim();
  assert.match(git(remote, 'cat-file', '-t', blob), /blob/, 'they are in what was published');
  assert.throws(() => git(work, 'cat-file', '-e', blob), 'and not here');
  git(work, 'fetch', '-q', 'origin');
  assert.throws(() => git(work, 'cat-file', '-e', blob), 'not even after an ordinary fetch');
  assert.equal(fs.existsSync(path.join(work, 'tmp/library-git')), false, 'nor in the folder they passed through');
  assert.equal(git(remote, 'log', '-1', '--format=%an <%ae>', 'library').trim(), 'Test <test@example.invalid>', "committed as this project's own identity");
  // the build that makes the page checks it again, and its log is public for months
  assert.match(tool('check').said, /aaaaaaaaaa .* wrote QH/);
  env.GITHUB_ACTIONS = 'true';
  const log = tool('check', '--local').said;
  assert.match(tool('check').said, /1 readings in the library, 1 score the same[^]*1 more was left out/, 'anyone who checks hears about the one left out');
  assert.doesNotMatch(tool('check').said + log.replace(/score differently.*/, ''), /aaaaaaaaaa|wrote|QH/, 'nothing about any one reading');
});
