// Erasing a reading, when its player asks.
//
// What goes: the signals, when each card came up, the sheet, the player's name, the event
// log, the share. What stays is a short record: when the reading started, the card I named
// and my order of the six, the card they wrote if they told me, and when each of those two
// was saved (the proof that my answer came first). It holds nothing about their body, and
// it keeps a miss from being erased out of the count of hits and misses (tools/score.js
// counts it). libraryId stays so the next library export takes a shared reading back out.
//
// A planted control (results/controls.md) is started under the name "control C1" and so on. The
// name goes, but its label stays: a reading that broke a rule on purpose is never counted, and
// erasing it must not turn it into a miss.
export const controlOf = (s) => s.control ?? /^control\s+(c\d+)\b/i.exec(s.player ?? '')?.[1].toUpperCase() ?? null;

export function eraseReading(s, at = Date.now()) {
  const control = controlOf(s);
  return {
    id: s.id,
    erased: { at },
    simulated: !!s.simulated,
    startedAt: s.startedAt,
    ...(s.aborted ? { aborted: true } : {}),
    answer: s.answer?.guess !== undefined ? { guess: s.answer.guess, order: (s.answer.ranking ?? []).map((r) => r.card), savedAt: s.answer.savedAt } : null,
    truth: s.truth ? { card: s.truth.card, at: s.truth.at } : null,
    ...(s.outside ? { outside: { at: s.outside.at } } : {}), // their card wasn't one of the six
    ...(control ? { control } : {}),
    ...(s.libraryId ? { libraryId: s.libraryId } : {}),
    share: null,
  };
}
