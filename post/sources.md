# Sources

Every quote and number Wristless's post, video and app use, with where it was read. Items marked UNVERIFIED are not used on the page until they are opened and checked.

## The method: the Concealed Information Test

- Lykken, D. T. (1959). The GSR in the detection of guilt. *Journal of Applied Psychology*, 43(6), 385–388. https://doi.org/10.1037/h0046060 (citation checked in Crossref; the original was not opened).
  - Result as summarised by Ben-Shakhar (2012), *Frontiers in Psychology* 3:342, https://pmc.ncbi.nlm.nih.gov/articles/PMC3462434/ : "The results revealed that 88% of the 'guilty' subjects were detected while none of the 'innocent' subjects were misclassified as 'guilty.'"
- Ben-Shakhar, G., & Elaad, E. (2003). The validity of psychophysiological detection of information with the Guilty Knowledge Test: A meta-analytic review. *Journal of Applied Psychology*. PDF: https://www.openu.ac.il/personal_sites/gershon-ben-shakhar/B&EJAP03.pdf
  - Lykken scoring: "assigns a score of 2 to each GKT question, if the largest response was elicited by the relevant item; a score of 1, if the second largest ... and a score of 0 otherwise."
  - Skin conductance: "overall average effect size was 1.55" across 169 conditions from 80 studies.
- Meijer, E. H., klein Selle, N., Elber, L., & Ben-Shakhar, G. (2014). Memory detection with the Concealed Information Test: A meta analysis of skin conductance, respiration, heart rate, and P300 data. *Psychophysiology*, 51(9), 879–904. https://pubmed.ncbi.nlm.nih.gov/24916920/
  - "mean effect size (d*) of 1.55 for SCR, 1.11 for RLL, 0.89 for HR, and 1.89 for P300."
- Gamer, M., et al. (2008). *Physiology & Behavior*, 95, 333–340. https://pubmed.ncbi.nlm.nih.gov/18638496/
  - "A weighted combination of these measures ... yielded slightly larger validity coefficients than the best single measure."

## The lab version of this game: one card in six

- klein Selle, N., Suchotzki, K., Pertzov, Y., & Gamer, M. (2023). *Psychophysiology*, 60(3), e14186. PDF: https://opus.bibliothek.uni-wuerzburg.de/files/31262/Selle_Psychophysiology.pdf
  - Each trial shows "1 buffer, 1 critical, 4 control, and 1 catch cards", 5 s each; "Fourteen to eighteen seconds passed between the display of each two items."
  - Blinks: the effect was "only observed for the 5–10 s post-stimulus period, not for the 0–5 s stimulation period"; "only when motivated to conceal, participants blinked significantly less after seeing the critical items" (d = 0.39).
  - Heart rate slowing when concealing: d = 0.95.
