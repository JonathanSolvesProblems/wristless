import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { freezeTime } from '../src/freeze.js';

const COMMIT = Date.parse('2026-01-01T10:00:00Z'), TAG = Date.parse('2026-01-03T18:30:00Z');
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wristless-freeze-'));
  const git = (at, ...args) => execFileSync('git', args, {
    cwd: dir, stdio: 'pipe',
    env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com', GIT_AUTHOR_DATE: `${at / 1000} +0000`, GIT_COMMITTER_DATE: `${at / 1000} +0000` },
  });
  git(COMMIT, 'init', '-q');
  git(COMMIT, 'commit', '-q', '--allow-empty', '-m', 'the scoring');
  return { dir, git, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('the freeze is when the tag was made, not when the tagged commit was', () => {
  const { dir, git, done } = repo();
  assert.equal(freezeTime(dir), null, 'no tag yet: every reading is pilot');
  git(TAG, 'tag', '-a', 'reading-freeze', '-m', 'Scoring frozen');
  // a reading taken on 2 January, after the commit and before the tag, is a pilot reading
  assert.equal(freezeTime(dir), TAG);
  done();
});

test('a tag with no date of its own is refused, never guessed', () => {
  const { dir, git, done } = repo();
  git(TAG, 'tag', 'reading-freeze');
  assert.throws(() => freezeTime(dir), /git tag -a/);
  done();
});
