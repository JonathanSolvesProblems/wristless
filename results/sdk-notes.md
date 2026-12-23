# SmartSpectra on this laptop: what the live checks showed

## 10 December 2026, first check (`npm run camtest -- 0 55`)

Windows 11, ACER HD User Facing webcam (built in), `@smartspectra/node-sdk` 3.5.0, main-process capture, the ten reading metrics requested together: PULSE_RATE, ARTERIAL_PRESSURE_TRACE, CHEST_BREATHING, ABDOMEN_BREATHING, BREATHING_RATE, EDA_TRACE, BLINKING, TALKING, EXPRESSIONS, FACE_LANDMARKS. 55 s, 30 fps throughout.

| Channel | First sample (s after start) | Samples | Spacing | Note |
|---|---|---|---|---|
| blink, talk | 4.6 | 1,553 | 32 ms | every frame |
| face mesh (head pose), expressions | 6.2 | 1,317 | 32 ms | three gaps, each inside a warning about the chest: 6.8 to 7.6 s, 12.9 to 14.3 s and 23.5 to 26.0 s |
| chest trace | 6.2 | 1,495 | 32 ms | to the end |
| belly trace | 6.2 | 665 | 32 ms | gaps 16.6 to 30.0 s, stopped at 42.4 s |
| breathing rate | 16.6 | 15 | ~1.8 s | confidence 0 until about 37 s |
| pulse waveform (arterial pressure trace) | 26.1 | 594 | 32 ms | arrived at 39.5 s as one block back-filled to 26.1 s, then live; stopped at 45.8 s |
| skin-response proxy (EDA trace) | 26.1 | 624 | 32 ms | same block pattern; stopped at 46.8 s |
| pulse rate | 36.6 | 12 | ~0.8 s | 60 to 78 bpm, confidence 67 to 98, stable |

What this means for Wristless:

- Asking for the cardio metrics one by one works on 3.5.0: the pulse waveform arrived at 30 samples a second. (In my round 1 build the cardio bundle gave nothing and I never found out why. SDK issue #18, from the same days, describes model downloads failing on the network side, which one reporter found passed by itself, so this is not evidence against the bundle.)
- The beats `beats()` finds in the waveform follow the SDK's own pulse rate. For each of its 12 readings (60 to 78 bpm, 36.6 to 45.1 s) I took my beats over the 12 s before it: both climb, 2.9 bpm apart at the median and 6.0 at the most. (Corrected 23 December: this line gave one average for the whole 20 s, 70.9 bpm, which made two agreeing numbers look apart.)
- Beat by beat the same waveform is much less sure. Those 20 intervals average 846 ms with a spread of 157 ms, which is 12.7 bpm from one beat to the next. If the heart itself had been perfectly even, that would be each beat timed about 110 ms off, so the error is at most that. An average over 12 s hardly feels it; an average over the 3 s before a card does. So since 23 December the heart after a card is compared with the 12 s on either side of its window (`results/controls.md`).
- One after another the belly trace (42.4 s), the pulse waveform (45.8 s) and the skin proxy (46.8 s) stopped. Before that the SDK had asked for more of the chest (validation code 7) on and off until 26.0 s, and to "Hold still - motion may affect accuracy" (code 12) at 30.8 to 32.1 s and 35.3 to 36.6 s. Then it had no complaint until 47.0 s, when it asked for the chest again and the first two were already gone. None of the three came back before the run ended 8 s later. (Corrected 22 December: this line used to say all three stopped within a second of the warning, then left out the two "hold still" warnings.)
- Read again on 23 December, to the hundredth of a second, the same file says more about the pulse. The last of the first run of chest warnings ended at 26.02 s, and the pulse waveform and skin proxy both begin at 26.07 s. That block arrived at 39.5 s, so the SDK worked on 13.4 s of unbroken picture before it sent any. The 9.2 s without a warning before that (14.3 to 23.5 s) brought no pulse at all. The next chest warning came at 46.96 s: the skin proxy ends at 46.79 s and the pulse waveform at 45.80 s, which fits a trace that runs about a second behind the picture. So in this run one warning about the chest cost the pulse and the skin proxy, for 13 s at least. The two "hold still" warnings did not. It is one run, so a pattern and not a rule.
- The chest trace, once it had begun at 6.2 s, went on through every one of those warnings. The belly trace stopped twice (16.6 and 42.4 s) with no warning near. A warning is therefore no proof that a trace is gone, and the lack of one is no proof that it is there: the reader watches the traces.
- A warning about the chest that stands for more than a moment also stops the face mesh and the expressions, for as long as it stands: that is where their gaps come from. The first change of 23 December missed this. The cards went on through such a warning, and the score then set every one of them aside for want of a face. So the next card now waits for the face mesh as well, and a card that came up without it is shown again.
- What the reader does with that (`src/status.js`, changed 23 December, before any live reading). It waits for 8 s of steady pulse and breathing before the first card. During the cards, a trace that has sent nothing for 3 s has stopped: the card on the screen is set aside ("signal lost") and shown again at the end of its pass, and the next one waits. A warning about the chest sets nothing aside by itself; before this change, one that lasted a single frame did. A warning about the face counts once it has stood for 3 s without a break. The cards wait for the pulse alone for up to a minute over the whole reading, then go on without it, and the reveal says from when. The next card also waits while the face mesh has sent nothing for 3 s, and a card with less than 40% of its mesh frames, which the score would set aside, is shown again too.
- The SDK's times are the camera's, not the moment a frame reaches me. In this run 1,512 of the 1,643 gaps between frames were within 1 ms of 32 ms, with a spread of 0.1 ms, while nine in ten of the same frames reached me 22 to 49 ms apart, and the rest further off. The computer's own clock is not that steady: Windows' event log has 21 corrections of between 1.0 and 5.7 s in the 30 days to 23 December, leaving out the jumps after sleep, and the largest came in the middle of a simulated reading. So a reading takes the time once, at its start, and then only counts (`src/clock.js`). I have not seen the SDK's own times through a correction, so a reading also watches for the two coming apart. Every frame's status message carries the SDK's time, and in this run all 1,644 reached me within 0.3 s of it, half of them within 17 ms. If every one of them is more than a second off for five seconds, either way, the reading stops and says why.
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
