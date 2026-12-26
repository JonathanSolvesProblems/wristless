// Wristless page: shows the cards and the result; the server does the reading.
import { PIPS, NIB, isRed, cardEl } from './cards.js';

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const SIGNAL_NAMES = { chestSuppression: 'Chest breathing', bellySuppression: 'Belly breathing', heartSlowing: 'Heart rate', skinRise: 'Skin response', blinkHold: 'Blinks', faceFlicker: 'Your face' };
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
// what a card you know does to each signal, in the reveal's words
const LOOKED = [[['chestSuppression', 'bellySuppression'], 'breathing that goes quiet'], [['heartSlowing'], 'a heart that slows'], [['skinRise'], 'a skin response that rises'], [['blinkHold'], 'blinks held back'], [['faceFlicker'], 'a flicker in your face']];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

let config = null;
let readingId = null;
let total = 0;
let sheetState = null; // { sheet, guess, truth }
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const byId = (id) => (id === config.buffer.id ? config.buffer : config.cards.find((c) => c.id === id));

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'settle') drum.start(); else drum.stop();
  window.scrollTo(0, 0);
}

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    .catch(() => { throw new Error("I'm not running, so I can't do that. Start me again, then try once more."); });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j;
}

function pathNib(ctx, x, yTip, h, color) {
  const s = h / NIB.h;
  ctx.save(); ctx.translate(x - (NIB.w * s) / 2, yTip - h); ctx.scale(s, s);
  ctx.fillStyle = color; ctx.fill(new Path2D(NIB.d)); ctx.restore();
}

