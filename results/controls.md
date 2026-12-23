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

## Results

None run on a person yet (23 December 2026). The same rules are tested on simulated readings in `test/reader.test.js`: talking (C1), a glance down with the eyes only (C5), and ordinary blinking that must void nothing (C4).

(added after each run, with its date)
