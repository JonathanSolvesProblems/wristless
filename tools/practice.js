// The practice sheets on the public page: made-up signals, so there is something to play when
// nobody is on the shelf. They are drawn here from fixed seeds every time the page is built,
// scored by the same reader as a person's reading, and kept apart from the shelf: never in
// library/, never in the tally of either side, never counted in results/, and marked on every
// screen that shows one.
//
// Seeds were picked for a spread: a plain reaction, a faint one, and a very faint one that
// Wristless gets wrong. What Wristless says on each is whatever the reader says today.
import { synth } from './synth.js';
import { read } from '../src/reader.js';
import { asItWent } from '../src/running.js';
import { publicView } from '../src/public.js';

const SHEETS = [
  { truth: '10S', seed: 286, effect: 0.5, level: 'easy' },
  { truth: 'AS', seed: 75, effect: 0.2, level: 'hard' },
  { truth: '7D', seed: 149, effect: 0.1, level: 'hardest' },
];

export function practiceSheets() {
  return SHEETS.map(({ level, ...made }, k) => {
    const s = synth({ ...made, irregular: true });
    const { rows, ...answer } = read(s);
    const { shared, copied, ...view } = publicView({ id: `practice-${k + 1}`, simulated: true, cards: s.cards, samples: s.samples, presentations: s.presentations, rows, answer, truth: { card: made.truth } });
    return { ...view, practice: true, level, went: asItWent(s).map((x) => x.guess) };
  });
}