- Matsuda, I., Ogawa, T., & Tsuneoka, M. (2019). *Frontiers in Psychiatry*, 10:24. https://pmc.ncbi.nlm.nih.gov/articles/PMC6370687/
  - Japanese police practice: "One CIT question usually consists of four to six items", "the inter-stimulus interval of about 20–30 s", the order "is usually repeated 3–5 times", and examinations open with a card demonstration.
  - The searching version, where the examiner does not know the answer (Wristless's situation): with an effect-size threshold of d > 0.6, "the hit rate is 63.9%", with 54.6% inconclusive.

## Heart, breathing, blinks

- Verschuere, B., et al. (2004). *Psychophysiology*, 41, 461–466. https://pubmed.ncbi.nlm.nih.gov/15102132/ : "participants showed heart rate deceleration and enhanced electrodermal responding to pictures of the crime they had committed."
- klein Selle, N., et al. (2016). *Psychophysiology*, 53, 579–590. https://pubmed.ncbi.nlm.nih.gov/26615984/ : "the typically observed heart rate deceleration and respiratory suppression were found in suspects, but not in witnesses."
- klein Selle, N., et al. (2017). *Psychophysiology*, 54, 628–639. https://pubmed.ncbi.nlm.nih.gov/28338233/ : "the respiration line length (RLL) shortened and the heart rate (HR) decelerated solely in the conceal condition."
- Verschuere, B., et al. (2009). *Applied Psychophysiology and Biofeedback*, 34, 237–244. https://pubmed.ncbi.nlm.nih.gov/19533337/ : "initial heart rate deceleration is observed when participants remained silent." (Why the player stays silent.)
- Vandenbosch, K., et al. (2009). *International Journal of Psychophysiology*, 71, 118–123. https://pubmed.ncbi.nlm.nih.gov/18708102/ : finger pulse line length from a plethysmograph; "FPLL validity was significantly higher than that of finger pulse amplitude and heart rate."
- Peth, J., Kim, J. S. C., & Gamer, M. (2013). *International Journal of Psychophysiology*, 88, 96–103. https://pubmed.ncbi.nlm.nih.gov/23511446/ : "... accompanied by a reduced blink rate."
- Fukuda, K. (2001). *International Journal of Psychophysiology*, 40, 239–245. https://pubmed.ncbi.nlm.nih.gov/11228351/ : "the blink rate pattern discriminated between relevant and irrelevant stimuli" (video-based blink measurement).

- Irurzun, I. M., Garavaglia, L., Defeo, M. M., & Thomas Mailland, J. (2021). RR interval time series from healthy subjects (version 1.0.0). PhysioNet. https://doi.org/10.13026/51yd-d219 : the beat-to-beat recordings I used to choose what the heart is compared with (`tools/heart.js`), nine adults, aged 24 to 55.

## Prior art: the card test, and camera versions

- Barland, G. H. (1978). *Polygraph*, 7(3). https://polygraph.org/docs/polygraph_1978_073.pdf : "the number test, also known as the stimulation test, stim test, or card test ... In other variations the examiner genuinely does not know what number the subject picked."
- No webcam pulse (rPPG) Concealed Information Test was found in PubMed, Europe PMC, arXiv or the web (searched 9 December 2026). Nearest: thermal cameras (Park et al., 2013, *Frontiers in Human Neuroscience*, https://pmc.ncbi.nlm.nih.gov/articles/PMC3590493/ ; Jain, Tan & Li, ICASSP 2012, https://www.lilabs.com/info/pdf/conf/icassp2012.pdf , "equal error rate (EER) of 16.5% in concealed knowledge recognition for 16 subjects") and EEG P300 card demos.
- Near, with an ordinary camera and the pulse alone: Davoodi et al., 2024, *Scientific Reports* 14:30749, "LieRHRV system for remote lie detection using heart rate variability parameters", https://doi.org/10.1038/s41598-024-80480-5 . Lie detection from heart-rate variability read off facial video, 39 volunteers, 91.7% accuracy reported. It detects lying rather than which item someone recognises, and uses the pulse alone. (Abstract read 22 December 2026.)
- Nearest, because it is a game and reads a webcam: Zhang et al., 2026, *Extended Abstracts of the CHI Conference on Human Factors in Computing Systems*, "Lie to Me: Investigating Remote Deception Detection through rPPG and LLM Analysis", https://doi.org/10.1145/3772363.3798519 . Webcam pulse while a language model questions players of a made-up crime, 18 people: the heart rate of the "guilty" rose 5.1 beats a minute, that of the "innocent" 0.0, and heart rate gave 66.7% accuracy. It asks questions to tell the guilty from the innocent; there is no card test in it. (Abstract read 23 December 2026.)

## Muscle reading: the wrist

- George M. Beard, "Physiology of Mind-Reading", *Popular Science Monthly*, vol. 10, February 1877 (Wikisource): the operator "firmly applies the back of the hand of the subject ... against his own forehead" and "can detect ... the slightest movement, impulse, tremor, tension, or relaxation." Beard saw J. Randall Brown in New Haven and Danielsonville, Connecticut.
- J. Randall Brown (1851–1926), Wikipedia, citing Wiley (2012), Nadis (2005), Jay (1986) and, for the wrist, Alexander (1909): "By some accounts" the first to perform a mind-reading act publicly in the United States, in 1873; on 5 August 1873 he found hidden objects before "an informal audience in a saloon", by muscle reading. The wrist belongs to a trademark act of his stage shows, which the article does not date: he would "take hold of one audience member by the wrist and physically lead that person" to what the audience had chosen. City of the first show UNVERIFIED.
- Stuart Nolan, "The materiality of thought, or how to read minds for fun and profit", Library of Congress blog, 19 May 2023. https://blogs.loc.gov/kluge/2023/05/the-materiality-of-thought-or-how-to-read-minds-for-fun-and-profit/
- The pulse as the tell has an old precedent: Plutarch, *Demetrius* 38 (Loeb, 1920, LacusCurtius): "when any one else came in, Antiochus showed no change; but whenever Stratonicé came ... irregular palpitations of the heart."

## The recording drum

- Khilnani, Thaddanee & Khilnani, "The smoked drum", *Indian Journal of Pharmacology*, 45(6), 643–645, 2013. https://pmc.ncbi.nlm.nih.gov/articles/PMC3847267/ : "Mechanical kymograph was invented by German physiologist Carl Ludwig (1816-1895) in 1847."
- Carl Ludwig, Wikipedia (text of the 1911 Encyclopaedia Britannica): the kymograph "afforded the first instance of the use of the graphic method in physiological inquiries." https://en.wikipedia.org/wiki/Carl_Ludwig (Not "the first recording drum": Thomas Young described recording on a turning cylinder in 1807. The app, README and post say what this source says, and the video no longer says "first".)

## The SDK

- SmartSpectra Node.js metrics and data types: https://smartspectra.presagetech.com/docs/nodejs/metrics.md , https://smartspectra.presagetech.com/docs/data-types.md (pulse rate as a 12-second average; arterial pressure trace "uncalibrated, unitless"; breathing upper and lower traces; EDA proxy needs "over 35 seconds"; 478 face landmarks; eight expressions).
- What stays on the laptop: Presage, SmartSpectra SDK Privacy Policy, effective 3 November 2026, https://presagetech.com/legal/privacy-policy , section 3.1: "Camera images and video are processed on the End User's device and are not sent to Presage." (read 23 December 2026)
- What the SDK sends: the same policy, 4.2 to 4.4 ("During each SDK session, the SDK automatically sends Presage the End User's derived measurements, such as heart rate, breathing rate and heart rate variability"), 7.1 ("We generate Insights using Anthropic, PBC"), 7.4 ("Insights are generated automatically during SDK sessions and cannot currently be turned off") and 10.1 (how long each part is kept). When each one is sent: https://presagetech.com/docs/smartspectra-sdk/llm-insights ("one every 60 seconds for as long as the session runs"). Read 23 December 2026. I have not inspected the traffic.
- The SDK's own repository says something narrower, that it "calls a Presage backend only to authenticate the API key and validate the subscription (gating), never to compute or score metrics remotely" (https://github.com/Presage-Security/SmartSpectra/blob/main/.agents/skills/using-smartspectra/SKILL.md , read 22 December 2026). The policy is the newer and fuller text, so Wristless goes by the policy. Until 23 December the app, the README and the post draft went by the other one.
- Adults only: Presage's Terms of Service, https://presagetech.com/legal/terms-of-service , 30.1(f), "not use the SDK with anyone under 18" (read 23 December 2026).

## Measured by Wristless

- `results/summary.json` (`npm run results`), totals only: every reading whose player told their card, scored by the answer Wristless saved live before it was told, graded readings (after tag `reading-freeze`) apart from the pilot, erased readings included; plus each signal alone and Lykken's points, rescored. Two graded so far, both mine: 23 December 2026 (Queen of Hearts, named) and 26 December (Four of Clubs, missed: Ace of Spades +0.368, Ten of Spades +0.280, Seven of Diamonds +0.161, King of Diamonds -0.009, Four of Clubs -0.032, Queen of Hearts -0.768). Another on 26 December is counted apart under `outside`: the card I wrote, the Jack of Hearts, isn't one of the six. Its scores: Queen of Hearts +0.374, King of Diamonds +0.351, Ten of Spades +0.324, Seven of Diamonds -0.166, Ace of Spades -0.379, Four of Clubs -0.504.
- `results/library.json` (`npm run check`): the published readings scored again, and whether each matches what was said live. Holds only what is shared: one reading, my first, so its 1 of 1 is not the score. The score is in `results/summary.json`.
- `results/sdk-notes.md`: the first live SDK run on this laptop, 10 December 2026 (pulse beats counted from the waveform follow the SDK's own rate, 60 to 78 bpm, 2.9 bpm apart at the median over the same 12 s windows and 6.0 at the most).
  - Also from that run: the SDK marked the breathing as sure for 1.5 s of the 55 (37.3 to 38.8 s), the belly trace stopped three times with no warning near, and after a warning about the chest the pulse needed about 13 s of clean picture to come back (the post says "about 15").
  - The clock: Windows' event log on this laptop has 21 corrections of 1.0 to 5.7 s in the 30 days to 23 December 2026, the largest during a simulated reading.
- About 11 credits for a reading: Presage counts one credit for every 30 seconds measured (the contest page puts 3,000 credits at "about 25 hours of scanning"), and a reading measures for about five and a half minutes. The 55 s test used about 2.

## Pictures

- Ludwig's kymograph, the drum in the app and in the video: Wellcome Collection L0012233, CC BY 4.0, cropped and recoloured. The other engravings in the app: Marey, 1878, public domain. Each is credited in the README and on the app's own page.
- The 1870s scene in the video was made with AI image tools, starting from "Radial pulse.jpg", Wikimedia Commons, public domain: https://commons.wikimedia.org/wiki/File:Radial_pulse.jpg
