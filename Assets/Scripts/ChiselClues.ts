// ChiselClues.ts — per-puzzle clue computation for Chisel (3D nonogram).
// Owns: solution mask, solution colours and per-line clue tiles (X/Y/Z axes) for a PuzzleDef,
// cached in a module-level map keyed by def.id; countLine helper.
// Must NOT: touch the scene, hold player state, declare @component, or redefine shared types.

import { PuzzleClues, TILE_BLANK, tileFor } from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";

const GREY: [number, number, number] = [0.8, 0.8, 0.8];
const cache: Map<string, PuzzleClues> = new Map<string, PuzzleClues>();

/** Count of 1s and number of maximal runs of 1s in a line. */
export function countLine(values: number[]): { count: number; groups: number } {
  let count = 0;
  let groups = 0;
  let prev = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] === 1 ? 1 : 0;
    if (v === 1) {
      count++;
      if (prev === 0) {
        groups++;
      }
    }
    prev = v;
  }
  return { count: count, groups: groups };
}

function computeClues(def: PuzzleDef): PuzzleClues {
  const size = def.size;
  const total = size * size * size;
  const solution = new Uint8Array(total);
  const colors: [number, number, number][] = new Array(total);
  for (let i = 0; i < total; i++) {
    const ch = i < def.voxels.length ? def.voxels.charAt(i) : ".";
    const filled = ch !== "." && ch !== "_"; // "_" = void (no cube)
    solution[i] = filled ? 1 : 0;
    const pal = filled && def.palette ? def.palette[ch] : undefined;
    colors[i] = pal ? [pal[0], pal[1], pal[2]] : [GREY[0], GREY[1], GREY[2]];
  }

  const idx = (x: number, y: number, z: number): number => x + y * size + z * size * size;
  const tileX = new Uint8Array(size * size);
  const tileY = new Uint8Array(size * size);
  const tileZ = new Uint8Array(size * size);
  const line: number[] = new Array(size);
  const nn = size * size;
  // Lines whose clue is not in def.shown get a blank face (only the key clues are shown).
  const shown = (k: number): boolean => !def.shown || def.shown.charAt(k) !== "0";

  // Lines along X through (y, z): indexed y + z*size.
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) line[x] = solution[idx(x, y, z)];
      const r = countLine(line);
      tileX[y + z * size] = shown(y + z * size) ? tileFor(r.count, r.groups) : TILE_BLANK;
    }
  }
  // Lines along Y through (x, z): indexed x + z*size.
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) line[y] = solution[idx(x, y, z)];
      const r = countLine(line);
      tileY[x + z * size] = shown(nn + x + z * size) ? tileFor(r.count, r.groups) : TILE_BLANK;
    }
  }
  // Lines along Z through (x, y): indexed x + y*size.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) line[z] = solution[idx(x, y, z)];
      const r = countLine(line);
      tileZ[x + y * size] = shown(2 * nn + x + y * size) ? tileFor(r.count, r.groups) : TILE_BLANK;
    }
  }

  return { size: size, solution: solution, colors: colors, tileX: tileX, tileY: tileY, tileZ: tileZ };
}

/** Clues for a puzzle, computed once and cached by def.id. */
export function getClues(def: PuzzleDef): PuzzleClues {
  const hit = cache.get(def.id);
  if (hit) {
    return hit;
  }
  const clues = computeClues(def);
  cache.set(def.id, clues);
  return clues;
}
