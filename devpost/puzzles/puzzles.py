"""Chisel puzzle shapes + line-logic solver.

Coordinates: x right, y up, z toward the viewer (front). index = x + y*N + z*N*N.
A puzzle is valid when pure line logic (each line's count + group marker) determines
every cube, i.e. one solution reachable without guessing.
"""
import json, sys
from itertools import product


class Shape:
    def __init__(self, n):
        self.n = n
        self.v = {}

    def box(self, x0, x1, y0, y1, z0, z1, c):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    self.v[(x, y, z)] = c
        return self

    def put(self, x, y, z, c):
        self.v[(x, y, z)] = c
        return self

    def rm(self, x, y, z):
        self.v.pop((x, y, z), None)
        return self

    def voxels(self):
        n = self.n
        s = []
        for z in range(n):
            for y in range(n):
                for x in range(n):
                    s.append(self.v.get((x, y, z), '.'))
        # flatten in index order x + y*n + z*n*n
        out = ['.'] * (n ** 3)
        for (x, y, z), c in self.v.items():
            assert 0 <= x < n and 0 <= y < n and 0 <= z < n, (x, y, z)
            out[x + y * n + z * n * n] = c
        return ''.join(out)


# ---------------------------------------------------------------- shapes
def house():
    s = Shape(3)
    s.box(0, 2, 0, 0, 0, 2, 'w')          # ground floor walls
    s.put(1, 0, 2, 'd')                    # door (front)
    s.box(1, 1, 1, 1, 0, 2, 'w')          # attic gable wall
    s.box(0, 0, 1, 1, 0, 2, 'r')          # roof slopes
    s.box(2, 2, 1, 1, 0, 2, 'r')
    s.box(1, 1, 2, 2, 0, 2, 'r')          # ridge
    return s


def apple():
    s = Shape(4)
    s.box(1, 2, 0, 0, 1, 2, 'r')
    for y in (1, 2):
        s.box(0, 3, y, y, 0, 3, 'r')
        for x, z in ((0, 0), (0, 3), (3, 0), (3, 3)):
            s.rm(x, y, z)
    s.put(1, 3, 1, 'b')                    # stem
    s.put(2, 3, 1, 'g')                    # leaf
    s.put(2, 3, 2, 'g')
    return s


def mushroom():
    s = Shape(4)
    s.box(1, 2, 0, 1, 1, 2, 'c')          # stalk
    s.box(0, 3, 2, 2, 0, 3, 'r')          # cap brim
    for x, z in ((0, 0), (0, 3), (3, 0), (3, 3)):
        s.rm(x, 2, z)
    s.box(1, 2, 3, 3, 1, 2, 'r')          # cap top
    for p in ((1, 2, 3), (3, 2, 1), (0, 2, 2), (2, 3, 1), (2, 2, 0)):
        s.put(*p, 'w')                     # white spots
    return s


def duck():
    s = Shape(5)
    s.box(1, 3, 0, 0, 1, 3, 'y')          # belly
    s.box(0, 4, 1, 1, 1, 3, 'y')          # body + chest
    for x, z in ((0, 1), (0, 3), (4, 1), (4, 3)):
        s.rm(x, 1, z)
    s.put(0, 2, 2, 'y')                    # tail flick (notch at x=1)
    s.box(2, 3, 2, 4, 1, 3, 'y')          # neck + head
    s.rm(2, 4, 1).rm(2, 4, 3).rm(3, 4, 1).rm(3, 4, 3)   # rounder crown
    s.put(4, 3, 2, 'o')                    # beak
    s.put(4, 3, 1, 'o').put(4, 3, 3, 'o')
    return s


def cactus():
    s = Shape(6)
    s.box(1, 4, 0, 0, 1, 4, 't')          # pot
    s.box(0, 5, 1, 1, 0, 5, 't')          # rim
    for x, z in ((0, 0), (0, 5), (5, 0), (5, 5)):
        s.rm(x, 1, z)
    s.box(2, 3, 2, 5, 2, 3, 'g')          # trunk
    s.box(0, 1, 3, 3, 2, 2, 'g')          # left arm
    s.put(0, 4, 2, 'g')
    s.box(4, 5, 4, 4, 3, 3, 'g')          # right arm
    s.put(5, 5, 3, 'g')
    s.put(2, 5, 2, 'p')                    # little flower
    return s


def cat():
    s = Shape(8)
    O, W, P, G = 'o', 'w', 'p', 'e'
    s.box(2, 5, 0, 3, 1, 4, O)            # sitting body
    s.box(3, 4, 1, 3, 4, 4, W)            # white chest
    s.put(2, 0, 5, W).put(5, 0, 5, W)     # paws
    s.put(3, 0, 5, W).put(4, 0, 5, W)
    s.box(1, 6, 4, 6, 1, 4, O)            # head
    for x in (1, 6):
        s.rm(x, 6, 1).rm(x, 6, 4)
    s.put(1, 7, 2, O).put(1, 7, 3, O)     # ears
    s.put(6, 7, 2, O).put(6, 7, 3, O)
    s.put(2, 5, 4, G).put(5, 5, 4, G)     # green eyes
    s.box(3, 4, 4, 4, 5, 5, W)            # muzzle
    s.put(3, 5, 5, P).put(4, 5, 5, P)     # nose
    s.box(6, 7, 0, 0, 0, 1, O)            # tail on floor
    s.put(7, 0, 2, O).put(7, 1, 2, O)
    return s


