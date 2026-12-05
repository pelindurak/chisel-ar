// ChiselState.ts — pure game state for Chisel (3D nonogram).
// Owns: per-puzzle cube state arrays (CUBE_PRESENT / CUBE_CHISELLED / CUBE_MARKED),
// active puzzle index, current tool mode, per-puzzle solved flags,
// the wrong-set from the last check(), and the applySolution test hook.
// Must NOT: touch the scene, create components, log, or hold references to any
// ScriptComponent. Plain class; every method is safe when activePuzzle === -1.

import { ChiselMode, CUBE_PRESENT, CUBE_CHISELLED, CUBE_MARKED, CUBE_VOID } from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";

export type ChiselActEvent = "cube_chiselled" | "cube_marked" | "cube_unmarked" | "cube_restored" | null;

export class ChiselState {
  defs: PuzzleDef[];
  activePuzzle: number = -1;
  mode: ChiselMode = "chisel";
  solved: boolean[];
  wrongSet: Set<number> = new Set<number>();

  private cubes: (Uint8Array | null)[];

  constructor(defs: PuzzleDef[]) {
    this.defs = defs || [];
    this.solved = [];
    this.cubes = [];
    for (let i = 0; i < this.defs.length; i++) {
      this.solved.push(false);
      this.cubes.push(null);
    }
  }

  private validIndex(i: number): boolean {
    return i >= 0 && i < this.defs.length;
  }

  /** Activates puzzle i. Prior progress is kept; wrongSet is cleared. */
  select(i: number): void {
    this.wrongSet = new Set<number>();
    if (!this.validIndex(i)) {
      this.activePuzzle = -1;
      return;
    }
    this.activePuzzle = i;
    this.getCubes(i);
  }

  /** Cube states for puzzle i, lazily created CUBE_PRESENT (CUBE_VOID for '_' voxels). Empty array for an invalid index. */
  getCubes(i: number): Uint8Array {
    if (!this.validIndex(i)) {
      return new Uint8Array(0);
    }
    let arr = this.cubes[i];
    if (!arr) {
      const n = this.defs[i].size;
      arr = new Uint8Array(n * n * n); // zero-filled == CUBE_PRESENT
      if (CUBE_PRESENT !== 0) {
        arr.fill(CUBE_PRESENT);
      }
      const vox = this.defs[i].voxels;
      for (let k = 0; k < arr.length && k < vox.length; k++) {
        if (vox.charAt(k) === "_") arr[k] = CUBE_VOID;
      }
      this.cubes[i] = arr;
    }
    return arr;
  }

  activeCubes(): Uint8Array | null {
    if (!this.validIndex(this.activePuzzle)) {
      return null;
    }
    return this.getCubes(this.activePuzzle);
  }

  activeDef(): PuzzleDef | null {
    if (!this.validIndex(this.activePuzzle)) {
      return null;
    }
    return this.defs[this.activePuzzle];
  }

  /**
   * Applies the current mode to cube `index` of the active puzzle. Restore brings back every chiselled
   * cube on the line through `index` along `lineAxis` (0 X, 1 Y, 2 Z; -1 = just this cube).
   * `count` = cubes changed.
   */
  act(index: number, lineAxis: number = -1): { changed: boolean; event: ChiselActEvent; count: number } {
    const none = { changed: false, event: null as ChiselActEvent, count: 0 };
    const cubes = this.activeCubes();
    if (!cubes || index < 0 || index >= cubes.length || Math.floor(index) !== index) {
      return none;
    }
    const s = cubes[index];
    let next = s;
    let event: ChiselActEvent = null;
    switch (this.mode) {
      case "chisel":
        if (s === CUBE_PRESENT) {
          next = CUBE_CHISELLED;
          event = "cube_chiselled";
        }
        break;
      case "mark":
        if (s === CUBE_PRESENT) {
          next = CUBE_MARKED;
          event = "cube_marked";
        } else if (s === CUBE_MARKED) {
          next = CUBE_PRESENT;
          event = "cube_unmarked";
        }
        break;
      case "restore":
        if (s === CUBE_CHISELLED) {
          const line = this.lineThrough(index, lineAxis);
          let count = 0;
          for (const i of line) {
            if (cubes[i] !== CUBE_CHISELLED) continue;
            cubes[i] = CUBE_PRESENT;
            this.wrongSet.delete(i);
            count++;
          }
          return { changed: true, event: "cube_restored", count: count };
        }
        break;
      default:
        // "move" — no-op
        break;
    }
    if (next === s) {
      return none;
    }
    cubes[index] = next;
    this.wrongSet.delete(index);
    return { changed: true, event: event, count: 1 };
  }

