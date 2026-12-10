// Wristless page: shows the cards and the result; the server does the reading.
const $ = (id) => document.getElementById(id);
const SUIT = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣', joker: '★' };
let config = null;
let readingId = null;
let total = 0;

function cardEl(card, cls = '') {
  const el = document.createElement('div');
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  el.className = `card ${red ? 'red' : ''} ${card.suit === 'joker' ? 'joker' : ''} ${cls}`;
  el.dataset.id = card.id;
  const s = SUIT[card.suit];
  const r = card.rank || 'JOKER';
  el.innerHTML = card.suit === 'joker'
    ? `<span class="pip">${s}</span>`
    : `<span class="corner tl">${r}<br>${s}</span><span class="pip">${s}</span><span class="corner br">${r}<br>${s}</span>`;
  return el;
}
const byId = (id) => (id === config.buffer.id ? config.buffer : config.cards.find((c) => c.id === id));

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  $('abort').classList.toggle('hidden', !(id === 'settle' || id === 'reading'));
}

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j;
}

function drawTrace(canvas, pts, color) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!pts || pts.length < 2) return;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const vs = pts.map((p) => p[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
  pts.forEach(([t, v], i) => {
    const x = ((t - t0) / Math.max(1, t1 - t0)) * canvas.width;
    const y = canvas.height - 8 - ((v - lo) / Math.max(1e-9, hi - lo)) * (canvas.height - 16);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

function onEvent(ev) {
  switch (ev.type) {
    case 'settle': show('settle'); break;
    case 'validation': $('hint').textContent = ev.code === 0 ? '' : (ev.hint || ''); $('c-face').classList.toggle('ok', ev.code === 0); break;
    case 'live':
      $('c-heart').classList.toggle('ok', (ev.ap?.length ?? 0) > 10);
      $('c-breath').classList.toggle('ok', (ev.chest?.length ?? 0) > 10);
      $('c-skin').classList.toggle('ok', !!ev.eda);
      drawTrace($('wave'), ev.ap, '#e0646b');
      drawTrace($('chest'), ev.chest, '#d8b45a');
      break;
    case 'reading':
      total = ev.of;
      $('progress').innerHTML = '<span></span>'.repeat(total);
      $('slot').replaceChildren();
      show('reading');
      break;
    case 'card': {
      const c = cardEl(byId(ev.card), 'big');
      $('slot').replaceChildren(c);
      $('progress').children[ev.i]?.classList.add('done');
      // report when the card actually reached the screen (two frames after insertion)
      requestAnimationFrame(() => requestAnimationFrame(() => post('/api/shown', { i: ev.i, t: performance.timeOrigin + performance.now() }).catch(() => {})));
      break;
    }
    case 'blank': $('slot').replaceChildren(); break;
    case 'answer': {
      readingId = ev.id;
      const c = byId(ev.guess);
      $('answer-card').replaceChildren(c ? cardEl(c, 'big') : document.createTextNode('I could not read you this time.'));
      $('answer-name').textContent = c ? c.name : '';
      $('verdict').textContent = '';
      $('truth-ask').classList.remove('hidden');
      $('truth-cards').replaceChildren(...config.cards.map((x) => {
        const el = cardEl(x);
        el.onclick = () => tell(x.id);
        return el;
      }));
      $('debug-text').textContent = JSON.stringify({ ranking: ev.ranking, margin: ev.margin, bySignal: ev.bySignal, lykkenGuess: ev.lykkenGuess, voids: ev.voids, signal: ev.signal }, null, 1);
      show('answer');
      break;
    }
    case 'aborted': $('intro-msg').textContent = `Stopped: ${ev.reason}`; show('intro'); break;
    case 'sdkError': $('hint').textContent = `SDK error ${ev.code}: ${ev.message}`; break;
    default: break;
  }
}

async function tell(card) {
  try {
    const r = await post('/api/truth', { id: readingId, card });
    $('truth-ask').classList.add('hidden');
    $('verdict').textContent = r.hit ? 'That is your card.' : `Missed. Your card was ${byId(card).name}, my number ${r.rankOfTruth} of 6.`;
  } catch (e) { $('verdict').textContent = e.message; }
}

async function init() {
  config = await (await fetch('/api/config')).json();
  $('intro-cards').replaceChildren(...config.cards.map((c) => cardEl(c)));
  $('camera').replaceChildren(...config.cameras.map((n, i) => Object.assign(document.createElement('option'), { value: i, textContent: n })));
  if (!config.hasKey) $('intro-msg').textContent = 'No Presage API key found: add PRESAGE_API_KEY to the .env file and restart.';
  $('consent').onchange = () => { $('start').disabled = !$('consent').checked || !config.hasKey; };
  $('start').onclick = async () => {
    $('start').disabled = true;
    try { await post('/api/start', { cameraIndex: Number($('camera').value), player: $('player').value }); }
    catch (e) { $('intro-msg').textContent = e.message; $('start').disabled = false; }
  };
  $('abort').onclick = () => post('/api/abort').catch(() => {});
  $('again').onclick = () => { $('consent').checked = false; $('start').disabled = true; $('player').value = ''; show('intro'); };
  const es = new EventSource('/api/events');
  es.onmessage = (m) => onEvent(JSON.parse(m.data));
}
init();