// ---------- the drum, engraved ----------
// A vertical-axis drum seen from the front: each screen column shows the paper at the angle
// whose sine is its offset from the axis. Shading is engraver's hatching, vertical lines that
// thicken toward the flanks, in the hand of the 1878 plates. The drum turns at one
// constant speed.
function drawDrum(ctx, tex, { cx, R, top, bot, uPen, shade = 1, rims = 1, dpr = 1 }) {
  const texW = tex.width, texH = tex.height;
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(ctx.canvas.width, Math.ceil(cx + R));
  for (let x = x0; x < x1; x++) {
    const dx = (x + 0.5 - cx) / R;
    if (dx <= -1 || dx >= 1) continue;
    let u = (uPen + Math.asin(dx) * R) % texW; if (u < 0) u += texW;
    ctx.drawImage(tex, Math.floor(u), 0, 1, texH, x, top, 1, bot - top);
  }
  const ink = cssVar('--rec-ink');
  if (shade > 0) {
    ctx.save(); ctx.fillStyle = cssVar('--rec-shade'); ctx.globalAlpha = 0.8;
    const step = Math.max(2, Math.round(3.4 * dpr));
    for (let x = x0; x < x1; x += step) {
      const dx = (x + 0.5 - cx) / R; if (Math.abs(dx) >= 1) continue;
      // light from the upper left: the right flank darkest, the left flank half as dark
      const d = (1 - Math.sqrt(1 - dx * dx)) * (dx > 0 ? 1.3 : 0.75) + (dx > 0.2 ? 0.08 : 0);
      const w = Math.min(step - 0.7, d * 3 * dpr) * shade;
      if (w > 0.35) ctx.fillRect(x, top, w, bot - top);
    }
    ctx.restore();
  }
  if (rims > 0) {
    const ry = R * 0.1, lw = Math.max(1.2, 1.3 * dpr);
    ctx.save(); ctx.globalAlpha = rims; ctx.strokeStyle = ink; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(cx - R, top); ctx.lineTo(cx - R, bot); ctx.moveTo(cx + R, top); ctx.lineTo(cx + R, bot); ctx.stroke();
    // bottom rim: the near half of the band, doubled
    ctx.beginPath(); ctx.ellipse(cx, bot, R, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, bot - ry * 0.4, R, ry, 0, 0, Math.PI); ctx.stroke();
    // top: the black end disc, a paper ring inside it, and the spindle
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.ellipse(cx, top, R, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = cssVar('--rec'); ctx.lineWidth = lw * 0.8;
    ctx.beginPath(); ctx.ellipse(cx, top, R * 0.84, ry * 0.76, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillRect(cx - R * 0.035, top - R * 0.34, R * 0.07, R * 0.34);
    ctx.beginPath(); ctx.ellipse(cx, top - R * 0.34, R * 0.085, R * 0.026, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// The settle screen: Ludwig's kymograph (plates/kymograph.webp). Its brush g writes your pulse
// on the turning drum h, riding on your breathing, as arterial traces did. KYMO is the drum's
// geometry in the plate's own pixels (tools/make-kymograph-plate.py). The brush touches the
// drum's right edge; the paper turns toward you, so the last nine seconds lie across the
// front, newest at the brush.
const KYMO = { w: 620, cx: 181, R: 113, top: 102, bot: 455, pen: [294, 281], float: [475, 249] };
const drum = (() => {
  const SECS_PER_TURN = 18, DELAY = 1500, KEEP = 14000;
  // skew: the samples' clock minus this page's steady clock, fixed on the first samples so the drum
  // keeps one constant speed; the brush runs DELAY behind the newest sample.
  let canvas, ctx, tex, tctx, raf = 0, t0 = 0, C = 0, s = 1, last = null, queue = [], hist = { ap: [], chest: [] }, range = {}, skew = null;
  const clock = () => performance.now() + (skew ?? 0);
  const geom = () => ({ cx: KYMO.cx * s, R: KYMO.R * s, top: (KYMO.top + 4) * s, bot: (KYMO.bot - 4) * s, penY: KYMO.pen[1] * s });
  function setup() {
    canvas = $('drum'); ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
    s = canvas.width / KYMO.w;
    const g = geom();
    C = Math.round(2 * Math.PI * g.R);
    tex = document.createElement('canvas'); tex.width = C; tex.height = Math.round(g.bot - g.top);
    tctx = tex.getContext('2d');
    skew = null; t0 = Date.now(); last = null; queue = []; hist = { ap: [], chest: [] }; range = {};
  }
  const uAt = (t) => ((t - t0) / 1000) * (C / SECS_PER_TURN);
  // the chest value at time t, from the recent history, 0..1
  function breathAt(t) {
    const h = hist.chest, r = range.chest; if (!h.length || !r) return 0.5;
    let lo = 0, hi = h.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (h[m][0] < t) lo = m + 1; else hi = m; }
    return Math.min(1, Math.max(0, (h[lo][1] - r.lo) / ((r.hi - r.lo) || 1)));
  }
  function write(pts) {
    const r = range.ap; if (!r) return;
    const g = geom(), mid = g.penY - g.top, A = 34 * s, B = 46 * s;
    tctx.strokeStyle = cssVar('--trace'); tctx.lineWidth = 1.5 * s; tctx.lineJoin = 'round';
    for (const [t, v] of pts) {
      if (t < t0) continue;
      const p = Math.min(1, Math.max(0, (v - r.lo) / ((r.hi - r.lo) || 1)));
      const u = uAt(t) % C, y = mid - (p - 0.5) * 2 * A - (breathAt(t) - 0.5) * 2 * B;
      if (last && t - last.t < 600 && u >= last.u) { tctx.beginPath(); tctx.moveTo(last.u, last.y); tctx.lineTo(u, y); tctx.stroke(); }
      last = { t, u, y };
    }
  }
  function frame() {
    raf = requestAnimationFrame(frame);
    const penT = Math.max(t0, clock() - DELAY), uPen = uAt(penT) % C;
    // the paper coming round to the brush is clean
    const ahead = Math.round(30 * s), x = (uPen + 2) % C;
    tctx.clearRect(x, 0, Math.min(ahead, C - x), tex.height); if (x + ahead > C) tctx.clearRect(0, 0, x + ahead - C, tex.height);
    let n = 0; while (n < queue.length && queue[n][0] <= penT) n++;
    if (n) write(queue.splice(0, n));
    const g = geom(), ink = cssVar('--trace');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // the brush at the right edge, so a column at sine dx shows the paper (pi/2 - asin dx) behind it
    drawDrum(ctx, tex, { cx: g.cx, R: g.R, top: g.top, bot: g.bot, uPen: uPen - (Math.PI / 2) * g.R, shade: 0, rims: 0 });
    // the brush g, from the float f to where it touches the paper
    const tipY = last ? g.top + last.y : g.penY, fx = KYMO.float[0] * s, fy = KYMO.float[1] * s, ex = g.cx + g.R + 1.5 * s;
    ctx.strokeStyle = ink; ctx.lineWidth = 1.6 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fx - 10 * s, fy + 2 * s); ctx.quadraticCurveTo((fx + ex) / 2, (fy + tipY) / 2 + 9 * s, ex, tipY); ctx.stroke();
  }
  return {
    start() { if (raf) return; setup(); raf = requestAnimationFrame(frame); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    push(ev) {
      if (!raf) return;
      const ts = ['ap', 'chest'].flatMap((ch) => (ev[ch] ?? []).map((p) => p[0]));
      if (!ts.length) return;
      const newest = Math.max(...ts), oldest = Math.min(...ts), sk = newest - performance.now();
      if (skew == null || Math.abs(sk - skew) > 4000) { skew = sk; t0 = oldest; queue = []; last = null; tctx.clearRect(0, 0, tex.width, tex.height); }
      for (const ch of ['ap', 'chest']) {
        const h = hist[ch], lastT = h.length ? h[h.length - 1][0] : -Infinity;
        for (const p of ev[ch] ?? []) if (p[0] > lastT) { h.push(p); if (ch === 'ap') queue.push(p); }
        while (h.length && h[0][0] < newest - KEEP) h.shift();
        if (!h.length) continue;
        // the scale follows the last few seconds, as a recording lever is re-zeroed
        const vs = h.map((p) => p[1]).sort((a, b) => a - b);
        const lo = vs[Math.floor(vs.length * 0.02)], hi = vs[Math.floor(vs.length * 0.98)];
        const r = range[ch]; range[ch] = r ? { lo: r.lo + 0.25 * (lo - r.lo), hi: r.hi + 0.25 * (hi - r.hi) } : { lo, hi };
      }
    },
  };
})();

// Smoked paper is never one flat black: the soot goes on in soft vertical bands as the drum
// turns over the flame. Drawn only on the dark record, from a fixed seed so it never shimmers.
function smoke(g, w, h) {
  if (!matchMedia('(prefers-color-scheme: dark)').matches) return;
  let a = 7;
  const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  g.save();
  for (let i = 0; i < Math.round(w / 9); i++) {
    const x = rnd() * w, bw = 6 + rnd() * 46, light = rnd() > 0.45;
    const grad = g.createLinearGradient(x, 0, x + bw, 0);
    const c = light ? '241, 233, 214' : '0, 0, 0', peak = light ? 0.012 + rnd() * 0.022 : 0.08 + rnd() * 0.14;
    grad.addColorStop(0, `rgba(${c}, 0)`); grad.addColorStop(0.5, `rgba(${c}, ${peak})`); grad.addColorStop(1, `rgba(${c}, 0)`);
    g.fillStyle = grad; g.fillRect(x, 0, bw, h);
  }
  g.restore();
}

// ---------- the sheet ----------
function sheetLayout(cssW) {
  const narrow = cssW < 560;
  return { narrow, L: narrow ? 18 : 30, R: 6, label: narrow ? 18 : 20, strip: narrow ? 88 : 96, gap: narrow ? 10 : 14, axis: 22, font: narrow ? 11 : 12 };
}

// blank: the paper with its rules and seconds, before a card comes up or a pen touches it
function drawSheetFlat(cssW, dpr, { sheet, guess, truth, blank = false }) {
  const lay = sheetLayout(cssW);
  const passes = sheet.passes;
  const cssH = passes.length * (lay.label + lay.strip + lay.gap) + lay.axis;
  const c = document.createElement('canvas'); c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  // the record's own colours: ink on paper in the light theme, scratches through soot in the dark
  const ink = cssVar('--rec-ink'), soft = cssVar('--rec-soft'), brass = cssVar('--rec-brass'), red = cssVar('--rec-red'), paper = cssVar('--rec');
  const faint = cssVar('--rec-faint'), tellShade = cssVar('--rec-tell');
  g.fillStyle = paper; g.fillRect(0, 0, cssW, cssH); smoke(g, cssW, cssH);
  const maxDur = Math.max(...passes.map((p) => p.dur));
  const xOf = (ms) => lay.L + (ms / maxDur) * (cssW - lay.L - lay.R);
  const hearts = passes.flatMap((p) => p.heart.map((h) => h[1])).sort((a, b) => a - b);
  const hLo = hearts[Math.floor(hearts.length * 0.03)] ?? 50, hHi = hearts[Math.floor(hearts.length * 0.97)] ?? 100;
  const tell = sheet.tell;
  const trace = (vals, yTop, yBot) => {
    g.beginPath(); let pen = false;
    vals.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      const x = xOf(i * sheet.binMs), y = yBot - v * (yBot - yTop);
      if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
    });
    g.stroke();
  };
  passes.forEach((p, k) => {
    const y0 = k * (lay.label + lay.strip + lay.gap), top = y0 + lay.label, hgt = lay.strip, bot = top + hgt;
    // pass numeral
    g.fillStyle = soft; g.font = `800 ${lay.narrow ? 14 : 17}px Besley`; g.textBaseline = 'middle';
    g.fillText(String(p.series), 0, top + hgt / 2);
    // paper rules
    // each strip is cut where its pass ended, so a shorter pass is a shorter strip, not missing ink
    const end = Math.round(xOf(p.dur));
    g.fillStyle = faint; g.fillRect(lay.L, top, end - lay.L, 1); g.fillRect(lay.L, bot, end - lay.L, 1); g.fillRect(end, top, 1, hgt + 1);
    if (blank) return;
    // the tell: the breath window of that presentation, shaded and underlined in brass
    if (tell && tell.series === p.series) {
      const a = xOf(tell.at), b = Math.min(xOf(tell.at + 13000), xOf(p.dur));
      g.fillStyle = tellShade; g.fillRect(a, top + 1, b - a, hgt - 1);
      g.fillStyle = brass; g.fillRect(a, bot - 2, b - a, 2);
    }
    // card onsets and their indices above the strip
    for (const m of p.marks) {
      const x = Math.round(xOf(m.at)) + 0.5;
      const mine = m.card === guess, told = truth && m.card === truth && truth !== guess;
      if (mine || told) { g.fillStyle = mine ? brass : ink; g.fillRect(x - 1, top, 2, hgt); }
      else { g.fillStyle = faint; g.fillRect(x - 0.5, top, 1, hgt); }
      const card = byId(m.card);
      g.font = `${mine || told ? 900 : 700} ${lay.font}px Besley`; g.textBaseline = 'alphabetic';
      const label = card.suit === 'joker' ? 'Jk' : card.rank;
      g.fillStyle = mine ? brass : !m.valid && !m.buffer ? soft : card.suit === 'joker' ? soft : isRed(card) ? red : ink;
      const isTell = tell && tell.series === p.series && tell.i === m.i;
      const tw = g.measureText(label).width, pipS = lay.font * 0.82, lx = x + (isTell ? 8 : 3);
      g.fillText(label, lx, top - 5);
      if (card.suit !== 'joker') { g.save(); g.translate(lx + tw + 1.5, top - 5 - pipS * 0.88); g.scale(pipS / 100, pipS / 100); g.fill(new Path2D(PIPS[card.suit])); g.restore(); }
      if (!m.valid && !m.buffer) { g.fillStyle = soft; g.fillRect(lx, top - 5 - lay.font * 0.32, tw + pipS + 2, 1); }
      if (told) { g.fillStyle = ink; g.fillRect(lx, top - 2.5, tw + pipS + 2, 1.2); }
      if (isTell) pathNib(g, x, top + 1, lay.narrow ? 12 : 15, brass);
    }
    g.strokeStyle = ink; g.lineJoin = 'round';
    // breathing, solid
    const inkFor = (line, w) => { const pale = notSure(sheet, p, line); g.strokeStyle = pale ? soft : ink; g.lineWidth = pale ? w * 0.6 : w; };
    inkFor('breath', 1.5); trace(p.breath, top + 5, top + hgt * 0.46);
    // heart rate beat by beat, dashed
    inkFor('heart', 1.3); g.setLineDash([3.5, 2]); g.beginPath();
    let prevT = null;
    for (const [t, bpm] of p.heart) {
      const x = xOf(t), v = Math.min(1, Math.max(0, (bpm - hLo) / ((hHi - hLo) || 1)));
      const y = top + hgt * 0.7 - v * hgt * 0.19;
      if (prevT != null && t - prevT < 2500) g.lineTo(x, y); else g.moveTo(x, y);
      prevT = t;
    }
    g.stroke();
    // skin response, dotted
    if (p.skin) { g.setLineDash([0.1, 3.2]); inkFor('skin', 2.4); g.lineCap = 'round'; trace(p.skin, top + hgt * 0.74, top + hgt * 0.88); }
    g.setLineDash([]); g.lineCap = 'butt';
    // blinks, a tick each at the foot of the strip
    g.fillStyle = ink;
    for (const t of p.blinks ?? []) g.fillRect(xOf(t) - 0.5, bot - 6, 1, 5);
  });
  // time axis: seconds into each pass
  const yA = passes.length * (lay.label + lay.strip + lay.gap) + 2;
  g.fillStyle = soft; g.font = `400 ${lay.font}px Besley`; g.textBaseline = 'top';
  const lead0 = passes[0]?.marks[0]?.at ?? 0; // each strip starts a moment before its first card
  for (let s = 0; s * 1000 + lead0 <= maxDur; s += 15) {
    const x = Math.round(xOf(s * 1000 + lead0));
    g.fillRect(x, yA - 7, 1, s % 30 === 0 ? 5 : 3);
    if (s % 30 === 0) { g.textAlign = s ? 'center' : 'left'; g.fillText(`${s} s`, x, yA + 2); }
  }
  g.textAlign = 'left';
  return { canvas: c, cssH };
}

function paintSheet({ animate, canvas = $('sheet'), state = sheetState }) {
  if (!state) return;
  const cssW = canvas.clientWidth || canvas.parentElement.clientWidth;
  if (!cssW) return; // off the screen
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const flat = drawSheetFlat(cssW, dpr, state);
  canvas.style.height = `${flat.cssH}px`;
  canvas.width = flat.canvas.width; canvas.height = flat.canvas.height;
  const ctx = canvas.getContext('2d');
  if (!animate || REDUCED) { ctx.drawImage(flat.canvas, 0, 0); return; }
  // the paper on the drum, turning, then taken off and laid flat
  const W = canvas.width, H = canvas.height, R0 = W / (2 * Math.PI), cx = W / 2;
  const turn = 1400, unroll = 1200, speed = W / 2600; // px per ms, constant
  const paper = cssVar('--rec');
  const t0 = performance.now();
  const step = (now) => {
    const e = now - t0;
    ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    if (e < turn) {
      drawDrum(ctx, flat.canvas, { cx, R: R0, top: 0, bot: H, uPen: (W / 2 + e * speed) % W, rims: 0, dpr });
      requestAnimationFrame(step);
    } else if (e < turn + unroll) {
      const p = (e - turn) / unroll, q = p * p * (3 - 2 * p);
      const R = R0 / Math.max(0.0025, (1 - q) ** 2);
      drawDrum(ctx, flat.canvas, { cx, R, top: 0, bot: H, uPen: cx + ((turn * speed) % W) * (1 - q), shade: 1 - q, rims: 0, dpr });
      requestAnimationFrame(step);
    } else ctx.drawImage(flat.canvas, 0, 0);
  };
  requestAnimationFrame(step);
}

// ---------- the moment ----------
// The seconds around the tell, enlarged from the same sheet: four before the card came up,
// thirteen after. Each line is named where it starts. The one that gave the card away is
// drawn heavier and ringed where it moved most, with what it did written beside it.
const TELL_LINE = { chestSuppression: 'breath', bellySuppression: 'breath', heartSlowing: 'heart', skinRise: 'skin', blinkHold: 'blinks' };
const TELL_NOTE = { breath: 'your breathing goes quiet', heart: 'your heart runs slower', skin: 'your skin response rises', blinks: 'you stop blinking' };
// The library page shows other people's readings: the same words, said about them.
const LIBRARY = document.documentElement.dataset.mode === 'library';
// A signal Presage was not sure of does not count in that pass (src/features.js): say which, and where.
const UNSURE = { chest: 'your chest breathing', belly: 'your belly breathing', ap: 'your pulse', eda: 'your skin response', blink: 'your blinks', expr: 'your face' };
function unsureLines(sheet) {
  const where = new Map();
  for (const p of sheet?.passes ?? []) {
    if (!p.unsure?.length) continue;
    const both = p.unsure.includes('chest') && p.unsure.includes('belly');
    const what = andList([...(both ? ['your breathing'] : []), ...p.unsure.filter((ch) => !both || (ch !== 'chest' && ch !== 'belly')).map((ch) => UNSURE[ch])]);
    where.set(what, [...(where.get(what) ?? []), String(p.series)]);
  }
  const every = sheet?.passes?.length;
  return [...where].map(([what, at]) => (at.length > 1 && at.length === every ? `Presage wasn't sure of ${what} in any pass, so I didn't count it.`
    : `Presage wasn't sure of ${what} in ${at.length > 1 ? 'passes' : 'pass'} ${andList(at)}, so I didn't count it there.`));
}
// A line drawn from a signal that did not count in that pass is thin and pale, so nobody reads the card off it.
const notSure = (sheet, pass, line) => !!pass.unsure?.includes({ breath: sheet.breath ?? 'chest', heart: 'ap', skin: 'eda' }[line]);
const sureKey = (sheet) => document.querySelectorAll('.key-unsure').forEach((el) => el.classList.toggle('hidden', !(sheet?.passes ?? []).some((p) => ['breath', 'heart', 'skin'].some((line) => notSure(sheet, p, line)))));
const third = (t) => (LIBRARY ? t.replace(/\bYour\b/g, 'Their').replace(/\byour\b/g, 'their').replace(/\bYou\b/g, 'They').replace(/\byou\b/g, 'they') : t);

// Where the ring may sit, in ms after the card: the same windows the score reads (WINDOWS.edaPost
// and WINDOWS.hrPost in src/features.js, held equal by test/ui.test.js). A rise after 9 s belongs
// to the next card or to nothing, and I didn't count it, so I never ring it.
const RING = { skin: [1500, 9000], heart: [1000, 13000] };

function drawMoment(cssW, dpr, { sheet, guess }) {
  const tell = sheet.tell, pass = sheet.passes.find((p) => p.series === tell.series);
  const narrow = cssW < 560;
  const H = narrow ? 200 : 200, L = narrow ? 94 : 116, R = narrow ? 10 : 16, top = 30, bot = H - 26, hgt = bot - top;
  const t0 = tell.at - 4000, t1 = Math.min(tell.at + 13000, pass.dur);
  const xOf = (ms) => L + ((ms - t0) / (tell.at + 13000 - t0)) * (cssW - L - R);
  const layer = () => { const c = document.createElement('canvas'); c.width = Math.round(cssW * dpr); c.height = Math.round(H * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr); return [c, g]; };
  const [base, b] = layer(), [inkC, k] = layer(), [noteC, n] = layer();
  const ink = cssVar('--rec-ink'), soft = cssVar('--rec-soft'), brass = cssVar('--rec-brass'), paper = cssVar('--rec'), faint = cssVar('--rec-faint');
  const lead = TELL_LINE[tell.signal] ?? null;
  // three bands, and between the first two a clear lane where the note is written
  const bands = { breath: [top + 10, top + hgt * 0.33], heart: [top + hgt * 0.54, top + hgt * 0.69], skin: [top + hgt * 0.77, top + hgt * 0.92] };
  const lane = top + hgt * 0.435;
  const names = { breath: 'breathing', heart: 'heart rate', skin: 'skin response' };

  // the paper, its rules, a tick for every second
  b.fillStyle = paper; b.fillRect(0, 0, cssW, H); smoke(b, cssW, H);
  b.fillStyle = faint; b.fillRect(L, top, cssW - L - R, 1); b.fillRect(L, bot, cssW - L - R, 1);
  b.font = `400 ${narrow ? 11 : 12}px Besley`; b.textBaseline = 'top';
  for (let s = -4; s <= 13; s++) {
    const x = Math.round(xOf(tell.at + s * 1000));
    b.fillStyle = soft; b.fillRect(x, bot + 1, 1, s % 5 === 0 ? 6 : 3);
    if (s === 5 || s === 10) { b.textAlign = 'center'; b.fillText(`${s} s later`, x, bot + 10); }
  }
  // the card comes up: the brass line, the nib, its index and the clock
  const card = byId(guess), x0 = Math.round(xOf(tell.at)) + 0.5;
  b.fillStyle = brass; b.fillRect(x0 - 1, top, 2, hgt); pathNib(b, x0, top + 1, 15, brass);
  b.textAlign = 'center'; b.font = `800 ${narrow ? 11 : 12}px Besley`; b.fillText(tell.clock, x0, bot + 10);
  b.textAlign = 'left'; b.textBaseline = 'alphabetic'; b.font = `900 ${narrow ? 13 : 14}px Besley`;
  const lx = x0 + 9, tw = b.measureText(card.rank).width, pipS = narrow ? 11 : 12;
  b.fillText(card.rank, lx, top - 8);
  b.save(); b.translate(lx + tw + 2, top - 8 - pipS * 0.88); b.scale(pipS / 100, pipS / 100); b.fill(new Path2D(PIPS[card.suit])); b.restore();
  b.font = `400 ${narrow ? 12 : 13}px Besley`; b.fillText('comes up', lx + tw + pipS + 7, top - 8);
  // each line named where it starts
  b.fillStyle = soft; b.font = `400 ${narrow ? 10.5 : 13}px Besley`; b.textBaseline = 'middle'; // 'skin response' is 70 px wide at 10.5
  for (const [key, [y1, y2]] of Object.entries(bands)) {
    if (key === 'skin' && !pass.skin) continue;
    const label = names[key], y = (y1 + y2) / 2;
    b.textAlign = 'right'; b.fillStyle = key === lead ? ink : soft; b.fillText(label, L - (narrow ? 8 : 12), y); b.textAlign = 'left';
  }
  if ((pass.blinks ?? []).some((t) => t >= t0 && t <= t1)) { b.textAlign = 'right'; b.fillStyle = lead === 'blinks' ? ink : soft; b.fillText('blinks', L - (narrow ? 8 : 12), bot - 5); b.textAlign = 'left'; }

  // the ink
  const hearts = sheet.passes.flatMap((p) => p.heart.map((h) => h[1])).sort((a, c) => a - c);
  const hLo = hearts[Math.floor(hearts.length * 0.03)] ?? 50, hHi = hearts[Math.floor(hearts.length * 0.97)] ?? 100;
  const i0 = Math.max(0, Math.ceil(t0 / sheet.binMs)), i1 = Math.floor(t1 / sheet.binMs);
  const yIn = ([y1, y2], v) => y2 - v * (y2 - y1);
  const trace = (vals, band) => {
    k.beginPath(); let pen = false;
    for (let i = i0; i <= i1 && i < vals.length; i++) {
      const v = vals[i]; if (v == null) { pen = false; continue; }
      const x = xOf(i * sheet.binMs), y = yIn(band, v);
      if (pen) k.lineTo(x, y); else { k.moveTo(x, y); pen = true; }
    }
    k.stroke();
  };
  const heavy = (key, w) => { const pale = notSure(sheet, pass, key); k.strokeStyle = pale ? soft : ink; return key === lead ? w * 1.75 : pale ? w * 0.6 : w; };
  k.strokeStyle = ink; k.lineJoin = 'round'; k.lineCap = 'round';
  k.lineWidth = heavy('breath', 1.5); trace(pass.breath, bands.breath);
  // a beat either side of the window, clipped at the strip's edge, so the line runs the full width
  const beats = pass.heart.filter(([t]) => t >= t0 - 2500 && t <= t1 + 2500);
  k.save(); k.beginPath(); k.rect(xOf(Math.max(t0, 0)), top, xOf(t1) - xOf(Math.max(t0, 0)), hgt); k.clip();
  const yHeart = (bpm) => yIn(bands.heart, Math.min(1, Math.max(0, (bpm - hLo) / ((hHi - hLo) || 1))));
  k.lineWidth = heavy('heart', 1.3); k.lineCap = 'butt'; k.setLineDash([4.5, 2.5]); k.beginPath();
  let prevT = null;
  for (const [t, bpm] of beats) { if (prevT != null && t - prevT < 2500) k.lineTo(xOf(t), yHeart(bpm)); else k.moveTo(xOf(t), yHeart(bpm)); prevT = t; }
  k.stroke();
  if (pass.skin) { k.lineWidth = heavy('skin', 2.4); k.setLineDash([0.1, (lead === 'skin' ? 4.2 : 2.4) * 1.5]); k.lineCap = 'round'; trace(pass.skin, bands.skin); }
  k.restore();
  k.setLineDash([]); k.lineCap = 'butt'; k.fillStyle = ink;
  for (const t of pass.blinks ?? []) if (t >= t0 && t <= t1) k.fillRect(xOf(t) - 0.5, bot - 8, 1.5, 7);

  // where it moved most, ringed, with what it did
  let at = null;
  const [r0, r1] = RING[lead] ?? RING.heart;
  const w0 = tell.at + r0, w1 = Math.min(tell.at + r1, t1);
  const binAt = (vals, pick) => { let best = null; for (let i = Math.ceil(w0 / sheet.binMs); i <= Math.floor(w1 / sheet.binMs) && i < vals.length; i++) if (vals[i] != null && (best == null || pick(vals[i], vals[best]))) best = i; return best; };
  if (lead === 'skin' && pass.skin) { const i = binAt(pass.skin, (a, c) => a > c); if (i != null) at = [xOf(i * sheet.binMs), yIn(bands.skin, pass.skin[i])]; }
  else if (lead === 'heart') { const lows = beats.filter(([t]) => t >= w0 && t <= w1); const m = lows.sort((a, c) => a[1] - c[1])[0]; if (m) at = [xOf(m[0]), yHeart(m[1])]; }
  else if (lead === 'breath') { const i = Math.round((tell.at + 6500) / sheet.binMs); if (pass.breath[i] != null) at = [xOf(i * sheet.binMs), yIn(bands.breath, pass.breath[i])]; }
  else if (lead === 'blinks') at = [xOf(tell.at + 7500), bot - 4];
  if (at) {
    const [px, py] = at, note = third(TELL_NOTE[lead]);
    n.font = `800 ${narrow ? 13 : 15}px Besley`; n.textBaseline = 'middle';
    // the note sits in the lane, a stem dropping from it to the ring
    const nw = n.measureText(note).width, up = lane < py;
    const tx = Math.min(Math.max(px - 22, L + 6), cssW - R - nw - 6), ty = lane;
    n.strokeStyle = brass; n.lineWidth = 1.6;
    n.beginPath(); n.arc(px, py, 6.5, 0, Math.PI * 2); n.stroke();
    n.beginPath(); n.moveTo(px, py + (up ? -6.5 : 6.5)); n.lineTo(px, ty + (up ? 11 : -11)); n.stroke();
    n.fillStyle = ink; n.fillText(note, tx, ty);
  }
  return { base, ink: inkC, note: noteC, cssH: H, from: xOf(Math.max(t0, 0)), to: xOf(t1) };
}

// The pen writes the moment again, left to right at one speed, then the note lands.
function paintMoment({ animate }) {
  const canvas = $('moment'), fig = $('moment-fig');
  const ok = !!(sheetState?.sheet.tell && sheetState.guess && sheetState.sheet.passes.some((p) => p.series === sheetState.sheet.tell.series));
  canvas.classList.toggle('hidden', !ok);
  if (!ok) return;
  const cssW = canvas.clientWidth || fig.clientWidth;
  if (!cssW) return; // the reveal is off the screen: erased, or another reading opened
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const m = drawMoment(cssW, dpr, sheetState);
  canvas.style.height = `${m.cssH}px`;
  canvas.width = m.base.width; canvas.height = m.base.height;
  const ctx = canvas.getContext('2d');
  const all = () => { ctx.drawImage(m.base, 0, 0); ctx.drawImage(m.ink, 0, 0); ctx.drawImage(m.note, 0, 0); };
  if (!animate || REDUCED) { all(); return; }
  const run = ++momentRun, t0 = performance.now(), wait = 500, dur = 1900;
  const step = (now) => {
    if (run !== momentRun) return;
    const p = Math.min(1, Math.max(0, (now - t0 - wait) / dur));
    const w = Math.round((m.from + p * (m.to - m.from)) * dpr);
    ctx.drawImage(m.base, 0, 0);
    if (w > 0) ctx.drawImage(m.ink, 0, 0, w, canvas.height, 0, 0, w, canvas.height);
    if (p < 1) requestAnimationFrame(step); else ctx.drawImage(m.note, 0, 0);
  };
  requestAnimationFrame(step);
}
let momentRun = 0;

// The whole sheet turns on its drum and unrolls when it comes into view, not before.
let sheetSeen = null;
function armSheet(canvas = $('sheet'), state = sheetState) {
  sheetSeen?.disconnect(); sheetSeen = null;
  paintSheet({ animate: false, canvas, state });
  if (REDUCED || !('IntersectionObserver' in window) || !state) return;
  sheetSeen = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    sheetSeen.disconnect(); sheetSeen = null; paintSheet({ animate: true, canvas, state });
  }, { threshold: 0.25 });
  sheetSeen.observe(canvas);
}

