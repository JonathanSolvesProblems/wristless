// When the scoring was frozen: the moment the git tag reading-freeze was made, in epoch ms, or
// null before the tag exists. Readings after it are graded; readings before it are the pilot,
// whose scoring may still have changed after they were taken. The tag's own date, not its
// commit's: with no change to commit after the pilot, the tagged commit is older than the pilot,
// and the pilot would count as graded. Only an annotated tag has a date of its own.
import { execFileSync } from 'node:child_process';

export function freezeTime(root) {
  let line;
  try {
    line = execFileSync('git', ['for-each-ref', '--format=%(objecttype) %(taggerdate:unix)', 'refs/tags/reading-freeze'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; } // no git here, or not a clone
  if (!line) return null;
  const [type, at] = line.split(' ');
  if (type !== 'tag' || !Number(at)) throw new Error('The tag reading-freeze has no date of its own, so I can\'t tell which readings came after it. Make it an annotated tag: git tag -a reading-freeze -m "Scoring frozen"');
  return Number(at) * 1000;
}
