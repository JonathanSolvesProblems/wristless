import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beats, lineLength, eyesDownMs, faceSeen, hzNow, channels, presentationFeatures } from '../src/features.js';
import { eyeOpen } from '../src/face.js';
import { read } from '../src/reader.js';
import { CARDS, makeSchedule, showAgain } from '../src/protocol.js';
import { synth } from '../tools/synth.js';
import { buildSheet } from '../src/sheet.js';

test('beats recovers the heart rate of a clean pulse waveform', () => {
  const ap = [];
  for (let i = 0; i < 30 * 30; i++) { const t = i * (1000 / 30); ap.push({ t, v: Math.sin((2 * Math.PI * 72 * t) / 60000) }); }
  const b = beats(ap);
  const bpm = 60000 / (b.reduce((p, x) => p + x.ibi, 0) / b.length);
  assert.ok(Math.abs(bpm - 72) < 1.5, `got ${bpm}`);
});

test('line length is larger for a deeper breath', () => {
  const mk = (a) => Array.from({ length: 300 }, (_, i) => ({ t: i * 33, v: a * Math.sin(i / 20) }));
  assert.ok(lineLength(mk(1)) > lineLength(mk(0.5)));
});

test('the reader names the card that drew the reaction', () => {
  let hits = 0;
  const seeds = [1, 2, 3, 4, 5, 6];
  for (const seed of seeds) {
    const truth = CARDS[seed % CARDS.length].id;
    const r = read(synth({ truth, seed }));
    if (r.guess === truth) hits++;
  }
  assert.ok(hits >= 5, `hits ${hits} of ${seeds.length}`);
});

test('with no reaction the reader is not better than chance on average', () => {
  let hits = 0;
  const n = 18;
  for (let seed = 100; seed < 100 + n; seed++) {
    const truth = CARDS[seed % CARDS.length].id;
    const r = read(synth({ truth, seed, effect: 0, noise: 1 }));
    if (r.guess === truth) hits++;
  }
  assert.ok(hits <= 8, `hits ${hits} of ${n} with no signal`);
});

test('the sheet has one strip per pass and its tell names a moment of the named card', () => {
  const d = synth({ truth: 'QH', seed: 3 });
  const r = read(d);
  const sheet = buildSheet({ samples: d.samples, presentations: d.presentations, rows: r.rows, guess: r.guess });
  assert.equal(sheet.passes.length, 3);
  assert.equal(sheet.passes[0].marks.length, 7, 'the Joker opens the first strip');
  assert.ok(sheet.passes[0].marks[0].buffer);
  for (const p of sheet.passes) {
    assert.ok(p.breath.filter((x) => x != null).length > 100, 'breathing ink on every strip');
    assert.ok(p.heart.length > 50, 'heart rate on every strip');
  }
  assert.equal(r.guess, 'QH');
  assert.ok(sheet.tell, 'a tell for the named card');
  const mark = sheet.passes.find((p) => p.series === sheet.tell.series).marks.find((m) => m.i === sheet.tell.i);
  assert.equal(mark.card, 'QH');
  assert.match(sheet.tell.sentence, /^When the Queen of Hearts came up in the (first|second|third) pass, /);
});

test('a pass where the player talked is void and does not count', () => {
  const d = synth({ truth: '7D', seed: 9 });
  const o = d.presentations.find((p) => p.card === 'QH' && p.series === 2).shownAt;
  for (const s of d.samples) if (s.ch === 'talk' && s.t >= o && s.t <= o + 8000) s.on = true;
  const r = read(d);
  assert.ok(r.voids.some((v) => v.card === 'QH' && v.why.includes('talking')));
});

test('a card counts only if the face was there while it was up, and the live reader asks the same', () => {
  const t0 = 60000, head = (without) => Array.from({ length: 3000 }, (_, k) => ({ t: k * 32 })).filter((x) => !(x.t >= t0 + without[0] && x.t < t0 + without[1]));
  const seen = (without) => { const h = head(without); return faceSeen(h, t0, hzNow(h)); };
  assert.equal(seen([5000, 20000]), true, 'gone after the card was down: that card has its look');
  assert.equal(seen([0, 2200]), true, 'over 40% of it left');
  assert.equal(seen([0, 2560]), false, 'the longer gap of my first live run, on a card');
  assert.equal(faceSeen([], t0, 0), true, 'a camera that gave no mesh at all');
  const h = head([-50000, -1000]); // a long gap earlier must not make the live rule the softer one
  assert.ok(hzNow(h) > (h.length - 1) / ((h.at(-1).t - h[0].t) / 1000));
});

