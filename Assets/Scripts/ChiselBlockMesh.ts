// ChiselBlockMesh.ts — MeshBuilder geometry for Chisel (3D nonogram).
// Owns: building the voxel block mesh (exposed faces, clue tiles, state colours),
// the chiselled-ghost mesh, and the solved-statue mesh. Pure functions: a new
// MeshBuilder per call, returns RenderMesh (or null when there is nothing to draw).
// Must NOT: be a @component, touch the scene, hold runtime state, or mutate inputs.
//
// Geometry: mesh centred on the grid centre. Voxel (x,y,z) centre (local cm) =
// ((x+0.5-size/2)*cubeCm, (y+0.5-size/2)*cubeCm, (z+0.5-size/2)*cubeCm).
// index = x + y*size + z*size*size; y up; +Z is the front (toward the viewer).
// Vertex layout: position(3), normal(3), texture0(2), color(4). Triangles, UInt16 indices.

import { PuzzleClues, BlockMeshOpts, CUBE_CHISELLED, CUBE_MARKED, CUBE_VOID, TILE_FLAT, tileUV, chiselLog } from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";

const FLOATS_PER_VERT = 12;
const MAX_VERTS = 65532; // UInt16 index limit, multiple of 4

/** Face table: normal n, texture-up `up`, texture-right r = cross(up, n), per-face shade. */
interface FaceDef {
  dx: number;
  dy: number;
  dz: number;
  n: [number, number, number];
  up: [number, number, number];
  r: [number, number, number];
  shade: number;
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function makeFace(n: [number, number, number], up: [number, number, number], shade: number): FaceDef {
  return { dx: n[0], dy: n[1], dz: n[2], n: n, up: up, r: cross3(up, n), shade: shade };
}

// Order matches PickResult.face: 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z.
const FACES: FaceDef[] = [
  makeFace([1, 0, 0], [0, 1, 0], 0.9),
  makeFace([-1, 0, 0], [0, 1, 0], 0.9),
  makeFace([0, 1, 0], [0, 0, -1], 1.0),
  makeFace([0, -1, 0], [0, 0, -1], 0.8),
  makeFace([0, 0, 1], [0, 1, 0], 0.95),
  makeFace([0, 0, -1], [0, 1, 0], 0.95),
];

/** Linear blend of two colours (all four channels). */
export function lerpColor(a: vec4, b: vec4, t: number): vec4 {
  const k = Math.max(0, Math.min(1, t));
  return new vec4(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, a.w + (b.w - a.w) * k);
}

/** Accumulates interleaved vertices + indices, then builds a RenderMesh. */
class FaceBatch {
  verts: number[] = [];
  indices: number[] = [];
  vertCount = 0;
  overflow = false;

  /**
   * Emit one quad. Corners c + n*h ± r*h ± up*h. Order (-r-up),(+r-up),(+r+up),(-r+up) with
   * triangles (0,1,2)(0,2,3): (v1-v0) x (v2-v0) ∝ r x up = n, so CCW seen from outside.
   */
  addFace(cx: number, cy: number, cz: number, h: number, f: FaceDef, tile: number, r: number, g: number, b: number, a: number): void {
    if (this.vertCount + 4 > MAX_VERTS) {
      this.overflow = true;
      return;
    }
    const uv = tileUV(tile);
    const n = f.n;
    const rv = f.r;
    const up = f.up;
    const fx = cx + n[0] * h;
    const fy = cy + n[1] * h;
    const fz = cz + n[2] * h;
    const sr = [-1, 1, 1, -1];
    const su = [-1, -1, 1, 1];
    const us = [uv.u0, uv.u1, uv.u1, uv.u0];
    const vs = [uv.v0, uv.v0, uv.v1, uv.v1];
    for (let i = 0; i < 4; i++) {
      const kr = sr[i] * h;
      const ku = su[i] * h;
      this.verts.push(
        fx + rv[0] * kr + up[0] * ku,
        fy + rv[1] * kr + up[1] * ku,
        fz + rv[2] * kr + up[2] * ku,
        n[0],
        n[1],
        n[2],
        us[i],
        vs[i],
        r,
        g,
        b,
        a
      );
    }
    const base = this.vertCount;
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertCount += 4;
  }

