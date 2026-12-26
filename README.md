# Wristless

**Think of a card. Wristless tries to find it from your pulse, your breathing and your skin, through a webcam, without touching you.**

![A piece of paper with "Q" and a heart in red pen, beside "Your card is the Queen of Hearts", my camera picture with the outline of a head and shoulders drawn on it, and "I was right"](preview/cover.jpg)

*The card I wrote on 23 December 2026, and what Wristless said after five and a half minutes of watching me. **The app didn't know my card:** its answer was saved 6 minutes and 24 seconds before anyone gave it mine. It was the first full reading anyone sat for. It has missed since: 1 right out of 2 so far, where a guess gets 1 in 6. When it was sure, it was right, and when it missed, it had said it was torn (["Results"](#results)).*

## Watch it

<p>
<a href="https://youtu.be/JH4Js0ClvGs"><img src="preview/video-demo.webp" height="300" alt="The demo video: &quot;My webcam named my card&quot;"></a>
<a href="https://youtube.com/shorts/_UJzwPWkDmE"><img src="preview/video-short.webp" height="300" alt="The Short: &quot;It named my card&quot;"></a>
</p>

**[The demo](https://youtu.be/JH4Js0ClvGs)**, under two minutes, with that reading in it. **[The Short](https://youtube.com/shorts/_UJzwPWkDmE)** is 52 seconds.

J. Randall Brown, a mentalist famous in the 1870s, would take someone from the audience by the wrist, walk them around the room and find the things it had secretly chosen from the way they reacted. Wristless does it with no wrist: you pick one of six cards and write it down, the cards pass on screen three times, and the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/) (`@smartspectra/node-sdk`) reads your pulse waveform, chest and belly breathing, a skin-response estimate, blinks and expressions from the picture, on your own laptop. The card you react to is the one it names.

The method is the Concealed Information Test from psychophysiology: one item you know among items you don't, repeated in a fresh random order, scored by comparing reactions within each pass.

