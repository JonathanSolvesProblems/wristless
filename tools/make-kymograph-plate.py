"""Make ui/plates/kymograph.webp from Ludwig's kymograph engraving.

Source: "Carl F. W. Ludwig's kymograph", Wellcome Collection L0012233, CC BY 4.0
(Fig. 71, copied from Ludwig's Lehrbuch der Physiologie). Saved at
.design/refs/ludwig-kymograph-L0012233.jpg.

Crops the drum, the writing brush g and the float f; erases the engraved brush line between
the drum and the float (the page draws a live one that moves with your pulse); duotones to
the brand's paper and lamp black; writes a 2x WebP. The geometry printed at the end is in
crop pixels and is copied into ui/app.js (KYMO).
"""
import numpy as np
from PIL import Image

SRC = '.design/refs/ludwig-kymograph-L0012233.jpg'
X0, Y0, X1, Y1 = 330, 50, 950, 640
PAPER, INK = np.array([240, 234, 215]), np.array([29, 26, 22])

im = np.asarray(Image.open(SRC).convert('L')).astype(float)

# the engraved brush line g, darkest y measured every 20 px from the drum edge to the float
pts = [(626, 330), (630, 329), (670, 326), (690, 320), (710, 315), (730, 310), (750, 306), (770, 303), (790, 300)]
xs, ys = zip(*pts)
# fill with the paper just above it, speckle and all, so the patch does not show
for x in range(627, 792):
    y = int(np.interp(x, xs, ys))
    im[y - 6:y + 7, x] = im[y - 34:y - 21, x]
im[303:341, 630:663] = im[263:301, 630:663]  # the letter g, which named the brush

crop = Image.fromarray(im[Y0:Y1, X0:X1].clip(0, 255).astype(np.uint8))
crop = crop.resize((crop.width * 2, crop.height * 2), Image.LANCZOS)
a = np.asarray(crop).astype(float)
lo, hi = np.percentile(a, 2), np.percentile(a, 60)
t = np.clip((hi - a) / (hi - lo), 0, 1) ** 0.85
rgb = PAPER[None, None, :] + (INK - PAPER)[None, None, :] * t[..., None]
Image.fromarray(rgb.round().astype(np.uint8)).save('ui/plates/kymograph.webp', quality=88, method=6)

print({'w': X1 - X0, 'h': Y1 - Y0, 'cx': 511 - X0, 'R': 113, 'top': 152 - Y0, 'bot': 505 - Y0,
       'pen': [624 - X0, 331 - Y0], 'float': [805 - X0, 299 - Y0]})
