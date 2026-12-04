import json, sys
import numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
P = json.load(open("puzzles.json"))
fig = plt.figure(figsize=(14, 4.2*len(P)/2+1))
for i, p in enumerate(P):
    n = p["size"]; v = p["voxels"]
    filled = np.zeros((n, n, n), bool); cols = np.zeros((n, n, n, 4))
    for idx, c in enumerate(v):
        if c == '.': continue
        x = idx % n; y = (idx // n) % n; z = idx // (n*n)
        X, Y, Z = x, n-1-z, y   # mpl: x, depth (front = low), up
        filled[X, Y, Z] = True; cols[X, Y, Z] = list(p["palette"][c]) + [1]
    for j, (el, az, t) in enumerate([(5, -90, "front"), (25, -60, "iso")]):
        ax = fig.add_subplot((len(P)+1)//2, 4, i*2+j+1, projection='3d')
        ax.voxels(filled, facecolors=cols, edgecolor=(0,0,0,0.15))
        ax.view_init(el, az); ax.set_box_aspect((1,1,1)); ax.set_axis_off()
        ax.set_title(f'{p["name"]} {n}^3 ({t})', fontsize=9)
plt.tight_layout(); plt.savefig(sys.argv[1], dpi=80)
