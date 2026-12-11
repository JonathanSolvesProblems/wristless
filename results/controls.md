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

A planted reading's guess is not counted in the headline; it is reported here only.

## Results

(added after the run, with the reading file name)