// ---------- the library question ----------
// Asked only once the card is told, never ticked for the player, never asked of a rehearsal.
let readingSim = false, readingPlayer = '';
// true once this reading was ever shared: a copy may be online, whether or not that yes still stands
let readingGuess = null; // the card I named in the reading on screen, if any
let readingCopied = false;
const COPY_DOWN = ' If a copy is in the library, it comes down the next time the library is published.';
function showShare(state) {
  const box = $('share');
  // only the laptop that publishes the library asks: on anyone else's, the reading has nowhere to go
  const off = state === 'off' || readingSim || !config?.owner;
  box.classList.toggle('hidden', off);
  if (off) return;
  const shared = state === 'shared';
  $('share-ask').classList.toggle('hidden', shared);
  $('share-yes').classList.toggle('hidden', shared);
  $('share-name-row').classList.toggle('hidden', shared || !readingPlayer);
  $('share-name-label').textContent = `Put my first name, ${readingPlayer}, on it`;
  $('share-done').classList.toggle('hidden', !shared);
  $('share-said').textContent = shared ? 'Added. It goes up the next time the library is published, and comes down the next time after you take it back. Changed your mind?' : '';
}
async function setShared(share) {
  try {
    await post('/api/share', { id: readingId, share, withName: share && $('share-name').checked });
    if (share) readingCopied = true;
    showShare(share ? 'shared' : 'ask');
    if (!share) $('share-yes').focus({ preventScroll: true });
  } catch (e) { $('share-said').textContent = e.message; $('share-done').classList.remove('hidden'); }
}

