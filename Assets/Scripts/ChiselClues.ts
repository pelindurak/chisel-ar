// ChiselClues.ts — per-puzzle clue computation for Chisel (3D nonogram).
// Owns: solution mask, solution colours and per-line clue tiles (X/Y/Z axes) for a PuzzleDef,
// cached in a module-level map keyed by def.id; countLine helper.
// Must NOT: touch the scene, hold player state, declare @component, or redefine shared types.

import { PuzzleClues, TILE_BLANK, tileFor } from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";

const GREY: [number, number, number] = [0.8, 0.8, 0.8];
const cache: Map<string, PuzzleClues> = new Map<string, PuzzleClues>();

/** Solved colours darker than this CIE L* are lifted to it (dark reads as see-through on Specs). */
export const MIN_SOLVED_LSTAR = 60;

// sRGB (0..1) <-> CIE L*a*b* (D65).
const WX = 0.95047;
const WZ = 1.08883;
const toLin = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const labF = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const labFInv = (t: number): number => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27));

/** CIE L* of an sRGB colour (0..100). */
export function lightnessOf(rgb: [number, number, number]): number {
  const y = 0.2126729 * toLin(rgb[0]) + 0.7151522 * toLin(rgb[1]) + 0.072175 * toLin(rgb[2]);
  return 116 * labF(y) - 16;
}

/** The colour with its L* raised to at least `minL`, keeping a* and b* (hue and chroma); clamped to sRGB. */
export function liftLightness(rgb: [number, number, number], minL: number): [number, number, number] {
  const r = toLin(rgb[0]);
  const g = toLin(rgb[1]);
  const b = toLin(rgb[2]);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WX;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / WZ;
  const L = 116 * labF(y) - 16;
  if (L >= minL) return [rgb[0], rgb[1], rgb[2]];
  const A = 500 * (labF(x) - labF(y));
  const B = 200 * (labF(y) - labF(z));
  const fy = (minL + 16) / 116;
  const X = labFInv(fy + A / 500) * WX;
  const Y = labFInv(fy);
  const Z = labFInv(fy - B / 200) * WZ;
  const lr = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  const lg = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z;
  const lb = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  const out = (c: number): number => Math.max(0, Math.min(1, toSrgb(Math.max(0, c))));
  return [out(lr), out(lg), out(lb)];
}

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
    colors[i] = pal ? liftLightness([pal[0], pal[1], pal[2]], MIN_SOLVED_LSTAR) : [GREY[0], GREY[1], GREY[2]];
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
