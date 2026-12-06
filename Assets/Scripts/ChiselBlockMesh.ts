// ChiselBlockMesh.ts — MeshBuilder geometry for Chisel (3D nonogram).
// Owns: building the voxel block mesh (bevelled cubes, clue tiles, state colours), the pulsing
// highlight-ring overlay, the chiselled-ghost mesh, and the solved-statue mesh. Pure functions:
// a new MeshBuilder per call, returns RenderMesh (or null when there is nothing to draw).
// Must NOT: be a @component, touch the scene, hold runtime state, or mutate inputs.
//
// Geometry: mesh centred on the grid centre. Voxel (x,y,z) centre (local cm) =
// ((x+0.5-size/2)*cubeCm, (y+0.5-size/2)*cubeCm, (z+0.5-size/2)*cubeCm).
// index = x + y*size + z*size*size; y up; +Z is the front (toward the viewer).
// Vertex layout: position(3), normal(3), texture0(2), color(4). Triangles, UInt16 indices.
//
// v2 cube (spec at a 4 cm cube): 0.25 cm gap between cubes, 0.3 cm bevel. Only exposed faces are
// drawn; each is an inner quad carrying the clue tile plus a ring of 4 bevel trapezoids that slope
// down to half the bevel depth, so neighbouring rings of one cube meet and close the shape. The ring
// has its own vertex colours (inner edge -> outer edge). Material: ChiselCube shader,
// colour = mix(vertexColour, inkColor, atlasAlpha).

import {
  PuzzleClues,
  BlockMeshOpts,
  BlockMeshes,
  CubeLook,
  CUBE_CHISELLED,
  CUBE_MARKED,
  CUBE_VOID,
  TILE_BLANK,
  TILE_FLAT,
  tileUV,
  chiselLog,
} from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";

const FLOATS_PER_VERT = 12;
const MAX_VERTS = 65532; // UInt16 index limit, multiple of 4

/** Gap between neighbouring cubes as a fraction of the grid pitch (0.25 cm at a 4 cm cube). */
export const CUBE_GAP_FRAC = 0.25 / 4.25;
/** Bevel width as a fraction of the drawn cube (0.3 cm on a 4 cm cube). */
export const CUBE_BEVEL_FRAC = 0.3 / 4;

type V3 = [number, number, number];

/** Face table: normal n, texture-up `up`, texture-right r = cross(up, n), per-face shade. */
interface FaceDef {
  dx: number;
  dy: number;
  dz: number;
  n: V3;
  up: V3;
  r: V3;
  shade: number;
}