// ---------- erasing ----------
// The player can erase their reading from this laptop: signals, sheet, name and any film of
// it. One line stays, the card I named and the card they wrote, so a miss still counts.
let stoppedId = null;
function showErase(state, kept) {
  $('erase').classList.toggle('hidden', state !== 'offer');
  $('erase-confirm').classList.toggle('hidden', state !== 'ask');
  $('erase-done').classList.toggle('hidden', state !== 'done');
  if (state === 'ask') {
    $('erase-ask').textContent = !readingGuess ? 'Erase your signals, your sheet and your name from this laptop? I keep only a note of when you sat.' : $('truth-ask').classList.contains('hidden')
      ? `Erase your signals, your sheet and your name from this laptop? I keep a short record so my misses still count: when you sat, my order of the six cards, and ${readingOutside ? "that your card wasn't one of them" : 'the card you wrote'}. The results I publish are totals only, never your reading by itself.`
      : 'Erase your signals, your sheet and your name from this laptop? I keep a short record: when you sat, and my order of the six cards.';
    if (!readingSim) $('erase-ask').textContent += ' Erasing can\'t reach what Presage was sent, such as your pulse and breathing rates.';
    if (readingCopied) $('erase-ask').textContent += COPY_DOWN;
    $('erase-no').focus({ preventScroll: true });
  }
  if (state === 'done') {
    const g = kept?.guess ? byId(kept.guess) : null, t = kept?.truth ? byId(kept.truth) : null;
    $('erase-done').textContent = `Erased. I kept a short record: when you sat, ${g ? `that I named the ${g.name}` : 'that I named no card'}${t ? `, and that you wrote the ${t.name}` : ''}. Nothing about your body.${kept?.copied ? COPY_DOWN : ''}`;
  }
}
async function eraseThis() {
  try {
    const kept = await post('/api/erase', { id: readingId });
    sheetState = null; // nothing left to draw, whatever was about to
    for (const el of [document.querySelector('#answer .evidence'), $('moment-fig'), document.querySelector('#answer .how'), $('share'), $('truth-ask')]) el.classList.add('hidden');
    $('tell').textContent = '';
    document.querySelectorAll('.on-sheet').forEach((el) => el.remove()); // the sheet it points at is gone
    showErase('done', kept);
    $('again').focus({ preventScroll: true });
  } catch (e) { $('erase-done').textContent = e.message; $('erase-done').classList.remove('hidden'); }
}
async function eraseStopped() {
  try {
    await post('/api/erase', { id: stoppedId });
    stoppedId = null;
    $('erase-stopped').classList.add('hidden');
    $('player').value = '';
    showKept();
    $('intro-msg').textContent = 'Erased. Nothing from that reading is left on this laptop but the time it started.';
  } catch (e) { $('intro-msg').textContent = e.message; }
}

// Every reading still on this laptop, from the first screen: erasing must not depend on the
// reveal still being open. Folded away, and it never says which card anyone wrote.
async function showKept({ open = $('kept-open').getAttribute('aria-expanded') === 'true' } = {}) {
  let kept = [];
  try { kept = (await (await fetch('/api/kept')).json()).readings ?? []; } catch { /* the server is gone: nothing to list */ }
  open &&= kept.length > 0;
  $('kept').classList.toggle('hidden', !kept.length && !$('kept-msg').textContent);
  $('kept-open').classList.toggle('hidden', !kept.length);
  $('kept-open').textContent = `${kept.length === 1 ? 'One reading is' : `${kept.length} readings are`} kept on this laptop`;
  $('kept-open').setAttribute('aria-expanded', String(open));
  $('kept-list').classList.toggle('hidden', !open);
  $('kept-list').replaceChildren(...kept.map(keptRow));
}
const FATE = { told: 'Finished', untold: "Finished, but you never told me your card", outside: "Finished, but your card wasn't one of my six", unread: "Finished, but I couldn't read you", stopped: 'Stopped early' };
function keptRow(r) {
  const make = (tag, cls, text, onclick) => Object.assign(document.createElement(tag), { className: cls, textContent: text, ...(onclick ? { onclick } : {}) });
  const li = document.createElement('li');
  const when = new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true });
  const what = make('span', 'what', when);
  what.append(make('i', '', `${r.simulated ? 'Rehearsal. ' : ''}${FATE[r.state]}${r.shared ? ', shared to the library' : ''}`));
  const erase = make('button', 'plain', 'Erase', () => {
    const sure = make('p', 'sure', r.state === 'stopped' ? 'Erase everything it recorded?' : `Erase its signals, its sheet and the name? I keep when you sat${r.state === 'unread' ? '' : ', my order of the six cards'}${r.state === 'told' ? ' and the card you wrote' : ''}.${r.copied ? COPY_DOWN : ''}`);
    const yes = make('button', 'plain', 'Yes, erase it', async () => {
      try { await post('/api/erase', { id: r.id }); $('kept-msg').textContent = `Erased the reading of ${when}.`; if (stoppedId === r.id) { stoppedId = null; $('erase-stopped').classList.add('hidden'); } } catch (e) { $('kept-msg').textContent = e.message; }
      await showKept(); (($('kept-open').classList.contains('hidden')) ? $('start') : $('kept-open')).focus({ preventScroll: true });
    });
    const no = make('button', 'plain', 'Keep it', () => { sure.remove(); erase.classList.remove('hidden'); erase.focus({ preventScroll: true }); });
    const answers = make('span', 'answers', ''); answers.append(yes, no); sure.append(answers); li.append(sure); erase.classList.add('hidden'); no.focus({ preventScroll: true });
  });
  erase.setAttribute('aria-label', `Erase the reading of ${when}`);
  const open = r.state === 'stopped' ? document.createElement('span') : make('button', 'plain', 'Open', () => { location.href = `/?reading=${encodeURIComponent(r.id)}`; });
  if (r.state !== 'stopped') open.setAttribute('aria-label', `Open the reading of ${when}`);
  li.append(what, open, erase);
  return li;
}

