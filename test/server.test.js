// The server itself: on a laptop where the SDK cannot load, and on a stand-in for the SDK that
// fails in the ways the real one can (test/fake-sdk.mjs). No camera, no key.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const preload = (onSdk) => js(`import { register } from 'node:module'; register(${JSON.stringify(js(`export function resolve(name, context, next) { if (name.startsWith('@smartspectra/')) ${onSdk} return next(name, context); }`))});`);
// makes the SDK impossible to load, as Smart App Control does
const NO_SDK = preload("throw new Error('could not load packaged runtime (blocked for this test)');");
const FAKE_SDK = preload(`return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'test/fake-sdk.mjs')).href)}, shortCircuit: true };`);

fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const dir = path.relative(ROOT, fs.mkdtempSync(path.join(ROOT, 'tmp/server-test-')));
const running = [];
// the numbers below only tell the tests' servers apart; each one gets a port that is free right now
const real = new Map();
{
  const held = [];
  for (let n = 4785; n < 4800; n++) {
    const h = net.createServer();
    await new Promise((res, rej) => { h.on('error', rej); h.listen(0, '127.0.0.1', res); });
    real.set(n, h.address().port); held.push(h);
  }
  await Promise.all(held.map((h) => new Promise((res) => h.close(res))));
}
after(() => { for (const p of running) p.kill(); fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true }); });

function serve(port, { env = {}, args = ['--simulate'], sdk = NO_SDK } = {}) {
  const p = spawn(process.execPath, ['--import', sdk, 'server.js', ...args], { cwd: ROOT, env: { ...process.env, SIMULATE: '', PRESAGE_API_KEY: '', NO_OPEN: '1', PORT: String(real.get(port)), READINGS_DIR: `${dir}/${port}`, ...env } });
  running.push(p);
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((res) => p.on('exit', (code) => res({ code, out })));
  return { p, ended, out: () => out };
}
// the live path, with the stand-in doing what `plan` says
const live = (port, plan) => serve(port, { args: [], sdk: FAKE_SDK, env: { PRESAGE_API_KEY: 'test', FAKE_SDK: JSON.stringify(plan) } });

function ask(port, address, body) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port: real.get(port), path: address, method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {} }, (m) => {
      let d = ''; m.on('data', (c) => { d += c; }); m.on('end', () => res({ status: m.statusCode, body: d }));
    });
    r.on('error', rej); r.end(body ? JSON.stringify(body) : undefined);
  });
}
const json = async (...a) => JSON.parse((await ask(...a)).body);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function up(port) {
  for (let i = 0; i < 200; i++) { try { return await json(port, '/api/config'); } catch { await wait(150); } }
  throw new Error('the server did not start');
}
// the player's page: every event it is sent, and a promise for the next one that fits
function page(port) {
  const events = [], waiting = [];
  const r = http.get({ host: '127.0.0.1', port: real.get(port), path: '/api/events' }, (m) => {
    let buf = '';
    m.on('data', (d) => {
      buf += d;
      for (let k; (k = buf.indexOf('\n\n')) >= 0; buf = buf.slice(k + 2)) {
        if (!buf.startsWith('data: ')) continue;
        const ev = JSON.parse(buf.slice(6, k)); events.push(ev);
        for (const w of [...waiting]) if (w.fits(ev)) { waiting.splice(waiting.indexOf(w), 1); w.res(ev); }
      }
    });
  });
  r.on('error', () => {});
  after(() => r.destroy());
  return { events, next: (fits, ms = 20000) => Promise.race([events.find(fits) ?? new Promise((res) => { waiting.push({ fits, res }); }), wait(ms).then(() => { throw new Error(`nothing came; got ${JSON.stringify(events.filter((e) => e.type !== 'live')).slice(0, 600)}`); })]) };
}

test('the rehearsal runs where the SDK cannot load, and no address can stop it', async () => {
  const s = serve(4791, { env: { UI_DIR: 'ui/' } });
  assert.equal((await up(4791)).simulated, true);
  for (const [address, status] of [['/', 200], ['/app.js', 200], ['/fonts', 404], ['/plates', 404], ['/fonts/', 404], ['//', 400], ['/nothing.png', 404], ['/%5c..%5cpackage.json', 404], ['/../package.json', 404]]) {
    assert.equal((await ask(4791, address)).status, status, address);
  }
  const outside = await ask(4791, '/api/truth', { id: '../../package', card: 'QH' });
  assert.equal(outside.status, 400);
  assert.match(outside.body, /Bad reading id/, 'a card can only be told to a reading');
  assert.equal((await ask(4791, '/')).status, 200, s.out());
});

