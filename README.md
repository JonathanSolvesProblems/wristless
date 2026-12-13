# Wristless

**Think of a card. Wristless finds it from your breath and your heartbeat, through a webcam, without touching you.**

In the 1870s, stage mentalists found a hidden object by holding a spectator's wrist and feeling them react as they walked past it. Wristless does the same thing with no wrist: you pick one of six cards and write it down, the cards pass on screen three times, and the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/) reads your pulse waveform, chest and belly breathing, a skin-response estimate, blinks and expressions on your own laptop. The card you react to is the one it names.

The method is the Concealed Information Test from psychophysiology: one item you know among items you don't, repeated in a fresh random order, scored by comparing reactions within each pass.

Read the people Wristless read, with no camera and no key: [jonathansolvesproblems.github.io/wristless](https://jonathansolvesproblems.github.io/wristless/). Each sheet there is a real reading its player chose to share. Name their card, then see what Wristless named.

Entry for the [DEV Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09), December 2026. Work in progress.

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

Your browser opens at http://127.0.0.1:4747/. Pick a card, write it down, tick the consent box and press the button. A reading takes about five minutes. Each 30 seconds of live measurement uses one Presage credit.

Check the camera and see which signals arrive, without the game:

```bash
npm run camtest
```

Rehearse the whole game with no camera and no key. A simulator makes up the signals, and the page says so on every screen:

```bash
npm run rehearse
```

Its readings go to `tmp/sim-sessions`, are marked `simulated`, and are never counted with real ones.

To film the screen during each reading for a video, start it with `npm run start:broll` (Windows, with ffmpeg on the PATH). Each reading is saved as `broll/<reading id>.mp4`, from the settle screen through the reveal, using the NVIDIA encoder; on other graphics cards set `BROLL_CODEC=libx264`. It films the whole screen, the camera picture on the settle screen included, so the consent box says so while it is on, and `broll/` stays out of git.

## The library

After the reveal, Wristless asks the player whether a stranger may try to read them. Readings whose players said yes go into a public library, where anyone can study a sheet and name the card before Wristless shows its answer:

```bash
npm run library   # copy the shared readings from tmp/sessions into library/
npm run site      # build the library page into site/
```

A library entry whose reading is no longer in `tmp/sessions` is kept, with a warning, because its player can no longer take it back from the reveal; `node tools/library.js --prune` removes such entries.

Pushing `library/` publishes the page at [jonathansolvesproblems.github.io/wristless](https://jonathansolvesproblems.github.io/wristless/) through GitHub Pages (`.github/workflows/pages.yml`). Each reading in the library carries its samples, packed, with times counted from the start of the reading. Anyone can score every one of them again with the same code and compare with what Wristless said live, before it knew the card:

```bash
npm run check
```

### If it says "could not load packaged runtime ... smartspectra_capi.dll"

On Windows 11 this is usually Smart App Control. The SmartSpectra SDK's DLLs are not code-signed (SDK 3.5.0), and with Smart App Control **On**, Windows refuses to load them (Windows error 4551). There is no per-file exception: the fix is Windows Security > App & browser control > Smart App Control > Off. Machines where it is Off or in evaluation mode, and macOS and Linux, are not affected.

## Checks

```bash
npm test
```

Run one full reading through the server's real HTTP path on the simulator, with a planted signal loss, and check every step (takes about six minutes):

```bash
npm run e2e
```

## Privacy

The SDK runs on your laptop with telemetry off and contacts Presage only to check the key and count usage. No video or image is saved or sent. Each reading saves its derived numbers (signal values over time, the cards shown and when, the answer) on your laptop.

A reading leaves the laptop only if its player says yes after the reveal, once they have told their card, and only when the library is exported and pushed. It carries the signals, the card times, the answer and the card they wrote; their first name only if they tick that too; the date but not the time of day. It is filed under a random id drawn when they first share it, not under the reading's own id, which is the time it started. They can take it back until the next export. A rehearsal can never be shared.

## License

The code is MIT. The typeface is Besley by the Besley Project Authors, under the SIL Open Font License 1.1 (`ui/fonts/OFL.txt`). The engravings are from É.-J. Marey, *La méthode graphique* (1878), public domain, and of Ludwig's kymograph, Wellcome Collection, CC BY 4.0.
