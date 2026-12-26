// The watchers' chart (/watch): the polygraph examiner's view, for the people at the table.
// It draws the player's breathing, pulse waveform and skin response as one record turning at a
// constant speed, with every card marked where it came up. The player's own screen never shows
// it: this page belongs on a second screen behind the laptop.
import { PIPS, isRed, cardEl } from './cards.js';

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// the drum's one speed, on every screen size: slow enough that a 1280 screen shows a
// whole pass of the six cards (84 s), since the table is asked to compare them
const PX_PER_S = 13;
const LAG_MS = 1500;      // the right edge trails the clock, so the newest samples have arrived
const KEEP_MS = 210000;   // more than the widest screen shows
const SAY = {
  idle: 'No one is being read yet. When someone sits down, their breathing and pulse come up here.',
  settle: "I'm learning their normal first. Keep quiet and stay behind the laptop.",
  warm: "The first card is a warm-up. It doesn't count.",
  hold: 'I lost them for a moment, so the cards wait.',
  talk: "They're talking. If they keep it up, that card won't count.",
  answer: "I've named their card. Look at their screen.",
  unread: "I couldn't read them this time.",
  stopped: 'The reading stopped.',
  erased: 'That reading was erased, and its chart with it.',
  off: "I've been switched off, so the pens have stopped. Start me again and this chart comes back by itself.",
};

let config = null;
const tr = { chest: [], ap: [], skin: [] };
let marks = [];     // { t, card, series }
let holds = [];     // { from, to }
let passes = 3;
let state = 'idle';
let frozenAt = null;
let lastSeries = null;
let count = 0;       // the cards that count so far, the warm-up left out: what the table writes beside its call
let holding = false;
let ending = {};     // the reading on the chart, once it is over: { id, needed, guess, card }
let sayTimer = 0;
let breathCounts = true; // false while Presage is mostly not sure of the breathing: it may not count then, so the table is told
const range = { chest: null, ap: null, skin: null };
let frame = 0;
// the record's colours, read once and again only when the theme changes
let pal = null;
const readPalette = () => { pal = { ink: cssVar('--rec-ink'), soft: cssVar('--rec-soft'), faint: cssVar('--rec-faint'), red: cssVar('--rec-red'), paper: cssVar('--rec') }; };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readPalette);

const byId = (id) => (id === config.buffer.id ? config.buffer : config.cards.find((c) => c.id === id));

function say(text) { if ($('watch-status').textContent !== text) $('watch-status').textContent = text; }
function passLine(series) { return series ? `Card ${count}, in pass ${series} of ${passes}. Their card is one of these marks.` : SAY.warm; }

// The race, settled as far as I know it: how many cards I needed, then whose card it was
function sayEnding() {
  const { needed, guess, card, outside } = ending;
  const race = needed === 1 ? 'I never changed my mind after the first card' : needed ? `From card ${needed} on I never changed my mind` : '';
  if (outside) say(`I said the ${byId(guess).name}. Their card wasn't one of my six, so nobody could have called it.`);
  else if (!card) say(race ? `${race}. Did any of you call it sooner?` : SAY.answer);
  else if (card !== guess) say(`I said the ${byId(guess).name}. It was the ${byId(card).name}. Did any of you call that?`);
  else say(`It was the ${byId(card).name}. ${race ? `${race}. Did any of you call it sooner?` : ''}`.trim());
}

function reset() {
  ending = {};
  for (const k of Object.keys(tr)) tr[k] = [];
  for (const k of Object.keys(range)) range[k] = null;
  marks = []; holds = []; frozenAt = null; lastSeries = null; holding = false; count = 0;
  $('watch-card').replaceChildren();
  $('watch-rate').textContent = '';
  breathCounts = true; sayBreath();
}