function cross3(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function makeFace(n: V3, up: V3, shade: number): FaceDef {
  return { dx: n[0], dy: n[1], dz: n[2], n: n, up: up, r: cross3(up, n), shade: shade };
}

// Order matches PickResult.face: 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z.
// Shade (v2): top 100%, front/back 86%, sides 74%, bottom 70%.
const FACES: FaceDef[] = [
  makeFace([1, 0, 0], [0, 1, 0], 0.74),
  makeFace([-1, 0, 0], [0, 1, 0], 0.74),
  makeFace([0, 1, 0], [0, 0, -1], 1.0),
  makeFace([0, -1, 0], [0, 0, -1], 0.7),
  makeFace([0, 0, 1], [0, 1, 0], 0.86),
  makeFace([0, 0, -1], [0, 1, 0], 0.86),
];

/** Linear blend of two colours (all four channels). */
export function lerpColor(a: vec4, b: vec4, t: number): vec4 {
  const k = Math.max(0, Math.min(1, t));
  return new vec4(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, a.w + (b.w - a.w) * k);
}

const WHITE = new vec4(1, 1, 1, 1);
/** Gap plug colour: black reads as see-through on Specs, but still hides what is behind the gap. */
const PLUG = new vec4(0, 0, 0, 1);

function shaded(c: vec4, s: number): vec4 {
  return new vec4(c.x * s, c.y * s, c.z * s, c.w);
}

function blankUV(): [number, number] {
  const uv = tileUV(TILE_BLANK);
  return [(uv.u0 + uv.u1) / 2, (uv.v0 + uv.v1) / 2];
}

/** Accumulates interleaved vertices + indices, then builds a RenderMesh. */
class FaceBatch {
  verts: number[] = [];
  indices: number[] = [];
  vertCount = 0;
  overflow = false;

  /**
   * Emit one quad p0..p3 (a loop around its edge). Winding is fixed up so the front side faces `nrm`.
   * uvs: 8 numbers (u,v per corner); cols: 4 colours.
   */
  quad(p: V3[], nrm: V3, uvs: number[], cols: vec4[]): void {
    if (this.vertCount + 4 > MAX_VERTS) {
      this.overflow = true;
      return;
    }
    for (let i = 0; i < 4; i++) {
      const c = cols[i];
      this.verts.push(p[i][0], p[i][1], p[i][2], nrm[0], nrm[1], nrm[2], uvs[i * 2], uvs[i * 2 + 1], c.x, c.y, c.z, c.w);
    }
    const e1: V3 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const e2: V3 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const cr = cross3(e1, e2);
    const b = this.vertCount;
    if (cr[0] * nrm[0] + cr[1] * nrm[1] + cr[2] * nrm[2] >= 0) {
      this.indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    } else {
      this.indices.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    this.vertCount += 4;
  }

  /** Flat square face of half-size h around cube centre c, one tile, one colour. */
  flatFace(c: V3, h: number, f: FaceDef, tile: number, col: vec4): void {
    const uv = tileUV(tile);
    const sr = [-1, 1, 1, -1];
    const su = [-1, -1, 1, 1];
    const pts: V3[] = [];
    for (let i = 0; i < 4; i++) pts.push(facePoint(c, f, h, sr[i] * h, su[i] * h));
    this.quad(pts, f.n, [uv.u0, uv.v0, uv.u1, uv.v0, uv.u1, uv.v1, uv.u0, uv.v1], [col, col, col, col]);
  }

  /**
   * Bevelled face: inner quad (tile, faceCol) at the face plane inset by b, plus 4 ring trapezoids
   * sloping to the outline at depth b/2 inset b/2. ringOnly = emit just the ring (overlay).
   */
  bevelFace(c: V3, h: number, b: number, f: FaceDef, tile: number, faceCol: vec4, ringIn: vec4, ringOut: vec4, ringOnly: boolean): void {
    const hi = h - b; // inner half-size, on the face plane
    const ho = h - b / 2; // outer half-size, at depth b/2
    if (!ringOnly) {
      const uv = tileUV(tile);
      const sr = [-1, 1, 1, -1];
      const su = [-1, -1, 1, 1];
      const pts: V3[] = [];
      for (let i = 0; i < 4; i++) pts.push(facePoint(c, f, h, sr[i] * hi, su[i] * hi));
      this.quad(pts, f.n, [uv.u0, uv.v0, uv.u1, uv.v0, uv.u1, uv.v1, uv.u0, uv.v1], [faceCol, faceCol, faceCol, faceCol]);
    }
    const buv = blankUV();
    const ruv = [buv[0], buv[1], buv[0], buv[1], buv[0], buv[1], buv[0], buv[1]];
    const cols = [ringIn, ringIn, ringOut, ringOut];
    // Edges: (side along r or up, sign). d = edge direction in the face plane, t = along the edge.
    for (let e = 0; e < 4; e++) {
      const alongR = e % 2 === 0;
      const sgn = e < 2 ? 1 : -1;
      const pts: V3[] = [
        edgePoint(c, f, h, alongR, sgn, hi, -hi),
        edgePoint(c, f, h, alongR, sgn, hi, hi),
        edgePoint(c, f, h - b / 2, alongR, sgn, ho, ho),
        edgePoint(c, f, h - b / 2, alongR, sgn, ho, -ho),
      ];
      const d = alongR ? f.r : f.up;
      const nx = f.n[0] + d[0] * sgn;
      const ny = f.n[1] + d[1] * sgn;
      const nz = f.n[2] + d[2] * sgn;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      this.quad(pts, [nx / len, ny / len, nz / len], ruv, cols);
    }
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
    if (!builder.isValid() || this.verts.length !== this.vertCount * FLOATS_PER_VERT) {
      chiselLog("mesh_invalid", { mesh: label, verts: this.vertCount });
      return null;
    }
    builder.updateMesh();
    return builder.getMesh();
  }
}

/**
 * Black, two-sided plug on the boundary between two present cubes (face f of the cube at c), so the
 * 0.25 cm gap does not show geometry from deeper in the block at an angle. ext[0..3] = half-extent
 * toward -r, +r, -up, +up.
 */
function addPlug(batch: FaceBatch, c: V3, f: FaceDef, depth: number, ext: number[]): void {
  const buv = blankUV();
  const uvs = [buv[0], buv[1], buv[0], buv[1], buv[0], buv[1], buv[0], buv[1]];
  const pts: V3[] = [
    facePoint(c, f, depth, -ext[0], -ext[2]),
    facePoint(c, f, depth, ext[1], -ext[2]),
    facePoint(c, f, depth, ext[1], ext[3]),
    facePoint(c, f, depth, -ext[0], ext[3]),
  ];
  const cols = [PLUG, PLUG, PLUG, PLUG];
  batch.quad(pts, f.n, uvs, cols);
  batch.quad(pts, [-f.n[0], -f.n[1], -f.n[2]], uvs, cols);
}

/** c + n*depth + r*kr + up*ku. */
function facePoint(c: V3, f: FaceDef, depth: number, kr: number, ku: number): V3 {
  return [
    c[0] + f.n[0] * depth + f.r[0] * kr + f.up[0] * ku,
    c[1] + f.n[1] * depth + f.r[1] * kr + f.up[1] * ku,
    c[2] + f.n[2] * depth + f.r[2] * kr + f.up[2] * ku,
  ];
}

/** Point on a face edge: `across` along the edge's side axis (r or up, signed), `along` on the other axis. */
function edgePoint(c: V3, f: FaceDef, depth: number, alongR: boolean, sgn: number, across: number, along: number): V3 {
  return alongR ? facePoint(c, f, depth, sgn * across, along) : facePoint(c, f, depth, along, sgn * across);
}

function voxelCentre(i: number, size: number, cubeCm: number): number {
  return (i + 0.5 - size / 2) * cubeCm;
}

function faceTile(f: FaceDef, x: number, y: number, z: number, size: number, clues: PuzzleClues): number {
  if (f.dx !== 0) return clues.tileX[y + z * size];
  if (f.dy !== 0) return clues.tileY[x + z * size];
  return clues.tileZ[x + y * size];
}

function towardSolution(c: vec4, sc: number[], t: number): vec4 {
  if (t <= 0) return c;
  return new vec4(c.x + (sc[0] - c.x) * t, c.y + (sc[1] - c.y) * t, c.z + (sc[2] - c.z) * t, c.w + (1 - c.w) * t);
}

/**
 * Block meshes: every voxel whose state is not CHISELLED/VOID, exposed faces only (neighbour outside
 * the grid or CHISELLED/VOID). fixedTile TILE_FLAT draws flat, gapless faces (merged solve look);
 * otherwise cubes are bevelled with gaps. Highlighted cubes' rings also go into highlightRings.
 */
export function buildBlockMesh(def: PuzzleDef, cubes: Uint8Array, clues: PuzzleClues, opts: BlockMeshOpts): BlockMeshes {
  const size = def.size;
  const cubeCm = opts.cubeCm;
  const bevelled = opts.fixedTile !== TILE_FLAT;
  const mT = Math.max(0, Math.min(1, opts.mergeT || 0));
  const h = bevelled ? (cubeCm * (1 - CUBE_GAP_FRAC * (1 - mT))) / 2 : cubeCm / 2;
  const b = h * 2 * CUBE_BEVEL_FRAC * (1 - mT);
  const batch = new FaceBatch();
  const rings = new FaceBatch();
  const solAll = Math.max(0, Math.min(1, opts.solutionColorT));
  // Colour wave: row y turns between solAll = y/(size+1) and (y+2)/(size+1).
  const solFor = (y: number): number =>
    opts.colorWave ? Math.max(0, Math.min(1, (solAll * (size + 1) - y) / 2)) : solAll;
  const present = (x: number, y: number, z: number): boolean => {
    if (x < 0 || y < 0 || z < 0 || x >= size || y >= size || z >= size) return false;
    const st = cubes[x + y * size + z * size * size];
    return st !== CUBE_CHISELLED && st !== CUBE_VOID;
  };

  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        const state = cubes[index];
        if (state === CUBE_CHISELLED || state === CUBE_VOID) continue;
        if (opts.hiddenSet && opts.hiddenSet.has(index)) continue; // drawn by an effect for now

        const wrong = !!opts.wrongSet && opts.wrongSet.has(index);
        const hovered = !wrong && index === opts.hoverIndex;
        const lit = !wrong && !hovered && !!opts.highlightSet && !!opts.highlightRing && opts.highlightSet.has(index);
        const look: CubeLook = wrong ? opts.wrong : state === CUBE_MARKED ? opts.marked : opts.base;
        let face = look.face;
        let ringIn = look.ringIn;
        let ringOut = look.ringOut;
        if (hovered) {
          face = lerpColor(face, WHITE, opts.hoverWhiten);
          ringIn = opts.hoverRing;
          ringOut = opts.hoverRing;
        } else if (lit) {
          ringIn = opts.highlightRing as vec4;
          ringOut = opts.highlightRing as vec4;
        }
        const solT = solFor(y);
        if (solT > 0) {
          const sc = clues.colors[index];
          face = towardSolution(face, sc, solT);
          ringIn = towardSolution(ringIn, sc, solT);
          ringOut = towardSolution(ringOut, sc, solT);
        }

        const c: V3 = [voxelCentre(x, size, cubeCm), voxelCentre(y, size, cubeCm), voxelCentre(z, size, cubeCm)];

        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nx = x + f.dx;
          const ny = y + f.dy;
          const nz = z + f.dz;
          const outside = nx < 0 || ny < 0 || nz < 0 || nx >= size || ny >= size || nz >= size;
          if (!outside && present(nx, ny, nz)) {
            // Hidden face. Plug the gap once per pair (from the + side), bevelled look only.
            if (bevelled && (fi === 0 || fi === 2 || fi === 4)) {
              const half = cubeCm / 2;
              // Reach across a crossing gap only where the cube continues that way; stop at the surface otherwise.
              const ext = [
                present(x - f.r[0], y - f.r[1], z - f.r[2]) ? half : h,
                present(x + f.r[0], y + f.r[1], z + f.r[2]) ? half : h,
                present(x - f.up[0], y - f.up[1], z - f.up[2]) ? half : h,
                present(x + f.up[0], y + f.up[1], z + f.up[2]) ? half : h,
              ];
              addPlug(batch, [voxelCentre(x, size, cubeCm), voxelCentre(y, size, cubeCm), voxelCentre(z, size, cubeCm)], f, half, ext);
            }
            continue;
          }
          const tile = opts.fixedTile >= 0 ? opts.fixedTile : faceTile(f, x, y, z, size, clues);
          const fc = shaded(face, f.shade);
          if (!bevelled) {
            batch.flatFace(c, h, f, tile, fc);
            continue;
          }
          batch.bevelFace(c, h, b, f, tile, fc, ringIn, ringOut, false);
          if (lit) rings.bevelFace(c, h, b, f, tile, fc, ringIn, ringOut, true);
        }
      }
    }
  }
  return { block: batch.build("block"), highlightRings: rings.build("highlight_rings") };
}

