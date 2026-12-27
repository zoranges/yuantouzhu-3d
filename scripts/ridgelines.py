"""Derive a low-detail background mesh from the same Copernicus tile as terrain.py."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

source = Path('output/research/cop')
if not source.exists():
    raise SystemExit("Run scripts/terrain.py first to cache Copernicus N31E120.")
dem = np.asarray(Image.open(source), dtype=np.float32)
axis = np.arange(-10000, 10001, 50)
x, z = np.meshgrid(axis, axis)
# As in terrain.py, +Z points south. Suppress small DSM spikes and taper
# the outer edge. The detailed park mesh always wins in the overlap area.
raw = map_coordinates(gaussian_filter(dem, .76),
                      [(32-31.528573+z/110880)*3600,
                       (120.211785-120+x/94970)*3600], order=1)
margin = np.maximum.reduce([-4580-x, x-3580, -2250-z, z-3440])
inside = np.clip((margin+140)/240, 0, 1)
outside = np.clip((10000-np.hypot(x,z))/800, 0, 1)
height = np.maximum(0, raw-5.8)*inside*outside
height[height < 0.8] = 0
dest = Path('public/data/ridges.bin')
dest.write_bytes(np.rint(height*4).clip(0,65535).astype('<u2').tobytes())
print(dest, height.shape, 'highest ridge', height.max())
