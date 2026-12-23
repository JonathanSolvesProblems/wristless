// The library tool against a throwaway repository and its own remote: no network, nothing of this project's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(ROOT, 'tmp/library-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('checking the published library never touches the copy waiting to be published', () => {
  const work = path.join(dir, 'work'), remote = path.join(dir, 'remote.git');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  fs.mkdirSync(path.join(work, 'tools'), { recursive: true });
  for (const f of ['package.json', 'tools/library.js']) fs.copyFileSync(path.join(ROOT, f), path.join(work, f));
  fs.cpSync(path.join(ROOT, 'src'), path.join(work, 'src'), { recursive: true });
  git(dir, 'init', '-q', '--bare', remote);
  git(work, 'init', '-q');
  git(work, 'config', 'user.name', 'Test'); git(work, 'config', 'user.email', 'test@example.invalid'); // this throwaway repository only
  git(work, 'remote', 'add', 'origin', remote);
  const index = path.join(work, 'library', 'index.json');
  const put = (text) => { fs.mkdirSync(path.dirname(index), { recursive: true }); fs.writeFileSync(index, text); };
  put('{"readings":[],"copy":"published"}');
  git(work, 'checkout', '-q', '-b', 'library'); git(work, 'add', '--force', 'library'); git(work, 'commit', '-q', '-m', 'Library: published'); git(work, 'push', '-q', 'origin', 'library');
  put('{"readings":[],"copy":"waiting to be published"}');
  const out = execFileSync(process.execPath, ['tools/library.js', 'check'], { cwd: work, env: { ...process.env, LIBRARY_DIR: '', READINGS_DIR: '' }, encoding: 'utf8' });
  assert.match(out, /Fetched 0 published readings/, 'it did look at the published one');
  assert.match(fs.readFileSync(index, 'utf8'), /waiting to be published/, 'library/ is as I left it');
});