  build(label: string): RenderMesh | null {
    if (this.overflow) {
      chiselLog("mesh_vertex_overflow", { mesh: label, maxVerts: MAX_VERTS });
    }
    if (this.vertCount === 0) {
      return null;
    }
    const builder = new MeshBuilder([
      { name: "position", components: 3 },
      { name: "normal", components: 3, normalized: true },
      { name: "texture0", components: 2 },
      { name: "color", components: 4 },
    ]);
    builder.topology = MeshTopology.Triangles;
    builder.indexType = MeshIndexType.UInt16;
    builder.appendVerticesInterleaved(this.verts);
    builder.appendIndices(this.indices);
    if (!builder.isValid()) {
      chiselLog("mesh_invalid", { mesh: label, verts: this.vertCount });
      return null;
    }
    builder.updateMesh();
    return builder.getMesh();
  }
}

function voxelCentre(i: number, size: number, cubeCm: number): number {
  return (i + 0.5 - size / 2) * cubeCm;
}

function faceTile(f: FaceDef, x: number, y: number, z: number, size: number, clues: PuzzleClues): number {
  if (f.dx !== 0) return clues.tileX[y + z * size];
  if (f.dy !== 0) return clues.tileY[x + z * size];
  return clues.tileZ[x + y * size];
}

/**
 * Block mesh: every voxel whose state != CUBE_CHISELLED, exposed faces only
 * (neighbour outside the grid or CHISELLED). null if no faces.
 */
export function buildBlockMesh(def: PuzzleDef, cubes: Uint8Array, clues: PuzzleClues, opts: BlockMeshOpts): RenderMesh | null {
  const size = def.size;
  const cubeCm = opts.cubeCm;
  const h = cubeCm / 2;
  const batch = new FaceBatch();
  const solT = Math.max(0, Math.min(1, opts.solutionColorT));

  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        const state = cubes[index];
        if (state === CUBE_CHISELLED || state === CUBE_VOID) continue;

        let c: vec4;
        if (opts.wrongSet && opts.wrongSet.has(index)) c = opts.wrongColor;
        else if (index === opts.hoverIndex) c = opts.hoverColor;
        else if (state === CUBE_MARKED) c = opts.markedColor;
        else if (opts.highlightSet && opts.highlightColor && opts.highlightSet.has(index)) c = opts.highlightColor;
        else c = opts.baseColor;

        let r = c.x;
        let g = c.y;
        let b = c.z;
        let a = c.w;
        if (solT > 0) {
          const sc = clues.colors[index];
          r = r + (sc[0] - r) * solT;
          g = g + (sc[1] - g) * solT;
          b = b + (sc[2] - b) * solT;
          a = a + (1 - a) * solT;
        }

        const cx = voxelCentre(x, size, cubeCm);
        const cy = voxelCentre(y, size, cubeCm);
        const cz = voxelCentre(z, size, cubeCm);

        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nx = x + f.dx;
          const ny = y + f.dy;
          const nz = z + f.dz;
          const outside = nx < 0 || ny < 0 || nz < 0 || nx >= size || ny >= size || nz >= size;
          if (!outside) {
            const ns = cubes[nx + ny * size + nz * size * size];
            if (ns !== CUBE_CHISELLED && ns !== CUBE_VOID) continue;
          }
          const tile = opts.fixedTile >= 0 ? opts.fixedTile : faceTile(f, x, y, z, size, clues);
          batch.addFace(cx, cy, cz, h, f, tile, r * f.shade, g * f.shade, b * f.shade, a);
        }
      }
    }
  }
  return batch.build("block");
}

/** Ghost mesh: all 6 faces of every CUBE_CHISELLED voxel, shrunk to 0.92*cubeCm, TILE_FLAT, no shade. */
export function buildGhostMesh(cubes: Uint8Array, size: number, cubeCm: number, color: vec4, hoverIndex: number, hoverColor: vec4): RenderMesh | null {
  const h = (cubeCm * 0.92) / 2;
  const batch = new FaceBatch();
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        if (cubes[index] !== CUBE_CHISELLED) continue;
        const c = index === hoverIndex ? hoverColor : color;
        const cx = voxelCentre(x, size, cubeCm);
        const cy = voxelCentre(y, size, cubeCm);
        const cz = voxelCentre(z, size, cubeCm);
        for (let fi = 0; fi < 6; fi++) {
          batch.addFace(cx, cy, cz, h, FACES[fi], TILE_FLAT, c.x, c.y, c.z, c.w);
        }
      }
    }
  }
  return batch.build("ghost");
}

/**
 * Statue mesh: exposed faces of solution voxels (neighbour outside grid or not in solution).
 * color null -> clues.colors[index] with alpha 1. Same per-face shade as the block.
 */
export function buildStatueMesh(clues: PuzzleClues, cubeCm: number, color: vec4 | null, tile: number): RenderMesh | null {
  const size = clues.size;
  const sol = clues.solution;
  const h = cubeCm / 2;
  const batch = new FaceBatch();
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        if (sol[index] !== 1) continue;
        let r: number, g: number, b: number, a: number;
        if (color) {
          r = color.x;
          g = color.y;
          b = color.z;
          a = color.w;
        } else {
          const sc = clues.colors[index];
          r = sc[0];
          g = sc[1];
          b = sc[2];
          a = 1;
        }
        const cx = voxelCentre(x, size, cubeCm);
        const cy = voxelCentre(y, size, cubeCm);
        const cz = voxelCentre(z, size, cubeCm);
        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nx = x + f.dx;
          const ny = y + f.dy;
          const nz = z + f.dz;
          const outside = nx < 0 || ny < 0 || nz < 0 || nx >= size || ny >= size || nz >= size;
          if (!outside && sol[nx + ny * size + nz * size * size] === 1) continue;
          batch.addFace(cx, cy, cz, h, f, tile, r * f.shade, g * f.shade, b * f.shade, a);
        }
      }
    }
  }
  return batch.build("statue");
}
