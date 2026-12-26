# SmartSpectra on this laptop: what the live checks showed

## 10 December 2026, first check (`npm run camtest -- 0 55`)

Windows 11, ACER HD User Facing webcam (built in), `@smartspectra/node-sdk` 3.5.0, main-process capture, the ten reading metrics requested together: PULSE_RATE, ARTERIAL_PRESSURE_TRACE, CHEST_BREATHING, ABDOMEN_BREATHING, BREATHING_RATE, EDA_TRACE, BLINKING, TALKING, EXPRESSIONS, FACE_LANDMARKS. 55 s, 30 fps throughout.

| Channel | First sample (s after start) | Samples | Spacing | Note |
|---|---|---|---|---|
| blink, talk | 4.6 | 1,553 | 32 ms | every frame |
| face mesh (head pose), expressions | 6.2 | 1,317 | 32 ms | three gaps of more than half a second, each inside a warning about the chest: 6.8 to 7.6 s, 12.9 to 14.3 s and 23.5 to 26.0 s |
| chest trace | 6.2 | 1,495 | 32 ms | to the end, but the SDK was sure of only 45 of these samples |
| belly trace | 6.2 | 665 | 32 ms | gaps 16.6 to 30.0 s and 39.7 to 40.4 s, stopped at 42.4 s; the SDK was sure of 45 of these samples |
| breathing rate | 16.6 | 15 | ~1.8 s | confidence 0 until about 37 s |
| pulse waveform (arterial pressure trace) | 26.1 | 594 | 32 ms | arrived at 39.5 s as one block back-filled to 26.1 s, then live; stopped at 45.8 s |
| skin-response proxy (EDA trace) | 26.1 | 624 | 32 ms | same block pattern; stopped at 46.8 s |
| pulse rate | 36.6 | 12 | ~0.8 s | 60 to 78 bpm, confidence 67 to 98, stable |

What this means for Wristless:

