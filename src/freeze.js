// When the scoring was frozen: the commit time of git tag reading-freeze, in epoch ms, or
// null before the tag exists. Readings after it are graded; readings before it are the pilot,
// whose scoring may still have changed after they were taken.
import { execFileSync } from 'node:child_process';

export function freezeTime(root) {
  try {
    return Number(execFileSync('git', ['log', '-1', '--format=%ct', 'reading-freeze'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()) * 1000 || null;
  } catch { return null; }
}
