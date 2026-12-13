"""Make the dark theme's plates: each engraving's lines alone, on no paper.

A kymograph record was smoked paper with the trace scratched through to white. In the dark
theme the engravings are printed the same way: the paper is knocked out and the lines
carry the glaze colour, so they sit straight on the lacquer with no box around them.

Reads the light plates in ui/plates (paper #f0ead7, lamp black #1d1a16, written by
tools/make-kymograph-plate.py and the plate scripts) and writes <name>-dark.webp beside each:
RGB the line colour, alpha the amount of ink.
"""
import numpy as np
from PIL import Image
from scipy import ndimage

LINE = np.array([232, 222, 200])  # a little under the text glaze, so plates sit behind type
PAPER_L, INK_L = 234.6, 26.4      # luminance of the plates' paper and ink
INK_RGB = np.array([29, 26, 22])  # lamp black, for a light plate printed with no paper

for name in ('fig109', 'fig114', 'kymograph'):
    im = Image.open(f'ui/plates/{name}.webp').convert('RGB')
    a = np.asarray(im).astype(float)
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    ink = np.clip((PAPER_L - lum) / (PAPER_L - INK_L), 0, 1)
    ink = np.clip((ink - 0.16) / 0.84, 0, 1) ** 0.85  # the paper's speckle goes, the hatching stays
    # scan dust: on paper it was a grey speck, knocked out it is a white star. Drop small marks
    # that stand alone; small marks among others are the engraver's stipple and stay.
    mask = ink > 0.12
    labels, n = ndimage.label(mask, structure=np.ones((3, 3)))
    sizes = ndimage.sum(np.ones_like(ink), labels, index=np.arange(1, n + 1))
    small = np.isin(labels, np.flatnonzero(sizes < 28) + 1)
    density = ndimage.uniform_filter(mask.astype(float), size=31)
    dust = ndimage.binary_dilation(small & (density < 0.05), iterations=1)
    ink[dust] = 0
    rgba = np.dstack([np.broadcast_to(LINE, a.shape), (ink * 255)[..., None]]).round().astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(f'ui/plates/{name}-dark.webp', quality=90, method=6)
    # The kymograph's paper is speckled by its scan, and on the page it showed as a grey
    # rectangle. Its light plate is printed the same way as the dark one: lamp black lines on
    # no paper, so the page itself is the paper (law 11).
    if name == 'kymograph':
        ink_rgba = np.dstack([np.broadcast_to(INK_RGB, a.shape), (ink * 255)[..., None]]).round().astype(np.uint8)
        Image.fromarray(ink_rgba, 'RGBA').save('ui/plates/kymograph-ink.webp', quality=90, method=6)
    print(name, im.size)
