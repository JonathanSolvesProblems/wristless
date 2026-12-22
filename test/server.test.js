// The server itself, on a laptop where the SDK cannot load.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// preloaded: makes the SDK impossible to load, as Smart App Control does
const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const hook = js("export function resolve(name, context, next) { if (name.startsWith('@smartspectra/')) throw new Error('could not load packaged runtime (blocked for this test)'); return next(name, context); }");
const NO_SDK = js(`import { register } from 'node:module'; register(${JSON.stringify(hook)});`);
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const dir = path.relative(ROOT, fs.mkdtempSync(path.join(ROOT, 'tmp/server-test-')));
const running = [];
after(() => { for (const p of running) p.kill(); fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true }); });

function serve(port, env = {}, args = ['--simulate']) {
  const p = spawn(process.execPath, ['--import', NO_SDK, 'server.js', ...args], { cwd: ROOT, env: { ...process.env, SIMULATE: '', PRESAGE_API_KEY: '', NO_OPEN: '1', PORT: String(port), READINGS_DIR: dir, ...env } });
  running.push(p);
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((res) => p.on('exit', (code) => res({ code, out })));
  return { p, ended, out: () => out };
}
function ask(port, address, body) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port, path: address, method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {} }, (m) => {
      let d = ''; m.on('data', (c) => { d += c; }); m.on('end', () => res({ status: m.statusCode, body: d }));
    });
    r.on('error', rej); r.end(body ? JSON.stringify(body) : undefined);
  });
}
async function up(port) {
  for (let i = 0; i < 100; i++) { try { return await ask(port, '/api/config'); } catch { await new Promise((r) => setTimeout(r, 150)); } }
  throw new Error('the server did not start');
}

test('the rehearsal runs where the SDK cannot load, and no address can stop it', async () => {
  const s = serve(4791);
  const cfg = JSON.parse((await up(4791)).body);
  assert.equal(cfg.simulated, true);
  for (const [address, status] of [['/', 200], ['/fonts', 404], ['/plates', 404], ['/fonts/', 404], ['//', 400], ['/nothing.png', 404], ['/%5c..%5cpackage.json', 404], ['/../package.json', 404]]) {
    assert.equal((await ask(4791, address)).status, status, address);
  }
  const outside = await ask(4791, '/api/truth', { id: '../../package', card: 'QH' });
  assert.equal(outside.status, 400);
  assert.match(outside.body, /Bad reading id/, 'a card can only be told to a reading');
  assert.equal((await ask(4791, '/')).status, 200, s.out());
});

test('an SDK error that ends the session stops the reading and says why', async () => {
  serve(4792, { SIM_FAIL: '4@1' });
  await up(4792);
  const said = new Promise((res, rej) => {
    const r = http.get({ host: '127.0.0.1', port: 4792, path: '/api/events' }, (m) => {
      let buf = ''; m.on('data', (d) => { buf += d; const hit = /"type":"aborted","reason":"([^"]+)"/.exec(buf); if (hit) { r.destroy(); res(hit[1]); } });
    });
    r.on('error', rej);
  });
  said.catch(() => {});
  assert.equal((await ask(4792, '/api/start', {})).status, 200);
  assert.match(await said, /no credits left/);
  assert.equal(JSON.parse((await ask(4792, '/api/config')).body).busy, false, 'free for the next reading');
});

test('without the SDK a real start says what is wrong and names the rehearsal', async () => {
  const { code, out } = await serve(4793, {}, []).ended;
  assert.equal(code, 1);
  assert.match(out, /Smart App Control/);
  assert.match(out, /npm run rehearse/);
});