test('eye opening is read from the face mesh, iris position only when the iris points exist', () => {
  const pts = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const eye = (p1, p2, p3, p4, p5, p6, up, lo, iris, dx) => {
    pts[p1] = { x: dx, y: 0 }; pts[p4] = { x: dx + 10, y: 0 };
    pts[p2] = { x: dx + 3, y: -1.5 }; pts[p6] = { x: dx + 3, y: 1.5 };
    pts[p3] = { x: dx + 7, y: -1.5 }; pts[p5] = { x: dx + 7, y: 1.5 };
    pts[up] = { x: dx + 5, y: -1.5 }; pts[lo] = { x: dx + 5, y: 1.5 }; pts[iris] = { x: dx + 5, y: 0.75 };
  };
  eye(33, 160, 158, 133, 153, 144, 159, 145, 468, 0);
  eye(362, 385, 387, 263, 373, 380, 386, 374, 473, 40);
  assert.deepEqual(eyeOpen(pts), { ear: 0.3, iy: 0.75 });
  assert.deepEqual(eyeOpen(pts.slice(0, 468)), { ear: 0.3 });
  assert.equal(eyeOpen(pts.slice(0, 300)), null);
});

test('a glance down with the eyes only, head still, voids the pass (planted control C5)', () => {
  const d = synth({ truth: '7D', seed: 9 });
  const o = d.presentations.find((p) => p.card === 'QH' && p.series === 2).shownAt;
  for (const s of d.samples) if (s.ch === 'head' && s.t >= o + 500 && s.t <= o + 3000) s.ear = 0.16;
  const r = read(d);
  assert.ok(r.voids.some((v) => v.card === 'QH' && v.why.includes('looked away')));
});

test('ordinary blinks never void a pass', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const r = read(synth({ truth: '4C', seed }));
    assert.equal(r.voids.filter((v) => v.why.includes('looked away')).length, 0, `seed ${seed}`);
  }
});

test('eyes-down time counts only runs longer than a blink', () => {
  const head = Array.from({ length: 120 }, (_, i) => ({ t: i * 33, ear: (i >= 10 && i < 15) || (i >= 60 && i < 90) ? 0.1 : 0.3 }));
  const ms = eyesDownMs(head, 0.21);
  assert.ok(ms > 900 && ms < 1000, `got ${ms}`);
});

test('a beat or two timed badly off the picture does not read as the heart slowing', () => {
  // a steady 70 beats a minute, no card noticed; then the two beats just before a card come 120 ms early
  const t0 = 1_000_000, steady = Array.from({ length: 60 }, (_, k) => ({ t: t0 - 30_000 + k * 857, ibi: 857 }));
  const slowing = (bs) => presentationFeatures(channels([]), t0, { beats: bs, rates: {} }).values.heartSlowing;
  assert.ok(Math.abs(slowing(steady)) < 0.01);
  const k = steady.findLastIndex((b) => b.t < t0);
  const early = steady.map((b, i) => (i === k || i === k - 1 ? { t: b.t - 120, ibi: i === k ? 857 : 737 } : i === k + 1 ? { ...b, ibi: 977 } : b));
  assert.ok(Math.abs(slowing(early)) < 1.5, `read as ${slowing(early).toFixed(1)} beats a minute`);
  // and a real slowing is still seen, with a heart that is also calming down over the minute
  const calming = steady.map((b) => { const hr = 72 - ((b.t - t0) / 30_000) * 3 - (b.t > t0 + 1000 && b.t < t0 + 13_000 ? 4 : 0); return { t: b.t, ibi: 60000 / hr }; });
  assert.ok(Math.abs(slowing(calming) - 4) < 0.5, `read as ${slowing(calming).toFixed(1)}`);
});

