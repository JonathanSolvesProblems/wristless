// Every SmartSpectra SDK call in Wristless lives in this file.
//
// The SDK opens the webcam itself (main-process capture holds 30 fps on Windows) and
// emits metric packets. We flatten each packet into timestamped samples per channel and
// keep only what the reader scores: no video frame is stored anywhere.
import {
  SmartSpectraSDK, CameraSelection, MetricType, decodeMetrics, SmartSpectraLogLevel,
} from '@smartspectra/node-sdk';

// The ten metric types a reading uses. HRV is left out: its 60 s window is longer than
// one card, and asking for it is not needed for anything shown on screen.
export const READING_METRICS = [
  MetricType.PULSE_RATE,
  MetricType.ARTERIAL_PRESSURE_TRACE,
  MetricType.CHEST_BREATHING,
  MetricType.ABDOMEN_BREATHING,
  MetricType.BREATHING_RATE,
  MetricType.EDA_TRACE,
  MetricType.BLINKING,
  MetricType.TALKING,
  MetricType.EXPRESSIONS,
  MetricType.FACE_LANDMARKS,
];

export const EXPRESSION_NAMES = ['unspecified', 'angry', 'contempt', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise'];

export function sdkVersion() { return SmartSpectraSDK.version; }

export function listCameras() {
  try { return SmartSpectraSDK.availableCameras().map((c) => ({ id: c.id, name: c.name })); } catch { return []; }
}

// Protobuf int64 timestamps arrive as number or Long; they are microseconds since the epoch.
export function tsMs(ts) {
  if (ts == null) return null;
  const n = typeof ts === 'object' ? Number(ts.toString()) : Number(ts);
  return Number.isFinite(n) ? n / 1000 : null;
}

const round = (v, d = 4) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

// Head turn and tilt from the 478-point face mesh (MediaPipe indexes: 1 nose tip,
// 33 and 263 outer eye corners, 152 chin). Ratios, so they do not depend on distance.
export function headPose(points) {
  if (!Array.isArray(points) || points.length <= 263) return null;
  const n = points[1], l = points[33], r = points[263], c = points[152];
  if (!n || !l || !r || !c || r.x === l.x) return null;
  const ey = (l.y + r.y) / 2;
  if (c.y === ey) return null;
  return {
    yaw: round((n.x - l.x) / (r.x - l.x), 3), // 0.5 = facing the camera
    pitch: round((n.y - ey) / (c.y - ey), 3),
    size: round(Math.abs(r.x - l.x), 1), // eye-corner distance in px, a proxy for distance
  };
}

// How open the eyes are, from the same mesh: the eye aspect ratio of Soukupová and Čech
// (2016), averaged over both eyes (about 0.25 to 0.35 open, near 0 shut). A glance down
// at a phone with the head still lowers the lids for a second or more; a blink lasts a
// few frames. iy is where the iris sits between the lids (0 top, 1 bottom), present only
// when the mesh carries the ten iris points (478 points); it is saved for calibration
// and not scored yet.
const EYES = [
  { p: [33, 160, 158, 133, 153, 144], lid: [159, 145], iris: 468 },
  { p: [362, 385, 387, 263, 373, 380], lid: [386, 374], iris: 473 },
];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const avg = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;

export function eyeOpen(points) {
  if (!Array.isArray(points) || points.length < 468) return null;
  const ears = [], iys = [];
  for (const e of EYES) {
    const [p1, p2, p3, p4, p5, p6] = e.p.map((i) => points[i]);
    if (!(p1 && p2 && p3 && p4 && p5 && p6)) continue;
    const w = dist(p1, p4);
    if (!w) continue;
    ears.push((dist(p2, p6) + dist(p3, p5)) / (2 * w));
    const ir = points[e.iris], up = points[e.lid[0]], lo = points[e.lid[1]];
    if (ir && up && lo && lo.y !== up.y) iys.push((ir.y - up.y) / (lo.y - up.y));
  }
  if (!ears.length) return null;
  const out = { ear: round(avg(ears), 3) };
  if (iys.length) out.iy = round(avg(iys), 3);
  return out;
}

/**
 * Flatten one decoded metrics packet into [{ ch, t, ...fields }] with t in epoch ms.
 * Channels: pulse, ap (arterial pressure trace = pulse waveform), chest, belly, brate,
 * eda, blink, talk, expr, head.
 */
export function flatten(m) {
  const out = [];
  const meas = (ch, arr, withConf) => {
    for (const s of arr ?? []) {
      const t = tsMs(s.timestamp);
      if (t == null || !Number.isFinite(s.value)) continue; // null or NaN: a hole, not a zero
      const o = { ch, t, v: round(s.value, 5), stable: !!s.stable };
      if (withConf) o.conf = round(s.confidence ?? 0, 1);
      out.push(o);
    }
  };
  meas('pulse', m?.cardio?.pulseRate, true);
  meas('ap', m?.cardio?.arterialPressureTrace, true);
  meas('chest', m?.breathing?.upperTrace, false);
  meas('belly', m?.breathing?.lowerTrace, false);
  meas('brate', m?.breathing?.rate, true);
  meas('eda', m?.eda?.trace, false);
  for (const s of m?.face?.blinking ?? []) { const t = tsMs(s.timestamp); if (t != null) out.push({ ch: 'blink', t, on: !!s.detected, stable: !!s.stable }); }
  for (const s of m?.face?.talking ?? []) { const t = tsMs(s.timestamp); if (t != null) out.push({ ch: 'talk', t, on: !!s.detected, stable: !!s.stable }); }
  for (const s of m?.face?.expression ?? []) {
    const t = tsMs(s.timestamp);
    if (t == null) continue;
    const scores = {};
    for (const sc of s.scores ?? []) { const name = EXPRESSION_NAMES[sc.type ?? 0]; if (name) scores[name] = round(sc.confidence ?? 0, 1); }
    out.push({ ch: 'expr', t, scores, stable: !!s.stable });
  }
  for (const s of m?.face?.landmarks ?? []) {
    const t = tsMs(s.timestamp);
    const p = headPose(s.value);
    if (t != null && p) out.push({ ch: 'head', t, ...p, ...(eyeOpen(s.value) ?? {}), stable: !!s.stable });
  }
  return out;
}

// Nearest-neighbour downscale of one SDK output frame to `w` pixels wide, as RGB bytes.
// Used only for the framing preview on the settle screen; never stored.
// pixelFormat: 0 RGB, 1 BGR, 2 RGBA, 3 BGRA (others are skipped).
export function downscaleRGB(buf, width, height, stride, pixelFormat, w = 192) {
  const bpp = pixelFormat <= 1 ? 3 : pixelFormat <= 3 ? 4 : 0;
  if (!bpp) return null;
  const bgr = pixelFormat === 1 || pixelFormat === 3;
  const h = Math.round((height / width) * w);
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y * height) / h);
    for (let x = 0; x < w; x++) {
      const si = sy * stride + Math.floor((x * width) / w) * bpp;
      const di = (y * w + x) * 3;
      out[di] = buf[si + (bgr ? 2 : 0)]; out[di + 1] = buf[si + 1]; out[di + 2] = buf[si + (bgr ? 0 : 2)];
    }
  }
  return { w, h, rgb: out };
}