/**
 * One cube centred on the origin, all 6 faces, blank tiles, the block's face shades (pop effect,
 * chips, dust). bevelled: the block's cube look (sideCm is the grid pitch, gap and bevel inset);
 * flat: a plain box sideCm wide.
 */
export function buildSingleCubeMesh(
  sideCm: number,
  face: vec4,
  ringIn: vec4,
  ringOut: vec4,
  bevelled: boolean,
  tiles: number[] | null = null
): RenderMesh | null {
  const h = bevelled ? (sideCm * (1 - CUBE_GAP_FRAC)) / 2 : sideCm / 2;
  const b = h * 2 * CUBE_BEVEL_FRAC;
  const batch = new FaceBatch();
  const c: V3 = [0, 0, 0];
  for (let fi = 0; fi < 6; fi++) {
    const f = FACES[fi];
    const fc = shaded(face, f.shade);
    const tile = tiles ? tiles[fi] : TILE_BLANK;
    if (bevelled) batch.bevelFace(c, h, b, f, tile, fc, ringIn, ringOut, false);
    else batch.flatFace(c, h, f, tile, fc);
  }
  return batch.build("single_cube");
}

/** The clue tile on each of cube (x, y, z)'s 6 faces, in face order (+X, -X, +Y, -Y, +Z, -Z). */
export function cubeFaceTiles(clues: PuzzleClues, x: number, y: number, z: number): number[] {
  const out: number[] = [];
  for (let fi = 0; fi < 6; fi++) out.push(faceTile(FACES[fi], x, y, z, clues.size, clues));
  return out;
}