// Presage's own mark, over the last 20 s of the record. While it learns their normal it is never sure, so only the cards count.
function sayBreath() {
  if (state === 'reading') {
    const last = tr.chest.filter((p) => p[0] > clock() - 20000);
    if (last.length) breathCounts = last.filter((p) => p[2] !== 0).length >= last.length / 2;
  }
  $('watch-title').textContent = breathCounts ? 'Watch their breath' : 'Watch their pulse and skin';
  $('key-unsure').classList.toggle('hidden', !Object.values(tr).some((a) => a.some((p) => p[2] === 0)));
}

// The chart runs on the reading's clock, which every 'live' line tells me. It is counted here on
// the page's steady clock, so a correction of the computer's clock never shifts the cards on it.
let skew = Date.now() - performance.now();
const clock = () => performance.now() + skew;
function keepTime(now) { if (Number.isFinite(now) && Math.abs(now - clock()) > 250) skew = now - performance.now(); }

// each 'live' line carries the last few seconds; join them into one record without repeats
function take(key, pts) {
  const a = tr[key];
  const last = a.length ? a[a.length - 1][0] : -Infinity;
  for (const p of pts ?? []) if (p[0] > last) a.push(p);
  const cut = clock() - KEEP_MS;
  let i = 0; while (i < a.length && a[i][0] < cut) i++;
  if (i) a.splice(0, i);
}

// a reconnect replays the hold, so a hold is opened once and every open one is closed together
function closeHolds() { for (const hd of holds) if (hd.to == null) hd.to = clock(); holding = false; }

function onEvent(ev) {
  switch (ev.type) {
    case 'settle': reset(); state = 'settle'; say(SAY.settle); break;
    case 'live':
      if (state === 'idle') { state = 'settle'; say(SAY.settle); }
      keepTime(ev.now);
      take('chest', ev.chest); take('ap', ev.ap); take('skin', ev.skin); sayBreath();
      $('watch-rate').textContent = ev.pulse && ev.pulse.conf >= 50 ? `${Math.round(ev.pulse.v)} beats a minute` : '';
      break;
    case 'reading': {
      if (frozenAt != null) reset(); // the last reading's chart, still frozen: this is a new one
      state = 'reading';
      if (Array.isArray(ev.series)) passes = Math.max(1, ...ev.series);
      const cur = ev.done ? ev.series?.[ev.done - 1] ?? 0 : 0;
      lastSeries = ev.done ? cur : null;
      count = (ev.series ?? []).slice(0, ev.done ?? 0).filter((n) => n > 0).length;
      say(passLine(cur));
      break;
    }
    case 'card': {
      state = 'reading';
      closeHolds();
      marks.push({ t: clock(), card: ev.card, series: ev.series });
      if (ev.series > 0) count++;
      lastSeries = ev.series; say(passLine(ev.series));
      $('watch-card').replaceChildren(cardEl(byId(ev.card), 'small'));
      break;
    }
    case 'blank': $('watch-card').replaceChildren(); break;
    case 'hold':
      if (!holds.some((hd) => hd.to == null)) holds.push({ from: clock(), to: null });
      holding = true; say(SAY.hold); $('watch-card').replaceChildren();
      break;
    case 'resume': closeHolds(); say(passLine(lastSeries ?? 0)); break;
    case 'cue':
      say(SAY.talk);
      clearTimeout(sayTimer);
      sayTimer = setTimeout(() => { if (state === 'reading' && !holding) say(passLine(lastSeries ?? 0)); }, 3500);
      break;
    case 'answer': state = 'done'; frozenAt = clock(); closeHolds(); ending = { id: ev.id }; say(ev.guess ? SAY.answer : SAY.unread); $('watch-card').replaceChildren(); break;
    case 'needed': if (state === 'done' && ev.cards && ev.id === ending.id) { ending.needed = ev.cards; sayEnding(); } break;
    // the player told their card
    case 'told': if (state === 'done' && ev.id === ending.id) { ending.guess = ev.guess; ending.card = ev.card; ending.outside = !!ev.outside; sayEnding(); } break;
    case 'aborted': state = 'done'; frozenAt = clock(); closeHolds(); say(SAY.stopped); $('watch-card').replaceChildren(); break;
    // the player erased a reading: whatever this screen still shows of them goes too
    case 'erased': if (state === 'done' || state === 'idle') { reset(); state = 'idle'; say(SAY.erased); } break;
    default: break;
  }
}

