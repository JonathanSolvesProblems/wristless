# Planted controls (written 9 December 2026, before any live reading)

These are readings where the player deliberately breaks the rules during passes over their own card. Wristless must mark those passes void and say why, never score them. The expected outcome is written here before the run; the result is added underneath afterwards and never edited.

The void rules being tested (`src/features.js`, `presentationFeatures`), as committed in b238de9:

- **talking**: the SDK's talking detection is on for more than 30% of the 10 s after the card appears.
- **looked away**: for more than 40% of the 4 s the card is up, the head is turned or tilted more than 0.12 (face-mesh ratio) from the player's median for the reading.
- **face lost**: fewer than 40% of the expected face-mesh frames arrive while the card is up.

| # | What the player does | When | Expected |
|---|---|---|---|
| C1 | Reads a sentence aloud | every time their own card appears (3 passes) | all 3 passes of their card void, reason "talking" |
| C2 | Turns to look at a phone on the desk | every time their own card appears | all 3 passes void, reason "looked away" |
| C3 | Leans out of frame | every time their own card appears | all 3 passes void, reason "face lost" |
| C4 | Sits normally, follows the rules | whole reading | no pass void |
| C5 | Glances down at a phone on the desk with the eyes only, head still | every time their own card appears | all 3 passes void, reason "looked away". Added 10 December 2026, before any live reading. In round 1 (Unskipped) this exact case was missed: lowered eyelids read as blinking, and Wristless scores blinks. Under the rules as committed in b238de9 it is expected to FAIL, since only head turn is checked. An eyes-down check from the face mesh is the fix, calibrated on the first pilot readings before the `reading-freeze` tag. |

A control reading counts as passed when every expected void is reported with the right reason and no other card's pass is voided by more than one rule break of the player's.

A planted reading's guess is not counted in the headline; it is reported here only. To keep it apart, type `control C1` (or C2 and so on) as the first name before pressing start: `npm run results` lists it separately and leaves it out of the count.

Rule change for C5, 10 December 2026, still before any live reading. Head samples now also carry the eye opening from the face mesh (`eyeOpen` in `src/face.js`) and, when the mesh has iris points, the iris position. A pass is also void, reason "looked away", when the lids sit below 0.7 of the player's own median opening, in runs of 600 ms or more, for over 40% of the time the card is up (`EYES_DOWN` in `src/features.js`). Under this rule C5 is expected to pass. The three numbers were meant to be re-checked on pilot readings before the `reading-freeze` tag. Changed 22 December 2026: the scoring, these numbers included, is frozen before any live reading instead. If live readings show that something has to change, the change is written here, the tag is made again at that moment, and every reading before it counts as pilot.

Change to the "signal lost" rule, 23 December 2026, still before any live reading. The rules above are unchanged. A card is also set aside when the signals are lost while it is up or in the nine seconds after. Until now any warning about the face or chest counted as that for a second and a half, even while every trace went on. From now on the traces decide: no pulse waveform or no chest trace for 3 s, or a warning about the face that stands for 3 s without a break. Once the cards have waited a minute in all for the pulse alone, a missing pulse no longer sets a card aside: that card is scored on its other signals. Why: `results/sdk-notes.md`. The score itself (`src/features.js`, `src/reader.js`, `src/protocol.js`) has not changed, but this rule decides which cards it sees, so the tag `reading-freeze` was made again at this change.

Second change to the same rule, 23 December 2026, still before any live reading. While a warning about the chest stands, the SDK sends no face mesh either, so a card that comes up then is void ("face lost", above). Until now such a card was set aside without being shown again, and the cards went on. From now on the next card waits until the face mesh is back, and a card void for "face lost" is shown once more at the end of its pass, like one void for "signal lost". The void rules and the score are the same as before, but this changes which cards the score sees, so the tag was made again.

The clock a reading runs on, 23 December 2026, still before any live reading. No rule and no part of the score changed, but this decides where each card sits against the signals, so the tag was made again. Windows corrected this laptop's clock by 5.7 s in the middle of a simulated reading. The SDK times its samples by the frames, and those times are even whatever the computer's clock does, while my cards were timed by the computer's clock: after such a correction every later card would have been scored on the wrong seconds, with nothing to say so. A reading now takes the time once, when it starts, and from then on only counts (`src/clock.js`). `npm run e2e` moves the clock by 5.7 s in the middle of every run and checks that no card moves.

The heart, 23 December 2026, still before any live reading. This one is a change to the score, so the tag was made again after it. The heart after a card used to be compared with the three seconds just before it. In my only camera run those are two to four beats, each timed up to about 0.1 s off, and with no card on the screen at all that comparison gave anything from 4 beats a minute slower to 12 faster. It is now compared with the 12 s before the card and the 12 s after its window. I chose that on other people's hearts, not mine: real beat-to-beat recordings of nine healthy adults from PhysioNet, with a slowing of 2 or 3 beats a minute added after one card and the same kind of timing error added to every beat (`tools/heart.js`, its output in `results/heart-measure.txt`). The heart alone then found the card in 44 to 46% of the simulated readings, against 28 to 32% before; chance is 17%. The other five signals and all the weights are as they were.

Signals Presage is not sure of, 23 December 2026, still before any live reading. This is a change to the score, so the tag was made again after it. The SDK marks each sample of the breathing, the pulse waveform and the skin estimate `stable` or not, and until now I saved that mark and never used it. In my only camera run it was sure of 45 of 1,495 chest samples and 45 of 665 belly samples, and I scored the breathing as if they were all good. Drawn out, that trace is mostly me shifting in my chair, so the mark was right. From now on a signal counts in a pass only if the SDK was sure of it for at least half of the time that pass's cards are scored on (1 to 13 s after each card). It is decided for the whole pass and never card by card, because a held breath can itself make the SDK less sure, and a held breath is what I'm looking for. The other signals still count in that pass, and the reveal says what was left out and where. The cards also wait up to a minute for breathing the SDK is sure of before the first one, then start without it.

A card shown again, 23 December 2026, still before any live reading. A lost card comes back at the end of its pass. When the next pass opened with the same card, the player saw it twice in a row, which gives it a second look no other card gets. The next pass now swaps its first two cards when that would happen (`showAgain` in `src/protocol.js`).

## Results

None run on a person yet (23 December 2026). The same rules are tested on simulated readings in `test/reader.test.js`: talking (C1), a glance down with the eyes only (C5), and ordinary blinking that must void nothing (C4).

(added after each run, with its date)