// ---------- the reveal ----------
// When the first card leads the second by less than this, in standard deviations, I say I'm torn.
// Set on simulated readings on 23 December 2026, before any live one (tools/torn.js): with no
// reaction or a faint one, a card named by less was right about 1 time in 3, by more about 4 in 5.
const TORN = 0.2;
function renderAnswer({ id, guess, ranking, bySignal, voids, sheet, truth, outside, simulated, player, shared, copied, went, visitor, practice: made }) {
  readingId = id;
  if (LIBRARY) markPractice(!!made);
  readingSim = !!(simulated ?? config.simulated);
  readingOutside = !!outside;
  readingPlayer = made ? 'The made-up player' : (player ?? (LIBRARY ? '' : $('player').value) ?? '').trim();
  readingCopied = !!copied; readingGuess = guess ?? null;
  $('share-name').checked = false;
  showShare(truth && !LIBRARY ? (shared ? 'shared' : 'ask') : 'off');
  showErase('offer');
  $('moment-fig').classList.remove('hidden');
  document.querySelector('#answer .how').classList.remove('hidden');
  sheetState = sheet?.passes?.length ? { sheet, guess, truth: truth ?? null } : null;
  sureKey(sheet);
  const c = guess ? byId(guess) : null;
  // every card within reach of the one I named: one more and I'm torn between two, two more, between three
  const near = guess ? (ranking ?? []).slice(1).filter((r) => ranking[0].score - r.score < TORN).map((r) => byId(r.card)) : [];
  const between = WORDS[near.length + 1] ?? near.length + 1;
  $('answer-lead').textContent = near.length ? (LIBRARY ? `I was torn between ${between}. I named the` : `I'm torn between ${between}. I'll say the`) : LIBRARY ? 'I named the' : 'Your card is the';
  $('answer-card').replaceChildren(...(c ? [cardEl(c, 'big deal')] : []));
  // "of Hearts" stays together, so a narrow line breaks after the rank
  $('answer-lead').classList.toggle('hidden', !c);
  $('answer-name').textContent = c ? c.name.replace(/ (\S+)$/, ' $1') : LIBRARY ? "I couldn't read them this time" : "I couldn't read you this time";
  const tell = sheet?.tell;
  shownTell = tell ?? null;
  shownNear = near;
  shownUnseen = c ? config.cards.filter((x) => !(ranking ?? []).some((r) => r.card === x.id)) : [];
  $('tell').textContent = c ? tellLine(tell, !!truth && truth !== guess && !shownUnseen.some((x) => x.id === truth)) : 'Too many cards had to be set aside, so I had nothing to compare. The reasons are at the end of this page.';
  $('moment').setAttribute('aria-label', tell ? third(`The seventeen seconds around that moment, enlarged from the sheet: your breathing, heart rate and skin response before and after the ${c.name} came up.`) : '');
  document.querySelector('#answer .evidence').classList.toggle('hidden', !sheetState);
  $('verdict').replaceChildren();
  // with no card named there is nothing to check, so I don't ask for theirs
  $('truth-ask').classList.toggle('hidden', !!truth || !!outside || !c);
  // only the signals that really counted: one Presage was never sure of names no card (bySignal)
  const looked = LOOKED.filter(([ks]) => ks.some((k) => bySignal?.[k])).map(([, words]) => words);
  $('how-named').textContent = third(`Each card passed three times. Within each pass I compared your reaction to every card with your reaction to the others: ${andList(looked)}. The card that stood out most across the passes is the one I named.`);
  for (const id of ['how-named', 'order-title', 'key-mine']) $(id).classList.toggle('hidden', !c);
  // The card goes in the record once and cannot be changed, so a tap only picks it: the
  // player says yes before it is sent. A slip here would put a wrong card in the results.
  const pick = (cardId) => {
    for (const b of $('truth-cards').children) b.setAttribute('aria-pressed', String(b.dataset.id === cardId));
    $('truth-cards').classList.toggle('picking', !!cardId);
    $('truth-confirm').classList.toggle('hidden', !cardId);
    $('truth-other').classList.toggle('hidden', !!cardId);
    $('truth-yes').textContent = cardId === 'other' ? "Yes, it's another card" : "Yes, that's my card";
    $('truth-picked').textContent = cardId === 'other' ? "Your paper has a card that isn't one of the six? Once you tell me, it stays in the record." : cardId ? `The ${byId(cardId).name}. Is that what your paper says? Once you tell me, it stays in the record.` : '';
    $('truth-yes').onclick = cardId ? () => tellTruth(cardId) : null;
    if (cardId) $('truth-yes').focus({ preventScroll: true });
  };
  $('truth-cards').replaceChildren(...config.cards.map((x) => {
    const el = cardEl(x, 'small', 'button');
    el.onclick = () => pick(x.id);
    return el;
  }));
  $('truth-other').onclick = () => pick('other');
  $('truth-no').onclick = () => { pick(null); $('truth-cards').firstElementChild?.focus(); };
  pick(null);
  // the order as a line of type: the card's name and how far it stood out
  $('order').replaceChildren(...(ranking ?? []).map((r) => {
    const card = byId(r.card), li = document.createElement('li');
    if (r.card === guess) li.className = 'mine';
    const n = document.createElement('span'); n.className = 'nm'; n.textContent = card.name;
    const z = document.createElement('span'); z.className = 'z'; z.textContent = `${r.score >= 0 ? '+' : '−'}${Math.abs(r.score).toFixed(2)}`;
    li.append(n, z); return li;
  }));
  // one sentence: which card each signal, read alone, would have named
  const named = new Map();
  for (const [k, v] of Object.entries(bySignal ?? {})) if (v) named.set(v, [...(named.get(v) ?? []), (SIGNAL_NAMES[k] ?? k).toLowerCase()]);
  const clauses = [...named].map(([cardId, sigs], i) => `${andList(sigs)}${i ? '' : ' would have named'} the ${byId(cardId).name}`);
  if (clauses.length > 1) clauses[clauses.length - 1] = `and ${clauses[clauses.length - 1]}`;
  $('bysignal').textContent = clauses.length ? third(`Read alone, ${clauses.join(clauses.length > 2 ? '; ' : ', ')}.`) : '';
  const seriesOf = (i) => sheet?.passes?.find((p) => p.marks.some((m) => m.i === i))?.series;
  // a card a dropout cut short came up once more at the end of its pass
  const shownAgain = (v) => !!sheet?.passes?.find((p) => p.marks.some((m) => m.i === v.i))?.marks.some((m) => m.card === v.card && m.i > v.i && m.retry);
  $('voids').replaceChildren(...(voids ?? []).map((v) => {
    const li = document.createElement('li'); li.textContent = `Pass ${seriesOf(v.i) ?? '?'}, ${byId(v.card).name}: not counted (${v.why.join(', ')})${shownAgain(v) ? ', so I showed it once more' : ''}.`; return li;
  }));
  for (const text of unsureLines(sheet)) { const li = document.createElement('li'); li.textContent = third(text); $('voids').append(li); }
  if (sheet?.noPulse) { const li = document.createElement('li'); li.textContent = third(`Your pulse kept stopping, so from ${sheet.noPulse} on the cards no longer waited for it. Some are read without it.`); $('voids').append(li); }
  show('answer');
  requestAnimationFrame(() => { paintMoment({ animate: true }); armSheet(); });
  if (LIBRARY) {
    $('bycard').textContent = mindLine(went);
    const g = guesses(), next = (made ? practice : shelf).find((r) => !g[r.id]);
    $('read-next').classList.toggle('hidden', !next);
    $('read-next').textContent = made ? 'Try the next practice sheet' : 'Read the next sheet';
    $('read-next').onclick = next ? () => openGuess(next.id, { swap: true }) : null;
  }
  if (outside) outsideVerdict();
  if (truth) verdict({ hit: truth === guess, rankOfTruth: (ranking ?? []).findIndex((r) => r.card === truth) + 1 }, truth, visitor);
}

// the moment I read; on a miss, that moment is what fooled me
// shownUnseen: cards that were set aside in every pass, so I never compared them with the others
let shownTell = null, shownNear = [], shownUnseen = [];
function tellLine(tell, missed) {
  const left = config.cards.length - shownUnseen.length;
  const close = [shownNear.length && `The ${andList(shownNear.map((x) => x.name))} came almost level.`,
    shownUnseen.length && `I never got a clean look at the ${andList(shownUnseen.map((x) => x.name))}, so I chose from the other ${WORDS[left] ?? left}.`].filter(Boolean).join(' ');
  if (!tell) return close;
  const said = `${tell.sentence.charAt(0).toLowerCase()}${tell.sentence.slice(1)}`;
  return `${third(missed ? `What fooled me: at ${tell.clock}, ${said}` : `At ${tell.clock}, ${said}`)}${close ? ` ${close}` : ''}`;
}

// visitor: on the library page, what the person at home did before I showed mine:
// { you: the card they called, at: after how many cards, sure: how many I would have needed, of }
function verdict(r, card, visitor = null) {
  const v = $('verdict'); v.replaceChildren();
  const s = document.createElement('span'); s.className = 'sub';
  const who = LIBRARY ? readingPlayer || 'They' : 'You';
  if (r.hit) {
    v.append('I was right');
    s.textContent = `${who} wrote the ${byId(card).name}.`;
  } else {
    v.append('I missed');
    s.textContent = `${who} wrote the ${byId(card).name}${r.rankOfTruth ? `, my ${ORD[r.rankOfTruth] ?? r.rankOfTruth} guess of six` : ", the card I couldn't compare. Why is at the end of this page"}.`;
    const where = document.createElement('span'); where.className = 'on-sheet'; where.textContent = ' Its moments are underlined on the sheet.';
    s.append(where);
  }
  if (visitor) s.append(` ${raceResult(r.hit, card, visitor)}`);
  v.append(s);
}

// they wrote a card I never show: nothing on the sheet could have been theirs
let readingOutside = false;
function outsideVerdict() {
  readingOutside = true;
  const s = document.createElement('span'); s.className = 'sub';
  s.textContent = "I only look for my six, so I named the one that stood out most. I'm keeping this one in the record as neither a hit nor a miss. Write down one of the six and try me again.";
  $('verdict').replaceChildren("I couldn't have been right", s);
  $('tell').textContent = '';
}

async function tellTruth(card) {
  try {
    const r = await post('/api/truth', { id: readingId, card });
    $('truth-ask').classList.add('hidden');
    if (r.outside) { outsideVerdict(); return; }
    verdict(r, card);
    if (!r.hit) $('tell').textContent = tellLine(shownTell, !!r.rankOfTruth);
    showShare('ask');
    if (sheetState) { sheetState.truth = card; paintSheet({ animate: false }); }
  } catch (e) { $('verdict').textContent = e.message; }
}

// ---------- live events ----------
// The looking glass prints the camera in the plates' paper and ink, mirrored.
function drawFrame(canvas, ev) {
  const ctx = canvas.getContext('2d');
  const bytes = Uint8Array.from(atob(ev.rgb), (ch) => ch.charCodeAt(0));
  const n = ev.w * ev.h, lum = new Float32Array(n);
  for (let p = 0, k = 0; k < n; p += 3, k++) lum[k] = 0.299 * bytes[p] + 0.587 * bytes[p + 1] + 0.114 * bytes[p + 2];
  const sorted = Float32Array.from(lum).sort();
  const lo = sorted[Math.floor(n * 0.04)], hi = sorted[Math.floor(n * 0.97)], span = Math.max(20, hi - lo);
  const P = [240, 234, 215], I = [29, 26, 22];
  const img = new ImageData(ev.w, ev.h);
  for (let k = 0, q = 0; k < n; k++, q += 4) {
    const t = Math.min(1, Math.max(0, (hi - lum[k]) / span)) ** 1.15; // 0 paper, 1 ink
    img.data[q] = P[0] + (I[0] - P[0]) * t; img.data[q + 1] = P[1] + (I[1] - P[1]) * t; img.data[q + 2] = P[2] + (I[2] - P[2]) * t; img.data[q + 3] = 255;
  }
  const off = new OffscreenCanvas(ev.w, ev.h);
  off.getContext('2d').putImageData(img, 0, 0);
  ctx.save(); ctx.translate(canvas.width, 0); ctx.scale(-1, 1);
  ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  drawGuide(ctx, canvas.width, canvas.height);
}

// where the head and shoulders go: the SDK needs the face and the top of the chest
// a ruled guide in ink on a paper bed, so it reads over light and dark parts of the print
function drawGuide(ctx, W, H) {
  const guide = () => {
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.36, W * 0.11, H * 0.24, 0, 0, Math.PI * 2);
    ctx.moveTo(W * 0.22, H); ctx.quadraticCurveTo(W * 0.27, H * 0.66, W * 0.42, H * 0.64); ctx.lineTo(W * 0.58, H * 0.64); ctx.quadraticCurveTo(W * 0.73, H * 0.66, W * 0.78, H);
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = cssVar('--paper'); ctx.globalAlpha = 0.75; ctx.lineWidth = 4; guide();
  ctx.strokeStyle = cssVar('--ink'); ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); guide();
  ctx.restore();
}

