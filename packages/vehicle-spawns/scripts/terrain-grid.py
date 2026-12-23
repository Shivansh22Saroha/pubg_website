"""FEATURES F26: grid PUBG telemetry height samples into the app's terrain files.

usage: python3 -I terrain-grid.py <samples.bin> <samples.json> <map-art.jpg> <outdir> [N]
       (inputs from scripts/terrain.ts and the map's No_Text art; needs numpy + opencv-python)

Per cell: a low percentile of player z (ground; upper floors/jumps sit above). Cells with too
few samples are filled from their surroundings (push-pull pyramid). Water: pixels the map art
paints as water are pinned to the water level measured from swimmers and boats.
Writes <map>.bin (Uint16 LE, N*N, row 0 = north) and <map>.json (TerrainMetaSchema in
packages/shared/src/terrain.ts) for apps/web/public/terrain, plus a hillshade preview.png to
compare against the map art before merging.
"""
import json, os, sys
import numpy as np
import cv2

src, meta_p, map_p, out = sys.argv[1:5]
N = int(sys.argv[5]) if len(sys.argv) > 5 else 1024
meta = json.load(open(meta_p))
n = meta['samples']
raw = np.memmap(src, np.uint8, 'r')
x = np.frombuffer(raw, np.uint16, n, 0)
y = np.frombuffer(raw, np.uint16, n, 2 * n)
zc = np.frombuffer(raw, np.int32, n, 4 * n)
k = np.frombuffer(raw, np.uint8, n, 8 * n)
print(f'{n} samples; kinds', np.bincount(k))

# PUBG world: x east, y south (same orientation as the map image: y grows downward).
# one int64 key per sample, cell in the high bits and z in the low bits, so a single sort
# groups samples by cell with heights ascending (memory-light for tens of millions of samples)
cell = (y.astype(np.int64) * N >> 16) * N + (x.astype(np.int64) * N >> 16)
key = (cell << 32) | (zc.astype(np.int64) + (1 << 31))
del cell
key.sort()
cs = key >> 32
zs = ((key & 0xFFFFFFFF) - (1 << 31)).astype(np.float64) / 100.0  # metres
del key
starts = np.flatnonzero(np.r_[True, cs[1:] != cs[:-1]])
ends = np.r_[starts[1:], len(cs)]
counts = ends - starts
P = 0.25
pick = starts + np.floor(P * (counts - 1)).astype(np.int64)
H = np.full(N * N, np.nan)
C = np.zeros(N * N, np.int64)
H[cs[starts]] = zs[pick]
C[cs[starts]] = counts
H = H.reshape(N, N)
C = C.reshape(N, N)

