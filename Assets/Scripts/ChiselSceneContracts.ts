// ChiselSceneContracts.ts — shared type surface for Chisel (3D nonogram).
// Owns: modes, cube states, atlas tile helpers, slot/furniture layout constants,
// shared interfaces (PuzzleClues, PickResult, BlockMeshOpts, StatuePose, SolveTargets),
// pure pose math and the [Chisel] structured logger.
// Must NOT: import any component, touch the scene, or hold runtime state.

export type ChiselMode = "chisel" | "mark" | "restore" | "move";
export const CHISEL_MODES: ChiselMode[] = ["chisel", "mark", "restore", "move"];

/** Per-cube state stored in ChiselState's Uint8Array per puzzle. */
export const CUBE_PRESENT = 0;
export const CUBE_CHISELLED = 1;
export const CUBE_MARKED = 2;

export const LOG_TAG = "[Chisel]";
/** Structured log: prints `[Chisel] {"event":..., ...data}`. */
export function chiselLog(event: string, data?: { [k: string]: any }): void {
  const payload: { [k: string]: any } = { event: event };
  if (data) {
    for (const k in data) {
      payload[k] = data[k];
    }
  }
  print(LOG_TAG + " " + JSON.stringify(payload));
}

// ---------------------------------------------------------------- grid indexing
/** index = x + y*size + z*size*size; y up; z toward viewer (front = +Z). */
export function cubeIndex(x: number, y: number, z: number, size: number): number {
  return x + y * size + z * size * size;
}
export function indexToXYZ(index: number, size: number): { x: number; y: number; z: number } {
  const x = index % size;
  const y = Math.floor(index / size) % size;
  const z = Math.floor(index / (size * size));
  return { x: x, y: y, z: z };
}

// ---------------------------------------------------------------- atlas tiles
/** Assets/Textures/ChiselNumbers.png: 1024x1024, 8x8 tiles of 128 px, row 0 at the TOP. */
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;
export const ATLAS_INSET = 1.5 / 1024;
export const TILE_BLANK = 39; // bevelled blank face (numbers hidden)
export const TILE_FLAT = 40; // flat blank (merged / statue look)
export const MAX_CLUE = 12;

/** style 0 = plain (0 or 1 group), 1 = circle (2 groups), 2 = square (3+ groups). */
export function tileFor(clue: number, groups: number): number {
  const style = groups <= 1 ? 0 : groups === 2 ? 1 : 2;
  const c = Math.max(0, Math.min(MAX_CLUE, clue));
  return c * 3 + style;
}

/** UV rect of a tile, inset to avoid bleeding. v is flipped (row 0 is the top of the image). */
export function tileUV(tile: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  return {
    u0: col / ATLAS_COLS + ATLAS_INSET,
    u1: (col + 1) / ATLAS_COLS - ATLAS_INSET,
    v1: 1 - row / ATLAS_ROWS - ATLAS_INSET, // top edge of tile
    v0: 1 - (row + 1) / ATLAS_ROWS + ATLAS_INSET, // bottom edge of tile
  };
}

// ---------------------------------------------------------------- shared data shapes
/** Output of ChiselClues.getClues(def) — cached per puzzle id. */
export interface PuzzleClues {
  size: number;
  /** 1 if voxel belongs to the solution shape, else 0. Length size^3. */
  solution: Uint8Array;
  /** Solution colour [r,g,b] 0..1 per voxel index (grey 0.8 for non-shape voxels). Length size^3. */
  colors: [number, number, number][];
  /** Tile for the line along X through (y,z): indexed y + z*size. */
  tileX: Uint8Array;
  /** Tile for the line along Y through (x,z): indexed x + z*size. */
  tileY: Uint8Array;
  /** Tile for the line along Z through (x,y): indexed x + y*size. */
  tileZ: Uint8Array;
}

/** ChiselVoxelPick result. face: 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z (the face the ray entered through), -1 if origin inside. */
export interface PickResult {
  x: number;
  y: number;
  z: number;
  index: number;
  face: number;
}

/** Options for ChiselBlockMesh.buildBlockMesh. */
export interface BlockMeshOpts {
  cubeCm: number;
  /** -1 = per-face clue tiles; otherwise a fixed tile for every face (TILE_BLANK / TILE_FLAT). */
  fixedTile: number;
  baseColor: vec4;
  markedColor: vec4;
  wrongColor: vec4;
  hoverColor: vec4;
  /** Voxel index under the hover ray, -1 = none. */
  hoverIndex: number;
  /** Voxel indices highlighted as wrong after Check, or null. */
  wrongSet: Set<number> | null;
  /** 0 = state colours, 1 = solution palette colours (lerped per vertex). */
  solutionColorT: number;
}

/** World pose of a statue's grid CENTRE, and the cube size it is displayed at. */
export interface StatuePose {
  pos: vec3;
  rot: quat;
  cubeCm: number;
}

/** Arguments to ChiselSolveAnimator.play. */
export interface SolveTargets {
  hoverPos: vec3;
  hoverRot: quat; // current rotation is kept while rising; used only if block is not upright
  uprightRot: quat;
  targetPos: vec3;
  targetRot: quat;
  targetScale: number;
}

/** Payload of ChiselBlockController.onCubeActed. */
export interface CubeActEvent {
  x: number;
  y: number;
  z: number;
  index: number;
}

// ---------------------------------------------------------------- sizing rules
export function cubeCmFor(size: number, baseBlockWidthCm: number = 24, minCubeCm: number = 4): number {
  return Math.max(minCubeCm, baseBlockWidthCm / size);
}
export function statueCubeCmFor(size: number, maxCm: number = 5, footprintCm: number = 16): number {
  return Math.min(maxCm, footprintCm / size);
}

