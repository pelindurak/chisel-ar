// ChiselTutorial.ts — the tutorial's steps (Chisel, 3D nonogram). Pure data + goal checks; not a @component.
// Owns: TUTORIAL_STEPS (card text, which tutorial block, glowing cubes, start state, goal) and
//   tutorialGoalMet(). Blocks live in ChiselPuzzleData.TUTORIAL_PUZZLES (generated and solver-checked
//   by devpost/puzzles/puzzles.py).
// Must NOT: touch the scene or hold runtime state. ChiselMain runs the flow.

import { TUTORIAL_PUZZLES } from "./ChiselPuzzleData";
import { CUBE_CHISELLED, CUBE_MARKED, CUBE_VOID, cubeIndex } from "./ChiselSceneContracts";

/** "x" = must be chiselled, "m" = must be marked, "k" = must not be chiselled. */
export type CubeGoal = "x" | "m" | "k";

export interface TutorialStep {
  /** Index into TUTORIAL_PUZZLES. */
  puzzle: number;
  /** Keep the previous step's block and progress instead of loading a fresh one. */
  keepBlock?: boolean;
  title: string;
  text: string;
  /** Cubes that glow. */
  highlight?: number[];
  /** Cubes already chiselled when the step starts (shown as ghosts in Restore). */
  startChiselled?: number[];
  /** cubes: every listed cube meets its goal. solve: the block matches its solution.
   *  rotate: the block was turned by rotateDeg. check: Check says the block is solved.
   *  flick: the solved trophy waits until a flick in empty space puts it away (last step; ChiselMain runs it). */
  goal: "cubes" | "solve" | "rotate" | "check" | "flick";
  cubes?: { i: number; g: CubeGoal }[];
}

export const TUTORIAL_ROTATE_DEG = 40;

function puzzleIndex(id: string): number {
  for (let i = 0; i < TUTORIAL_PUZZLES.length; i++) {
    if (TUTORIAL_PUZZLES[i].id === id) return i;
  }
  print("[Chisel] ChiselTutorial: missing tutorial puzzle " + id);
  return 0;
}

/** Index of cube x in the X row at (y, z) of tutorial puzzle `id`. */
function rowCube(id: string, x: number, y: number, z: number): number {
  return cubeIndex(x, y, z, TUTORIAL_PUZZLES[puzzleIndex(id)].size);
}

function rowGoals(id: string, y: number, z: number, goals: string): { i: number; g: CubeGoal }[] {
  const out: { i: number; g: CubeGoal }[] = [];
  for (let x = 0; x < goals.length; x++) {
    const g = goals.charAt(x);
    if (g === "x" || g === "m" || g === "k") out.push({ i: rowCube(id, x, y, z), g: g as CubeGoal });
  }
  return out;
}

/** Front-to-back (Z) line at (x, y) of tutorial puzzle `id`, z = 0 (back) .. size-1 (front). */
function zLine(id: string, x: number, y: number): number[] {
  const n = TUTORIAL_PUZZLES[puzzleIndex(id)].size;
  const out: number[] = [];
  for (let z = 0; z < n; z++) out.push(cubeIndex(x, y, z, n));
  return out;
}