/** Statue plinth (v2): marble slab this tall (cm)... */
export const PLINTH_HEIGHT_CM = 1.2;
/** ...and this much wider than the statue's grid (cm, in total). */
export const PLINTH_EXTRA_CM = 1.5;
/** Width of the plinth's bevelled top edge (cm), which carries the ring colour. */
export const PLINTH_BEVEL_CM = 0.35;
/** Width of the flat lit outline around the plinth top (hovered statue, trophy) (cm). */
export const PLINTH_HALO_CM = 0.6;

/**
 * Plinth slab: a square box `sideCm` wide and `heightCm` tall, centred on X/Z, from y = 0 up to
 * y = heightCm. The top is an inner quad in `body` with a bevelled edge in `ring` (lit on hover,
 * gold under the trophy); the sides are `body` with the cube face shades. No bottom face.
 * haloCm > 0 adds a flat outline of that width in `ring` around the top edge (the lit look).
 */
export function buildPlinthMesh(sideCm: number, heightCm: number, bevelCm: number, body: vec4, ring: vec4, haloCm: number = 0): RenderMesh | null {
  const batch = new FaceBatch();
  const buv = blankUV();
  const uvs = [buv[0], buv[1], buv[0], buv[1], buv[0], buv[1], buv[0], buv[1]];
  const o = sideCm / 2; // outer half-size
  const i = o - bevelCm; // inner half-size of the top
  const top = heightCm;
  const edge = heightCm - bevelCm / 2; // where the bevel meets the sides
  const topCol = shaded(body, 1.0);
  batch.quad([[-i, top, -i], [i, top, -i], [i, top, i], [-i, top, i]], [0, 1, 0], uvs, [topCol, topCol, topCol, topCol]);
  // Four sides: (axis, sign, shade). Bevel trapezoid on top of each side.
  const sides: [number, number, number][] = [
    [0, 1, 0.74],
    [0, -1, 0.74],
    [2, 1, 0.86],
    [2, -1, 0.86],
  ];
  for (let s = 0; s < sides.length; s++) {
    const axis = sides[s][0];
    const sgn = sides[s][1];
    const sideCol = shaded(body, sides[s][2]);
    // p(a, b, y): a along the side's normal axis, b along the other horizontal axis.
    const p = (a: number, b: number, y: number): V3 => (axis === 0 ? [a, y, b] : [b, y, a]);
    const n: V3 = axis === 0 ? [sgn, 0, 0] : [0, 0, sgn];
    const nb: V3 = axis === 0 ? [sgn * 0.7071, 0.7071, 0] : [0, 0.7071, sgn * 0.7071];
    batch.quad([p(sgn * i, -i, top), p(sgn * i, i, top), p(sgn * o, o, edge), p(sgn * o, -o, edge)], nb, uvs, [ring, ring, ring, ring]);
    batch.quad([p(sgn * o, -o, edge), p(sgn * o, o, edge), p(sgn * o, o, 0), p(sgn * o, -o, 0)], n, uvs, [sideCol, sideCol, sideCol, sideCol]);
    if (haloCm > 0) {
      const g = o + haloCm;
      batch.quad([p(sgn * o, -o, edge), p(sgn * o, o, edge), p(sgn * g, g, edge), p(sgn * g, -g, edge)], [0, 1, 0], uvs, [ring, ring, ring, ring]);
    }
  }
  return batch.build("plinth");
}

