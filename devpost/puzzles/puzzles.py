"""Chisel puzzle shapes + line-logic solver.

Coordinates: x right, y up, z toward the viewer (front). index = x + y*N + z*N*N.
Voxel chars: '.' = cube not in the shape, '_' = void (no cube at all: tutorial rows and slabs),
anything else = a palette colour of a cube in the shape.
A puzzle is valid when pure line logic (each line's count + group marker) determines
every cube, i.e. one solution reachable without guessing.
"""
import json, random, sys
from itertools import product


class Shape:
    def __init__(self, n, fill='.'):
        self.n = n
        self.v = {}
        self.fill = fill   # '_' for tutorial blocks: only the cells set get a cube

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
        out = [self.fill] * (n ** 3)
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
    s = Shape(5)
    s.box(1, 3, 0, 0, 1, 3, 't')          # pot
    s.box(0, 4, 1, 1, 1, 3, 't')          # rim (rounded square)
    s.box(1, 3, 1, 1, 0, 4, 't')
    s.box(2, 2, 2, 3, 2, 2, 'g')          # trunk
    s.put(1, 2, 2, 'g').put(0, 2, 2, 'g').put(0, 3, 2, 'g')   # left arm
    s.put(3, 3, 2, 'g').put(4, 3, 2, 'g').put(4, 4, 2, 'g')   # right arm
    s.put(2, 4, 2, 'p')                    # little flower
    return s


def cat():
    s = Shape(5)
    O, W, P, G = 'o', 'w', 'p', 'e'
    s.box(1, 3, 0, 1, 0, 3, O)            # sitting body
    s.put(2, 1, 3, W)                      # white chest
    s.put(1, 0, 4, W).put(3, 0, 4, W)     # paws
    s.box(0, 4, 2, 3, 1, 3, O)            # head
    s.rm(0, 3, 1).rm(0, 3, 3).rm(4, 3, 1).rm(4, 3, 3)
    s.put(1, 3, 3, G).put(3, 3, 3, G)     # green eyes
    s.put(2, 2, 4, P)                      # nose
    s.put(1, 4, 2, O).put(3, 4, 2, O)     # ears
    s.put(4, 0, 0, O).put(4, 1, 0, O)     # tail
    return s


def elephant():
    s = Shape(5)
    G, T, E = 'g', 't', 'k'
    for x in (0, 2):                       # four legs
        for z in (1, 3):
            s.put(x, 0, z, G)
    s.box(0, 2, 1, 2, 1, 3, G)            # body
    s.put(1, 3, 2, G)                      # back hump
    s.box(3, 3, 1, 3, 1, 3, G)            # head
    s.box(2, 2, 2, 3, 0, 0, E)            # big ear flaps
    s.box(2, 2, 2, 3, 4, 4, E)
    s.box(4, 4, 0, 2, 2, 2, G)            # trunk to the ground
    s.put(4, 1, 1, T).put(4, 1, 3, T)     # tusks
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
    """yield (key, list of indices) for every axis-aligned line.
    key = axis*n*n + a + b*n, matching the TS tile arrays: X lines y+z*n, Y lines x+z*n, Z lines x+y*n."""
    for a, b in product(range(n), repeat=2):
        k = a + b * n
        yield k, [x + a * n + b * n * n for x in range(n)]                  # X line (y=a, z=b)
        yield n * n + k, [a + y * n + b * n * n for y in range(n)]          # Y line (x=a, z=b)
        yield 2 * n * n + k, [a + b * n + z * n * n for z in range(n)]      # Z line (x=a, y=b)


def filled(c):
    return c not in '._'


def clue_of(vox, idx):
    bits = [filled(vox[i]) for i in idx]
    return sum(bits), cls(groups(bits))


def solve(n, vox, shown=None):
    """Line-logic propagation over the lines whose clue is shown (all if shown is None).
    Returns (state list with 1/0/None, passes, contradiction)."""
    L = [(idx, clue_of(vox, idx)) for k, idx in lines(n) if shown is None or k in shown]
    pats = patterns(n)
    state = [0 if c == '_' else None for c in vox]   # voids are known empty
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


def solved(n, vox, shown):
    state, passes, contra = solve(n, vox, shown)
    ok = not contra and all(s is not None and (s == 1) == filled(vox[i]) for i, s in enumerate(state))
    return ok, passes


def key_clues(n, vox, seeds=40):
    """Greedily hide clues while the puzzle stays solvable by line logic. Tries several
    removal orders (seeded, so reproducible) and keeps the one showing the fewest clues."""
    best = None
    for seed in range(seeds):
        order = list(range(3 * n * n))
        random.Random(seed).shuffle(order)
        shown = set(order)
        for k in order:
            shown.discard(k)
            if not solved(n, vox, shown)[0]:
                shown.add(k)
        passes = solved(n, vox, shown)[1]
        if best is None or (len(shown), passes) < (len(best[0]), best[1]):
            best = (set(shown), passes)
    return best


def report(pid, n, vox, shown):
    ok, passes = solved(n, vox, shown)
    return {"id": pid, "size": n, "cubes": sum(filled(c) for c in vox), "unique_by_logic": ok,
            "clues_shown": len(shown), "lines": 3 * n * n, "passes": passes}



