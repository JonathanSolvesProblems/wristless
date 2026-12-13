"""Render every Wristless screen for design review and the gallery.

Starts nothing itself: run a design server first (it pushes events down the real SSE path),
then point this at it:

    node tools/design-reading.js
    DESIGN=1 NO_OPEN=1 PORT=4748 READINGS_DIR=tmp/design-readings node server.js
    py tools/shots.py http://127.0.0.1:4748/ .design/shots/round-1

Screens: intro, settle, reading, hold, answer (the reveal), truth (after the player shows
their paper), talk (the cue when the SDK sees talking), erased (after Erase this reading), at 1280x720 and 390x844, dark and light. Writes one PNG per screen plus
contact.png.
"""
import base64, json, shutil, sys, time, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip('/') + '/'
OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
READINGS = Path('tmp/design-readings')
EV = json.loads((READINGS / 'events.json').read_text(encoding='utf-8'))
PRISTINE = (READINGS / 'design-reading.json').read_bytes()

# A preview frame for the framing guide: a painted face (Anker, 1880, public domain), never a real player.
def frame_event():
    im = Image.open('.design/refs/playing-cards-1880-3.jpg').convert('RGB')
    W, H = im.size
    # the younger woman on the right, head centred where the framing guide expects it
    x0, y0, cw = int(W * 0.5445), int(H * 0.153), int(W * 0.3125)
    crop = im.crop((x0, y0, x0 + cw, y0 + int(cw * 9 / 16)))
    # a second sitter leans in at the right edge of the painting: carry the last clear column
    # across, softened, so the guide frames one person, as the camera will
    edge = int(crop.width * 0.63)
    col = crop.crop((edge - 6, 0, edge, crop.height)).resize((crop.width - edge, crop.height)).filter(ImageFilter.GaussianBlur(5))
    crop.paste(col, (edge, 0))
    crop = crop.resize((192, 108)).transpose(Image.FLIP_LEFT_RIGHT)  # the page mirrors it back
    return {'type': 'frame', 'w': 192, 'h': 108, 'rgb': base64.b64encode(crop.tobytes()).decode()}

FRAME = frame_event()

def emit(e):
    req = urllib.request.Request(BASE + 'api/design/emit', data=json.dumps(e).encode(), headers={'Content-Type': 'application/json'})
    urllib.request.urlopen(req, timeout=10).read()

def reset_reading():
    (READINGS / 'design-reading.json').write_bytes(PRISTINE)

STATES = {
    'intro': [],
    'settle': EV['settle'] + [FRAME],
    'reading': EV['reading'],
    'hold': EV['hold'] + [FRAME],
    'answer': EV['answer'],
    'confirm': EV['answer'],
    'truth': EV['answer'],
    'talk': EV['reading'] + [{'type': 'cue', 'cue': 'talk'}],
    'erased': EV['answer'],
}

shots = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for theme in ('dark', 'light'):
        for (w, h, tag) in ((1280, 720, 'desk'), (390, 844, 'phone')):
            for name, events in STATES.items():
                if ONLY and name not in ONLY: continue
                ctx = browser.new_context(viewport={'width': w, 'height': h}, color_scheme=theme, reduced_motion='reduce' if name in ('confirm', 'truth', 'erased') else 'no-preference')
                page = ctx.new_page()
                page.goto(BASE + '?design=1')
                page.wait_for_timeout(700)  # EventSource connects
                for e in events:
                    emit(e); time.sleep(0.05)
                if name == 'settle':
                    for e in EV.get('settleTail', []):  # live samples keep arriving, as from the server
                        emit(e); time.sleep(0.25)
                else:
                    page.wait_for_timeout(3200 if name in ('answer', 'confirm', 'truth', 'erased') else 900)
                if name in ('confirm', 'truth', 'erased'):
                    reset_reading()
                    page.click('#truth-cards [data-id="QH"]')  # a tap only picks the card
                    page.wait_for_timeout(300)
                if name in ('truth', 'erased'):
                    page.click('#truth-yes')
                    page.wait_for_timeout(1200)
                if name == 'erased':
                    page.click('#erase')
                    page.wait_for_timeout(200)
                    page.click('#erase-yes')
                    page.wait_for_timeout(600)
                f = OUT / f'{name}-{tag}-{theme}.png'
                page.screenshot(path=str(f), full_page=name in ('intro', 'answer', 'confirm', 'truth', 'erased'))
                shots.append((f'{name} {tag} {theme}', f))
                ctx.close()
    browser.close()
reset_reading()

# contact sheet: each shot scaled to a fixed width, cropped to a fixed height
CW, CH = 400, 420
cols = 7
rows = (len(shots) + cols - 1) // cols
sheet = Image.new('RGB', (cols * CW, rows * (CH + 22)), 'white')
d = ImageDraw.Draw(sheet)
for k, (label, f) in enumerate(shots):
    im = Image.open(f).convert('RGB')
    s = (CW - 8) / im.width if im.width > im.height else (CH - 8) / min(im.height, 2.2 * im.width)
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))))
    im = im.crop((0, 0, min(im.width, CW - 8), min(im.height, CH - 8)))
    x, y = (k % cols) * CW, (k // cols) * (CH + 22)
    sheet.paste(im, (x + 4, y + 4)); d.text((x + 4, y + CH + 4), label, fill='black')
sheet.save(OUT / 'contact.png')
print(f'{len(shots)} shots in {OUT}')
