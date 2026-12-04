/**
 * ChiselVoxelPick.ts — pure helper module (NOT a @component).
 *
 * Owns:
 *   - pickVoxel(): Amanatides-Woo voxel DDA in GRID units. The grid occupies
 *     [0,size]^3; voxel (x,y,z) spans [x,x+1]x[y,y+1]x[z,z+1];
 *     index = cubeIndex(x,y,z,size) = x + y*size + z*size*size.
 *   - worldRayToGrid(): converts a world-space ray into grid units given the
 *     block root's inverse world matrix (block mesh centred on its root).
 *
 * Must not:
 *   - touch the scene, create components, log per-frame, or hold state.
 *   - know anything about cube states: solidity is supplied by the caller.
 *
 * Face codes (face the ray ENTERED the hit voxel through):
 *   0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z; -1 if the ray origin is inside that voxel.
 */

import { PickResult, cubeIndex } from "./ChiselSceneContracts";

const EPS = 1e-9;

/** Face code for entering a voxel while stepping along `axis` with sign `step`. */
function entryFace(axis: number, step: number): number {
  // Travelling +axis enters through the voxel's -axis face (odd code);
  // travelling -axis enters through the +axis face (even code).
  return step > 0 ? axis * 2 + 1 : axis * 2;
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function pickVoxel(
  origin: vec3,
  dir: vec3,
  size: number,
  isSolid: (index: number) => boolean
): PickResult | null {
  if (!(size > 0)) return null;

  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  if (Math.abs(d[0]) < EPS && Math.abs(d[1]) < EPS && Math.abs(d[2]) < EPS) return null;

  // ---- slab test against [0,size]^3
  let tEnter = -Infinity;
  let tExit = Infinity;
  let enterAxis = -1;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < EPS) {
      if (o[a] < 0 || o[a] > size) return null;
      continue;
    }
    let t0 = (0 - o[a]) / d[a];
    let t1 = (size - o[a]) / d[a];
    if (t0 > t1) {
      const tmp = t0;
      t0 = t1;
      t1 = tmp;
    }
    if (t0 > tEnter) {
      tEnter = t0;
      enterAxis = a;
    }
    if (t1 < tExit) tExit = t1;
  }
  if (tExit < 0 || tEnter > tExit) return null;

  const startsInside = tEnter <= 0;
  const tStart = startsInside ? 0 : tEnter;

  // ---- starting voxel
  const v = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const p = o[a] + d[a] * tStart;
    v[a] = clampInt(Math.floor(p), 0, size - 1);
  }
  // Entering through the max face along the entry axis lands exactly on `size`;
  // clamp above handles it. Entering through min face with float error below 0 likewise.

  const step = [0, 0, 0];
  const tMax = [Infinity, Infinity, Infinity];
  const tDelta = [Infinity, Infinity, Infinity];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < EPS) continue;
    step[a] = d[a] > 0 ? 1 : -1;
    tDelta[a] = 1 / Math.abs(d[a]);
    const boundary = step[a] > 0 ? v[a] + 1 : v[a];
    tMax[a] = (boundary - o[a]) / d[a];
  }

  let face = startsInside || enterAxis < 0 ? -1 : entryFace(enterAxis, step[enterAxis]);

  const maxSteps = 3 * size + 3;
  for (let i = 0; i < maxSteps; i++) {
    const index = cubeIndex(v[0], v[1], v[2], size);
    if (isSolid(index)) {
      return { x: v[0], y: v[1], z: v[2], index: index, face: face };
    }

    // advance along the axis with the nearest boundary
    let axis = 0;
    if (tMax[1] < tMax[axis]) axis = 1;
    if (tMax[2] < tMax[axis]) axis = 2;
    if (tMax[axis] === Infinity) return null;
    if (tMax[axis] > tExit + EPS) return null;

    v[axis] += step[axis];
    if (v[axis] < 0 || v[axis] >= size) return null;
    tMax[axis] += tDelta[axis];
    face = entryFace(axis, step[axis]);
  }
  return null;
}

export function worldRayToGrid(
  invWorld: mat4,
  originWorld: vec3,
  dirWorld: vec3,
  cubeCm: number,
  size: number
): { origin: vec3; dir: vec3 } {
  const originLocal = invWorld.multiplyPoint(originWorld);
  const dirLocal = invWorld.multiplyDirection(dirWorld);
  const inv = 1 / cubeCm;
  const half = size / 2;
  return {
    origin: originLocal.uniformScale(inv).add(new vec3(half, half, half)),
    dir: dirLocal.uniformScale(inv),
  };
}