export const TUTORIAL_PUZZLE_TROPHY = puzzleIndex("t_trophy");

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    puzzle: puzzleIndex("t_row3"),
    title: "Chisel",
    text: "Chisel is on. Pinch a glowing cube to pop it away.",
    highlight: [rowCube("t_row3", 0, 1, 1), rowCube("t_row3", 2, 1, 1)],
    goal: "cubes",
    cubes: rowGoals("t_row3", 1, 1, "x.x"),
  },
  {
    puzzle: puzzleIndex("t_row3"),
    title: "Mark",
    text: "Pinch Mark under the block, then pinch the glowing cubes to mark them as ones to keep. Pinch a marked cube again to unmark it.",
    highlight: [rowCube("t_row3", 0, 1, 1), rowCube("t_row3", 2, 1, 1)],
    goal: "cubes",
    cubes: rowGoals("t_row3", 1, 1, "m.m"),
  },
  {
    puzzle: puzzleIndex("t_groove"),
    title: "Restore",
    text: "Popped cubes by mistake? Pinch Restore, then pinch the see-through ghost at the front. Every popped cube in the line you point along comes back.",
    startChiselled: zLine("t_groove", 1, 1),
    goal: "cubes",
    cubes: zLine("t_groove", 1, 1).map((i) => ({ i: i, g: "k" as CubeGoal })),
  },
  {
    puzzle: puzzleIndex("t_zero"),
    title: "Numbers",
    text: "The number at the end of a row tells how many of its cubes belong to the shape. 0 means none do. Pinch Chisel and pop them all.",
    goal: "cubes",
    cubes: rowGoals("t_zero", 1, 2, "xxxx"),
  },
  {
    puzzle: puzzleIndex("t_full"),
    title: "Full row",
    text: "This row says 4 and has 4 cubes, so every cube belongs. Mark them all.",
    goal: "cubes",
    cubes: rowGoals("t_full", 1, 2, "mmmm"),
  },
  {
    puzzle: puzzleIndex("t_plain"),
    title: "Plain number",
    text: "A plain number means the cubes sit together in one group. 4 in a row of 5 can start at either end, but the middle 3 are always in it. Mark them.",
    goal: "cubes",
    cubes: rowGoals("t_plain", 2, 2, ".mmm."),
  },
  {
    puzzle: puzzleIndex("t_circle"),
    title: "Circled number",
    text: "A circle means two groups with a gap between them. A circled 2 in a row of 3 fits only one way: pop the middle cube and mark the ends.",
    goal: "cubes",
    cubes: rowGoals("t_circle", 1, 1, "mxm"),
  },
  {
    puzzle: puzzleIndex("t_square"),
    title: "Squared number",
    text: "A square means three or more groups. A squared 3 in a row of 5 fits only one way: pop the gaps and mark the rest.",
    goal: "cubes",
    cubes: rowGoals("t_square", 2, 2, "mxmxm"),
  },
  {
    puzzle: puzzleIndex("t_slab"),
    title: "Turn the block",
    text: "This block's numbers are on its edges. Pinch Move/Rotate, then pinch the block and turn your hand to look at its sides.",
    goal: "rotate",
  },
  {
    puzzle: puzzleIndex("t_slab"),
    keepBlock: true,
    title: "Lines cross",
    text: "Every cube sits in a row and a column, so one line helps solve the other. A blank face means that line has no hint. Pop the cubes that don't belong.",
    goal: "solve",
  },
  {
    puzzle: TUTORIAL_PUZZLE_TROPHY,
    title: "Check",
    text: "Solve this block, then pinch Check. Check says how many cubes are wrong and shows them. A wrong pop says nothing until you check.",
    goal: "check",
  },
  {
    puzzle: TUTORIAL_PUZZLE_TROPHY,
    keepBlock: true,
    title: "Put it away",
    text: "Pinch empty space and flick your hand to put a puzzle away. Your progress is kept. Flick now to send the trophy home.",
    goal: "flick",
  },
];

/** Whether a "cubes" or "solve" step's goal is met by the current cube states. */
export function tutorialGoalMet(step: TutorialStep, cubes: Uint8Array, solution: Uint8Array): boolean {
  if (step.goal === "cubes") {
    const list = step.cubes || [];
    for (let k = 0; k < list.length; k++) {
      const s = cubes[list[k].i];
      const g = list[k].g;
      if (g === "x" && s !== CUBE_CHISELLED) return false;
      if (g === "m" && s !== CUBE_MARKED) return false;
      if (g === "k" && (s === CUBE_CHISELLED || s === CUBE_VOID)) return false;
    }
    return list.length > 0;
  }
  if (step.goal === "solve") {
    for (let i = 0; i < cubes.length; i++) {
      if (cubes[i] === CUBE_VOID) continue;
      const gone = cubes[i] === CUBE_CHISELLED;
      if ((solution[i] === 1) === gone) return false;
    }
    return true;
  }
  return false;
}
