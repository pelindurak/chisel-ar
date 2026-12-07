// ChiselTutorialStatue.ts — the "Tutorial" statue (Chisel, 3D nonogram).
// Owns: a grey trophy silhouette placed on the first real surface the statue finder accepts (before any
//   puzzle statue; placeAt, called by ChiselMain), its box collider and
//   IK Interactable (pinch to start the tutorial), a floating "Tutorial" label above it and a bobbing voxel
//   arrow pointing down at it. When the tutorial is finished the trophy turns gold and the label and arrow go.
// Host: scene-root authored SceneObject 'ChiselTutorialStatue' carrying this script.
// @inputs: silhouetteMaterial, solvedMaterial, silhouetteColor, arrowColor, labelText.
// Must NOT: run the tutorial itself (it only reports picks) or subscribe IK events in onAwake.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event";
import { TUTORIAL_PUZZLES, PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildStatueMesh, buildPlinthMesh, PLINTH_HEIGHT_CM, PLINTH_EXTRA_CM, PLINTH_BEVEL_CM, PLINTH_HALO_CM } from "./ChiselBlockMesh";
import { PuzzleClues, StatuePose, TILE_FLAT, chiselLog, statueCubeCmFor, yawQuat, WORLD_RENDER_ORDER } from "./ChiselSceneContracts";
import { TUTORIAL_PUZZLE_TROPHY } from "./ChiselTutorial";
import { buildLowPolyMesh, getLowPolyShape } from "./ChiselLowPoly";
import { ChiselFigures } from "./ChiselFigures";
import { addGlassPanel, addText, createChild, getCameraWorldPos, PanelTints, yawTowardCamera, Z_LIFT } from "./UIKitHelpers";

// Down-pointing arrow in the XY plane (rows top to bottom), one cube thick (v2 Start board).
const ARROW_ROWS = ["..#..", "..#..", "..#..", "#####", ".###.", "..#.."];
const ARROW_W = ARROW_ROWS[0].length;
const ARROW_N = Math.max(ARROW_ROWS.length, ARROW_W); // grid size of the arrow's PuzzleDef
const ARROW_Z = Math.floor(ARROW_N / 2); // the arrow's layer in that grid
const LABEL_HALF_H = 2.5; // label panel half-height (cm, at scale 1)
const ARROW_BOB_CM = 1.0; // bob amplitude: 2 cm top to bottom
const ARROW_BOB_SEC = 1.2; // bob loop

function arrowDef(): PuzzleDef {
  const n = ARROW_N;
  const v: string[] = [];
  for (let i = 0; i < n * n * n; i++) v.push(".");
  for (let r = 0; r < ARROW_ROWS.length; r++) {
    for (let x = 0; x < ARROW_W; x++) {
      if (ARROW_ROWS[r].charAt(x) === "#") v[x + (ARROW_ROWS.length - 1 - r) * n + ARROW_Z * n * n] = "a";
    }
  }
  return { id: "_tutorial_arrow", name: "Arrow", size: n, voxels: v.join(""), shown: "", palette: { a: [1, 1, 1] }, frontYawDeg: 0 };
}

/** Local offset that puts the arrow's own centre (not its grid's centre) on its object's origin. */
function arrowCentreOffset(cubeCm: number): vec3 {
  const centre = (i: number): number => (i + 0.5 - ARROW_N / 2) * cubeCm;
  return new vec3(-centre((ARROW_W - 1) / 2), -centre((ARROW_ROWS.length - 1) / 2), -centre(ARROW_Z));
}