You can also play the reader, with no camera and no key: [jonathansolvesproblems.github.io/wristless](https://jonathansolvesproblems.github.io/wristless/). A sheet writes itself in front of you, eight times faster than anyone sits for it, and you call the card before Wristless would have. The shelf there is for real readings their players choose to share. The first is mine, the Queen of Hearts; the miss is under ["Results"](#results). Beside it are three practice sheets with made-up signals, and they say so on every screen.

Entry for the [DEV Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09), December 2026. [My post about it](https://dev.to/jonathansolvesstuff/wristless-i-wrote-down-a-card-and-my-webcam-named-it-26d0), and [the story on my own site](https://jonathansolvesproblems.com/blog/wristless-webcam-card-trick-presage-smartspectra/), in English or French.

## What it looks like

Every picture here is the real app. The ones with my face, and the traces, cards and answer that go with them, are my reading of 23 December. The miss is mine too, from 26 December. The library pictures are practice sheets with made-up signals, and the line at the top of the screen says so.

| | |
|---|---|
| ![The first screen: the wordmark, "Think of a card", a fan of six cards and an 1878 engraving of a wrist laced into a pulse recorder](preview/01-start.webp) | ![The settle screen: Ludwig's 1847 recording drum with my pulse drawn on it, beside my camera picture and "Let me learn your normal first"](preview/02-settle.webp) |
| **Start.** Six cards. You pick one, write it down and tell nobody. | **Settle.** Your live pulse draws itself on an 1847 recording drum while Wristless learns your normal. |
| ![The Queen of Hearts alone on the screen, above it "Give nothing away. Stay still."](preview/03-card.webp) | ![The hold screen: my camera picture in an oval, and "I lost your heartbeat for a moment. Sit back so I can see your face and the top of your chest."](preview/04-hold.webp) |
| **The cards.** One at a time, three passes, a new order each time. This is all the player sees. The line above the card says which pass you're on. I added it after this reading. | **The hold.** When a signal stops, the cards wait and it says what it lost. It happened to me once, in the last pass. |
| ![The table's chart: breathing, pulse and skin response scrolling, each card marked where it came up](preview/05-watch.webp) | ![The answer: "Your card is the Queen of Hearts", and the moment the skin response rose](preview/06-answer.webp) |
| **For the table.** On a second screen, the people watching get the trace the player can't see. | **The answer.** Your card, and the second you gave it away. |
| ![The whole reading as three strips, one for each pass](preview/07-sheet.webp) | ![How it decided: the six cards in order, the Queen of Hearts at +0.38 and the King of Diamonds at +0.17, what each signal alone would have named, and what was not counted](preview/12-why.webp) |
| **The sheet.** The whole reading, one strip for each pass. | **Why.** Its order of the six cards, what each signal would have said alone, and what it left out. |
| ![A miss: "I'm torn between two. I'll say the Ace of Spades", what fooled it, then "I missed. You wrote the Four of Clubs, my fifth guess of six"](preview/14-missed.webp) | ![A practice sheet writing itself, with six cards to call](preview/09-race.webp) |
| **A miss**, a real one. It says so, and shows what fooled it. | **The library.** A sheet writes itself again and you call the card. |
| ![The end of the race: "You called it after 2 cards. I'd have needed 10, so you were quicker than I was."](preview/10-race-answer.webp) | ![Three phone screens: the library's first page, a practice sheet writing itself, and the answer](preview/11-phone.webp) |
| **The race.** Then you see which of you needed fewer cards. | **On a phone.** The library works there too, in light or dark. |

## Trying it

- **No camera, no key:** the [library](https://jonathansolvesproblems.github.io/wristless/). Pick a sheet (the practice ones are made up), start the drum and call the card as soon as you see it. Then see what Wristless said, what the player wrote, and which of you needed fewer cards.
- **The whole game, no camera, no key:** `npm run rehearse` (about six minutes). A made-up player takes your seat: tell it which card you wrote, and its simulated pulse and breath give that card away. Wristless still has to find it from the signals. Every screen says it's a rehearsal. It never loads the SDK, so it also runs where Windows blocks the SDK's library.
- **The real thing:** `npm start` with a Presage key and a webcam, below.
- **For the people watching:** while a reading runs, http://127.0.0.1:4747/watch shows the player's breathing, pulse waveform and skin response live, every card marked and counted as it comes up. Put it on a second screen behind the laptop: the player sees only the cards. The table writes down its own call and the number of the card it made it on; when it's over, the chart says from which card on Wristless never changed its mind and, once the player has told, which card it was.
- **Where the SDK is used:** every SmartSpectra call is in [`src/sense.js`](src/sense.js). What the SDK sent on this laptop, in a camera check on 10 December and in my first reading, is in [`results/sdk-notes.md`](results/sdk-notes.md).
- **What leaves the laptop:** no picture, but the SDK does send Presage measurements such as your pulse rate and breathing rate while it runs, and they keep them. ["Privacy"](#privacy) has the whole list.
- **Checking the numbers yourself:** `npm run check` scores every published reading again and compares it with what Wristless said live.

## How to run it

Needs Node 22.9 or newer, Windows 11 (x64), macOS on Apple Silicon or Linux x64, and a webcam that gives 25 fps or more.

```bash
git clone https://github.com/JonathanSolvesProblems/wristless
cd wristless
npm install
```

Newer npm versions may warn that two packages (`koffi`, `protobufjs`) have install scripts it did not run. Wristless works without them: on a clean clone the tests pass and the SDK opens the camera.

Get a free Presage key at https://physiology.presagetech.com/auth/register and put it in a file named `.env` in the project folder:

```
PRESAGE_API_KEY=your_key_here
```

Then:

```bash
npm start
```

Your browser opens at http://127.0.0.1:4747/. Pick a card, write it down, tick the consent box (Wristless is for adults: Presage's terms don't allow the SDK on anyone under 18) and press the button. A reading takes about five minutes. Each 30 seconds of live measurement uses one Presage credit, so a reading uses about 11.

If people are watching, open http://127.0.0.1:4747/watch on a second screen plugged into the same laptop (the server only answers on the laptop itself) and turn that screen away from the player. It is the examiner's chart: their breathing, pulse waveform and skin response scrolling at one speed, each card marked where it came up, which card it is and which pass. A few seconds after the answer it also says how many cards Wristless needed (worked out as in "The library", below), so the people at the table can compare that with the call they wrote down. Once the player has told their card, the chart says which it was.

Check the camera and see which signals arrive, without the game. It says what it records and waits for you to press Enter before the camera goes on:

```bash
npm run camtest
```

Then open [`tools/camtest-chart.html`](tools/camtest-chart.html) in your browser and give it the file the check saved: it draws your signals as they were measured, like the ten-signal chart in the demo video. That one is my own check of 10 December, and the page sends nothing anywhere.

Rehearse the whole game with no camera and no key. The page asks which card you wrote and hands it to a simulated player, never to the reader, and says it's a rehearsal on every screen:

```bash
npm run rehearse
```

Its readings go to `tmp/sim-sessions`, are marked `simulated`, and are never counted with real ones.

To film the screen during each reading for a video, start it with `npm run start:broll` (Windows, with ffmpeg on the PATH). Each reading is saved as `broll/<reading id>.mp4`, from the settle screen through the reveal, using the NVIDIA encoder; on other graphics cards set `BROLL_CODEC=libx264`. It films the whole screen, the camera picture on the settle screen included, so the consent box says so while it is on, and `broll/` stays out of git.

## The library

After the reveal, Wristless asks the player whether a stranger may try to read them. It asks only on the laptop the library is published from, marked by a file named `.library-owner` in the project folder (kept out of git); on any other clone the question never comes up, since the reading would have nowhere to go. Readings whose players said yes go into a public library, where anyone can study a sheet and name the card before Wristless shows its answer:

```bash
npm run library           # copy the shared readings from tmp/sessions into library/
npm run publish-library   # put library/ on GitHub and rebuild the page
npm run site              # or build the page locally into site/
```

The library is published as the branch `library`: one commit holding only `library/`, replaced at every publish, so a reading its player takes back or erases is gone from the branch at the next publish instead of staying in its history. Three limits I can't remove: GitHub can still show an old commit for a while, and the repository's public activity lists its id, so someone who goes looking can find it; it keeps the files each page was built from for a day; and anyone who downloaded the library before keeps their copy. `library/` is not part of `main`. The page at [jonathansolvesproblems.github.io/wristless](https://jonathansolvesproblems.github.io/wristless/) is built from that branch by `.github/workflows/pages.yml`.

The practice sheets on the page come from [`tools/practice.js`](tools/practice.js): made-up signals from fixed seeds, scored by the same code as a person's reading. They are drawn when the page is built, they never enter `library/`, and no count includes them. One of the three is a card Wristless gets wrong.

A library entry whose reading is no longer in `tmp/sessions` is kept, with a warning, because its player can no longer take it back from the reveal; `node tools/library.js --prune` removes such entries.

On the page, a sheet writes itself again one pass after another, and a visitor can call the card at any moment. Wristless answers once, after the last pass, so its side of the race is worked out afterwards: the same scoring runs again after every card, using only what had been recorded by then ([`src/running.js`](src/running.js)). "I'd have had it after 7" means that from the seventh card on, the name it would have given never changed.

Each reading in the library carries its samples, packed, with times counted from the start of the reading. Anyone can score every one of them again with the same code and compare with what Wristless said live, before it knew the card (it fetches the `library` branch each time). A reading that today's code scores differently is left out at the next publish, so that it can't hold up a removal, and the check says how many were:

```bash
npm run check
```

### If it says "could not load packaged runtime ... smartspectra_capi.dll"

On Windows 11 this is usually Smart App Control. `npm run rehearse` and the library page work anyway; a real reading needs the fix. The SmartSpectra SDK's DLLs are not code-signed (SDK 3.5.0), and with Smart App Control **On**, Windows refuses to load them (Windows error 4551). There is no per-file exception: the fix is Windows Security > App & browser control > Smart App Control > Off. Machines where it is Off or in evaluation mode, and macOS and Linux, are not affected.

## Checks

```bash
npm test
```

Run one full reading through the server's real HTTP path on the simulator, with a planted signal loss and a watcher's screen open, and check every step (takes about seven minutes). The last run is in [`results/e2e-sim-last-run.txt`](results/e2e-sim-last-run.txt):

```bash
npm run e2e
```

## Results

**Two readings that count: one right, one wrong.** A guess is right 1 time in 6, and two readings can't say how often this is. All of them so far are mine.

**The one it got right.** I sat for it on 23 December 2026, after the scoring was frozen. I wrote the Queen of Hearts, and it named the Queen of Hearts and saved that before it was given my card.

The app didn't know my card, and had no way to. The code I sat for was pushed here 14 minutes before the reading started ([`23587d1`](https://github.com/JonathanSolvesProblems/wristless/commit/23587d1)), it refuses a card until its own answer is on disk (`recordTruth` in [`server.js`](server.js)), and mine went in 6 minutes and 24 seconds after the answer was saved. I told no other person my card. The one I had told was Claude Code, the AI I built this with, a minute before I sat down. It opened the app and typed the card in for me, so I don't call it a blind test.

It was close, too. The Queen scored +0.38 and the King of Diamonds +0.17. The skin response was highest on the Queen in the first two passes but fourth of six in the last, my chest breathing had the two about level (+0.575 and +0.566), and my heart rate pointed at the King. Without the skin response it would have said the King, and Lykken's 1959 way of counting points (2 for the biggest reaction in a pass, 1 for the second), which `npm run results` works out over all my signals, says the King as well. On the skin response alone, which is what he measured, his points say the Queen. The SDK was sure of my breathing about half the time ([`results/sdk-notes.md`](results/sdk-notes.md)). More readings are what would settle it, and they all go in [`results/summary.json`](results/summary.json), whichever way they fall.

Before that reading there were a 55 second live test of the SDK on me, nine strangers' heartbeats from PhysioNet that I chose the heart measure on ([`results/heart-measure.txt`](results/heart-measure.txt)), and simulated readings, which test the code and say nothing about people.

**The one it got wrong was the blind one.** On 26 December I wrote the Four of Clubs and told nobody, Claude Code included, until the answer was on the screen. It said "I'm torn between two" and named the Ace of Spades, at +0.37, with the Ten of Spades at +0.28. My card came fifth of six, at -0.03. Lykken's way of counting says the Ace too.

![The miss: "I'm torn between two. I'll say the Ace of Spades", what fooled it, then "I missed. You wrote the Four of Clubs, my fifth guess of six"](preview/14-missed.webp)

Two things I noticed, and neither is proof. It says it's torn when the top two cards are less than 0.20 apart, a line set on simulated readings before anyone sat ([`tools/torn.js`](tools/torn.js)). It was sure once, only just (0.21), and that was the time it was right. And my chest breathing, read alone, would have named the right card in both. With five signals working, one of them doing that by luck isn't rare, so the scoring stays as it was.

**One more can't be graded, and that was my mistake.** Earlier on 26 December I wrote the Jack of Hearts, which isn't one of the six, so no answer could have been right. I also had music on and coffee next to me. It said "I'm torn between two" and named the Queen of Hearts, at +0.37, with the King of Diamonds at +0.35 and the Ten of Spades at +0.32. That is what I'd hope to see when the card on the paper never comes up, but one of each proves nothing. It's counted on a line of its own (`outside`), neither a hit nor a miss.

![The answer to the reading with the Jack: "I'm torn between two. I'll say the Queen of Hearts"](preview/13-torn.webp)

What it changed in the app, and nothing in the scoring: before the camera goes on, the start button now asks whether your card is one of the six and shows them; after the answer you can say "My card isn't one of these"; and when three cards or more are almost level, it says so instead of "torn between two".

`npm run results` scores every reading in `tmp/sessions` into `results/summary.json`: how often Wristless named the card live, before the player told it, against 1 in 6 by chance, plus what each signal alone would have named. It counts every reading whose player told their card, erased ones included, so a miss can't be erased out of it (planted controls, below, are totalled apart, by kind), and it says how many more ended with me naming a card and the player never telling theirs, how many had a card written that isn't one of the six, and how many ended without my naming one (stopped early, or too many cards set aside). The scoring was frozen before the first live reading, at the git tag `reading-freeze`; what I changed before that, and why, is in [`results/controls.md`](results/controls.md). Readings taken after the tag was made are graded. If the scoring ever has to change, the tag is made again at that moment and every earlier reading counts as pilot, reported apart. The file is public, so it holds totals only: no line about any one reading. That list is written to `tmp/`, which is not in git.

The planted controls, readings where the player breaks a rule on purpose (talks, looks away, leans out) and Wristless must void those passes, are written down in [`results/controls.md`](results/controls.md), each with the outcome I expect. None has been run on a person yet. The same rules are tested on simulated readings in [`test/reader.test.js`](test/reader.test.js).

## Privacy

**What the SDK sends.** All the measuring happens inside the SDK, on your laptop, and no video or picture is sent. None is saved either, except in the filming mode above (`npm run start:broll`). What is read off the face (expression scores, blinks, where the head and eyes point) stays on the laptop as numbers, unless the player shares the reading. Wristless itself sends nothing. While a reading runs, though, the SDK sends Presage, in the United States:

- the player's **pulse rate and breathing rate**: once when each has settled, then about once a minute. Presage passes them to an AI model (Anthropic's), which writes a short note on them. The SDK calls this [LLM Insights](https://presagetech.com/docs/smartspectra-sdk/llm-insights), does it in every session, and has no way to turn it off. Wristless never uses the note: it counts that one arrived and drops it. The policy also names **heart rate variability**; Wristless never asks the SDK for that one, so I don't expect it to be sent, but I can't promise it. Presage keeps the numbers and the note for as long as the account behind your API key is open and deletes them within 60 days after it closes (backup copies expire within 90 days), so erasing a reading here doesn't reach them. What it has stripped of anything that points to a person or a laptop it may keep with no time limit, and use to improve its services, train its models and do research;
- what it needs to check the key and fetch its models: the key, a scrambled id of the laptop, the SDK's version, the laptop's IP address;
- usage records: when a session started and ended and how many measurements it made, not what they were. Presage keeps these, and its server logs, for up to a year, and its security records for up to seven.

The SDK's technical telemetry is off. All of this is from [Presage's SDK privacy policy](https://presagetech.com/legal/privacy-policy), sections 3, 4, 6, 7 and 10; I haven't inspected the traffic myself. The consent box says the part about pulse and breathing before the camera goes on. Questions about what Presage holds go to support@presagetech.com, questions about Wristless to this repository's issues.

**What stays on your laptop.** Each reading saves its derived numbers there until the player erases it: the signal values over time, the cards shown and when, the SDK's status messages and frame rate, how many of its notes arrived, what the screen said and when, the camera's name, the first name if one was typed, the answer, and the card the player wrote. The SDK also keeps a key file of its own for this laptop (on Windows in `%LOCALAPPDATA%\Presage`); Wristless neither reads nor removes it. The first screen lists every reading still kept there, each with its own erase. If the page is closed during a reading, the camera goes off within half a minute. "On your laptop" holds only if the project folder does: in one that OneDrive, iCloud or Dropbox copies, the readings are copied with it, and an erased one can stay in that drive's own bin for a while. Wristless spots such a folder and names the drive in the consent box and in the terminal. The camera check (`npm run camtest`) is not a reading: it saves every signal it measured in `tmp/camtest-<time>.json`, and deleting that file erases it.

**Erasing.** "Erase this reading", on the reveal and after a stopped reading, removes the signals, the sheet, the name and any film of the reading. A short record stays: when the reading started, Wristless's order of the six cards, the card the player wrote (or that it wasn't one of the six), and when each of those was saved. A planted control ("Results") keeps its label too, so erasing one doesn't turn it into a miss. If the reading was ever shared, the random id it had in the library stays too, so the next publish can take it out. Nothing about the player's body, and an erased miss still counts as a miss in the totals.

**Sharing.** Wristless publishes a reading only if its player says yes after the reveal, once they have told their card, and only when the library is published. A shared reading carries every signal Wristless measured, as numbers over time (pulse waveform and heart rate, chest and belly breathing, the skin estimate, blinks, talking, expression scores, which way the head and eyes pointed and how open the eyes were, as a few numbers rather than the face mesh), the card times, the answer and the card they wrote; their first name only if they tick that too; the date but not the time of day. One number stays on the laptop: how many pixels apart the corners of their eyes were, which the score never uses. The reading is filed under a random id drawn when they first share it, not under the reading's own id, which is the time it started. Taking it back or erasing it removes it at the next publish (see "The library"). A rehearsal can never be shared.

The one thing I publish without that yes is the totals in `results/summary.json`: how many readings, how many I named. It has no line about any one reading and no signal from any of them. My own three readings are described in this README and the SDK notes, and the first one is in the video, because I was the player and I put them there.

The server listens on 127.0.0.1 only and answers only its own page: a request from another website, or one that is not JSON, is refused, so no other page can start the camera.

## Sources

Every quote and number in the app, the post and the video, with where it was read, is in [`post/sources.md`](post/sources.md). The ones the video says out loud:

- J. Randall Brown found hidden objects by muscle reading, first for a saloon audience on 5 August 1873. In one of his trademark acts he took an audience member by the wrist and walked them around the room: [Wikipedia, J. Randall Brown](https://en.wikipedia.org/wiki/J._Randall_Brown), citing Wiley (2012) for the saloon and Alexander (1909) for the wrist.
- Carl Ludwig's kymograph, 1847, the first use of a machine that writes its own record in the study of living bodies: Khilnani, Thaddanee & Khilnani, [*Indian Journal of Pharmacology*, 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3847267/); [Wikipedia, Carl Ludwig](https://en.wikipedia.org/wiki/Carl_Ludwig).
- The Concealed Information Test, 1959: Lykken, *Journal of Applied Psychology*, 43(6), 1959, [doi:10.1037/h0046060](https://doi.org/10.1037/h0046060).
- It detects recognition, not lies: Meijer et al., "Memory detection with the Concealed Information Test", [*Psychophysiology*, 2014](https://pubmed.ncbi.nlm.nih.gov/24916920/).
- Ten SmartSpectra metric types in one reading: `READING_METRICS` in [`src/sense.js`](src/sense.js).
- The SDK measures on the laptop: Presage's [SDK privacy policy](https://presagetech.com/legal/privacy-policy), section 3, "Camera images and video are processed on the End User's device and are not sent to Presage." What it does send is under "Privacy".

## Terms

These are my terms for Wristless, not Presage's. It is a game for adults. What it says about someone is entertainment: don't use it to diagnose or treat anything, to judge whether a person is telling the truth, or to decide anything about them. It comes as it is, with no warranty from me or, for the SDK inside it, from Presage, and neither of us is liable for what comes of using it, as far as the law allows. The SDK is Presage's: you may not reverse engineer it.

## License

The code is MIT. The typeface is Besley by the Besley Project Authors, under the SIL Open Font License 1.1 (`ui/fonts/OFL.txt`). The engravings are from É.-J. Marey, *La méthode graphique* (1878), public domain, and of Ludwig's kymograph, Wellcome Collection, CC BY 4.0.