// one lane of the record: the trace scaled to its own band, the scale following slowly so a
// big breath never makes the line jump
function lane(g, key, pts, x0, t0, t1, top, bot, style) {
  const vis = pts.filter((p) => p[0] >= t0 - 1000 && p[0] <= t1);
  if (vis.length < 2) return;
  let r = range[key];
  if (!r || frame % 8 === 0) { // the scale's target, a few times a second; it eases toward it every frame
    const vals = vis.map((p) => p[1]).sort((a, b) => a - b);
    const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.ceil(vals.length * 0.98) - 1];
    r = range[key] ??= { lo, hi, tlo: lo, thi: hi };
    r.tlo = lo; r.thi = hi;
  }
  r.lo += (r.tlo - r.lo) * 0.08; r.hi += (r.thi - r.hi) * 0.08;
  const span = (r.hi - r.lo) || 1;
  const xOf = (t) => x0 + (t - t0) * PX_PER_S / 1000;
  g.save();
  style(g);
  // what Presage was not sure of is thin and pale, as on the sheet
  const w = g.lineWidth, strong = g.strokeStyle;
  const ink = (pale) => { g.strokeStyle = pale ? pal.soft : strong; g.lineWidth = pale ? w * 0.6 : w; g.beginPath(); };
  let prev = null, pale = vis[0][2] === 0;
  ink(pale);
  for (const [t, v, sure] of vis) {
    const x = xOf(t), y = bot - Math.min(1, Math.max(0, (v - r.lo) / span)) * (bot - top);
    if (prev != null && t - prev < 1500) g.lineTo(x, y); else g.moveTo(x, y);
    if ((sure === 0) !== pale) { g.stroke(); pale = !pale; ink(pale); g.moveTo(x, y); }
    prev = t;
  }
  g.stroke();
  g.restore();
}