  /** Indices of the active puzzle's line through `index` along `axis` (0 X, 1 Y, 2 Z); [index] if axis < 0. */
  private lineThrough(index: number, axis: number): number[] {
    const def = this.activeDef();
    if (!def || axis < 0 || axis > 2) return [index];
    const n = def.size;
    const x = index % n;
    const y = Math.floor(index / n) % n;
    const z = Math.floor(index / (n * n));
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const cx = axis === 0 ? k : x;
      const cy = axis === 1 ? k : y;
      const cz = axis === 2 ? k : z;
      out.push(cx + cy * n + cz * n * n);
    }
    return out;
  }

  /** Compares the active puzzle against its solution. */
  check(): { wrong: number[]; solved: boolean } {
    const def = this.activeDef();
    const cubes = this.activeCubes();
    if (!def || !cubes) {
      this.wrongSet = new Set<number>();
      return { wrong: [], solved: false };
    }
    const solution = getClues(def).solution;
    const wrong: number[] = [];
    for (let i = 0; i < cubes.length; i++) {
      const inShape = solution[i] === 1;
      const chiselled = cubes[i] === CUBE_CHISELLED || cubes[i] === CUBE_VOID;
      if ((inShape && chiselled) || (!inShape && !chiselled)) {
        wrong.push(i);
      }
    }
    this.wrongSet = new Set<number>(wrong);
    const ok = wrong.length === 0;
    if (ok) {
      this.solved[this.activePuzzle] = true;
    }
    return { wrong: wrong, solved: ok };
  }

  /** Test hook: writes the solution into the active puzzle, then leaves `leaveWrong` errors. */
  applySolution(leaveWrong: number): void {
    this.wrongSet = new Set<number>();
    const def = this.activeDef();
    const cubes = this.activeCubes();
    if (!def || !cubes) {
      return;
    }
    const solution = getClues(def).solution;
    for (let i = 0; i < cubes.length; i++) {
      if (cubes[i] !== CUBE_VOID) cubes[i] = solution[i] === 1 ? CUBE_PRESENT : CUBE_CHISELLED;
    }
    let remaining = Math.max(0, Math.floor(leaveWrong || 0));
    for (let i = 0; i < cubes.length && remaining > 0; i++) {
      if (solution[i] !== 1 && cubes[i] !== CUBE_VOID) {
        cubes[i] = CUBE_PRESENT;
        remaining--;
      }
    }
    for (let i = 0; i < cubes.length && remaining > 0; i++) {
      if (solution[i] === 1) {
        cubes[i] = CUBE_CHISELLED;
        remaining--;
      }
    }
  }

  counts(): { present: number; chiselled: number; marked: number } {
    const out = { present: 0, chiselled: 0, marked: 0 };
    const cubes = this.activeCubes();
    if (!cubes) {
      return out;
    }
    for (let i = 0; i < cubes.length; i++) {
      const s = cubes[i];
      if (s === CUBE_VOID) {
        continue;
      }
      if (s === CUBE_CHISELLED) {
        out.chiselled++;
      } else if (s === CUBE_MARKED) {
        out.marked++;
      } else {
        out.present++;
      }
    }
    return out;
  }

  /** Drops puzzle i's progress: its cubes start fresh next time, and its solved flag is cleared. */
  resetPuzzle(i: number): void {
    if (!this.validIndex(i)) {
      return;
    }
    this.cubes[i] = null;
    this.solved[i] = false;
    if (i === this.activePuzzle) {
      this.wrongSet = new Set<number>();
    }
  }

  clearActive(): void {
    this.activePuzzle = -1;
    this.wrongSet = new Set<number>();
  }
}
