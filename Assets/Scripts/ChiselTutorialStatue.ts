// ChiselTutorialStatue.ts — the "Tutorial" statue (Chisel, 3D nonogram).
// Owns: a grey trophy silhouette that spawns in front of the user when the Lens starts, its box collider and
//   IK Interactable (pinch to start the tutorial), a floating "Tutorial" label above it and a bobbing voxel
//   arrow pointing down at it. When the tutorial is finished the trophy turns gold.
// Host: scene-root authored SceneObject 'ChiselTutorialStatue' carrying this script.
// @inputs: silhouetteMaterial, solvedMaterial, silhouetteColor, arrowColor, labelText, spawn offsets.
// Must NOT: run the tutorial itself (it only reports picks) or subscribe IK events in onAwake.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event";
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider";
import { TUTORIAL_PUZZLES, PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildStatueMesh } from "./ChiselBlockMesh";
import { PuzzleClues, StatuePose, TILE_FLAT, chiselLog, statueCubeCmFor, yawQuat } from "./ChiselSceneContracts";
import { TUTORIAL_PUZZLE_TROPHY } from "./ChiselTutorial";
import { addRoundedRect, addText, createChild, getCameraWorldPos, yawTowardCamera, Z_LIFT } from "./UIKitHelpers";

// Down-pointing arrow in the XY plane (rows top to bottom), one cube thick.
const ARROW_ROWS = ["...#...", "...#...", "...#...", "#######", ".#####.", "..###..", "...#..."];

function arrowDef(): PuzzleDef {
  const n = ARROW_ROWS.length;
  const v: string[] = [];
  for (let i = 0; i < n * n * n; i++) v.push(".");
  for (let r = 0; r < n; r++) {
    for (let x = 0; x < n; x++) {
      if (ARROW_ROWS[r].charAt(x) === "#") v[x + (n - 1 - r) * n + 3 * n * n] = "a";
    }
  }
  return { id: "_tutorial_arrow", name: "Arrow", size: n, voxels: v.join(""), shown: "", palette: { a: [1, 1, 1] }, frontYawDeg: 0 };
}