# ---------------------------------------------------------------- tutorial blocks
# Rows and slabs inside a void-filled grid. Their clues are chosen by hand (lines listed below);
# a line facing the user straight on would give the answer away, so only end / edge lines show.
def x_line(n, y, z):
    return y + z * n                       # key of the X line through (y, z)


def y_line(n, x, z):
    return n * n + x + z * n               # key of the Y line through (x, z)


def row(n, pattern, y, z):
    """Cubes along X at (y, z); pattern chars: '#' in the shape, '.' not in the shape."""
    s = Shape(n, '_')
    for x, c in enumerate(pattern):
        s.v[(x, y, z)] = 'a' if c == '#' else '.'
    return s


def slab(n, rows, z, col='a'):
    """Flat block in the XY plane at depth z; rows listed top (y = n-1) to bottom (y = 0)."""
    s = Shape(n, '_')
    for i, line in enumerate(rows):
        y = n - 1 - i
        for x, c in enumerate(line):
            s.v[(x, y, z)] = col if c == '#' else '.'
    return s


def plate(n, rows, y, col='a'):
    """Flat block lying in the XZ plane at height y; rows listed back (z = 0) to front (z = n-1)."""
    s = Shape(n, '_')
    for z, line in enumerate(rows):
        for x, c in enumerate(line):
            s.v[(x, y, z)] = col if c == '#' else '.'
    return s


TROPHY = ["#####",
          "#####",
          ".###.",
          "..#..",
          ".###."]

TUTORIAL = [
    # id, builder, palette, shown line keys, frontYawDeg, what the clues must fix ("none" | "all" | cell list)
    ("t_row3", lambda: row(3, "#.#", 1, 1), {'a': (0.98, 0.93, 0.80)}, [], -35, "none"),
    # Restore lesson: the middle front-to-back line starts popped; one pinch on its front ghost brings it all back.
    ("t_groove", lambda: plate(3, ["###", "###", "###"], 1), {'a': (0.98, 0.93, 0.80)}, [], -35, "none"),
    ("t_zero", lambda: row(4, "....", 1, 2), {'a': (0.98, 0.93, 0.80)}, [x_line(4, 1, 2)], -35, "all"),
    ("t_full", lambda: row(4, "####", 1, 2), {'a': (0.98, 0.93, 0.80)}, [x_line(4, 1, 2)], -35, "all"),
    ("t_plain", lambda: row(5, "####.", 2, 2), {'a': (0.98, 0.93, 0.80)}, [x_line(5, 2, 2)], -35,
     [(1, 2, 2), (2, 2, 2), (3, 2, 2)]),
    ("t_circle", lambda: row(3, "#.#", 1, 1), {'a': (0.98, 0.93, 0.80)}, [x_line(3, 1, 1)], -35, "all"),
    ("t_square", lambda: row(5, "#.#.#", 2, 2), {'a': (0.98, 0.93, 0.80)}, [x_line(5, 2, 2)], -35, "all"),
    ("t_slab", lambda: slab(3, ["#.#", "###", ".#."], 1), {'a': (0.98, 0.93, 0.80)},
     [x_line(3, y, 1) for y in range(3)] + [y_line(3, x, 1) for x in range(3)], 0, "all"),
    ("t_trophy", lambda: slab(5, TROPHY, 2, 'g'), {'g': (1.00, 0.84, 0.30)},
     [x_line(5, y, 2) for y in range(5)] + [y_line(5, x, 2) for x in range(5)], 0, "all"),
]


def tutorial_check(n, vox, shown, need):
    state, _, contra = solve(n, vox, set(shown))
    assert not contra
    if need == "none":
        return True
    cells = [i for i, c in enumerate(vox) if c != '_'] if need == "all" else         [x + y * n + z * n * n for (x, y, z) in need]
    return all(state[i] is not None and (state[i] == 1) == filled(vox[i]) for i in cells)


if __name__ == "__main__":
    out = []
    for pid, name, fn, pal, slot, yaw in PUZZLES:
        s = fn()
        vox = s.voxels()
        assert solved(s.n, vox, None)[0], pid
        shown, _ = key_clues(s.n, vox)
        r = report(pid, s.n, vox, shown)
        assert r["unique_by_logic"], pid
        print(json.dumps(r))
        mask = ''.join('1' if k in shown else '0' for k in range(3 * s.n * s.n))
        out.append({"id": pid, "name": name, "size": s.n, "voxels": vox, "shown": mask,
                    "palette": {k: list(v) for k, v in pal.items()}, "slot": slot,
                    "frontYawDeg": yaw, "solver": r})
    json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "puzzles.json", "w"), indent=1)
    tout = []
    for pid, fn, pal, shown, yaw, need in TUTORIAL:
        s = fn()
        vox = s.voxels()
        ok = tutorial_check(s.n, vox, shown, need)
        print(json.dumps({"tutorial": pid, "size": s.n, "clues": len(shown), "fixes_what_it_teaches": ok}))
        assert ok, pid
        mask = ''.join('1' if k in shown else '0' for k in range(3 * s.n * s.n))
        tout.append({"id": pid, "name": "Tutorial", "size": s.n, "voxels": vox, "shown": mask,
                     "palette": {k: list(v) for k, v in pal.items()}, "frontYawDeg": yaw})
    json.dump(tout, open("tutorial.json", "w"), indent=1)
