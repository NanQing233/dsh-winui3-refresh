import sys
from PIL import Image
import numpy as np

path = sys.argv[1]
im = Image.open(path).convert('RGB')
a = np.asarray(im).astype(np.float32)
H, W, _ = a.shape
x0, x1 = 12, 360
strip = a[:, x0:x1, :]
lum = strip.mean(axis=2)
rowmean = lum.mean(axis=1)
rowp95 = np.percentile(lum, 95, axis=1)

blue_mask = (strip[:, :, 2] > 150) & (strip[:, :, 0] < 150) & (strip[:, :, 1] > 120)
blue_rows = np.where(blue_mask.sum(axis=1) > 40)[0]
if len(blue_rows):
    print(f'blue-button rows: {blue_rows.min()}..{blue_rows.max()}  (fixed header anchor)')

# fade zone for top=140 CSS: scTop~181 .. 181+140*1.353~370
print('y: mean / p95  (fade zone ~181-370)')
for y in range(176, 1000, 6):
    tag = ' <FADE' if 181 <= y <= 370 else ''
    print(f'{y:4d}: {rowmean[y]:6.1f} / {rowp95[y]:6.1f}{tag}')