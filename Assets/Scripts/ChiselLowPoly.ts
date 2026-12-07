// ChiselLowPoly.ts — the low poly figure a solved puzzle turns into (Chisel, 3D nonogram).
// Owns: building a faceted low poly shape from a puzzle's own solution voxels, and the mesh at any point of the
//   morph from the merged cube figure (t = 0) to the low poly figure (t = 1). Pure functions plus a shape cache.
// Shape: the solution's outer surface, each cube face split into LOWPOLY_SUBDIV x LOWPOLY_SUBDIV quads, the
//   corners smoothed with Taubin smoothing (rounds the shape without shrinking it much). The bottom stays flat so
//   the figure stands on its plinth. Each quad is two flat-shaded triangles (the low poly facets).
// At t = 0 the mesh looks exactly like the merged figure (flat faces, solution colours, the cube face shades).
// Geometry: centred on the grid centre like ChiselBlockMesh, so the same transform shows both.
// Must NOT: be a @component, touch the scene, or mutate inputs.

import { PuzzleClues, TILE_FLAT, tileUV, chiselLog } from "./ChiselSceneContracts";

/** Each cube face is split into this many quads per side before smoothing. */
export const LOWPOLY_SUBDIV = 2;
/** Taubin smoothing passes (each one shrink step + one grow step). More = rounder. */
export const LOWPOLY_ITERATIONS = 6;
const TAUBIN_LAMBDA = 0.6;
const TAUBIN_MU = -0.63;
const MAX_VERTS = 65532; // UInt16 index limit

export interface LowPolyShape {
  /** xyz per corner: the merged cube figure (local cm). */
  from: Float32Array;
  /** xyz per corner: the low poly figure (local cm). */
  to: Float32Array;
  /** 3 corner ids per triangle, counter-clockwise seen from outside. */
  tris: number[];
  /** Solution voxel index per triangle (its colour). */
  triVoxel: number[];
}

const cache = new Map<PuzzleClues, Map<number, LowPolyShape>>();

/** The low poly shape of a puzzle at a cube size (cached). */
export function getLowPolyShape(clues: PuzzleClues, cubeCm: number): LowPolyShape {
  let byCm = cache.get(clues);
  if (!byCm) {
    byCm = new Map<number, LowPolyShape>();
    cache.set(clues, byCm);
  }
  let shape = byCm.get(cubeCm);
  if (!shape) {
    shape = buildShape(clues, cubeCm);
    byCm.set(cubeCm, shape);
  }
  return shape;
}