@component
export class ChiselTutorialStatue extends BaseScriptComponent {
  @input silhouetteMaterial: Material;
  @input solvedMaterial: Material;
  @input
  @widget(new ColorWidget())
  silhouetteColor: vec4 = new vec4(0.82, 0.84, 0.88, 0.6);
  @input
  @widget(new ColorWidget())
  arrowColor: vec4 = new vec4(1.0, 0.8, 0.45, 1.0);
  @input labelText: string = "Tutorial";
  @input
  @hint("Label text size (font units, not cm)")
  labelTextSize: number = 60;
  @input
  @widget(new ColorWidget())
  labelPanelColor: vec4 = new vec4(1.0, 0.8, 0.45, 0.55);
  @input
  @widget(new ColorWidget())
  labelTextColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0);
  @input statueCubeMaxCm: number = 5;
  @input statueFootprintCm: number = 12;
  @input minPinchColliderCm: number = 14;
  @input
  @hint("Spawn point relative to the user at Lens start: forward, right and down (cm)")
  spawnForwardCm: number = 110;
  @input spawnRightCm: number = 22;
  @input spawnDropCm: number = 24;
  @input
  @hint("Arrow cube size (cm)")
  arrowCubeCm: number = 1.0;

  private pickedEvent: Event<void> = new Event<void>();
  /** The statue was pinched (only while pickable). */
  public readonly onPicked: PublicApi<void> = this.pickedEvent.publicApi();

  private statueObj!: SceneObject;
  private visual!: RenderMeshVisual;
  private collider!: ColliderComponent;
  private interactable!: Interactable;
  private arrowObj!: SceneObject;
  private labelObj!: SceneObject;
  private clues!: PuzzleClues;
  private cubeCm = 3;
  private extent = 16;
  private spawned = false;
  private solved = false;
  private active = false;
  private pickable = true;
  private time = 0;

  onAwake(): void {
    const root = this.getSceneObject();
    const def = TUTORIAL_PUZZLES[TUTORIAL_PUZZLE_TROPHY];
    this.clues = getClues(def);
    this.cubeCm = statueCubeCmFor(def.size, this.statueCubeMaxCm, this.statueFootprintCm);
    this.extent = def.size * this.cubeCm;

    this.statueObj = global.scene.createSceneObject("Statue_tutorial");
    this.statueObj.setParent(root);
    const visualObj = global.scene.createSceneObject("Visual");
    visualObj.setParent(this.statueObj);
    this.visual = visualObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    this.collider = this.statueObj.createComponent("Physics.ColliderComponent") as ColliderComponent;
    const box = Shape.createBoxShape();
    const side = Math.max(this.extent, this.minPinchColliderCm);
    box.size = new vec3(side, side, side);
    this.collider.shape = box;
    this.collider.fitVisual = false;
    this.interactable = this.statueObj.createComponent(Interactable.getTypeName()) as Interactable;
    this.applyLook();

    // Arrow: a small voxel arrow pointing down at the trophy.
    this.arrowObj = global.scene.createSceneObject("TutorialArrow");
    this.arrowObj.setParent(root);
    const arrowVisual = this.arrowObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    const arrowMesh = buildStatueMesh(getClues(arrowDef()), this.arrowCubeCm, this.arrowColor, TILE_FLAT);
    if (arrowMesh) arrowVisual.mesh = arrowMesh;
    if (this.solvedMaterial) arrowVisual.mainMaterial = this.solvedMaterial;

    // Floating label above the arrow.
    this.labelObj = createChild("TutorialLabel", root);
    addRoundedRect(this.labelObj, new vec2(13, 5), 1.4, this.labelPanelColor, 0);
    const textObj = createChild("TutorialLabelText", this.labelObj, Z_LIFT);
    addText(textObj, this.labelText, this.labelTextSize, 12, 4.5, this.labelTextColor, 1);

    root.enabled = true;
    this.setChildrenEnabled(false); // shown once spawned in front of the user
    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  private onStart(): void {
    this.interactable.onTriggerEnd.add(() => this.pick());
  }

  private setChildrenEnabled(on: boolean): void {
    this.statueObj.enabled = on;
    this.labelObj.enabled = on && !this.active;
    this.arrowObj.enabled = on && !this.active && !this.solved;
  }

  /** Spawn once, on the first frame the camera is known: in front of the user, to the right of the start hint. */
  private spawn(): boolean {
    const camT = WorldCameraFinderProvider.getInstance().getTransform();
    if (!camT) return false;
    const cam = camT.getWorldPosition();
    const look = camT.getWorldRotation().multiplyVec3(new vec3(0, 0, -1));
    let f = new vec3(look.x, 0, look.z);
    f = f.length < 1e-4 ? new vec3(0, 0, -1) : f.normalize();
    const right = f.cross(vec3.up()).normalize();
    const pos = cam.add(f.uniformScale(this.spawnForwardCm)).add(right.uniformScale(this.spawnRightCm)).add(new vec3(0, -this.spawnDropCm, 0));
    const t = this.statueObj.getTransform();
    t.setWorldPosition(pos);
    t.setWorldRotation(yawQuat((Math.atan2(cam.x - pos.x, cam.z - pos.z) * 180) / Math.PI));
    this.spawned = true;
    this.setChildrenEnabled(true);
    this.applyPickable();
    chiselLog("tutorial_statue_spawned", { x: pos.x, y: pos.y, z: pos.z });
    return true;
  }

  private onUpdate(): void {
    if (!this.spawned && !this.spawn()) return;
    this.time += getDeltaTime();
    const base = this.statueObj.getTransform().getWorldPosition();
    const cam = getCameraWorldPos();
    const top = base.y + this.extent / 2;
    const arrowH = ARROW_ROWS.length * this.arrowCubeCm;
    const bob = 1.2 * Math.sin(this.time * 3);
    const arrowPos = new vec3(base.x, top + 2.5 + arrowH / 2 + bob, base.z);
    const at = this.arrowObj.getTransform();
    at.setWorldPosition(arrowPos);
    at.setWorldRotation(yawTowardCamera(arrowPos, cam));
    const labelPos = new vec3(base.x, top + 2.5 + arrowH + 6, base.z);
    const lt = this.labelObj.getTransform();
    lt.setWorldPosition(labelPos);
    lt.setWorldRotation(yawTowardCamera(labelPos, cam));
  }

  private applyLook(): void {
    const mesh = this.solved
      ? buildStatueMesh(this.clues, this.cubeCm, null, TILE_FLAT)
      : buildStatueMesh(this.clues, this.cubeCm, this.silhouetteColor, TILE_FLAT);
    if (mesh) this.visual.mesh = mesh;
    const mat = this.solved ? this.solvedMaterial : this.silhouetteMaterial;
    if (mat) this.visual.mainMaterial = mat;
  }

  private applyPickable(): void {
    const on = this.spawned && this.pickable && !this.active;
    this.interactable.enabled = on;
    this.collider.enabled = on;
  }

  // ---------------------------------------------------------------- public API

  /** Same path as a real pinch (also used by tests). */
  public pick(): void {
    if (!this.spawned || !this.pickable || this.active) return;
    chiselLog("tutorial_statue_picked", {});
    this.pickedEvent.invoke();
  }

  /** While the tutorial runs: no label, no arrow, not pickable. */
  public setActive(active: boolean): void {
    this.active = active;
    if (this.spawned) this.setChildrenEnabled(true);
    this.applyPickable();
  }

  public setPickable(on: boolean): void {
    this.pickable = on;
    this.applyPickable();
  }

  /** Finished: the trophy turns gold and the arrow goes away (the label stays, for a replay). */
  public setSolved(solved: boolean): void {
    this.solved = solved;
    this.applyLook();
    if (this.spawned) this.setChildrenEnabled(true);
  }

  public isSolved(): boolean {
    return this.solved;
  }

  public isSpawned(): boolean {
    return this.spawned;
  }

  public isArrowVisible(): boolean {
    return this.arrowObj.enabled;
  }

  public getLabelText(): string {
    return this.labelText;
  }

  /** World pose of the trophy's grid centre, and the cube size it is shown at. */
  public getStatueWorldPose(): StatuePose {
    const t = this.statueObj.getTransform();
    return { pos: t.getWorldPosition(), rot: t.getWorldRotation(), cubeCm: this.cubeCm };
  }
}
