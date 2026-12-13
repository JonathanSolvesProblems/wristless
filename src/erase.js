// Erasing a reading, when its player asks.
//
// What goes: the signals, when each card came up, the sheet, the player's name, the event
// log, the share. What stays is one line: the card I named, my order of the six, and the card
// they wrote if they told me. That line holds nothing about their body, and it keeps a miss
// from being erased out of the count of hits and misses (tools/score.js counts it).
// libraryId stays so the next library export takes a shared reading back out.
export function eraseReading(s, at = Date.now()) {
  return {
    id: s.id,
    erased: { at },
    simulated: !!s.simulated,
    startedAt: s.startedAt,
    ...(s.aborted ? { aborted: true } : {}),
    answer: s.answer?.guess !== undefined ? { guess: s.answer.guess, order: (s.answer.ranking ?? []).map((r) => r.card), savedAt: s.answer.savedAt } : null,
    truth: s.truth ? { card: s.truth.card, at: s.truth.at } : null,
    ...(s.libraryId ? { libraryId: s.libraryId } : {}),
    share: null,
  };
}
