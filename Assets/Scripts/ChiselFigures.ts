// ChiselFigures.ts — the finished 3D figure of each solved puzzle (Chisel, 3D nonogram).
// Owns: a registry of AI-generated figure prefabs keyed by puzzle id (figureIds[i] <-> figurePrefabs[i]), filled in
//   onAwake, and spawnFigure(), which puts a figure under a parent, standing on the bottom of the puzzle's grid and
//   scaled to fit it. The solve morph, the solved statues, inspect mode and the gold trophy use it.
// A puzzle without a prefab has no figure (callers fall back to the voxel low poly shape, ChiselLowPoly).
// Host: scene-root SceneObject 'ChiselFigures', above the components that use it.
// @inputs: figureIds, figurePrefabs, figureYawDeg, figureSizeCm, fitFrac.
// Must NOT: call sibling components or hold game state.

import { WORLD_RENDER_ORDER, chiselLog } from "./ChiselSceneContracts";

@component
export class ChiselFigures extends BaseScriptComponent {
  @input
  @hint("Puzzle id of each figure prefab below (same order), e.g. house, apple, _tutorial_trophy")
  figureIds: string[] = [];

  @input
  @hint("Figure prefabs (generated GLBs), one per id above")
  figurePrefabs: ObjectPrefab[] = [];

  @input
  @hint("Turn of each figure about the vertical axis (degrees, same order as the ids; missing = 0). The GLBs face the user (+Z); 90 turns one to face +X (the user's right), like the duck puzzle")
  figureYawDeg: number[] = [];

  @input
  @hint("Largest side of the figure GLBs as imported (cm): every GLB is normalized to this")
  figureSizeCm: number = 10;

  @input
  @hint("A figure's largest side as a fraction of its puzzle's grid width")
  fitFrac: number = 0.95;

  private static instance: ChiselFigures | null = null;
  private byId = new Map<string, ObjectPrefab>();
  private yawById = new Map<string, number>();

  onAwake(): void {
    ChiselFigures.instance = this;
    const n = Math.min(this.figureIds.length, this.figurePrefabs.length);
    for (let i = 0; i < n; i++) {
      if (this.figurePrefabs[i]) this.byId.set(this.figureIds[i], this.figurePrefabs[i]);
      this.yawById.set(this.figureIds[i], i < this.figureYawDeg.length ? this.figureYawDeg[i] : 0);
    }
    chiselLog("figures_ready", { count: this.byId.size });
  }

  static has(id: string): boolean {
    const lib = ChiselFigures.instance;
    return !!lib && lib.byId.has(id);
  }

  /**
   * Spawns puzzle `id`'s figure under `parent` (whose origin is the grid centre, as for the block and statues),
   * standing on the grid's bottom and fitted to a grid `extentCm` wide. Returns the figure's root (its local
   * scale is the fitted scale: multiply it to grow or shrink the figure), or null if the puzzle has no figure.
   */
  static spawnFigure(id: string, parent: SceneObject, extentCm: number): SceneObject | null {
    const lib = ChiselFigures.instance;
    const prefab = lib ? lib.byId.get(id) : undefined;
    if (!lib || !prefab) return null;
    const root = global.scene.createSceneObject("Figure_" + id);
    root.setParent(parent);
    const obj = prefab.instantiate(root);
    if (!obj) {
      root.destroy();
      return null;
    }
    setRenderOrderDeep(obj, WORLD_RENDER_ORDER);
    const s = (extentCm * lib.fitFrac) / Math.max(0.01, lib.figureSizeCm);
    const t = root.getTransform();
    t.setLocalPosition(new vec3(0, -extentCm / 2, 0));
    t.setLocalRotation(quat.angleAxis(((lib.yawById.get(id) || 0) * Math.PI) / 180, vec3.up()));
    t.setLocalScale(new vec3(s, s, s));
    return root;
  }
}

function setRenderOrderDeep(obj: SceneObject, order: number): void {
  const visuals = obj.getComponents("Component.RenderMeshVisual") as RenderMeshVisual[];
  for (let i = 0; i < visuals.length; i++) visuals[i].setRenderOrder(order);
  for (let i = 0; i < obj.getChildrenCount(); i++) setRenderOrderDeep(obj.getChild(i), order);
}