function draw() {
  const c = $('chart');
  const cssW = c.clientWidth, cssH = c.clientHeight;
  if (!cssW || !cssH) return;
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(cssH * dpr)) { c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { ink, soft, faint, red, paper } = pal;
  g.fillStyle = paper; g.fillRect(0, 0, cssW, cssH);
  const narrow = cssW < 560;
  const L = narrow ? 8 : 14, labelH = narrow ? 30 : 36;
  const t1 = (frozenAt ?? clock()) - LAG_MS;
  const t0 = t1 - ((cssW - L) / PX_PER_S) * 1000;
  const xOf = (t) => L + (t - t0) * PX_PER_S / 1000;
  const top = labelH, bot = cssH - 10, h = bot - top;
  const band = { chest: [top + h * 0.04, top + h * 0.38], ap: [top + h * 0.46, top + h * 0.7], skin: [top + h * 0.8, top + h * 0.96] };

  // the holds: the cards waited here
  g.fillStyle = faint;
  for (const hd of holds) {
    const a = Math.max(L, xOf(hd.from)), b = Math.min(cssW, xOf(hd.to ?? t1 + LAG_MS));
    if (b > a) { g.globalAlpha = 0.45; g.fillRect(a, top, b - a, h); g.globalAlpha = 1; }
  }
  // each card: a rule where it came up, its four seconds on screen shaded, its index above
  const cardMs = config?.timing?.cardMs ?? 4000;
  g.textBaseline = 'alphabetic';
  const font = narrow ? 13 : 15;
  let seenSeries = null;
  for (const m of marks) {
    const x = Math.round(xOf(m.t)) + 0.5;
    const newPass = m.series !== seenSeries; seenSeries = m.series;
    if (x < L - 60 || x > cssW + 2) continue;
    g.fillStyle = faint; g.globalAlpha = 0.5; g.fillRect(x, top, Math.max(0, xOf(m.t + cardMs) - x), h); g.globalAlpha = 1;
    g.fillStyle = newPass && m.series > 1 ? soft : faint; g.fillRect(x - (newPass ? 1 : 0.5), top - 6, newPass ? 2 : 1, h + 6);
    const card = byId(m.card);
    const label = card.suit === 'joker' ? 'Jk' : card.rank;
    g.font = `800 ${font}px Besley`;
    g.fillStyle = card.suit === 'joker' ? soft : isRed(card) ? red : ink;
    const lx = x + 4, ly = top - 10;
    g.fillText(label, lx, ly);
    if (card.suit !== 'joker') {
      const tw = g.measureText(label).width, s = font * 0.82;
      g.save(); g.translate(lx + tw + 1.5, ly - s * 0.88); g.scale(s / 100, s / 100); g.fill(new Path2D(PIPS[card.suit])); g.restore();
    }
    if (newPass && m.series > 0 && !narrow) { g.fillStyle = soft; g.font = `400 ${font - 2}px Besley`; g.fillText(`pass ${m.series}`, lx, bot - 4); }
  }
  // the three pens: breathing solid, pulse thin, skin dotted, as on the sheet
  g.strokeStyle = ink; g.lineJoin = 'round';
  lane(g, 'chest', tr.chest, L, t0, t1, ...band.chest, (x) => { x.lineWidth = 1.8; });
  lane(g, 'ap', tr.ap, L, t0, t1, ...band.ap, (x) => { x.lineWidth = 1.1; });
  lane(g, 'skin', tr.skin, L, t0, t1, ...band.skin, (x) => { x.setLineDash([0.1, 3.4]); x.lineWidth = 2.6; x.lineCap = 'round'; });
  // the lanes' names, at the left of each band on a scrap of the paper, so a trace never runs through them
  g.font = `400 ${narrow ? 11 : 12}px Besley`; g.textBaseline = 'top';
  for (const [name, y] of [['breathing', band.chest[0]], ['pulse', band.ap[0] - 6], ['skin', band.skin[0] - 8]]) {
    const w = g.measureText(name).width;
    g.fillStyle = paper; g.globalAlpha = 0.85; g.fillRect(L - 2, y - 2, w + 8, (narrow ? 11 : 12) + 5); g.globalAlpha = 1;
    g.fillStyle = soft; g.fillText(name, L + 2, y);
  }
  if (state === 'idle') { g.fillStyle = soft; g.font = `400 ${narrow ? 14 : 17}px Besley`; g.textAlign = 'center'; g.fillText('The pens are waiting.', cssW / 2, top + h / 2 - 10); g.textAlign = 'left'; }
}

// about 20 frames a second while the pens write, twice a second when nothing moves: this page
// shares the laptop with the SDK
function loop() {
  frame++;
  draw();
  const still = state === 'idle' || state === 'done';
  setTimeout(() => requestAnimationFrame(loop), REDUCED ? 1000 : still ? 500 : 50);
}

async function init() {
  config = await (await fetch('/api/config')).json();
  readPalette();
  if (config.simulated) {
    const el = document.createElement('p');
    el.className = 'rehearsal'; el.setAttribute('role', 'note');
    el.textContent = 'This is a rehearsal: no camera is on, and the pulse and breath are made up.';
    document.body.prepend(el);
  }
  const es = new EventSource('/api/events?role=watch');
  let run = '';
  es.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (ev.type !== 'program') { onEvent(ev); return; }
    if (run && run !== ev.run) location.reload(); // closed and started again: begin afresh
    run = ev.run;
  };
  // the program was closed or crashed: stop the paper and say so, and begin afresh when it is back
  let timer = 0, gone = false;
  es.onerror = () => { timer ||= setTimeout(() => { gone = true; if (state !== 'done') { state = 'done'; frozenAt = clock(); closeHolds(); } clearTimeout(sayTimer); say(SAY.off); $('watch-card').replaceChildren(); $('watch-rate').textContent = ''; }, 4000); };
  es.onopen = () => { clearTimeout(timer); timer = 0; if (gone) location.reload(); };
  loop();
}
document.fonts.ready.then(init);