let passOf = [], cueTimer = 0;
// The line above the cards tells the player how far along they are. It changes with the first card of
// a pass and stays the same for all six, so no card in a pass gets a different screen from the others.
const PASS_LINE = { 2: 'Second pass. Same six cards, new order.', 3: "Last pass. Then it's my turn." };
let line = '';
function setLine(series) {
  line = PASS_LINE[series] ?? 'Give nothing away. Stay still.';
  if (!cueTimer) $('still').textContent = line; // a cue is up: it goes back to this line when it ends
}
function setProgress(of, done, series = passOf) {
  total = of;
  passOf = series;
  $('progress').replaceChildren(...Array.from({ length: of }, (_, k) => {
    const s = document.createElement('span');
    if (k < done) s.classList.add('done');
    if (k > 0 && series[k] !== series[k - 1]) s.classList.add('pass-start');
    return s;
  }));
}
// the hold names what it lost, so the player knows what to fix
const LOST = {
  page: 'The page was closed, so I held the cards.',
  face: 'I lost sight of your face for a moment.',
  chest: 'I lost sight of your chest for a moment.',
  heart: 'I lost your heartbeat for a moment.',
  breath: 'I lost your breathing for a moment.',
  both: 'I lost your heartbeat and your breathing for a moment.',
  back: 'I have you again. Stay like that.',
  without: "I'll go on without your pulse. I still have your breathing.",
};
// asked again twice a second while the cards wait, so it follows what the player does about it
function holdSay(ev) {
  $('hold-what').textContent = LOST[ev.lost] ?? LOST.heart;
  $('hold-hint').textContent = ev.hint || '';
  $('hold-next').textContent = ev.lost === 'back' || ev.lost === 'without' ? 'The next card comes in a moment.'
    : ev.lost === 'breath' || ev.lost === 'page' ? 'The next card waits until I can read you again.'
      : 'The next card waits until I can read you again. Your pulse can take fifteen seconds to come back.';
}
// the two rates the SDK gives while I learn your normal, said plainly, never judged
function showRates(ev) {
  const pulse = ev.pulse && ev.pulse.conf >= 50 ? Math.round(ev.pulse.v) : null;
  const breath = ev.sure && ev.breath?.conf >= 50 ? Math.round(ev.breath.v) : null;
  const parts = [pulse && `Your heart: ${pulse} beats a minute.`, breath && `Your breathing: ${breath} breaths a minute.`].filter(Boolean);
  const text = parts.join(' ');
  if ($('rates').textContent !== text) $('rates').textContent = text;
}
// what I can read so far, said in one line, rewritten only when it changes
const pens = { face: false, heart: false, breath: false, skin: false };
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
function pen(key, ok) {
  pens[key] = ok;
  if (!pens.face) { setPens('Looking for your face.'); return; }
  const names = { heart: 'your pulse', breath: 'your breathing', skin: 'your skin response' };
  const have = Object.keys(names).filter((k) => pens[k]).map((k) => names[k]);
  const wait = Object.keys(names).filter((k) => !pens[k]).map((k) => names[k]);
  setPens(`I can see you.${have.length ? ` I have ${andList(have)}.` : ''}${wait.length ? ` Still waiting for ${andList(wait)}.` : ''}`);
}
// the SDK's codes that mean it has found a face. "No face" (1) means it has not; the others
// (too dark, too bright, camera tuning, too few frames) do not say, so what I knew stands.
const SEES_YOU = new Set([0, 2, 3, 7, 12, 13, 14, 15, 16, 17]);
// a problem the SDK reports and gets over: said on its own line for a while, whatever the
// framing advice beside it does
let noteTimer = 0;
function sdkNote(text) {
  for (const el of document.querySelectorAll('.sdk-note')) { el.textContent = text; el.classList.toggle('hidden', !text); }
  clearTimeout(noteTimer);
  if (text) noteTimer = setTimeout(() => sdkNote(''), 10000);
}
function setPens(text) { if ($('pens').textContent !== text) $('pens').textContent = text; }

function onEvent(ev) {
  switch (ev.type) {
    case 'program': if (run && run !== ev.run) startedAgain(); run ||= ev.run; break;
    case 'settle': show('settle'); sdkNote(''); for (const k of Object.keys(pens)) pens[k] = false; pen('face', false); break;
    case 'frame': drawFrame($('reading').classList.contains('active') ? $('hold-preview') : $('preview'), ev); break;
    case 'hold': $('hold').classList.remove('hidden'); $('stage').classList.add('hidden'); $('still').style.visibility = 'hidden'; holdSay(ev); if (!$('reading').classList.contains('active')) show('reading'); break;
    case 'advice': holdSay(ev); break;
    case 'resume': $('hold').classList.add('hidden'); $('stage').classList.remove('hidden'); $('still').style.visibility = ''; break;
    case 'progress': setProgress(ev.of, $('progress').querySelectorAll('.done').length, ev.series); break;
    case 'validation': $('hint').textContent = ev.hint || ''; pen('face', ev.code === 1 ? false : SEES_YOU.has(ev.code) || pens.face); break;
    case 'live':
      pens.heart = (ev.ap?.length ?? 0) > 10;
      pens.breath = (ev.chest?.length ?? 0) > 10 && !!ev.sure; // Presage says when it is sure of it
      pen('skin', !!ev.eda);
      showRates(ev);
      drum.push(ev);
      break;
    case 'reading':
      setProgress(ev.of, ev.done ?? 0, ev.series);
      setLine(ev.series?.[ev.done ?? 0]);
      $('slot').replaceChildren();
      $('hold').classList.add('hidden'); $('stage').classList.remove('hidden'); $('still').style.visibility = '';
      show('reading');
      break;
    case 'card': {
      // a page that joined late (refreshed, a new tab) goes to the cards first
      if (!$('reading').classList.contains('active')) { $('hold').classList.add('hidden'); $('stage').classList.remove('hidden'); $('still').style.visibility = ''; show('reading'); }
      // no transition: the card appears at once, the same way every time
      $('slot').replaceChildren(cardEl(byId(ev.card), 'big'));
      if (ev.of && ev.of !== total) setProgress(ev.of, ev.i);
      setLine(ev.series);
      $('progress').children[ev.i]?.classList.add('done');
      // report when the card actually reached the screen (two frames after insertion). The server
      // checks this time against its own clock, in case the computer's was corrected since it began
      // a tab in the background never says so: I show that card again later
      requestAnimationFrame(() => requestAnimationFrame(() => { if (document.visibilityState === 'visible') post('/api/shown', { i: ev.i, t: Date.now() }).catch(() => {}); }));
      break;
    }
    case 'blank': $('slot').replaceChildren(); break;
    case 'cue': { // the SDK saw the player talking: that card will not count, so say so, briefly
      const still = $('still');
      still.textContent = 'Quiet now. I can see you talking.';
      clearTimeout(cueTimer);
      cueTimer = setTimeout(() => { cueTimer = 0; still.textContent = line; }, 3500);
      break;
    }
    case 'answer': renderAnswer({ ...ev, truth: null }); break;
    case 'aborted':
      if (ev.late && new URLSearchParams(location.search).has('reading')) break; // it came to open a saved one
      $('intro-msg').textContent = ({ 'stopped by player': 'You stopped the reading.', 'server stopped': 'I was shut down before the reading ended.', 'page closed': 'The page was closed, so I turned the camera off and stopped.' })[ev.reason] ?? `I stopped the reading. ${ev.reason}`; $('start').disabled = false; stoppedId = ev.id ?? null; $('erase-stopped').classList.toggle('hidden', !stoppedId); $('consent').checked = false; show('intro'); showKept(); $('intro-msg').scrollIntoView({ block: 'center' }); break;
    case 'sdkError': sdkNote(`The camera reader reported a problem (error ${ev.code}): ${ev.message}`); break;
    default: break;
  }
}

function fan() {
  const n = config.cards.length;
  $('mine-cards').replaceChildren(...config.cards.map((c) => cardEl(c, 'small')));
  $('mine-cards').setAttribute('aria-label', andList(config.cards.map((c) => `the ${c.name}`)));
  $('intro-cards').replaceChildren(...config.cards.map((c, k) => {
    const el = cardEl(c);
    // one pivot below the hand, as held cards turn: each card covers the lower index of the last
    el.style.setProperty('--k', k - (n - 1) / 2);
    return el;
  }));
}

// A rehearsal on the simulated sensor (SIMULATE=1), or a saved one replayed, says so on
// every screen. It is set once and never changes during a pass.
function madeUp(text) {
  const el = document.createElement('p');
  el.className = 'rehearsal';
  el.setAttribute('role', 'note');
  el.textContent = text;
  return el;
}
function rehearsal() {
  if (document.querySelector('.rehearsal')) return;
  document.body.prepend(madeUp('This is a rehearsal: no camera is on, and the pulse and breath are made up.'));
  const real = document.createElement('span');
  real.textContent = 'This is what a real reading asks. In a rehearsal no camera is on and nothing is sent.';
  $('agree').after(real);
  // no camera, so no picture: the guide alone, and a line that says what belongs there
  for (const id of ['preview', 'hold-preview']) {
    const c = $(id), note = document.createElement('p');
    drawGuide(c.getContext('2d'), c.width, c.height);
    note.className = 'oval-note'; note.textContent = 'No picture in a rehearsal.';
    c.after(note);
  }
}

// ---------- the library: other people's readings, for someone at home to read ----------
// The shelf lists who was read and when, never who I got right. A visitor picks a card from
// the bare sheet before I show mine; their guesses stay in this tab only.
// The practice sheets are made up (tools/practice.js): a list of their own, never in the tally.
let shelf = [], practice = [], current = null;
const readings = new Map();
const GUESSES = 'wristless-guesses';
const guesses = () => { try { return JSON.parse(sessionStorage.getItem(GUESSES) ?? '{}'); } catch { return {}; } };
const sitter = (r) => r.player || 'A sitter';
const isPractice = (id) => practice.some((r) => r.id === id);
// said at the top of the page for as long as a practice sheet is open
let practiceBar = null;
function markPractice(on) {
  practiceBar ??= madeUp('This is a practice sheet. Nobody sat for it: the pulse and breathing are made up.');
  if (on) document.body.prepend(practiceBar); else practiceBar.remove();
}
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

async function loadReading(id) {
  if (!readings.has(id)) {
    const r = await fetch(`library/${encodeURIComponent(id)}.json`);
    if (!r.ok) throw new Error('That reading is not in the library.');
    readings.set(id, await r.json());
  }
  return readings.get(id);
}

