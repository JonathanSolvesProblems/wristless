# Wristless

**Think of a card. Wristless finds it from your breath and your heartbeat, through a webcam, without touching you.**

In the 1870s, stage mentalists found a hidden object by holding a spectator's wrist and feeling them react as they walked past it. Wristless does the same thing with no wrist: you pick one of six cards and write it down, the cards pass on screen three times, and the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/) reads your pulse waveform, chest and belly breathing, a skin-response estimate, blinks and expressions on your own laptop. The card you react to is the one it names.

The method is the Concealed Information Test from psychophysiology: one item you know among items you don't, repeated in a fresh random order, scored by comparing reactions within each pass.

Entry for the [DEV Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09), December 2026. Work in progress.

## How to run it

Needs Node 20 or newer, Windows 11 (x64), macOS on Apple Silicon or Linux x64, and a webcam that gives 25 fps or more.

```bash
git clone https://github.com/JonathanSolvesProblems/wristless
cd wristless
npm install
```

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

### If it says "could not load packaged runtime ... smartspectra_capi.dll"

On Windows 11 this is usually Smart App Control. The SmartSpectra SDK's DLLs are not code-signed (SDK 3.5.0), and with Smart App Control **On**, Windows refuses to load them (Windows error 4551). There is no per-file exception: the fix is Windows Security > App & browser control > Smart App Control > Off. Machines where it is Off or in evaluation mode, and macOS and Linux, are not affected.

## Checks

```bash
npm test
```

## Privacy

The SDK runs on your laptop with telemetry off and contacts Presage only to check the key and count usage. No video or image is saved or sent. Each reading saves its derived numbers (signal values over time, the cards shown and when, the answer) on your laptop.

## License

MIT