def elephant():
    s = Shape(10)
    G, T, E = 'g', 't', 'k'
    for x0 in (1, 5):                      # four legs
        for z0 in (2, 6):
            s.box(x0, x0 + 1, 0, 2, z0, z0 + 1, G)
    s.box(0, 6, 3, 6, 2, 7, G)            # body
    s.rm(0, 6, 2).rm(0, 6, 7).rm(0, 3, 2).rm(0, 3, 7)
    s.put(0, 2, 4, G)                      # tail
    s.box(7, 8, 5, 8, 3, 6, G)            # head
    s.box(5, 6, 4, 8, 1, 1, E)            # big ear flaps
    s.box(5, 6, 4, 8, 8, 8, E)
    s.rm(5, 8, 1).rm(5, 8, 8).rm(5, 4, 1).rm(5, 4, 8)
    s.box(9, 9, 1, 6, 4, 5, G)            # trunk to the ground
    s.box(8, 9, 4, 4, 3, 3, T)            # tusks
    s.box(8, 9, 4, 4, 6, 6, T)
    return s


PUZZLES = [
    # id, name, builder, palette, slot, frontYawDeg
    ("house", "Little House", house,
     {'w': (0.98, 0.93, 0.80), 'r': (0.92, 0.33, 0.30), 'd': (0.72, 0.50, 0.33)}, 0, 0),
    ("apple", "Apple", apple,
     {'r': (0.93, 0.27, 0.27), 'b': (0.66, 0.45, 0.28), 'g': (0.45, 0.82, 0.36)}, 1, 0),
    ("mushroom", "Mushroom", mushroom,
     {'r': (0.94, 0.30, 0.30), 'w': (1.00, 0.98, 0.95), 'c': (0.97, 0.90, 0.75)}, 2, 0),
    ("duck", "Duck", duck,
     {'y': (1.00, 0.86, 0.30), 'o': (1.00, 0.55, 0.15)}, 3, 0),
    ("cactus", "Potted Cactus", cactus,
     {'g': (0.40, 0.78, 0.42), 't': (0.88, 0.50, 0.33), 'p': (1.00, 0.55, 0.75)}, 4, 0),
    ("cat", "Sitting Cat", cat,
     {'o': (1.00, 0.62, 0.25), 'w': (1.00, 0.97, 0.92), 'p': (1.00, 0.62, 0.70),
      'e': (0.55, 0.85, 0.45)}, 5, 0),
    ("elephant", "Elephant", elephant,
     {'g': (0.72, 0.74, 0.80), 'k': (0.80, 0.76, 0.84), 't': (1.00, 0.98, 0.93)}, 6, 0),
]


# ---------------------------------------------------------------- solver
def groups(bits):
    g, prev = 0, False
    for b in bits:
        if b and not prev:
            g += 1
        prev = b
    return g


def cls(g):
    return 0 if g <= 1 else (1 if g == 2 else 2)


_cache = {}


def patterns(n):
    if n not in _cache:
        d = {}
        for m in range(1 << n):
            bits = [(m >> i) & 1 for i in range(n)]
            d.setdefault((sum(bits), cls(groups(bits))), []).append(m)
        _cache[n] = d
    return _cache[n]


def lines(n):
    """yield (axis, list of indices) for every axis-aligned line."""
    for a, b in product(range(n), repeat=2):
        yield 0, [x + a * n + b * n * n for x in range(n)]      # X line (y=a, z=b)
        yield 1, [a + y * n + b * n * n for y in range(n)]      # Y line (x=a, z=b)
        yield 2, [a + b * n + z * n * n for z in range(n)]      # Z line (x=a, y=b)


def clue_of(vox, idx):
    bits = [vox[i] != '.' for i in idx]
    return sum(bits), cls(groups(bits))


def solve(n, vox):
    """Line-logic propagation. Returns (state list with 1/0/None, passes, contradiction)."""
    L = [(idx, clue_of(vox, idx)) for _, idx in lines(n)]
    pats = patterns(n)
    state = [None] * (n ** 3)
    full = (1 << n) - 1
    passes = 0
    changed = True
    while changed:
        changed = False
        passes += 1
        for idx, clue in L:
            F = E = 0
            for i, c in enumerate(idx):
                if state[c] == 1:
                    F |= 1 << i
                elif state[c] == 0:
                    E |= 1 << i
            if (F | E) == full:
                continue
            andm, orm, any_ = full, 0, False
            for m in pats[clue]:
                if m & F == F and m & E == 0:
                    andm &= m
                    orm |= m
                    any_ = True
            if not any_:
                return state, passes, True
            for i, c in enumerate(idx):
                if state[c] is None:
                    if (andm >> i) & 1:
                        state[c] = 1; changed = True
                    elif not (orm >> i) & 1:
                        state[c] = 0; changed = True
    return state, passes, False


def report(pid, n, vox):
    state, passes, contra = solve(n, vox)
    unknown = sum(1 for s in state if s is None)
    ok = not contra and unknown == 0 and all(
        (s == 1) == (vox[i] != '.') for i, s in enumerate(state))
    return {"id": pid, "size": n, "cubes": sum(c != '.' for c in vox), "unique_by_logic": ok,
            "undetermined": unknown, "passes": passes, "contradiction": contra}


if __name__ == "__main__":
    out = []
    for pid, name, fn, pal, slot, yaw in PUZZLES:
        s = fn()
        vox = s.voxels()
        r = report(pid, s.n, vox)
        print(json.dumps(r))
        out.append({"id": pid, "name": name, "size": s.n, "voxels": vox,
                    "palette": {k: list(v) for k, v in pal.items()}, "slot": slot,
                    "frontYawDeg": yaw, "solver": r})
    json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "puzzles.json", "w"), indent=1)