/**
 * Ghost mesh (C5): all 6 faces of every CUBE_CHISELLED voxel, shrunk to 0.92*cubeCm, no shade.
 * clues non-null: faces carry their clue tiles (the ghost material inks them cream); null: TILE_FLAT.
 */
export function buildGhostMesh(
  cubes: Uint8Array,
  size: number,
  cubeCm: number,
  color: vec4,
  hoverIndex: number,
  hoverColor: vec4,
  clues: PuzzleClues | null
): RenderMesh | null {
  const h = (cubeCm * 0.92) / 2;
  const batch = new FaceBatch();
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        if (cubes[index] !== CUBE_CHISELLED) continue;
        const col = index === hoverIndex ? hoverColor : color;
        const c: V3 = [voxelCentre(x, size, cubeCm), voxelCentre(y, size, cubeCm), voxelCentre(z, size, cubeCm)];
        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          batch.flatFace(c, h, f, clues ? faceTile(f, x, y, z, size, clues) : TILE_FLAT, col);
        }
      }
    }
  }
  return batch.build("ghost");
}

/**
 * Statue mesh: exposed faces of solution voxels (neighbour outside grid or not in solution).
 * color null -> clues.colors[index] with alpha 1. Same per-face shade as the block.
 * ring non-null: crisp bevelled cubes with gaps (the block's cube shape), bevel ring in `ring`;
 * null: flat, gapless faces.
 */