@component
export class ChiselTutorialStatue extends BaseScriptComponent {
  @input silhouetteMaterial: Material;
  @input solvedMaterial: Material;
  @input
  @widget(new ColorWidget())
  silhouetteColor: vec4 = new vec4(0.839, 0.863, 0.918, 1);
  @input
  @widget(new ColorWidget())
  @hint("Bevel ring colour of the grey trophy cubes")
  silhouetteRingColor: vec4 = new vec4(1, 1, 1, 1);
  @input
  @widget(new ColorWidget())
  arrowColor: vec4 = new vec4(1.0, 0.827, 0.42, 1.0);
  @input
  @widget(new ColorWidget())
  @hint("Plinth slab colour (marble)")
  plinthColor: vec4 = new vec4(1.0, 0.937, 0.824, 1);
  @input
  @widget(new ColorWidget())
  @hint("Plinth top-edge ring colour (gold under the trophy)")
  plinthRingColor: vec4 = new vec4(1.0, 0.827, 0.42, 1.0);
  @input
  @widget(new ColorWidget())
  @hint("Cube colour of the earned (gold) trophy")
  trophyGoldColor: vec4 = new vec4(1.0, 0.827, 0.42, 1.0);
  @input
  @widget(new ColorWidget())
  @hint("Bevel ring colour of the gold trophy and arrow cubes")
  goldRingColor: vec4 = new vec4(1.0, 0.953, 0.769, 1.0);
  @input
  @hint("How far the hovered trophy lifts off its plinth (cm)")
  hoverLiftCm: number = 1.5;
  @input labelText: string = "Tutorial";
  @input
  @hint("Label text size (font units, not cm)")
  labelTextSize: number = 60;
  @input
  @widget(new ColorWidget())
  labelTextColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0);
  @input statueCubeMaxCm: number = 5;
  @input statueFootprintCm: number = 12;
  @input minPinchColliderCm: number = 14;
  @input
  @hint("Arrow cube size (cm)")
  arrowCubeCm: number = 1.5;
  @input
  @hint("Distance (cm) at which the label and arrow are their authored size; farther away they grow to look the same size")
  labelRefDistanceCm: number = 120;
  @input
  @hint("Largest label/arrow scale (caps the growth far away)")
  labelMaxScale: number = 10;
  @input
  @hint("The arrow never grows taller than this fraction of the trophy's height")
  arrowMaxTrophyFrac: number = 0.7;
  @input
  @hint("Gap (cm, at scale 1) between the arrow's highest bob point and the label")
  labelGapCm: number = 1.0;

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
  private hovered = false;
  private lift = 0;
  private guideHidden = false;
  private figure: SceneObject | null = null; // the gold trophy figure (ChiselFigures), shown once earned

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
    this.visual.setRenderOrder(WORLD_RENDER_ORDER);
    const plinthObj = global.scene.createSceneObject("Plinth");
    plinthObj.setParent(this.statueObj);
    plinthObj.getTransform().setLocalPosition(new vec3(0, -this.extent / 2 - PLINTH_HEIGHT_CM, 0));
    const plinthVisual = plinthObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    plinthVisual.setRenderOrder(WORLD_RENDER_ORDER);
    const plinthMesh = buildPlinthMesh(this.extent + PLINTH_EXTRA_CM, PLINTH_HEIGHT_CM, PLINTH_BEVEL_CM, this.plinthColor, this.plinthRingColor, PLINTH_HALO_CM);
    if (plinthMesh) plinthVisual.mesh = plinthMesh;
    if (this.silhouetteMaterial) plinthVisual.mainMaterial = this.silhouetteMaterial;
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
    const arrowMeshObj = global.scene.createSceneObject("TutorialArrowMesh");
    arrowMeshObj.setParent(this.arrowObj);
    arrowMeshObj.getTransform().setLocalPosition(arrowCentreOffset(this.arrowCubeCm));
    const arrowVisual = arrowMeshObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    arrowVisual.setRenderOrder(WORLD_RENDER_ORDER);
    const arrowMesh = buildStatueMesh(getClues(arrowDef()), this.arrowCubeCm, this.arrowColor, TILE_FLAT, this.goldRingColor);
    if (arrowMesh) arrowVisual.mesh = arrowMesh;
    if (this.solvedMaterial) arrowVisual.mainMaterial = this.solvedMaterial;

    // Floating label above the arrow.
    this.labelObj = createChild("TutorialLabel", root);
    addGlassPanel(this.labelObj, new vec2(13, LABEL_HALF_H * 2), PanelTints.gold, 0, -1);
    const textObj = createChild("TutorialLabelText", this.labelObj, Z_LIFT);
    addText(textObj, this.labelText, this.labelTextSize, 12, 4.5, this.labelTextColor, 1, "title");

    root.enabled = true;
    this.setChildrenEnabled(false); // shown once placed on a real surface
    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  private onStart(): void {
    this.interactable.onTriggerEnd.add(() => this.pick());
    this.interactable.onHoverEnter.add(() => (this.hovered = true));
    this.interactable.onHoverExit.add(() => (this.hovered = false));
  }

  /** Eased lift of the trophy (not its plinth) while hovered. */
  private animateLift(dt: number): void {
    const target = this.hovered && this.interactable.enabled ? this.hoverLiftCm : 0;
    if (Math.abs(target - this.lift) < 0.001) return;
    this.lift += (target - this.lift) * (1 - Math.exp(-dt * 14));
    if (Math.abs(target - this.lift) < 0.01) this.lift = target;
    this.visual.getSceneObject().getTransform().setLocalPosition(new vec3(0, this.lift, 0));
  }

  private setChildrenEnabled(on: boolean): void {
    this.statueObj.enabled = on;
    this.labelObj.enabled = on && !this.active && !this.solved && !this.guideHidden;
    this.arrowObj.enabled = on && !this.active && !this.solved && !this.guideHidden;
  }

  /** Put the trophy on `surface` (world point on a level surface), facing the user. Once; later calls are ignored. */
  public placeAt(surface: vec3): void {
    if (this.spawned) return;
    const pos = surface.add(new vec3(0, PLINTH_HEIGHT_CM + this.extent / 2, 0)); // grid centre on the plinth
    const cam = getCameraWorldPos() || pos.add(new vec3(0, 0, 100));
    const t = this.statueObj.getTransform();
    t.setWorldPosition(pos);
    t.setWorldRotation(yawQuat((Math.atan2(cam.x - pos.x, cam.z - pos.z) * 180) / Math.PI));
    this.spawned = true;
    this.setChildrenEnabled(true);
    this.applyPickable();
    chiselLog("tutorial_statue_spawned", { x: surface.x, y: surface.y, z: surface.z });
  }

  private onUpdate(): void {
    if (!this.spawned) return;
    this.time += getDeltaTime();
    this.animateLift(getDeltaTime());
    const base = this.statueObj.getTransform().getWorldPosition();
    const cam = getCameraWorldPos();
    const top = base.y + this.extent / 2;
    const arrowH = ARROW_ROWS.length * this.arrowCubeCm;
    // The label keeps a constant on-screen size: a scale s (never below 1) from the distance to the marker.
    // The arrow uses the same scale, capped so it stays smaller than the trophy.
    let s = 1;
    if (cam && this.labelRefDistanceCm > 0) {
      const anchor = new vec3(base.x, top + arrowH, base.z);
      s = Math.min(Math.max(1, cam.distance(anchor) / this.labelRefDistanceCm), Math.max(1, this.labelMaxScale));
    }
    // The arrow grows too, but never past arrowMaxTrophyFrac of the trophy's height.
    const sa = Math.min(s, (this.arrowMaxTrophyFrac * this.extent) / arrowH);
    const bob = ARROW_BOB_CM * sa * Math.sin((this.time * 2 * Math.PI) / ARROW_BOB_SEC);
    const arrowPos = new vec3(base.x, top + (2.5 + arrowH / 2) * sa + bob, base.z);
    const at = this.arrowObj.getTransform();
    at.setWorldPosition(arrowPos);
    at.setWorldRotation(yawTowardCamera(arrowPos, cam));
    at.setLocalScale(new vec3(sa, sa, sa));
    // Label: just above the arrow's highest bob point.
    const arrowTopMax = top + (2.5 + arrowH + ARROW_BOB_CM) * sa;
    const labelPos = new vec3(base.x, arrowTopMax + (this.labelGapCm + LABEL_HALF_H) * s, base.z);
    const lt = this.labelObj.getTransform();
    lt.setWorldPosition(labelPos);
    lt.setWorldRotation(yawTowardCamera(labelPos, cam));
    lt.setLocalScale(new vec3(s, s, s));
  }

  private applyLook(): void {
    const id = TUTORIAL_PUZZLES[TUTORIAL_PUZZLE_TROPHY].id;
    if (this.solved && !this.figure && ChiselFigures.has(id)) {
      this.figure = ChiselFigures.spawnFigure(id, this.visual.getSceneObject(), this.extent);
    }
    if (this.figure) this.figure.enabled = this.solved;
    this.visual.enabled = !(this.solved && this.figure);
    const mesh = this.solved
      ? buildLowPolyMesh(getLowPolyShape(this.clues, this.cubeCm), this.clues, 1, this.trophyGoldColor)
      : buildStatueMesh(this.clues, this.cubeCm, this.silhouetteColor, TILE_FLAT, this.silhouetteRingColor);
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

  /**
   * Hide the label and arrow while a puzzle block is out. They float far out in the room, and UI text draws over
   * the block even when it is behind it (Text ignores the block's depth), so they would show through the block.
   */
  public setGuideHidden(hidden: boolean): void {
    if (hidden === this.guideHidden) return;
    this.guideHidden = hidden;
    if (this.spawned) this.setChildrenEnabled(true);
  }

  public setPickable(on: boolean): void {
    this.pickable = on;
    this.applyPickable();
  }

  /** Finished: the trophy turns gold (crisp gold cubes) and the label and arrow go away (the trophy stays pinchable, for a replay). */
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

  public isLabelVisible(): boolean {
    return this.labelObj.enabled;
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
