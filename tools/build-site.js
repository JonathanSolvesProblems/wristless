// Builds the public library page into site/: the same page as the app (ui/), switched to
// library mode, with the shared readings from library/ and, apart from them, the made-up
// practice sheets (tools/practice.js). No camera, no key, no server.
//
//   node tools/build-site.js            -> site/   (GitHub Pages serves it, .github/workflows/pages.yml)
//   py -m http.server -d site 4790     to look at it locally
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { practiceSheets } from './practice.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'ui');
const LIB = path.resolve(ROOT, process.env.LIBRARY_DIR ?? 'library');
const OUT = path.resolve(ROOT, process.env.SITE_DIR ?? 'site');
// what a link to the page shows when someone shares it
const PAGE_URL = 'https://jonathansolvesproblems.github.io/wristless/';
const ABOUT = 'Someone hides a card, and a webcam writes their breath and heartbeat on a drum. Watch the sheet and name the card before Wristless does.';

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(UI, OUT, { recursive: true });
// the watchers' chart needs a live reading on this laptop, so it has no place on the public page
for (const f of ['watch.html', 'watch.js']) fs.rmSync(path.join(OUT, f), { force: true });

const indexFile = path.join(OUT, 'index.html');
let html = fs.readFileSync(indexFile, 'utf8');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`build-site: cannot find ${from.slice(0, 60)} in ui/index.html`);
  html = html.replace(from, to);
};
swap('<html lang="en">', '<html lang="en" data-mode="library">');
swap(/<meta name="description" content="[^"]*">/.exec(html)?.[0] ?? '<meta name="description"',
  `<meta name="description" content="${ABOUT}">
<meta property="og:type" content="website">
<meta property="og:url" content="${PAGE_URL}">
<meta property="og:title" content="Wristless: name the card before it does">
<meta property="og:description" content="${ABOUT}">
<meta property="og:image" content="${PAGE_URL}preview.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Wristless. Think of a card. I'll find it without touching you. Six playing cards, and an engraving of an 1878 pulse writer laced to a wrist.">
<meta name="twitter:card" content="summary_large_image">`);
fs.writeFileSync(indexFile, html);

// the readings the page shows; the packed samples stay in the repository for re-scoring
const out = path.join(OUT, 'library');
fs.mkdirSync(out, { recursive: true });
const files = fs.existsSync(LIB) ? fs.readdirSync(LIB).filter((f) => f.endsWith('.json')) : [];
for (const f of files) fs.copyFileSync(path.join(LIB, f), path.join(out, f));
if (!files.includes('index.json')) {
  // no readings shared yet: an empty shelf, said plainly
  const { CARDS, BUFFER, TIMING } = await import('../src/protocol.js');
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ cards: CARDS, buffer: BUFFER, timing: TIMING, readings: [] }));
}
// the practice sheets are listed apart, so nothing can take one for a reading
const practice = practiceSheets();
for (const p of practice) fs.writeFileSync(path.join(out, `${p.id}.json`), JSON.stringify(p));
const index = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ ...index, practice: practice.map(({ id, level }, k) => ({ id, n: k + 1, level })) }, null, 1));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
const n = index.readings.length;
console.log(`Built ${path.relative(ROOT, OUT)}/ with ${n} reading${n === 1 ? '' : 's'} on the shelf and ${practice.length} practice sheets beside it.`);
