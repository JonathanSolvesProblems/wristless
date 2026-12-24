// Access check and channel census. Runs one live session with the ten reading metrics,
// prints what arrives every two seconds, then a per-channel summary (first arrival,
// sample count, median spacing, value range) and saves the stream to tmp/.
//
//   npm run camtest                 list cameras, then 50 s on camera 0
//   npm run camtest -- 1 60         camera 1, 60 seconds
//   npm run camtest -- 0 50 yes     the same, without waiting for Enter
//   METRICS=pulse npm run camtest   only PULSE_RATE + ARTERIAL_PRESSURE_TRACE (fallback test)
import fs from 'node:fs';
import { createInterface } from 'node:readline';
import { MetricType } from '@smartspectra/node-sdk';
import { startSensing, listCameras, sdkVersion, READING_METRICS } from '../src/sense.js';

const cams = listCameras();
console.log('SmartSpectra Node SDK', sdkVersion());
cams.forEach((c, i) => console.log(`  [${i}] ${c.name}`));
const key = process.env.PRESAGE_API_KEY;
if (!key) { console.log('\nPut PRESAGE_API_KEY in .env to run a live check.'); process.exit(0); }

const idx = Number(process.argv[2] ?? 0);
const seconds = Number(process.argv[3] ?? 50);
const cam = cams[idx];
if (!cam) { console.error('No camera at index', idx); process.exit(1); }
const metrics = process.env.METRICS === 'pulse'
  ? [MetricType.PULSE_RATE, MetricType.ARTERIAL_PRESSURE_TRACE]
  : READING_METRICS;
console.log(`\nCamera "${cam.name}", ${seconds} s, metrics [${metrics.join(',')}]. Sit back so the camera sees your face and the top of your chest.\n`);

// the game asks before the camera goes on, and so does this
console.log("This turns your camera on and saves what it measures, every signal but no picture, in tmp/camtest-<time>.json.");
console.log('Delete that file to erase it. The SDK sends measurements such as your pulse rate and breathing rate to Presage, who keep them and have an AI service write a note on them (README, "Privacy"). For adults only.');
if (process.argv[4] !== 'yes') {
  if (!process.stdin.isTTY) { console.log('\nNobody is at the keyboard to agree. Add "yes" after the seconds: npm run camtest -- 0 50 yes'); process.exit(1); }
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((go) => ask.question('\nPress Enter if that is all right, or Ctrl+C to stop. ', go));
  ask.close();
}

const t0 = Date.now();
const samples = [], validation = [], errors = [], packets = [];
let tickCounts = {}, fps = 0, lastCode = null;
const rel = (t) => ((t - t0) / 1000).toFixed(1);

const h = startSensing({
  apiKey: key,
  cameraId: cam.id,
  metrics,
  onSamples: (arr) => { for (const s of arr) { samples.push(s); tickCounts[s.ch] = (tickCounts[s.ch] ?? 0) + 1; } },
  onValidation: (v) => { validation.push({ ...v, at: Date.now() }); if (v.code !== lastCode) { console.log(`${rel(Date.now())}s validation ${v.code} ${v.hint ?? ''}`); lastCode = v.code; } },
  onStatus: (s) => console.log(`${rel(Date.now())}s status ${s}`),
  onError: (e) => { errors.push(e); console.error(`${rel(Date.now())}s ERROR`, e); },
  onFps: (f) => { fps = f; },
  onPacket: (m) => {
    if (packets.length >= 6) return;
    // packet framing: how many samples per channel each packet carries, and their time span
    const shape = {};
    const span = (arr) => (arr?.length ? { n: arr.length } : undefined);
    shape.pulse = span(m?.cardio?.pulseRate); shape.ap = span(m?.cardio?.arterialPressureTrace);
    shape.chest = span(m?.breathing?.upperTrace); shape.belly = span(m?.breathing?.lowerTrace);
    shape.brate = span(m?.breathing?.rate); shape.eda = span(m?.eda?.trace);
    shape.blink = span(m?.face?.blinking); shape.expr = span(m?.face?.expression); shape.lm = span(m?.face?.landmarks);
    packets.push({ at: Date.now() - t0, shape: JSON.parse(JSON.stringify(shape)) });
  },
});

const tick = setInterval(() => {
  const last = (ch) => [...samples].reverse().find((s) => s.ch === ch);
  const p = last('pulse'), b = last('brate');
  const counts = Object.entries(tickCounts).map(([k, v]) => `${k}:${v}`).join(' ');
  console.log(`${rel(Date.now())}s fps=${fps} pulse=${p ? `${p.v.toFixed(1)} c${p.conf}${p.stable ? ' stable' : ''}` : '-'} breath=${b ? `${b.v.toFixed(1)} c${b.conf}` : '-'} | ${counts}`);
  tickCounts = {};
}, 2000);

setTimeout(async () => {
  clearInterval(tick);
  await h.stop();
  const by = {};
  for (const s of samples) (by[s.ch] ??= []).push(s);
  console.log('\nChannel        n   first(s)  median dt(ms)  range');
  const summary = {};
  for (const [ch, arr] of Object.entries(by)) {
    const dts = arr.slice(1).map((s, i) => s.t - arr[i].t).sort((a, b) => a - b);
    const med = dts.length ? dts[Math.floor(dts.length / 2)] : null;
    const vals = arr.map((s) => s.v ?? s.yaw ?? (s.on ? 1 : 0)).filter((v) => typeof v === 'number');
    const range = vals.length ? `${Math.min(...vals).toFixed(3)}..${Math.max(...vals).toFixed(3)}` : '';
    summary[ch] = { n: arr.length, firstS: (arr[0].t - t0) / 1000, medianDtMs: med, range };
    console.log(`${ch.padEnd(10)} ${String(arr.length).padStart(5)} ${((arr[0].t - t0) / 1000).toFixed(1).padStart(9)} ${String(med?.toFixed(1) ?? '-').padStart(13)}  ${range}`);
  }
  const missing = ['pulse', 'ap', 'chest', 'belly', 'brate', 'eda', 'blink', 'talk', 'expr', 'head'].filter((c) => !by[c] && (process.env.METRICS !== 'pulse' || ['pulse', 'ap'].includes(c)));
  console.log(missing.length ? `\nMissing channels: ${missing.join(', ')}` : '\nAll requested channels arrived.');
  console.log('Packet framing (first packets):', JSON.stringify(packets));
  fs.mkdirSync('tmp', { recursive: true });
  const out = `tmp/camtest-${new Date(t0).toISOString().replace(/[:.]/g, '-')}.json`;
  fs.writeFileSync(out, JSON.stringify({ sdk: sdkVersion(), camera: cam.name, seconds, t0, metrics, summary, errors, validation, packets, samples }));
  console.log(`Saved ${out}`);
  process.exit(0);
}, seconds * 1000);