- Samples arriving is not the same as a signal. The SDK marks each sample `stable` or not. In this run the pulse waveform, the skin proxy, the blinks and the face were marked sure in every sample; the chest and belly traces only from 37.3 to 38.8 s (45 samples each), the breathing rate in one reading of 15. That says less than it seems: the breathing rate's confidence was 0 until 36.7 s, so for two thirds of this run the SDK could not be sure yet. In the 18 s after that it was sure for a second and a half, and its confidence was otherwise 28 to 33. I drew the chest trace, and it's mostly me moving, with no regular breath in it. How much of a five-minute reading it is sure of, only a real one will tell. Until 23 December Wristless saved that mark and scored the breathing anyway. Now a signal the SDK wasn't sure of for at least half of a pass is left out of that pass, the first card waits up to a minute for breathing it is sure of, and the reveal says what was left out (`leaveOutUnsure` in `src/features.js`). Presage's model card puts the threshold for a sure breathing rate at a confidence of 45.
- Asking for the cardio metrics one by one works on 3.5.0: the pulse waveform arrived at 30 samples a second. (In my round 1 build the cardio bundle gave nothing and I never found out why. SDK issue #18, from the same days, describes model downloads failing on the network side, which one reporter found passed by itself, so this is not evidence against the bundle.)
- The beats `beats()` finds in the waveform follow the SDK's own pulse rate. For each of its 12 readings (60 to 78 bpm, 36.6 to 45.1 s) I took my beats over the 12 s before it: both climb, 2.9 bpm apart at the median and 6.0 at the most. (Corrected 23 December: this line gave one average for the whole 20 s, 70.9 bpm, which made two agreeing numbers look apart.)
- Beat by beat the same waveform is much less sure. Those 20 intervals average 846 ms with a spread of 157 ms, which is 12.7 bpm from one beat to the next. If the heart itself had been perfectly even, that would be each beat timed about 110 ms off, so the error is at most that. An average over 12 s hardly feels it; an average over the 3 s before a card does. So since 23 December the heart after a card is compared with the 12 s on either side of its window (`results/controls.md`).
- One after another the belly trace (42.4 s), the pulse waveform (45.8 s) and the skin proxy (46.8 s) stopped. Before that the SDK had asked for more of the chest (validation code 7) on and off until 26.0 s, and to "Hold still - motion may affect accuracy" (code 12) at 30.8 to 32.1 s and 35.3 to 36.6 s. Then it had no complaint until 47.0 s, when it asked for the chest again and the first two were already gone. None of the three came back before the run ended 8 s later. (Corrected 22 December: this line used to say all three stopped within a second of the warning, then left out the two "hold still" warnings.)
- Read again on 23 December, to the hundredth of a second, the same file says more about the pulse. The last of the first run of chest warnings ended at 26.02 s, and the pulse waveform and skin proxy both begin at 26.07 s. That block arrived at 39.5 s, so the SDK worked on 13.4 s of unbroken picture before it sent any. The 9.2 s without a warning before that (14.3 to 23.5 s) brought no pulse at all. The next chest warning came at 46.96 s: the skin proxy ends at 46.79 s and the pulse waveform at 45.80 s, which fits a trace that runs about a second behind the picture. So in this run one warning about the chest cost the pulse and the skin proxy, for 13 s at least. The two "hold still" warnings did not. It is one run, so a pattern and not a rule.
- The chest trace, once it had begun at 6.2 s, went on through every one of those warnings. The belly trace stopped three times (16.6, 39.7 and 42.4 s) with no warning near. A warning is therefore no proof that a trace is gone, and the lack of one is no proof that it is there: the reader watches the traces.
- A warning about the chest that stands for more than a moment also stops the face mesh and the expressions, for as long as it stands: that is where their gaps come from. The first change of 23 December missed this. The cards went on through such a warning, and the score then set every one of them aside for want of a face. So the next card now waits for the face mesh as well, and a card that came up without it is shown again.
- What the reader does with that (`src/status.js`, changed 23 December, before any live reading). It waits for 8 s of pulse and breathing without a break before the first card. During the cards, a trace that has sent nothing for 3 s has stopped: the card on the screen is set aside ("signal lost") and shown again at the end of its pass, and the next one waits. A warning about the chest sets nothing aside by itself; before this change, one that lasted a single frame did. A warning about the face counts once it has stood for 3 s without a break. The cards wait for the pulse alone for up to a minute over the whole reading, then go on without it, and the reveal says from when. The next card also waits while the face mesh has sent nothing for 3 s, and a card with less than 40% of its mesh frames, which the score would set aside, is shown again too.
- The SDK's times are the camera's, not the moment a frame reaches me. In this run 1,512 of the 1,643 gaps between frames were within 1 ms of 32 ms, with a spread of 0.1 ms, while nine in ten of the same frames reached me 22 to 49 ms apart, and the rest further off. The computer's own clock is not that steady: Windows' event log has 21 corrections of between 1.0 and 5.7 s in the 30 days to 23 December, leaving out the jumps after sleep, and the largest came in the middle of a simulated reading. So a reading takes the time once, at its start, and then only counts (`src/clock.js`). I have not seen the SDK's own times through a correction, so a reading also watches for the two coming apart. Every frame's status message carries the SDK's time, and in this run all 1,644 reached me within 0.3 s of it, half of them within 17 ms. If every one of them is more than a second off for five seconds, either way, the reading stops and says why.
- Validation code 5 ("too dark") also appeared: lighting matters.
- The status comes with every frame, about 30 times a second, and near the edge of the picture it flips between "Place more of the chest in view" and "fine" several times in one second: 63 changes in this run. Said on screen as it comes, that flickers. So a complaint stands for 1.5 s after the SDK last made it, then goes (`src/status.js`).
- The expression model gave my resting face anything from under 10% to 99% "angry" (median 61% over the run, 94% on the first reading). Only changes from the player's own baseline are used.
- The skin-response proxy moves within about ±0.02 (unitless; the middle 96% of its samples ran from -0.019 to 0.017). Corrected 22 December: this line used to say ±0.01. Whether it carries anything is for the live readings to say.
- Cost: about 2 credits.

## 23 December 2026, the first full reading

My own, on the same laptop and camera, SDK 3.5.0, the same ten metrics: 5 minutes 34 seconds from the button to the answer, 30 fps. What it named is in `summary.json` and in the README. This is what the SDK sent.

| Channel | First sample (s after start) | Samples | The SDK was sure of |
|---|---|---|---|
| blink, talk | 9.1 | 9,283 | 100% |
| pulse waveform | 11.2 | 9,492 | 93% |
| skin-response proxy | 11.2 | 9,552 | 100% |
| chest trace | 11.2 | 9,218 | 53% |
| belly trace | 244.9 | 58 | 62% |
| pulse rate | 22.2 | 341 | 96% |
| breathing rate | 22.5 | 77 | 47% |

- On 10 December I wrote that only a real reading would tell how much breathing the SDK is sure of. The first answer is about half. In the first pass it was sure of 49% of the chest trace, just under the line, so that pass counted without my breathing.
- The belly trace never really came: 58 samples in five and a half minutes, against 9,218 from the chest. All the breathing in this reading is the chest's.
- The pulse and the skin proxy started 11 s in, against 26 s in the camera check. This time I had the framing guide on the screen. It's one run each, so I can't say that was why.
- It lost me once. The SDK asked me to hold still, the pulse waveform stopped for two seconds at 4:04, and the cards waited from 4:09 to 4:21. The card that was up, the Ten of Spades in the third pass, was set aside and came up again at the end. The SDK had also marked me as talking for about a third of that card, which alone would have set it aside.
- Six of the AI notes the SDK writes on pulse and breathing came back during the reading. Wristless counted them and dropped them.

## 26 December 2026, the second full reading

Mine again, same laptop and camera, SDK 3.5.0: 5 minutes 28 seconds from the button to the answer, 30 fps. I wrote a card that isn't one of the six, so it can't be graded (README, "Results"), but what the SDK sent still counts here.

| Channel | First sample (s after start) | Samples | The SDK was sure of |
|---|---|---|---|
| blink, talk | 5.1 | 8,187 | 100% |
| pulse waveform | 6.6 | 9,582 | 100% |
| skin-response proxy | 6.6 | 9,612 | 100% |
| chest trace | 6.6 | 8,649 | 83% |
| belly trace | never | 0 | |
| pulse rate | 16.9 | 438 | 100% |
| breathing rate | 23.7 | 114 | 92% |

- The chest trace was sure 83% of the time, against 53% three days before, and no pass was left without my breathing. The cards never had to wait.
- The belly trace never came at all this time, so belly breathing has added nothing to either reading.
- I spoke over the warm-up card, and once over a card that counts, the Four of Clubs in the second pass. The screen told me it could see me talking. On the Four it was 23% of the ten seconds that count, under the 30% that sets a card aside, so the card stayed in.

## 26 December 2026, the third full reading

Mine, about half an hour after the second: 5 minutes 45 seconds from the button to the answer.

| Channel | First sample (s after start) | Samples | The SDK was sure of |
|---|---|---|---|
| blink, talk | 4.2 | 10,211 | 100% |
| pulse waveform | 5.7 | 9,876 | 98% |
| skin-response proxy | 5.7 | 9,966 | 100% |
| chest trace | 5.7 | 10,067 | 58% |
| belly trace | never | 0 | |
| pulse rate | 16.1 | 409 | 98% |
| breathing rate | 15.9 | 103 | 66% |

- As in the first reading, the first pass counted without my breathing, because the SDK was sure of too little of it.
- It lost a signal on the Queen of Hearts in the first pass, held the cards for 10 seconds and showed that card once more at the end of the pass.
- Over three readings the chest trace was sure 53%, 83% and 58% of the time, and the belly trace gave 58 samples in all.

## Carried over from round 1 (Unskipped, November 2026)

- The SDK's own validation kept reporting a readable face while the player glanced down at a phone. Wristless therefore reads head turn and tilt from the face mesh (`headPose` in `src/face.js`).
- A glance with the eyes only, head still, read as blinking. Wristless scores blinks, so this is planted control C5 in `results/controls.md`.
- `PULSE_RATE` is a moving average of about 12 s, too slow for a 4 s card. Wristless times beats from the pulse waveform instead (`beats()`).
- Windows 11 Smart App Control blocks the SDK's unsigned DLLs (error 4551). The fix is in the README under "How to run it".