MIN_N = 4
measured = C >= MIN_N
# stray readings far outside where players really go (spectators, lobby, out-of-bounds glitches)
# make towers in the unplayable border: keep only cells within ~200 m of well-sampled ground
dense = (C >= 20).astype(np.uint8)
reach = cv2.dilate(dense, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * (N // 40) + 1,) * 2)).astype(bool)
print(f'readings outside the played area set aside: {(measured & ~reach).sum()} cells')
measured &= reach
# buildings: the map art draws them pale (beige/white roofs). Players there are mostly on upper
# floors, so heights in building cells come from the ground around them instead.
img = cv2.imread(map_p)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
sat = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 1]
bfull = ((gray > 165) & (sat < 110)).astype(np.float32)
bfull = bfull.astype(np.uint8)
nb, blab, bst, _ = cv2.connectedComponentsWithStats(bfull, connectivity=8)
bpx_m2 = (meta['worldSize'] / 100 / bfull.shape[0]) ** 2
bkeep = np.zeros(nb, np.uint8)
bkeep[1:] = (bst[1:, cv2.CC_STAT_AREA] * bpx_m2 <= 4000).astype(np.uint8)
bfull = bkeep[blab].astype(np.float32)
del blab
bfrac = cv2.resize(bfull, (N, N), interpolation=cv2.INTER_AREA)
del gray, sat, bfull
building = cv2.dilate((bfrac > 0.12).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
measured &= ~building
print(f'building cells set aside: {building.mean()*100:.1f}%')
H[~measured] = np.nan

# push-pull fill of the unknown cells
def fill(a, m):
    if a.shape[0] <= 4 or m.all():
        out = a.copy()
        out[~m] = a[m].mean() if m.any() else 0
        return out
    w = m.astype(np.float64)
    v_ = np.where(m, a, 0.0)
    h2 = a.shape[0] // 2
    ws = w.reshape(h2, 2, h2, 2).sum((1, 3))
    vs = v_.reshape(h2, 2, h2, 2).sum((1, 3))
    ms = ws > 0
    coarse = fill(np.where(ms, vs / np.maximum(ws, 1e-9), 0), ms)
    up = cv2.resize(coarse.astype(np.float32), a.shape[::-1], interpolation=cv2.INTER_LINEAR)
    return np.where(m, a, up)

# outliers: a measured cell far from the smooth surface through the other measured cells
S = cv2.GaussianBlur(fill(np.where(measured, H, 0.0), measured).astype(np.float32), (0, 0), 3.0)
Sw = cv2.GaussianBlur(fill(np.where(measured, H, 0.0), measured).astype(np.float32), (0, 0), 8.0)
thin = C < 12
bad = measured & ((np.abs(H - S) > 15) | (thin & (np.abs(H - Sw) > 20)) | (np.abs(H - Sw) > 60))
H[bad] = np.nan
measured &= ~bad
print(f'measured cells {measured.mean()*100:.1f}% (>= {MIN_N} samples), outliers dropped {bad.sum()}')


# water from the map art
b_, g_, r_ = (img[..., i].astype(np.int16) for i in range(3))
# sea and rivers are dark teal: green and blue both above red, red low (land, rock, sand and
# shadows fail one of these on all three maps);
# classified on the full-size art, then averaged down so each cell knows *how much* of it is water
wfull = (((b_ - r_) >= 8) & ((g_ - r_) >= 10) & (r_ < 50)).astype(np.uint8)
wfull = cv2.morphologyEx(wfull, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
# keep only real water bodies: dark roofs, aircraft and shadows also pass the colour test, but
# as small specks; anything under ~3000 m^2 (a small pond) is dropped
ncomp, lab, st, _ = cv2.connectedComponentsWithStats(wfull, connectivity=8)
px_m2 = (meta['worldSize'] / 100 / wfull.shape[0]) ** 2
keep = np.zeros(ncomp, np.uint8)
keep[1:] = (st[1:, cv2.CC_STAT_AREA] * px_m2 >= 3000).astype(np.uint8)
wfull = keep[lab]
del lab
wfrac = cv2.resize(wfull.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA)
del b_, g_, r_, wfull
water = wfrac > 0.5
wz = H[water & measured]
water_level = float(np.percentile(wz, 30)) if wz.size > 50 else float(np.nanpercentile(H, 2))
print(f'water pixels {water.mean()*100:.1f}%, water level {water_level:.1f} m from {wz.size} cells')
H[water] = water_level
known = measured | water

F = fill(np.where(known, H, 0.0), known)
# smooth only the filled parts strongly, measured parts lightly
F = cv2.medianBlur(F.astype(np.float32), 5)  # basements / rooftops leave single-cell pits and spikes
# basements and cellars leave small pits, roofs small bumps: close pits up to ~2 cells wide,
# then open away single-cell spikes
ell = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
F = cv2.morphologyEx(F, cv2.MORPH_CLOSE, ell)
F = cv2.morphologyEx(F, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
# despeckle: anything standing more than 1.5 m out from its 5x5 neighbourhood median
for _ in range(2):
    med5 = cv2.medianBlur(F, 5)
    F = np.where(np.abs(F - med5) > 1.5, med5, F).astype(np.float32)
# one even smoothing everywhere (no seam between measured and filled ground)
F = cv2.GaussianBlur(F, (0, 0), 1.3)
# shorelines: ease the ground down to the water by how much of each cell is water, so coasts and
# river banks slope in instead of dropping in square steps
# the outer band of the square is out of bounds: readings there are strays, so it continues
# the ground just inside it smoothly instead (water still pins the sea below)
band = N // 25
edge = np.ones_like(F, dtype=bool)
edge[band:-band, band:-band] = False
ext = cv2.GaussianBlur(fill(np.where(edge, 0.0, F), ~edge).astype(np.float32), (0, 0), 3.0)
F = np.where(edge, ext, F).astype(np.float32)
wsoft = cv2.GaussianBlur(wfrac, (0, 0), 1.2)
t = np.clip(wsoft * 1.6, 0, 1)
t = t * t * (3 - 2 * t)
F = F * (1 - t) + water_level * t
F = np.where(water, np.minimum(F, water_level), F)

lo, hi = float(F.min()), float(F.max())
q = np.round((F - lo) / (hi - lo) * 65535).astype('<u2')
os.makedirs(out, exist_ok=True)
mapid = meta['map']
q.tofile(os.path.join(out, f'{mapid}.bin'))
land = ~water
app_meta = dict(mapId=mapid, n=N, worldSize=int(meta['worldSize']), minZ=round(lo, 3),
                maxZ=round(hi, 3), waterLevel=round(water_level, 3), matches=meta['matches'],
                samples=n, measuredPct=round(float(measured[land].mean() * 100), 1),
                generatedAt=meta['generatedAt'])
with open(os.path.join(out, f'{mapid}.json'), 'w') as f:
    f.write(json.dumps(app_meta, indent=2) + '\n')
print(json.dumps(app_meta))
# hillshade preview (lit from the north-west) beside the art, for review
cell = meta['worldSize'] / 100 / N
gy, gx = np.gradient(F.astype(np.float64), cell)
slope = np.arctan(np.hypot(gx, gy) * 2)
aspect = np.arctan2(-gx, gy)
az, alt = np.deg2rad(315), np.deg2rad(45)
hs = np.clip((np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)) * 255, 0, 255).astype(np.uint8)
art = cv2.resize(img, (N, N), interpolation=cv2.INTER_AREA)
cv2.imwrite(os.path.join(out, f'{mapid}-preview.jpg'), np.hstack([art, cv2.cvtColor(hs, cv2.COLOR_GRAY2BGR)]), [cv2.IMWRITE_JPEG_QUALITY, 82])
