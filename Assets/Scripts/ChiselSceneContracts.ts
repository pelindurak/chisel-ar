// ChiselSceneContracts.ts — shared type surface for Chisel (3D nonogram).
// Owns: modes, cube states, atlas tile helpers,
// shared interfaces (PuzzleClues, PickResult, BlockMeshOpts, StatuePose, SolveTargets),
// pure pose math and the [Chisel] structured logger.
// Must NOT: import any component, touch the scene, or hold runtime state.

export type ChiselMode = "chisel" | "mark" | "restore" | "move";
export const CHISEL_MODES: ChiselMode[] = ["chisel", "mark", "restore", "move"];

/** Per-cube state stored in ChiselState's Uint8Array per puzzle. */
export const CUBE_PRESENT = 0;
export const CUBE_CHISELLED = 1;
export const CUBE_MARKED = 2;
/** No cube at all (voxel '_' in tutorial rows / slabs): never drawn, picked, ghosted or checked. */
export const CUBE_VOID = 3;

/**
 * Render order of every solid world mesh (statues, plinths, trophy, arrow, the puzzle block and its rings and
 * ghosts, cube effects, 3D titles). They draw before the glass UI (render order 0 and up), which doesn't write
 * depth: drawn after it, a mesh far behind a panel would cover it. UI text ignores the meshes' depth, so UI far out
 * in the room (the trophy's "Tutorial" label) is hidden while a block is out (ChiselTutorialStatue.setGuideHidden).
 */
export const WORLD_RENDER_ORDER = -1;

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
/**
 * Assets/Textures/chisel-numbers-atlas.png: 1536x1024, white on transparent, 6 cols x 4 rows of
 * 256 px, row 0 at the TOP. Row 0 plain 0-5, row 1 circled 0-5, row 2 squared 0-5, row 3 blank.
 * The ChiselCube shader draws colour = mix(vertexColour, inkColor, atlasAlpha).
 */
export const ATLAS_COLS = 6;
export const ATLAS_ROWS = 4;
export const ATLAS_INSET_U = 1.5 / 1536;
export const ATLAS_INSET_V = 1.5 / 1024;
export const TILE_BLANK = 18; // numbers hidden (bevelled cube, no number)
export const TILE_FLAT = 19; // flat merged look (solve merge, statues, title): no bevel
export const MAX_CLUE = 5;

/** style 0 = plain (0 or 1 group), 1 = circle (2 groups), 2 = square (3+ groups). */
export function tileFor(clue: number, groups: number): number {
  const style = groups <= 1 ? 0 : groups === 2 ? 1 : 2;
  const c = Math.max(0, Math.min(MAX_CLUE, clue));
  return style * ATLAS_COLS + c;
}

/** UV rect of a tile, inset to avoid bleeding. v is flipped (row 0 is the top of the image). */
export function tileUV(tile: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  return {
    u0: col / ATLAS_COLS + ATLAS_INSET_U,
    u1: (col + 1) / ATLAS_COLS - ATLAS_INSET_U,
    v1: 1 - row / ATLAS_ROWS - ATLAS_INSET_V, // top edge of tile
    v0: 1 - (row + 1) / ATLAS_ROWS + ATLAS_INSET_V, // bottom edge of tile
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

/** One cube state's look: face colour (shaded per face) and bevel ring colours (inner edge -> outer edge). */
export interface CubeLook {
  face: vec4;
  ringIn: vec4;
  ringOut: vec4;
}

/** Options for ChiselBlockMesh.buildBlockMesh. */
export interface BlockMeshOpts {
  cubeCm: number;
  /** -1 = per-face clue tiles; otherwise a fixed tile for every face (TILE_BLANK / TILE_FLAT). TILE_FLAT also drops bevels and gaps. */
  fixedTile: number;
  base: CubeLook; // C1 marble
  marked: CubeLook; // C3
  wrong: CubeLook; // C4
  /** C2: hovered cube's face goes this far toward white (0..1); its ring takes hoverRing. */
  hoverWhiten: number;
  hoverRing: vec4;
  /** Voxel index under the hover ray, -1 = none. */
  hoverIndex: number;
  /** Voxel indices highlighted as wrong after Check, or null. */
  wrongSet: Set<number> | null;
  /** C6: cubes a tutorial step points at get this ring colour (and go in the pulsing ring overlay), or null. */
  highlightSet?: Set<number> | null;
  highlightRing?: vec4;
  /** 0 = state colours, 1 = solution palette colours (lerped per vertex). */
  solutionColorT: number;
  /** Solve (M6): 0..1 closes the gaps and flattens the bevels of the bevelled look. */
  mergeT?: number;
  /** Solve (M6): solutionColorT sweeps up the block as a wave, bottom row first. */
  colorWave?: boolean;
}

/** buildBlockMesh output: the block, plus the bevel rings of highlighted cubes for the pulsing overlay. */
export interface BlockMeshes {
  block: RenderMesh | null;
  highlightRings: RenderMesh | null;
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
  /** PickResult face the ray entered through (0 +X .. 5 -Z), -1 if unknown. */
  face: number;
}

/** Grid axis (0 X, 1 Y, 2 Z) of the line you point along when entering through `face`; Z if unknown. */
export function lineAxisForFace(face: number): number {
  return face >= 0 && face < 6 ? Math.floor(face / 2) : 2;
}

// ---------------------------------------------------------------- sizing rules
export function cubeCmFor(size: number, baseBlockWidthCm: number = 24, minCubeCm: number = 4): number {
  return Math.max(minCubeCm, baseBlockWidthCm / size);
}
export function statueCubeCmFor(size: number, maxCm: number = 5, footprintCm: number = 16): number {
  return Math.min(maxCm, footprintCm / size);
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
export const ROOT_SILHOUETTES = "ChiselSilhouettes";
export const ROOT_BLOCK = "ChiselBlock";
export const ROOT_SOLVE = "ChiselSolveAnimator";
export const ROOT_TOOLBAR = "ChiselToolbar";
export const ROOT_TOAST = "ChiselToast";
export const ROOT_START_HINT = "ChiselStartHint";