function buildShape(clues: PuzzleClues, cubeCm: number): LowPolyShape {
  const n = clues.size;
  const N = LOWPOLY_SUBDIV;
  const M = n * N + 1;
  const sol = clues.solution;
  const inSol = (x: number, y: number, z: number): boolean =>
    x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < n && sol[x + y * n + z * n * n] === 1;

  // Surface corners on the sub-cube lattice (shared between quads), and quads (4 ids, outward CCW).
  const ids = new Map<number, number>();
  const lat: number[] = [];
  const vid = (X: number, Y: number, Z: number): number => {
    const k = X + Y * M + Z * M * M;
    let id = ids.get(k);
    if (id === undefined) {
      id = lat.length / 3;
      ids.set(k, id);
      lat.push(X, Y, Z);
    }
    return id;
  };
  const quads: number[] = [];
  const quadVoxel: number[] = [];
  let minY = n;
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!inSol(x, y, z)) continue;
        const index = x + y * n + z * n * n;
        minY = Math.min(minY, y);
        const v = [x, y, z];
        for (let a = 0; a < 3; a++) {
          for (const s of [1, -1]) {
            const d = [0, 0, 0];
            d[a] = s;
            if (inSol(x + d[0], y + d[1], z + d[2])) continue;
            // In-plane axes b, c with e_b x e_c = e_a, so (0,0) (1,0) (1,1) (0,1) runs CCW seen from +a.
            const b = (a + 1) % 3;
            const c = (a + 2) % 3;
            const plane = (v[a] + (s > 0 ? 1 : 0)) * N;
            for (let i = 0; i < N; i++) {
              for (let j = 0; j < N; j++) {
                const corner = (di: number, dj: number): number => {
                  const p = [0, 0, 0];
                  p[a] = plane;
                  p[b] = v[b] * N + i + di;
                  p[c] = v[c] * N + j + dj;
                  return vid(p[0], p[1], p[2]);
                };
                const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
                if (s < 0) q.reverse();
                quads.push(q[0], q[1], q[2], q[3]);
                quadVoxel.push(index);
              }
            }
          }
        }
      }
    }
  }

  const count = lat.length / 3;
  // Neighbours along quad edges.
  const nbr: Set<number>[] = [];
  for (let k = 0; k < count; k++) nbr.push(new Set<number>());
  for (let q = 0; q < quads.length; q += 4) {
    for (let e = 0; e < 4; e++) {
      const a = quads[q + e];
      const b = quads[q + ((e + 1) % 4)];
      nbr[a].add(b);
      nbr[b].add(a);
    }
  }
  const nbrList: number[][] = nbr.map((s) => Array.from(s));

  // Corner positions in local cm, centred on the grid.
  const from = new Float32Array(count * 3);
  for (let k = 0; k < lat.length; k++) from[k] = (lat[k] / N - n / 2) * cubeCm;
  const baseY = minY * N;
  const pinned: boolean[] = [];
  for (let k = 0; k < count; k++) pinned.push(lat[k * 3 + 1] === baseY);

  // Taubin smoothing: a shrink step (lambda) then a grow step (mu) per pass. The base keeps its height.
  let p = Float64Array.from(from);
  const step = (src: Float64Array, w: number): Float64Array => {
    const dst = new Float64Array(src.length);
    for (let k = 0; k < count; k++) {
      const nb = nbrList[k];
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let m = 0; m < nb.length; m++) {
        ax += src[nb[m] * 3];
        ay += src[nb[m] * 3 + 1];
        az += src[nb[m] * 3 + 2];
      }
      const inv = nb.length > 0 ? 1 / nb.length : 0;
      const x = src[k * 3];
      const y = src[k * 3 + 1];
      const z = src[k * 3 + 2];
      dst[k * 3] = nb.length > 0 ? x + w * (ax * inv - x) : x;
      dst[k * 3 + 1] = nb.length > 0 && !pinned[k] ? y + w * (ay * inv - y) : y;
      dst[k * 3 + 2] = nb.length > 0 ? z + w * (az * inv - z) : z;
    }
    return dst;
  };
  for (let it = 0; it < LOWPOLY_ITERATIONS; it++) {
    p = step(p, TAUBIN_LAMBDA);
    p = step(p, TAUBIN_MU);
  }
  const to = Float32Array.from(p);

  // Two triangles per quad, split along the quad's shorter diagonal in the low poly shape.
  const dist2 = (a: number, b: number): number => {
    const dx = to[a * 3] - to[b * 3];
    const dy = to[a * 3 + 1] - to[b * 3 + 1];
    const dz = to[a * 3 + 2] - to[b * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  const tris: number[] = [];
  const triVoxel: number[] = [];
  for (let q = 0, qi = 0; q < quads.length; q += 4, qi++) {
    const q0 = quads[q];
    const q1 = quads[q + 1];
    const q2 = quads[q + 2];
    const q3 = quads[q + 3];
    if (dist2(q0, q2) <= dist2(q1, q3)) tris.push(q0, q1, q2, q0, q2, q3);
    else tris.push(q0, q1, q3, q1, q2, q3);
    triVoxel.push(quadVoxel[qi], quadVoxel[qi]);
  }
  chiselLog("lowpoly_shape_built", { size: n, cubeCm: cubeCm, corners: count, tris: tris.length / 3 });
  return { from: from, to: to, tris: tris, triVoxel: triVoxel };
}

/** Face shade from a normal: the cube shades (top 100%, front/back 86%, sides 74%, bottom 70%) blended by direction. */
function shadeFor(nx: number, ny: number, nz: number): number {
  return nx * nx * 0.74 + nz * nz * 0.86 + ny * ny * (ny > 0 ? 1.0 : 0.7);
}

/**
 * Mesh of the figure at morph point t (0 = merged cubes, 1 = low poly). Flat-shaded triangles.
 * color null: each triangle takes its voxel's solution colour; otherwise one colour (the gold trophy).
 */
export function buildLowPolyMesh(shape: LowPolyShape, clues: PuzzleClues, t: number, color: vec4 | null): RenderMesh | null {
  const k = Math.max(0, Math.min(1, t));
  const triCount = Math.min(shape.tris.length / 3, Math.floor(MAX_VERTS / 3));
  if (triCount < shape.tris.length / 3) chiselLog("mesh_vertex_overflow", { mesh: "lowpoly", maxVerts: MAX_VERTS });
  if (triCount === 0) return null;
  const uv = tileUV(TILE_FLAT);
  const u = (uv.u0 + uv.u1) / 2;
  const v = (uv.v0 + uv.v1) / 2;
  const f = shape.from;
  const g = shape.to;
  const pos = (id: number, axis: number): number => f[id * 3 + axis] + (g[id * 3 + axis] - f[id * 3 + axis]) * k;
  const verts: number[] = [];
  const indices: number[] = [];
  for (let tri = 0; tri < triCount; tri++) {
    const a = shape.tris[tri * 3];
    const b = shape.tris[tri * 3 + 1];
    const c = shape.tris[tri * 3 + 2];
    const ax = pos(a, 0), ay = pos(a, 1), az = pos(a, 2);
    const bx = pos(b, 0), by = pos(b, 1), bz = pos(b, 2);
    const cx = pos(c, 0), cy = pos(c, 1), cz = pos(c, 2);
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len > 1e-9) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 1;
      nz = 0;
    }
    const s = shadeFor(nx, ny, nz);
    let r: number, gr: number, bl: number;
    if (color) {
      r = color.x;
      gr = color.y;
      bl = color.z;
    } else {
      const sc = clues.colors[shape.triVoxel[tri]];
      r = sc[0];
      gr = sc[1];
      bl = sc[2];
    }
    r *= s;
    gr *= s;
    bl *= s;
    verts.push(ax, ay, az, nx, ny, nz, u, v, r, gr, bl, 1);
    verts.push(bx, by, bz, nx, ny, nz, u, v, r, gr, bl, 1);
    verts.push(cx, cy, cz, nx, ny, nz, u, v, r, gr, bl, 1);
    indices.push(tri * 3, tri * 3 + 1, tri * 3 + 2);
  }
  const builder = new MeshBuilder([
    { name: "position", components: 3 },
    { name: "normal", components: 3, normalized: true },
    { name: "texture0", components: 2 },
    { name: "color", components: 4 },
  ]);
  builder.topology = MeshTopology.Triangles;
  builder.indexType = MeshIndexType.UInt16;
  builder.appendVerticesInterleaved(verts);
  builder.appendIndices(indices);
  if (!builder.isValid()) {
    chiselLog("mesh_invalid", { mesh: "lowpoly", verts: triCount * 3 });
    return null;
  }
  builder.updateMesh();
  return builder.getMesh();
}