function showShelf() {
  const g = guesses();
  markPractice(false);
  const row = (r, name, note) => {
    const li = document.createElement('li');
    const no = document.createElement('span'); no.className = 'no'; no.textContent = r.n;
    const b = document.createElement('button'); b.className = 'plain'; b.textContent = name;
    b.onclick = () => openGuess(r.id, { step: true });
    const when = document.createElement('span'); when.className = 'when'; when.textContent = note;
    li.append(no, b, when);
    const mine = g[r.id];
    if (mine) {
      const d = document.createElement('p'); d.className = 'done';
      d.textContent = `${mine.you === mine.truth ? 'You named it' : 'You missed'}. ${mine.me === mine.truth ? (mine.you === mine.truth ? (quicker(mine) ? 'So did I, but you were quicker.' : 'So did I.') : 'I named it.') : (mine.you === mine.truth ? 'I missed.' : 'I missed too.')}`;
      li.append(d);
    }
    return li;
  };
  $('shelf').replaceChildren(...shelf.map((r) => row(r, sitter(r), day(r.date))));
  $('practice-list').replaceChildren(...practice.map((r) => row(r, 'A made-up player', r.level)));
  $('practice').classList.toggle('hidden', !practice.length);
  $('shelf-empty').classList.toggle('hidden', shelf.length > 0);
  for (const id of ['invite', 'score-them']) $(id).classList.toggle('hidden', !shelf.length); // nothing to invite anyone to yet
  $('shelf').classList.toggle('hidden', !shelf.length);
  const done = shelf.filter((r) => g[r.id]);
  const from = shelf.length ? shelf : practice; // nobody on the shelf yet: the button opens a practice sheet
  const next = from.find((r) => !g[r.id]) ?? from[0];
  $('next-sheet').classList.toggle('hidden', !next);
  $('next-sheet').textContent = !shelf.length ? 'Try a practice sheet' : !done.length ? 'Read the first sheet' : done.length < shelf.length ? 'Read the next sheet' : 'Look at the first sheet again';
  $('next-sheet').onclick = () => next && openGuess(next.id, { step: true });
  $('lede-me').classList.toggle('hidden', shelf.length > 0); // an empty shelf has nothing to find yet
  $('lede-you').classList.toggle('hidden', !shelf.length);
  const you = done.filter((r) => g[r.id].you === g[r.id].truth).length, me = done.filter((r) => g[r.id].me === g[r.id].truth).length;
  const first = done.filter((r) => quicker(g[r.id])).length;
  $('tally').textContent = done.length ? `So far you named ${you} of ${done.length}. I named ${me} of ${done.length}.${first ? ` You got there first ${first === 1 ? 'once' : first === 2 ? 'twice' : `${first} times`}.` : ''}` : '';
}

const sheetUrl = (id) => `?reading=${encodeURIComponent(id)}`;
// opening a sheet from the shelf is a step the browser's Back button can undo
// step: one step in from the shelf. swap: from one sheet to the next, in the same step, so "Back
// to the library" and the browser's own Back both lead to the shelf however many sheets were read.
async function openGuess(id, { step = false, swap = false } = {}) {
  try { current = await loadReading(id); } catch (e) { $('tally').textContent = e.message; return; }
  // a sheet already guessed opens on the answer: the first guess is the one that counts
  const before = guesses()[id];
  if (step) history.pushState({ sheet: id }, '', sheetUrl(id));
  else if (swap) history.replaceState(history.state?.sheet ? { sheet: id } : null, '', sheetUrl(id));
  if (before) { renderAnswer({ ...current, visitor: before }); return; }
  markPractice(!!current.practice);
  $('guess-title').textContent = `Which card did ${current.practice ? 'the made-up player' : current.player || 'they'} write?`;
  $('guess-how').textContent = current.practice ? "I'll write their sheet eight times faster than a person would sit for it." : "I'll write their sheet again, eight times faster than they sat.";
  $('guess-cards').replaceChildren(...config.cards.map((x) => {
    const el = cardEl(x, 'small', 'button');
    el.onclick = () => guessCard(x.id);
    return el;
  }));
  show('guess');
  requestAnimationFrame(() => race.open(current));
}

function guessCard(card) {
  const early = race.tooEarly(card);
  if (early) { race.note(early); return; }
  const g = guesses();
  g[current.id] ??= { you: card, me: current.guess, truth: current.truth, ...race.call() };
  race.stop();
  try { sessionStorage.setItem(GUESSES, JSON.stringify(g)); } catch { /* private window: the tally just resets */ }
  renderAnswer({ ...current, visitor: g[current.id] });
}

const cardsN = (n) => `${n} card${n === 1 ? '' : 's'}`;
// how many cards I would have needed: the first count from which my card never changed again
function settledAfter(went) {
  if (!went?.length || !went.at(-1)) return null;
  let n = went.length;
  while (n > 1 && went[n - 2] === went.at(-1)) n--;
  return n;
}
const quicker = (g) => g.you === g.truth && g.me === g.truth && g.sure != null && g.at < g.sure;

// who got there first, said once under the verdict
function raceResult(hit, card, { you, at, sure, of }) {
  const right = you === card, whole = at != null && at >= of;
  const mine = sure == null ? '' : `I'd have had it after ${sure}`;
  if (right && !hit) return `You named it${at == null || whole ? '' : ` after ${cardsN(at)}`}, so you read them better than I did.`;
  if (!right) return `You named the ${byId(you).name}${at == null || whole ? '' : ` after ${cardsN(at)}`}.${hit && mine ? ` ${mine}.` : ''}`;
  if (at == null || !mine) return 'You named it too.';
  if (at < sure) return `You called it after ${cardsN(at)}. I'd have needed ${sure}, so you were quicker than I was.`;
  if (at === sure) return `You called it after ${cardsN(at)}, the same as I'd have needed.`;
  return `${whole ? 'You named it too, from the whole sheet.' : `You named it too, after ${cardsN(at)}.`} ${mine}.`;
}

// how my mind moved, scored again after every card (src/running.js)
function mindLine(went) {
  const n = settledAfter(went);
  if (n == null) return '';
  const turns = [];
  went.forEach((c, k) => { if (c && c !== turns.at(-1)?.card) turns.push({ card: c, from: k + 1 }); });
  const last = `the ${byId(went.at(-1)).name}`;
  if (turns.length === 1) return `Scored again after every card, I'd have said ${last} from card ${n} of ${went.length}, and never changed my mind.`;
  if (turns.length === 2) return `Scored again after every card, I'd have said the ${byId(turns[0].card).name} at first, then ${last} from card ${n} of ${went.length} on.`;
  return `Scored again after every card, I'd have changed my mind ${turns.length - 1 === 2 ? 'twice' : `${turns.length - 1} times`} before settling on ${last} at card ${n} of ${went.length}.`;
}

// ---------- the race ----------
// Their sheet writes itself again, eight times faster than they sat, one strip after another
// at one speed. A visitor calls the card whenever they dare. Between passes I say
// whether I'd have had mine by then, never which card and never at the moment itself: that
// would give it away. With reduced motion nothing moves; the sheet steps one card at a time.
const RACE_SPEED = 8;
const race = (() => {
  let r = null, raf = 0;
  const canvas = () => $('guess-sheet');

  function open(reading) {
    stop();
    const passes = reading.sheet.passes, starts = [];
    let T = 0;
    for (const p of passes) { starts.push(T); T += p.dur; }
    const cards = passes.flatMap((p, k) => p.marks.map((m) => ({ T: starts[k] + m.at, card: m.card, counted: !m.buffer })));
    r = { passes, starts, end: T, cards, of: cards.filter((c) => c.counted).length, went: reading.went ?? null, sure: settledAfter(reading.went), pos: 0, most: 0, state: 'ready', shown: null, art: null, last: 0 };
    sureKey(reading.sheet);
    layout();
    $('race-card').replaceChildren(); $('race-now').classList.add('hidden');
    $('guess').classList.remove('on');
    $('race-start').classList.remove('hidden');
    $('race-start').textContent = REDUCED ? 'Show the first card' : 'Start the drum';
    buttons(); say();
  }
  const state = () => ({ sheet: { ...current.sheet, tell: null }, guess: null, truth: null });

  function layout() {
    if (!r) return;
    const c = canvas(), cssW = c.clientWidth || c.parentElement.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
    const ink = drawSheetFlat(cssW, dpr, state()), blank = drawSheetFlat(cssW, dpr, { ...state(), blank: true });
    c.style.height = `${ink.cssH}px`; c.width = ink.canvas.width; c.height = ink.canvas.height;
    r.art = { ink: ink.canvas, blank: blank.canvas, cssW, dpr, lay: sheetLayout(cssW), maxDur: Math.max(...r.passes.map((p) => p.dur)) };
    paint();
  }

  // everything written so far, and nothing after it
  function paint() {
    const { ink, blank, cssW, dpr, lay, maxDur } = r.art, ctx = canvas().getContext('2d');
    const xOf = (ms) => lay.L + (ms / maxDur) * (cssW - lay.L - lay.R), rowH = lay.label + lay.strip + lay.gap;
    ctx.drawImage(blank, 0, 0);
    const slice = (x, y, w, h) => { const [a, b, c, d] = [x, y, w, h].map((v) => Math.round(v * dpr)); if (c > 0 && d > 0) ctx.drawImage(ink, a, b, c, d, a, b, c, d); };
    r.passes.forEach((p, k) => {
      const t = r.pos - r.starts[k], y = k * rowH;
      if (t <= 0) return;
      if (t >= p.dur) { slice(0, y, cssW, rowH); return; }
      const x = xOf(t), next = p.marks.find((m) => m.at > t);
      slice(0, y + lay.label, x, lay.strip + 1);
      // a card's index is written whole when it comes up
      if (p.marks[0].at <= t) slice(0, y, next ? Math.min(xOf(next.at) - 1, cssW) : cssW, lay.label);
      // the pen: one line of ink where the drum is now
      ctx.fillStyle = cssVar('--rec-ink'); ctx.fillRect(Math.round(x * dpr), Math.round((y + lay.label) * dpr), Math.max(1, Math.round(1.5 * dpr)), Math.round((lay.strip + 1) * dpr));
    });
  }

  const seen = () => r.cards.filter((c) => c.counted && c.T <= r.pos).length;
  function cardUp() {
    const c = r.pos >= r.end ? null : r.cards.filter((x) => x.T <= r.pos).at(-1) ?? null;
    if (c === r.shown) return;
    r.shown = c;
    $('race-card').replaceChildren(...(c ? [cardEl(byId(c.card), 'small')] : []));
    $('race-now').classList.toggle('hidden', !c);
    say(); // a note about a tap that came too early has had its time
  }

  // what I'd have had by the end of the pass just written: whether, never which
  function say() {
    const n = r.passes.length, k = r.starts.findLastIndex((t) => r.pos >= t);
    let text = '';
    if (r.state === 'ready') text = 'Nobody has seen a card yet.';
    else if (r.pos >= r.end) text = 'That was the last card. Which one did they write?';
    else if (k === 0) text = `Pass 1 of ${n}. ${seen() ? 'Every card counts now.' : 'The first card is a warm-up.'}`;
    else {
      const by = r.cards.filter((c) => c.counted && c.T < r.starts[k]).length, had = r.went?.[by - 1];
      text = `Pass ${k + 1} of ${n}. ${!r.went ? 'The same six cards, in a new order.' : r.sure != null && r.sure <= by ? "I'd have had my card by now." : had ? "I'd still have been in two minds." : "I'd have had nothing yet."}`;
    }
    if ($('race-say').textContent !== text) $('race-say').textContent = text;
  }
  let spoke = -1;
  function buttons() {
    const hold = $('race-hold'), over = r.pos >= r.end;
    hold.classList.toggle('hidden', r.state === 'ready');
    hold.textContent = over ? 'Write it again' : REDUCED ? 'Next card' : r.state === 'held' ? 'Let it turn' : 'Hold the drum';
    $('race-all').classList.toggle('hidden', over);
  }
  function moved() {
    r.most = Math.max(r.most, seen());
    paint(); cardUp();
    // the line changes at the start of a pass and at the end, not on every frame
    const now = r.pos >= r.end ? 99 : r.starts.findLastIndex((t) => r.pos >= t);
    if (now !== spoke) { spoke = now; say(); }
  }

  function frame(t) {
    if (!r || r.state !== 'turning') return;
    r.pos = Math.min(r.end, r.pos + Math.min(100, t - r.last) * RACE_SPEED); r.last = t;
    moved();
    if (r.pos >= r.end) { r.state = 'done'; buttons(); return; }
    raf = requestAnimationFrame(frame);
  }
  function turn() {
    cancelAnimationFrame(raf);
    r.state = 'turning'; r.last = performance.now(); buttons();
    raf = requestAnimationFrame(frame);
  }
  // reduced motion: to the end of the next card's stretch, all at once
  function stepOn() {
    const k = r.cards.findIndex((c) => c.T >= r.pos), next = r.cards[k + 1];
    r.state = 'turning';
    r.pos = k < 0 || !next ? r.end : next.T - 1;
    moved(); // the card just written stays beside the title
    if (r.pos >= r.end) r.state = 'done';
    buttons();
  }
  function start() {
    spoke = -1;
    $('guess').classList.add('on'); // a phone drops the instructions, so the cards fit under the sheet
    $('race-start').classList.add('hidden');
    if (r.pos >= r.end) { r.pos = 0; r.shown = null; }
    if (REDUCED) stepOn(); else turn();
    $('race-hold').focus({ preventScroll: true });
  }
  function hold() {
    if (r.pos >= r.end) start();
    else if (REDUCED) stepOn();
    else if (r.state === 'turning') { cancelAnimationFrame(raf); r.state = 'held'; buttons(); }
    else turn();
  }
  function all() {
    cancelAnimationFrame(raf);
    $('guess').classList.add('on');
    $('race-start').classList.add('hidden');
    r.pos = r.end; r.state = 'done'; moved(); buttons();
    $('race-hold').focus({ preventScroll: true });
  }
  function stop() { cancelAnimationFrame(raf); if (r) r.state = 'off'; r = null; spoke = -1; }

  return {
    open, stop, start, hold, all, layout,
    call: () => ({ at: r.most, sure: r.sure, of: r.of }),
    // a tap before that card has come up is a slip, not a call, so it costs nothing
    tooEarly: (card) => (!r.most ? (r.state === 'ready' ? 'Start the drum first. Nobody has seen a card yet.' : 'That one was only the warm-up. Wait for the first card that counts.') : !r.cards.some((c) => c.card === card && c.T <= r.pos) && r.most < r.of ? `The ${byId(card).name} hasn't come up yet.` : ''),
    note: (text) => { $('race-say').textContent = text; },
  };
})();