// ---------------------------------------------------------------- layout (WORLD cm, eye at origin, floor y=-180 = the Sunlit Room preview floor)
export const FLOOR_Y = -180;

export interface FurnitureSpec {
  name: string;
  kind: "shelf" | "dining" | "coffee";
  /** World position of the base centre (grounded, min-Y at floor). */
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

export const FURNITURE: FurnitureSpec[] = [
  // Placed on free floor in the Sunlit Room preview (walls at x -275 / +210, z +24 / -500; sofa in front of
  // the start point, round coffee table at (0,-300), TV sideboard on the back wall, rattan chair by the window).
  // Shelf A: left wall, just past the sofa. Shelf B: right wall, before the window.
  // Dining table: open floor along the left wall, past shelf A. Coffee table: open floor by the window.
  { name: "ChiselShelf_A", kind: "shelf", x: -255, y: FLOOR_Y, z: -155, yawDeg: 90, sizeX: 90, sizeY: 140, sizeZ: 35 },
  { name: "ChiselShelf_B", kind: "shelf", x: 190, y: FLOOR_Y, z: -105, yawDeg: -90, sizeX: 90, sizeY: 140, sizeZ: 35 },
  { name: "ChiselCoffeeTable", kind: "coffee", x: 165, y: FLOOR_Y, z: -262, yawDeg: 90, sizeX: 100, sizeY: 42, sizeZ: 55 },
  { name: "ChiselDiningTable", kind: "dining", x: -218, y: FLOOR_Y, z: -292, yawDeg: 90, sizeX: 140, sizeY: 75, sizeZ: 90 },
];

/** Shelf board top heights in shelf-local cm (boards 2 cm thick). */
export const SHELF_BOARD_TOPS = [46, 92, 138];
export const SHELF_BOARD_THICK_CM = 2;
export const TABLE_TOP_THICK_CM = 4;

/** Slot surface points (WORLD cm): statue base sits at y; yawDeg turns the statue's +Z front toward the room centre. */
export const SLOTS: { x: number; y: number; z: number; yawDeg: number }[] = [
  { x: -255, y: -42, z: -155, yawDeg: 90 }, // 0 house  - shelf A top
  { x: -255, y: -88, z: -155, yawDeg: 90 }, // 1 apple  - shelf A middle
  { x: 190, y: -42, z: -105, yawDeg: -90 }, // 2 mushroom - shelf B top
  { x: 190, y: -88, z: -105, yawDeg: -90 }, // 3 duck   - shelf B middle
  { x: 165, y: -138, z: -262, yawDeg: -32 }, // 4 cactus - coffee table
  { x: -218, y: -105, z: -257, yawDeg: 40 }, // 5 cat    - dining table near end
  { x: -218, y: -105, z: -327, yawDeg: 40 }, // 6 elephant - dining table far end
];

export function getSlotPose(slot: number): { pos: vec3; yawDeg: number } {
  const s = SLOTS[Math.max(0, Math.min(SLOTS.length - 1, slot))];
  return { pos: new vec3(s.x, s.y, s.z), yawDeg: s.yawDeg };
}

// ---------------------------------------------------------------- pose math
export const DEG2RAD = Math.PI / 180;

export function yawQuat(yawDeg: number): quat {
  return quat.angleAxis(yawDeg * DEG2RAD, vec3.up());
}

/**
 * Pose for the active block in front of the user (summon + solve hover).
 * Camera-forward yaw only, world up. Block's local +Z (solution front, rotated by frontYawDeg) faces the user.
 * cubeCm*size <= 24 -> centre (0,-drop,-dist) relative to camera; larger blocks move back in proportion so they keep the same framing.
 */
export function computeBlockPose(
  camPos: vec3,
  camLookDir: vec3,
  size: number,
  cubeCm: number,
  distanceCm: number,
  dropCm: number,
  frontYawDeg: number
): { pos: vec3; rot: quat } {
  let fx = camLookDir.x;
  let fz = camLookDir.z;
  const len = Math.sqrt(fx * fx + fz * fz);
  if (len < 1e-4) {
    fx = 0;
    fz = -1;
  } else {
    fx /= len;
    fz /= len;
  }
  const half = (size * cubeCm) / 2;
  // Keep the same framing as the 24 cm block (front face at distanceCm - 12) for every size, so a big
  // block and its button row stay inside the view: the front face moves back in proportion to the block.
  const k = Math.max(1, half / 12);
  const front = (distanceCm - 12) * k;
  const d = front + half;
  const pos = new vec3(camPos.x + fx * d, camPos.y - dropCm * (d / distanceCm), camPos.z + fz * d);
  // local +Z must point back toward the camera: (sin t, 0, cos t) = (-fx, 0, -fz)
  const yaw = Math.atan2(-fx, -fz) + frontYawDeg * DEG2RAD;
  return { pos: pos, rot: quat.angleAxis(yaw, vec3.up()) };
}

/** World look direction (-Z of the camera transform). */
export function cameraLookDir(cameraObject: SceneObject): vec3 {
  return cameraObject.getTransform().getWorldRotation().multiplyVec3(new vec3(0, 0, -1));
}

// ---------------------------------------------------------------- scene root names (authored by bootstrap)
export const ROOT_MAIN = "ChiselMain";
export const ROOT_FURNITURE = "Stand-in Furniture";
export const ROOT_SILHOUETTES = "ChiselSilhouettes";
export const ROOT_BLOCK = "ChiselBlock";
export const ROOT_SOLVE = "ChiselSolveAnimator";
export const ROOT_TOOLBAR = "ChiselToolbar";
export const ROOT_TOAST = "ChiselToast";
export const ROOT_START_HINT = "ChiselStartHint";