test('a card that is not one of the six is kept as its own kind of reading, once, and never as a hit or a miss', async () => {
  const folder = path.join(ROOT, dir, 'outside'), file = path.join(folder, 'sim-outside.json');
  fs.mkdirSync(folder, { recursive: true });
  const saved = { id: 'sim-outside', simulated: { seed: 1, drops: [] }, cards: [], startedAt: 1, samples: [], presentations: [], sheet: { passes: [] } };
  fs.writeFileSync(file, JSON.stringify(saved));
  serve(4799, { env: { READINGS_DIR: path.relative(ROOT, folder) } });
  await up(4799);
  const tell = (card) => ask(4799, '/api/truth', { id: 'sim-outside', card });
  assert.match((await tell('other')).body, /no answer yet/, 'not before my own answer is saved');
  fs.writeFileSync(file, JSON.stringify({ ...saved, answer: { guess: 'QH', ranking: [{ card: 'QH', score: 0.4 }], savedAt: 2, voids: [], bySignal: {} } }));
  assert.match((await tell('JH')).body, /Unknown card/);
  assert.deepEqual(JSON.parse((await tell('other')).body), { outside: true });
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(after.outside.at > 0);
  assert.equal(after.truth, undefined);
  for (const card of ['QH', 'other']) assert.match((await tell(card)).body, /already recorded/, 'it cannot become a hit afterwards');
  const view = await json(4799, '/api/readings/sim-outside');
  assert.equal(view.outside, true); assert.equal(view.truth, null);
});

test('no reading starts without the ticked box, whoever asks', async () => {
  serve(4788);
  await up(4788);
  for (const b of [{}, { consent: false }, { consent: 'yes' }]) {
    const r = await ask(4788, '/api/start', b);
    assert.equal(r.status, 400);
    assert.match(r.body, /Tick the box first/);
  }
  assert.equal((await json(4788, '/api/config')).busy, false);
});

test('without the SDK a real start says what is wrong and names the rehearsal', async () => {
  const { code, out } = await serve(4793, { args: [] }).ended;
  assert.equal(code, 1);
  assert.match(out, /Smart App Control/);
  assert.match(out, /npm run rehearse/);
});

test('an SDK error that ends the session stops the reading and says why', async () => {
  serve(4792, { env: { SIM_FAIL: '4@1' } });
  await up(4792);
  const p = page(4792);
  assert.equal((await ask(4792, '/api/start', { consent: true })).status, 200);
  assert.match((await p.next((e) => e.type === 'aborted')).reason, /no credits left/);
  assert.equal((await json(4792, '/api/config')).busy, false, 'free for the next reading');
});

test('an SDK that dies without a code I know still ends the reading, not three minutes later', async () => {
  live(4794, { script: [[300, 'error', 8, 'pipeline failed', false], [320, 'processingStatus', 5]] });
  live(4795, { script: [[300, 'processingStatus', 5], [330, 'error', 3, 'model did not load', false]] });
  await Promise.all([4794, 4795].map(async (port) => {
    await up(port);
    const p = page(port);
    await ask(port, '/api/start', { consent: true });
    assert.match((await p.next((e) => e.type === 'aborted')).reason, port === 4794 ? /pipeline failed/ : /model did not load/);
  }));
});

test('an error that arrives while a reading is being stopped changes nothing', async () => {
  const s = live(4796, { stopMs: 1500, whileStopping: [['error', 7, 'camera gone', false], ['processingStatus', 5]] });
  await up(4796);
  const p = page(4796);
  const first = await json(4796, '/api/start', { consent: true });
  await wait(200);
  await ask(4796, '/api/abort', {});
  assert.equal((await p.next((e) => e.type === 'aborted')).reason, 'stopped by player');
  assert.equal((await ask(4796, '/api/erase', { id: first.id })).status, 200);
  const second = await json(4796, '/api/start', { consent: true });
  await wait(1800); // long enough for a late second stop to have done its harm
  assert.equal(p.events.filter((e) => e.type === 'aborted').length, 1, 'said once');
  assert.equal((await json(4796, '/api/config')).busy, true, 'the new reading is still the one running');
  assert.ok(!('samples' in JSON.parse(fs.readFileSync(path.join(ROOT, dir, '4796', `${first.id}.json`), 'utf8'))), 'what was erased stays erased');
  await ask(4796, '/api/abort', {});
  for (let i = 0; i < 40 && (await json(4796, '/api/config')).busy; i++) await wait(100);
  assert.match(s.out().trim(), /fake cameras on: 0$/, 'and its camera goes off');
  assert.ok(second.id);
});

test('silence from the SDK is not "I can see you"', async () => {
  live(4797, { script: [[200, 'validationStatus', 1, null, 'No face found.']] });
  await up(4797);
  const p = page(4797);
  await ask(4797, '/api/start', { consent: true });
  assert.equal((await p.next((e) => e.type === 'validation')).code, 1);
  await wait(2500);
  assert.deepEqual(p.events.filter((e) => e.type === 'validation').map((e) => e.code), [1], 'the last thing it said still stands');
});