function backToShelf() {
  if (history.state?.sheet) { history.back(); return; } // popstate brings the shelf
  history.replaceState(null, '', location.pathname);
  toShelf();
}
function toShelf() {
  race.stop();
  showShelf();
  show('intro');
  // back where they left: the shelf, with the tally just updated
  document.querySelector('.library').scrollIntoView({ block: 'start', behavior: REDUCED ? 'auto' : 'smooth' });
}

async function initLibrary() {
  const idx = await (await fetch('library/index.json')).json();
  config = { cards: idx.cards, buffer: idx.buffer, timing: idx.timing, cameras: [], hasKey: false, simulated: false };
  shelf = idx.readings ?? [];
  practice = idx.practice ?? [];
  fan();
  $('how-read').textContent = 'How I read them';
  document.querySelectorAll('.how-text p').forEach((p) => { p.textContent = third(p.textContent); });
  document.querySelectorAll('.to-shelf').forEach((b) => { b.onclick = backToShelf; });
  $('race-start').onclick = race.start;
  $('race-hold').onclick = race.hold;
  $('race-all').onclick = race.all;
  history.scrollRestoration = 'manual'; // toShelf() brings back the shelf and the tally itself
  showShelf();
  const fromUrl = () => { const rid = new URLSearchParams(location.search).get('reading'); return rid && (shelf.some((r) => r.id === rid) || isPractice(rid)) ? rid : null; };
  if (fromUrl()) openGuess(fromUrl());
  addEventListener('popstate', () => { if (fromUrl()) openGuess(fromUrl()); else toShelf(); });
}

// The program behind this page was closed or crashed. The camera belongs to that program, so it
// went off with it. Nothing on a reading's screen is true any more and Stop can't reach anyone,
// so say what happened; a reveal already on the screen stays.
const GONE_MS = 4000; // a dropped connection comes back sooner than this
let goneTimer = 0, gone = false;
function switchedOff() {
  gone = true;
  const mid = ['settle', 'reading'].some((id) => $(id).classList.contains('active'));
  if (!mid && !$('intro').classList.contains('active')) return;
  const said = $('intro-msg').textContent;
  const what = mid ? 'I was switched off in the middle of the reading, so the camera is off too.' : said.startsWith('I was shut down') ? said : "I've been switched off.";
  $('intro-msg').textContent = `${what} Start me again and this page comes back by itself.`;
  if (!mid) return;
  $('start').disabled = false; $('consent').checked = false;
  show('intro');
  $('intro-msg').scrollIntoView({ block: 'center' });
}

// The program was closed and started again, however fast. This page's words and settings are the
// last run's (it may be filming now), so begin afresh. A reveal on the screen stays until the
// player leaves it.
let run = '', stale = false;
const SAY_NEXT = 'wristless-say';
function startedAgain() {
  stale = true;
  if ($('answer').classList.contains('active')) return;
  if (['settle', 'reading'].some((id) => $(id).classList.contains('active'))) sessionStorage.setItem(SAY_NEXT, 'I was switched off in the middle of the reading and started again, so that reading stopped. Start a new one when you like.');
  location.reload();
}

function repaintOnResize() {
  let t = 0;
  addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if ($('answer').classList.contains('active')) { momentRun++; paintMoment({ animate: false }); sheetSeen?.disconnect(); sheetSeen = null; paintSheet({ animate: false }); }
      if ($('guess').classList.contains('active')) race.layout();
    }, 150);
  });
}

async function init() {
  repaintOnResize();
  if (LIBRARY) { await initLibrary(); return; }
  config = await (await fetch('/api/config')).json();
  if (config.simulated) rehearsal();
  fan();
  // filming for the demo video (npm run start:broll) catches the camera picture too: say so
  if (config.filming) {
    $('agree').textContent = "I'm 18 or older and I agree to be read, and filmed.";
    $('no-video').textContent = 'This time the screen is also filmed for a video, camera picture included, and the film is saved on this laptop.';
  }
  // "saved on this laptop" is not the whole truth in a folder that a cloud drive copies
  if (config.cloud) $('saved').textContent = `The reading's numbers are saved on this laptop, in a folder that ${config.cloud} may copy to the cloud. I can erase them here after.`;
  if (config.simAsks) {
    $('sim-card').append(...config.cards.map((c) => Object.assign(document.createElement('option'), { value: c.id, textContent: `The ${c.name}` })));
    $('sim-field').classList.remove('hidden');
  }
  $('camera').replaceChildren(...config.cameras.map((n, i) => Object.assign(document.createElement('option'), { value: i, textContent: n })));
  if (config.simulated) $('camera-field').classList.add('hidden'); // a rehearsal has no camera to choose
  else if (config.cameras.length === 1) {
    $('camera-field').classList.add('hidden');
    $('camera-one').textContent = "I can see one camera, so I'll use it.";
    $('camera-one').classList.remove('hidden');
  }
  // the one action never looks dead: pressed too early, it says what is missing
  $('consent').onchange = () => { if ($('consent').checked) $('intro-msg').textContent = ''; };
  $('start').onclick = async () => {
    if (!config.hasKey) {
      $('intro-msg').textContent = "I can't find a Presage key. Put PRESAGE_API_KEY in the .env file and start me again, or rehearse with no camera: npm run rehearse.";
      return;
    }
    if (!$('consent').checked) {
      $('intro-msg').textContent = 'Tick the box first, so I know you agree to be read.';
      $('consent').focus();
      return;
    }
    if (config.simAsks && !$('sim-card').value) {
      $('intro-msg').textContent = 'Choose the card you wrote from the list, for the made-up player. I still have to find it from the pulse and the breath.';
      $('sim-card').focus();
      return;
    }
    $('start').disabled = true;
    try { await post('/api/start', { consent: $('consent').checked, cameraIndex: Number($('camera').value), player: $('player').value, ...(config.simAsks ? { simCard: $('sim-card').value } : {}) }); }
    catch (e) { $('intro-msg').textContent = e.message; $('start').disabled = false; }
  };
  document.querySelectorAll('[data-stop]').forEach((b) => { b.onclick = () => post('/api/abort').catch(() => {}); });
  // the table's chart opens in a window of its own, to drag onto the second screen: a tab in this
  // window, left in front, would hide the cards from the player
  $('watch-link').onclick = (e) => { e.preventDefault(); window.open('/watch', 'wristless-watch', 'popup,width=1280,height=860'); };
  $('share-yes').onclick = () => setShared(true);
  $('share-undo').onclick = () => setShared(false);
  $('erase').onclick = () => showErase('ask');
  $('erase-no').onclick = () => { showErase('offer'); $('erase').focus({ preventScroll: true }); };
  $('erase-yes').onclick = eraseThis;
  $('erase-stopped').onclick = eraseStopped;
  $('again').onclick = () => { post('/api/next', {}).catch(() => {}); if (stale) { location.href = location.pathname; return; } stoppedId = null; $('erase-stopped').classList.add('hidden'); $('consent').checked = false; $('start').disabled = false; $('intro-msg').textContent = ''; $('player').value = ''; $('sim-card').value = ''; $('kept-msg').textContent = ''; history.replaceState(null, '', location.pathname); show('intro'); showKept(); };
  $('kept-open').onclick = () => showKept({ open: $('kept-open').getAttribute('aria-expanded') !== 'true' });
  showKept();
  // a saved reading, replayed: /?reading=<id>
  // or the last reveal whose card was never told, if this page was refreshed or reopened
  const rid = new URLSearchParams(location.search).get('reading') ?? config.pending;
  if (rid) {
    try {
      const r = await (await fetch(`/api/readings/${encodeURIComponent(rid)}`)).json();
      if (r.error) throw new Error(r.error);
      if (r.simulated) rehearsal();
      renderAnswer(r);
    } catch (e) { $('intro-msg').textContent = e.message; }
  }
  const say = sessionStorage.getItem(SAY_NEXT);
  if (say) { sessionStorage.removeItem(SAY_NEXT); $('intro-msg').textContent = say; }
  const es = new EventSource('/api/events');
  es.onmessage = (m) => onEvent(JSON.parse(m.data));
  es.onerror = () => { goneTimer ||= setTimeout(switchedOff, GONE_MS); };
  es.onopen = () => {
    clearTimeout(goneTimer); goneTimer = 0;
    if (gone && $('intro').classList.contains('active')) location.reload(); // started again: begin afresh
    gone = false;
  };
}
document.fonts.ready.then(init);