test('the sentence under the reveal says no more than the numbers do', () => {
  const said = { any: 0, most: 0, heart: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    // no reaction, or a faint one: this is where a card can lead a pass without topping any signal
    const s = synth({ truth: CARDS[seed % 6].id, seed, effect: seed % 2 ? 0 : 0.1, noise: 1, irregular: true });
    const r = read(s);
    if (!r.guess) continue;
    const { tell } = buildSheet({ ...s, rows: r.rows, guess: r.guess });
    const mine = r.rows.find((x) => x.i === tell.i), v = mine.values[tell.signal];
    const peers = r.rows.filter((x) => x.series === mine.series && x.valid && x.card !== r.guess).map((x) => x.values[tell.signal]).filter((x) => x != null);
    const beaten = peers.filter((x) => v > x).length;
    if (/than for any other card/.test(tell.sentence)) { said.any++; assert.equal(beaten, peers.length, `seed ${seed}: ${tell.sentence}`); }
    if (/than for most of the other/.test(tell.sentence)) { said.most++; assert.ok(beaten * 2 > peers.length, `seed ${seed}: ${tell.sentence}`); }
    assert.doesNotMatch(tell.sentence, /than for the other cards/, 'which would claim all of them');
    // the heart is measured against both sides of the card, so a count of beats is never said as a fall from before it
    if (/beats? a minute/.test(tell.sentence)) { said.heart++; assert.match(tell.sentence, /your heart ran .+ a minute slower .+ than just before and after them/); }
  }
  assert.ok(said.any > 0 && said.most > 0 && said.heart > 0, JSON.stringify(said));
});

test('a signal Presage is not sure of counts in no pass where that is most of the time', () => {
  const s = synth({ truth: 'QH', seed: 3, irregular: true }), cards = CARDS.map((c) => c.id);
  const windows = (series) => s.presentations.filter((p) => p.series === series).map((p) => [p.shownAt + 1000, p.shownAt + 13000]);
  const unsure = (spans, chs = ['chest', 'belly']) => read({ ...s, cards, samples: s.samples.map((x) => (chs.includes(x.ch) && spans.some(([a, b]) => x.t >= a && x.t <= b) ? { ...x, stable: false } : x)) });
  const breath = (r, series) => r.rows.filter((x) => x.series === series).map((x) => x.values.chestSuppression);

  const pass2 = unsure(windows(2));
  assert.ok(breath(pass2, 2).every((v) => v === null), 'left out of the pass it was unsure in');
  assert.ok(breath(pass2, 1).every(Number.isFinite) && breath(pass2, 3).every(Number.isFinite), 'and of no other');
  assert.ok(pass2.rows.filter((x) => x.series === 2).every((x) => x.valid && x.values.skinRise != null), 'the card still counts, on the other signals');
  assert.deepEqual(buildSheet({ ...s, rows: pass2.rows, guess: pass2.guess }).passes.map((p) => p.unsure ?? null), [null, ['chest', 'belly'], null], 'and the sheet knows');

  // a held breath can cost the mark for a card or two: that alone takes nothing out
  assert.deepEqual(unsure(windows(2).slice(0, 2)).rows.map((x) => x.values), read({ ...s, cards }).rows.map((x) => x.values));

  const never = unsure([[-Infinity, Infinity]]);
  assert.equal(never.perFeature.chestSuppression.QH, null);
  assert.equal(never.bySignal.chestSuppression, null, 'it names no card by a signal it left out');
  assert.ok(never.guess, 'the reading goes on without it');
});

test('a lost card shown again never opens the next pass right after itself', () => {
  let beside = 0, lost = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const queue = makeSchedule({ seed }), before = queue.map((q) => q.card);
    const k = 1 + (seed % 12); // a card of pass 1 or 2
    const p = queue[k];
    showAgain(queue, k + 1, p); lost++;
    const at = queue.findIndex((q) => q.retry);
    assert.equal(queue[at].card, p.card); assert.equal(queue[at].series, p.series);
    assert.equal(queue[at - 1].series, p.series); assert.equal(queue[at + 1].series, p.series + 1, 'at the end of its own pass');
    if (queue[at + 1].card === p.card) beside++;
    for (const s of [1, 2, 3]) assert.equal(new Set(queue.filter((q) => q.series === s).map((q) => q.card)).size, 6, 'every pass still has its six cards');
    assert.equal(queue.length, before.length + 1);
  }
  assert.equal(beside, 0, `${beside} of ${lost}`);
});