export function buildStatueMesh(clues: PuzzleClues, cubeCm: number, color: vec4 | null, tile: number, ring: vec4 | null = null): RenderMesh | null {
  const size = clues.size;
  const sol = clues.solution;
  const bevelled = !!ring;
  const h = bevelled ? (cubeCm * (1 - CUBE_GAP_FRAC)) / 2 : cubeCm / 2;
  const b = h * 2 * CUBE_BEVEL_FRAC;
  const present = (x: number, y: number, z: number): boolean =>
    x >= 0 && y >= 0 && z >= 0 && x < size && y < size && z < size && sol[x + y * size + z * size * size] === 1;
  const batch = new FaceBatch();
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = x + y * size + z * size * size;
        if (sol[index] !== 1) continue;
        let col: vec4;
        if (color) {
          col = color;
        } else {
          const sc = clues.colors[index];
          col = new vec4(sc[0], sc[1], sc[2], 1);
        }
        const c: V3 = [voxelCentre(x, size, cubeCm), voxelCentre(y, size, cubeCm), voxelCentre(z, size, cubeCm)];
        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nx = x + f.dx;
          const ny = y + f.dy;
          const nz = z + f.dz;
          if (present(nx, ny, nz)) {
            // Hidden face. Bevelled look: plug the gap once per pair (from the + side), as in the block.
            if (bevelled && (fi === 0 || fi === 2 || fi === 4)) {
              const half = cubeCm / 2;
              const ext = [
                present(x - f.r[0], y - f.r[1], z - f.r[2]) ? half : h,
                present(x + f.r[0], y + f.r[1], z + f.r[2]) ? half : h,
                present(x - f.up[0], y - f.up[1], z - f.up[2]) ? half : h,
                present(x + f.up[0], y + f.up[1], z + f.up[2]) ? half : h,
              ];
              addPlug(batch, c, f, half, ext);
            }
            continue;
          }
          if (bevelled) {
            batch.bevelFace(c, h, b, f, tile, shaded(col, f.shade), ring as vec4, ring as vec4, false);
          } else {
            batch.flatFace(c, h, f, tile, shaded(col, f.shade));
          }
        }
      }
    }
  }
  return batch.build("statue");
}