/**
 * Start a live session on one camera. Returns a handle with stop() and preview(on).
 * Callbacks: onSamples(samples[]), onValidation({t, code, hint}), onStatus(status),
 * onError({code, message, retryable}), onFps(fps), onPacket(rawDecoded) for debugging,
 * onFrame({w, h, rgb}) about 6 times a second while the preview is on.
 * Samples newer than the last one seen on the same channel are passed on, so a trace
 * re-sent as a rolling window is not counted twice.
 */
export function startSensing({ apiKey, cameraId, metrics = READING_METRICS, onSamples, onValidation, onStatus, onError, onFps, onPacket, onFrame, logLevel }) {
  const sdk = new SmartSpectraSDK({
    apiKey,
    requestedMetrics: metrics,
    enableTelemetry: false,
    logLevel: logLevel ?? SmartSpectraLogLevel.kWarning,
  });
  const lastT = new Map();
  let frames = 0;
  sdk.on('processingStatus', (s) => onStatus?.(s));
  sdk.on('validationStatus', (code, ts, hint) => onValidation?.({ t: tsMs(ts) ?? Date.now(), code, hint }));
  sdk.on('error', (code, message, retryable) => onError?.({ code, message, retryable }));
  sdk.on('frameSentThrough', () => { frames++; });
  sdk.on('metrics', (buf) => {
    const m = decodeMetrics(buf);
    if (Buffer.isBuffer(m)) return;
    onPacket?.(m);
    const fresh = [];
    for (const s of flatten(m)) {
      const prev = lastT.get(s.ch) ?? -Infinity;
      if (s.t > prev) { fresh.push(s); }
    }
    for (const s of fresh) lastT.set(s.ch, Math.max(lastT.get(s.ch) ?? -Infinity, s.t));
    if (fresh.length) onSamples?.(fresh);
  });
  let previewOn = !!onFrame, lastFrame = 0;
  sdk.on('videoOutput', (buf, width, height, stride, pixelFormat) => {
    if (!previewOn || !onFrame) return;
    const now = Date.now();
    if (now - lastFrame < 160) return;
    lastFrame = now;
    const f = downscaleRGB(buf, width, height, stride, pixelFormat);
    if (f) onFrame(f);
  });
  const fpsTimer = setInterval(() => { onFps?.(frames); frames = 0; }, 1000);
  try {
    sdk.useCamera(cameraId ? CameraSelection.byId(cameraId) : CameraSelection.default, { width: 1280, height: 720 });
    sdk.start();
  } catch (e) {
    // the camera did not open: leave nothing running behind, so the next try starts clean
    clearInterval(fpsTimer);
    Promise.resolve().then(() => sdk.destroy()).catch(() => {});
    throw e;
  }
  let stopped = false;
  return {
    preview(on) { previewOn = !!on; },
    async stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(fpsTimer);
      try { await sdk.stopAsync(); } finally { await sdk.destroy(); }
    },
  };
}
