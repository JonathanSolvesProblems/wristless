# SmartSpectra on this laptop: what the live checks showed

## 10 December 2026, first check (`npm run camtest -- 0 55`)

Windows 11, ACER HD User Facing webcam (built in), `@smartspectra/node-sdk` 3.5.0, main-process capture, the ten reading metrics requested together: PULSE_RATE, ARTERIAL_PRESSURE_TRACE, CHEST_BREATHING, ABDOMEN_BREATHING, BREATHING_RATE, EDA_TRACE, BLINKING, TALKING, EXPRESSIONS, FACE_LANDMARKS. 55 s, 30 fps throughout.

| Channel | First sample (s after start) | Samples | Spacing | Note |
|---|---|---|---|---|
| blink, talk | 4.6 | 1,553 | 32 ms | every frame |
| face mesh (head pose), expressions | 6.2 | 1,317 | 32 ms | three short gaps where the face was lost |
| chest trace | 6.2 | 1,495 | 32 ms | to the end |
| belly trace | 6.2 | 665 | 32 ms | gaps 16.6 to 30.0 s, stopped at 42.4 s |
| breathing rate | 16.6 | 15 | ~1.8 s | confidence 0 until about 37 s |
| pulse waveform (arterial pressure trace) | 26.1 | 594 | 32 ms | arrived at 39.5 s as one block back-filled to 26.1 s, then live; stopped at 45.8 s |
| skin-response proxy (EDA trace) | 26.1 | 624 | 32 ms | same block pattern; stopped at 46.8 s |
| pulse rate | 36.6 | 12 | ~0.8 s | 60 to 78 bpm, confidence 67 to 98, stable |

What this means for Wristless:

- Asking for the cardio metrics one by one works on 3.5.0: the pulse waveform arrived at 30 samples a second. (In my round 1 build the cardio bundle gave nothing and I never found out why. SDK issue #18, from the same days, describes model downloads failing on the network side, which one reporter found passed by itself, so this is not evidence against the bundle.)
- Beats found in the waveform by `beats()` give 70.9 bpm over the 20 s it ran, against the SDK's own pulse rate of 60 to 78 bpm in the part of that stretch it reported (36.6 to 45.1 s).
- One after another the belly trace (42.4 s), the pulse waveform (45.8 s) and the skin proxy (46.8 s) stopped. Before that the SDK had asked for more of the chest (validation code 7) on and off until 26.0 s, and to "Hold still - motion may affect accuracy" (code 12) at 30.8 to 32.1 s and 35.3 to 36.6 s. Then it had no complaint until 47.0 s, when it asked for the chest again and the first two were already gone. None of the three came back before the run ended 8 s later. My moving may well be what cost them, but no warning was up when they stopped, so the reader watches the traces themselves. (Corrected 22 December: this line used to say all three stopped within a second of the warning, then left out the two "hold still" warnings.) The reader therefore waits for 8 s of clean signal before the first card, holds the next card whenever the waveform or chest trace stops arriving, and voids and repeats a card whose window was cut ("signal lost").
- Validation code 5 ("too dark") also appeared: lighting matters.
- The status comes with every frame, about 30 times a second, and near the edge of the picture it flips between "Place more of the chest in view" and "fine" several times in one second: 63 changes in this run. Said on screen as it comes, that flickers. So a complaint stands for 1.5 s after the SDK last made it, then goes (`src/status.js`).
- The expression model gave my resting face anything from under 10% to 99% "angry" (median 61% over the run, 94% on the first reading). Only changes from the player's own baseline are used.
- The skin-response proxy moves within about ±0.02 (unitless; the middle 96% of its samples ran from -0.019 to 0.017). Corrected 22 December: this line used to say ±0.01. Whether it carries anything is for the live readings to say.
- Cost: about 2 credits.

## Carried over from round 1 (Unskipped, November 2026)

- The SDK's own validation kept reporting a readable face while the player glanced down at a phone. Wristless therefore reads head turn and tilt from the face mesh (`headPose` in `src/face.js`).
- A glance with the eyes only, head still, read as blinking. Wristless scores blinks, so this is planted control C5 in `results/controls.md`.
- `PULSE_RATE` is a moving average of about 12 s, too slow for a 4 s card. Wristless times beats from the pulse waveform instead (`beats()`).
- Windows 11 Smart App Control blocks the SDK's unsigned DLLs (error 4551). The fix is in the README under "How to run it".