test('a camera that never opened is not called one that stopped', async () => {
  live(4789, { fails: { code: 7, message: 'device is busy', retryable: true } });
  live(4790, { fails: { code: 5, message: 'timeout', retryable: true } });
  await Promise.all([up(4789), up(4790)]);
  assert.match((await ask(4789, '/api/start', { consent: true })).body, /couldn't open the camera: device is busy/);
  assert.match((await ask(4790, '/api/start', { consent: true })).body, /couldn't reach Presage/);
  assert.equal((await json(4789, '/api/config')).busy, false);
});

test('a reading that stopped with no page open tells the next page, once', async () => {
  serve(4798); await up(4798);
  const { id } = await json(4798, '/api/start', { consent: true });
  await ask(4798, '/api/abort', {});
  const back = page(4798), said = await back.next((e) => e.type === 'aborted');
  assert.deepEqual([said.id, said.reason, said.late], [id, 'stopped by player', true]);
  const again = page(4798); await again.next((e) => e.type === 'program'); await wait(300);
  assert.ok(!again.events.some((e) => e.type === 'aborted'), 'the page after that begins with the start screen');
});

test('a page whose connection drops tries again well before it says I was switched off', async () => {
  serve(4787); await up(4787);
  const first = await new Promise((res, rej) => { const r = http.get({ host: '127.0.0.1', port: real.get(4787), path: '/api/events' }, (m) => m.once('data', (d) => { res(String(d)); r.destroy(); })); r.on('error', rej); });
  const retry = Number(first.match(/^retry: (\d+)$/m)?.[1]);
  const gone = Number(fs.readFileSync(path.join(ROOT, 'ui/app.js'), 'utf8').match(/const GONE_MS = (\d+)/)[1]);
  assert.ok(retry > 0 && retry * 2 <= gone, `Firefox waits 5 s by itself, the page gives up after ${gone} ms, and I asked for ${retry}`);
});

test('a page can tell that I was closed and started again, however fast', async () => {
  const said = async () => { const p = page(4785); return (await p.next((e) => e.type === 'program')).run; };
  const first = serve(4785); await up(4785);
  const a = await said(), b = await said();
  first.p.kill(); await first.ended;
  serve(4785); await up(4785);
  assert.equal(a, b, 'the same run says the same'); assert.notEqual(await said(), a);
});

test('a film that cannot go keeps its reading on the list, and says so', async () => {
  const port = 4787, folder = path.join(ROOT, dir, String(port)), id = '2026-01-01T12-00-00-000Z'; fs.mkdirSync(folder, { recursive: true });
  const f = path.join(folder, `${id}.json`), whole = JSON.stringify({ id, startedAt: 1, samples: [[1, 2]], answer: { guess: 'QH', ranking: [{ card: 'QH' }], savedAt: 2 }, truth: { card: 'QH', at: 3 }, share: null });
  fs.writeFileSync(f, whole);
  const film = path.join(ROOT, 'broll', `${id}.mp4`); // a folder in the film's place can't be erased as a file, like a film open in a player
  fs.mkdirSync(film, { recursive: true });
  try {
    serve(port); await up(port);
    assert.match((await json(port, '/api/erase', { id })).error, /Nothing is erased yet/);
    assert.equal(fs.readFileSync(f, 'utf8'), whole, 'the reading is as it was');
    fs.rmSync(film, { recursive: true });
    assert.equal((await json(port, '/api/erase', { id })).erased, true, 'and the second try takes it');
    assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).samples, undefined);
    assert.deepEqual(fs.readdirSync(folder).filter((n) => n.endsWith('.part')), []);
  } finally { fs.rmSync(film, { recursive: true, force: true }); }
});

test('erasing takes the library copy on this laptop too, and says whether one can be online', async () => {
  const port = 4786, folder = path.join(ROOT, dir, String(port)), library = path.join(ROOT, dir, 'library'); fs.mkdirSync(folder, { recursive: true });
  fs.mkdirSync(path.join(library, 'data'), { recursive: true });
  for (const f of ['f0e1d2c3b4.json', 'data/f0e1d2c3b4.json.gz', 'a0a0a0a0a0.json']) fs.writeFileSync(path.join(library, f), '{}');
  fs.writeFileSync(path.join(library, 'index.json'), JSON.stringify({ readings: [{ id: 'f0e1d2c3b4', n: 1, player: 'Maya' }, { id: 'a0a0a0a0a0', n: 2 }] }));
  const put = (id, more) => fs.writeFileSync(path.join(folder, `${id}.json`), JSON.stringify({ id, startedAt: 1, answer: { guess: 'QH', ranking: [{ card: 'QH' }], savedAt: 2 }, truth: { card: 'QH', at: 3 }, share: null, ...more }));
  put('2026-01-01T10-00-00-000Z', {}); put('2026-01-01T11-00-00-000Z', { libraryId: 'f0e1d2c3b4' });
  serve(port, { env: { LIBRARY_DIR: library } }); await up(port);
  assert.equal((await json(port, '/api/erase', { id: '2026-01-01T10-00-00-000Z' })).copied, false, 'never shared');
  assert.equal((await json(port, '/api/erase', { id: '2026-01-01T11-00-00-000Z' })).copied, true, 'shared once, then taken back: it may still be online');
  assert.deepEqual(fs.readdirSync(library).sort(), ['a0a0a0a0a0.json', 'data', 'index.json']);
  assert.deepEqual(fs.readdirSync(path.join(library, 'data')), []);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(library, 'index.json'), 'utf8')).readings, [{ id: 'a0a0a0a0a0', n: 1 }]);
});
