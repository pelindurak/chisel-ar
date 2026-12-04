// ChiselBlockController.ts — the active puzzle block (Chisel, 3D nonogram).
// Size reason: one owner for block transform, picking and manipulation keeps IK event state in one place.
// Owns: the block root "ChiselBlock" — its RenderMeshVisual children ("ChiselBlockVisual" opaque
//   atlas block, "ChiselGhosts" alpha ghosts of chiselled cubes), the root ColliderComponent (box),
//   Interactable + a rigid Move-mode grab (block held at the grip), voxel hover/pick from the interactor ray, the
//   summon tween, and pose/extent queries.
// @inputs: atlasMaterial, ghostMaterial, baseBlockWidthCm, minCubeCm, unsolvedColor, markedColor,
//   wrongColor, hoverColor, ghostColor, ghostHoverColor, debugColliders.
// Must NOT: mutate cube states (ChiselState owns the Uint8Array; we only keep its reference and
//   emit onCubeActed), or call sibling components in onAwake.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import { Interactor, InteractorInputType } from "InteractionKit.lspkg/Core/Interactor/Interactor";
import { InteractorEvent } from "InteractionKit.lspkg/Core/Interactor/InteractorEvent";
import { HandInputData } from "InteractionKit.lspkg/Providers/HandInputData/HandInputData";
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event";
import {
  ChiselMode,
  CUBE_CHISELLED,
  CUBE_VOID,
  BlockMeshOpts,
  CubeActEvent,
  PuzzleClues,
  cubeCmFor,
  chiselLog,
} from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildBlockMesh, buildGhostMesh } from "./ChiselBlockMesh";
import { pickVoxel, worldRayToGrid } from "./ChiselVoxelPick";

@component
export class ChiselBlockController extends BaseScriptComponent {
  @input atlasMaterial: Material;
  @input ghostMaterial: Material;
  @input baseBlockWidthCm: number = 24;
  @input minCubeCm: number = 4;
  @input @widget(new ColorWidget()) unsolvedColor: vec4 = new vec4(0.98, 0.95, 0.88, 1);
  @input @widget(new ColorWidget()) markedColor: vec4 = new vec4(0.45, 0.85, 0.95, 1);
  @input @widget(new ColorWidget()) wrongColor: vec4 = new vec4(1.0, 0.5, 0.42, 1);
  @input @widget(new ColorWidget()) hoverColor: vec4 = new vec4(1.0, 0.97, 0.7, 1);
  @input @widget(new ColorWidget()) ghostColor: vec4 = new vec4(0.7, 0.85, 1.0, 0.28);
  @input @widget(new ColorWidget()) ghostHoverColor: vec4 = new vec4(0.85, 0.95, 1.0, 0.6);
  @input @widget(new ColorWidget()) @hint("Glow on the cubes a tutorial step points at") highlightColor: vec4 = new vec4(1.0, 0.8, 0.45, 1);
  @input debugColliders: boolean = false;

  // ------------------------------------------------------------ events
  private cubeActedEvent: Event<CubeActEvent> = new Event<CubeActEvent>();
  public onCubeActed: PublicApi<CubeActEvent> = this.cubeActedEvent.publicApi();

  // ------------------------------------------------------------ own components
  private blockObj: SceneObject;
  private ghostObj: SceneObject;
  private blockVisual: RenderMeshVisual;
  private ghostVisual: RenderMeshVisual;
  private body: ColliderComponent;
  private interactable: Interactable;

  // ------------------------------------------------------------ state
  private def: PuzzleDef | null = null;
  private cubes: Uint8Array | null = null;
  private clues: PuzzleClues | null = null;
  private size = 0;
  private cubeCm = 0;
  private mode: ChiselMode = "chisel";
  private hoverIndex = -1;
  private wrongSet: Set<number> | null = null;
  private highlightSet: Set<number> | null = null;
  private fixedTile = -1;
  private solutionColorT = 0;
  private visible = false;
  private inputEnabled = true;
  private manipulating = false;
  // Move mode grab: the block is held rigidly at the grip point, like a real object in the fingers.
  private grabInteractor: Interactor | null = null;
  private grabHand0: quat = quat.quatIdentity(); // hand orientation at grab
  private grabGrip0: vec3 = vec3.zero(); // grip point (where the block was pinched) at grab
  private grabHandPos0: vec3 = vec3.zero(); // hand point at grab
  private grabRayDist = 0; // ray-based inputs (mouse): grip distance along the ray
  private grabBlockPos0: vec3 = vec3.zero();
  private grabBlockRot0: quat = quat.quatIdentity();
  private moveEnabled = false;

  private summoning = false;
  private summonT = 0;
  private summonDur = 0;
  private summonFrom: vec3 = vec3.zero();
  private summonTo: vec3 = vec3.zero();

  onAwake(): void {
    if (!this.atlasMaterial) print("[Chisel] ChiselBlockController: atlasMaterial input missing");
    if (!this.ghostMaterial) print("[Chisel] ChiselBlockController: ghostMaterial input missing");

    const root = this.getSceneObject();

    this.blockObj = global.scene.createSceneObject("ChiselBlockVisual");
    this.blockObj.setParent(root);
    this.blockVisual = this.blockObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    if (this.atlasMaterial) this.blockVisual.mainMaterial = this.atlasMaterial;

    this.ghostObj = global.scene.createSceneObject("ChiselGhosts");
    this.ghostObj.setParent(root);
    this.ghostVisual = this.ghostObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    if (this.ghostMaterial) this.ghostVisual.mainMaterial = this.ghostMaterial;
    this.ghostObj.enabled = false;

    this.body = root.createComponent("Physics.ColliderComponent") as ColliderComponent;
    const box = Shape.createBoxShape();
    box.size = new vec3(this.baseBlockWidthCm, this.baseBlockWidthCm, this.baseBlockWidthCm);
    this.body.shape = box;
    this.body.debugDrawEnabled = this.debugColliders;

    this.interactable = root.createComponent(Interactable.getTypeName()) as Interactable;

    // Start hidden until load().
    this.applyVisibility();

    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    this.createEvent("LateUpdateEvent").bind(() => this.applyGrab());
  }

  private onStart(): void {
    this.interactable.onHoverUpdate.add((e: InteractorEvent) => this.handleHover(e));
    this.interactable.onHoverExit.add(() => this.setHover(-1));
    this.interactable.onTriggerStart.add((e: InteractorEvent) => this.handleTrigger(e));
    this.interactable.onTriggerStart.add((e: InteractorEvent) => this.beginGrab(e));
    this.interactable.onTriggerEnd.add((e: InteractorEvent) => this.endGrab(e));
    this.interactable.onTriggerEndOutside.add((e: InteractorEvent) => this.endGrab(e));
    this.interactable.onTriggerCanceled.add((e: InteractorEvent) => this.endGrab(e));
  }

  private onUpdate(): void {
    if (this.summoning) {
      this.summonT += getDeltaTime();
      const t = this.summonDur > 0 ? Math.min(1, this.summonT / this.summonDur) : 1;
      const e = 1 - Math.pow(1 - t, 3);
      const tr = this.getTransform();
      tr.setWorldPosition(vec3.lerp(this.summonFrom, this.summonTo, e));
      const s = 0.25 + 0.75 * e;
      tr.setLocalScale(new vec3(s, s, s));
      if (t >= 1) {
        this.summoning = false;
        tr.setWorldPosition(this.summonTo);
        tr.setLocalScale(vec3.one());
        this.applyInputState();
      }
    }
  }

  // ------------------------------------------------------------ picking
  private pick(e: InteractorEvent): { x: number; y: number; z: number; index: number } | null {
    if (!this.cubes || this.size <= 0 || this.mode === "move") return null;
    const it = e && e.interactor;
    if (!it) return null;
    const origin = it.startPoint;
    const dir = it.direction;
    if (!origin || !dir) return null;
    const inv = this.getTransform().getInvertedWorldTransform();
    const ray = worldRayToGrid(inv, origin, dir, this.cubeCm, this.size);
    const cubes = this.cubes;
    const restore = this.mode === "restore";
    const hit = pickVoxel(ray.origin, ray.dir, this.size, (i: number) =>
      restore ? cubes[i] === CUBE_CHISELLED : cubes[i] !== CUBE_CHISELLED && cubes[i] !== CUBE_VOID
    );
    return hit ? { x: hit.x, y: hit.y, z: hit.z, index: hit.index } : null;
  }

  private handleHover(e: InteractorEvent): void {
    if (!this.inputEnabled || !this.visible || this.summoning || this.mode === "move") {
      this.setHover(-1);
      return;
    }
    if (!e || !e.interactor || !e.interactor.startPoint || !e.interactor.direction) return;
    const hit = this.pick(e);
    this.setHover(hit ? hit.index : -1);
  }

  /**
   * Where the pinching fingers are: the midpoint of thumb tip and index tip for a tracked hand;
   * for inputs without a tracked hand (mouse, test interactors) the point along the ray at the grab distance.
   */
  private handPoint(it: Interactor): vec3 | null {
    const side = (it.inputType & InteractorInputType.LeftHand) !== 0 ? "left"
      : (it.inputType & InteractorInputType.RightHand) !== 0 ? "right" : null;
    if (side) {
      const hand = HandInputData.getInstance().getHand(side);
      if (hand && hand.isTracked()) {
        const t = hand.thumbTip.position;
        const i = hand.indexTip.position;
        if (t && i) return t.add(i).uniformScale(0.5);
      }
    }
    const sp = it.startPoint;
    const d = it.direction;
    return sp && d ? sp.add(d.uniformScale(this.grabRayDist)) : null;
  }

  private beginGrab(e: InteractorEvent): void {
    if (this.grabInteractor || !this.moveEnabled || !e.interactor) return;
    const it = e.interactor;
    const o = it.orientation;
    const sp = it.startPoint;
    if (!o || !sp) return;
    const tr = this.getTransform();
    const grip = it.targetHitPosition ?? tr.getWorldPosition();
    this.grabRayDist = grip.distance(sp);
    const hand = this.handPoint(it);
    if (!hand) return;
    this.grabInteractor = it;
    this.grabHand0 = o;
    this.grabHandPos0 = hand;
    this.grabGrip0 = grip;
    this.grabBlockPos0 = tr.getWorldPosition();
    this.grabBlockRot0 = tr.getWorldRotation();
    this.manipulating = true;
  }

  private endGrab(e: InteractorEvent): void {
    if (e.interactor === this.grabInteractor) {
      this.grabInteractor = null;
      this.manipulating = false;
    }
  }

  /**
   * Rigid hold: the grip point moves with the hand, and the block turns with the hand around the grip,
   * so position and rotation follow the hand 1:1 like a real object held in the fingers.
   */
  private applyGrab(): void {
    const it = this.grabInteractor;
    if (!it) return;
    if (!this.moveEnabled || this.mode !== "move") {
      this.grabInteractor = null;
      this.manipulating = false;
      return;
    }
    const o = it.orientation;
    const hand = this.handPoint(it);
    if (!o || !hand) return;
    const turn = o.multiply(this.grabHand0.invert());
    const grip = this.grabGrip0.add(hand.sub(this.grabHandPos0));
    const tr = this.getTransform();
    tr.setWorldPosition(grip.add(turn.multiplyVec3(this.grabBlockPos0.sub(this.grabGrip0))));
    tr.setWorldRotation(turn.multiply(this.grabBlockRot0));
  }

  private handleTrigger(e: InteractorEvent): void {
    if (!this.inputEnabled || !this.visible || this.summoning || this.mode === "move") return;
    const hit = this.pick(e);
    if (!hit) return;
    this.cubeActedEvent.invoke({ x: hit.x, y: hit.y, z: hit.z, index: hit.index });
  }

  private setHover(index: number): void {
    if (index === this.hoverIndex) return;
    this.hoverIndex = index;
    if (this.mode === "restore") this.rebuildGhosts();
    else this.rebuildBlock();
  }

  // ------------------------------------------------------------ mesh rebuild
  private rebuildBlock(): void {
    if (!this.def || !this.cubes || !this.clues) return;
    const opts: BlockMeshOpts = {
      cubeCm: this.cubeCm,
      fixedTile: this.fixedTile,
      baseColor: this.unsolvedColor,
      markedColor: this.markedColor,
      wrongColor: this.wrongColor,
      hoverColor: this.hoverColor,
      hoverIndex: this.mode === "restore" || this.mode === "move" ? -1 : this.hoverIndex,
      wrongSet: this.wrongSet,
      highlightSet: this.fixedTile === -1 ? this.highlightSet : null,
      highlightColor: this.highlightColor,
      solutionColorT: this.solutionColorT,
    };
    const mesh = buildBlockMesh(this.def, this.cubes, this.clues, opts);
    if (mesh) {
      this.blockVisual.mesh = mesh;
      this.blockVisual.enabled = true;
    } else {
      this.blockVisual.enabled = false;
    }
  }

  private rebuildGhosts(): void {
    if (!this.cubes || this.size <= 0 || !this.isGhostsVisible()) return;
    const hov = this.mode === "restore" ? this.hoverIndex : -1;
    const mesh = buildGhostMesh(this.cubes, this.size, this.cubeCm, this.ghostColor, hov, this.ghostHoverColor);
    if (mesh) {
      this.ghostVisual.mesh = mesh;
      this.ghostVisual.enabled = true;
    } else {
      this.ghostVisual.enabled = false;
    }
  }

  // ------------------------------------------------------------ visibility / input
  private applyVisibility(): void {
    this.blockObj.enabled = this.visible;
    this.ghostObj.enabled = this.visible && this.mode === "restore";
    this.body.enabled = this.visible;
    this.applyInputState();
  }

  private applyInputState(): void {
    const on = this.visible && this.inputEnabled;
    this.interactable.enabled = on;
    this.moveEnabled = on && this.mode === "move" && !this.summoning;
  }


  // ------------------------------------------------------------ public API
  load(def: PuzzleDef, cubes: Uint8Array): void {
    this.def = def;
    this.cubes = cubes;
    this.size = def.size;
    this.clues = getClues(def);
    this.cubeCm = cubeCmFor(def.size, this.baseBlockWidthCm, this.minCubeCm);
    const w = this.size * this.cubeCm;
    const box = Shape.createBoxShape();
    box.size = new vec3(w, w, w);
    this.body.shape = box;
    this.resetScale();
    this.fixedTile = -1;
    this.solutionColorT = 0;
    this.hoverIndex = -1;
    this.wrongSet = null;
    this.highlightSet = null;
    this.visible = true;
    this.applyVisibility();
    this.refresh();
    chiselLog("block_loaded", { id: def.id, size: def.size, cubeCm: this.cubeCm });
  }

  refresh(): void {
    this.rebuildBlock();
    this.rebuildGhosts();
  }

  setMode(mode: ChiselMode): void {
    this.mode = mode;
    this.hoverIndex = -1;
    this.applyVisibility();
    this.refresh();
  }

  setWrongSet(set: Set<number> | null): void {
    this.wrongSet = set;
    this.refresh();
  }

  /** Cubes that glow (tutorial targets), or null for none. */
  setHighlight(set: Set<number> | null): void {
    this.highlightSet = set;
    this.refresh();
  }

  setVisualStyle(fixedTile: number, solutionColorT: number): void {
    this.fixedTile = fixedTile;
    this.solutionColorT = solutionColorT;
    this.refresh();
  }

  setPose(pos: vec3, rot: quat): void {
    const tr = this.getTransform();
    tr.setWorldPosition(pos);
    tr.setWorldRotation(rot);
  }

  summon(fromPos: vec3, toPos: vec3, toRot: quat, seconds: number): void {
    this.summonFrom = fromPos;
    this.summonTo = toPos;
    this.summonDur = Math.max(0, seconds);
    this.summonT = 0;
    this.summoning = true;
    const tr = this.getTransform();
    tr.setWorldRotation(toRot);
    tr.setWorldPosition(fromPos);
    tr.setLocalScale(new vec3(0.25, 0.25, 0.25));
    this.applyInputState();
  }

  isSummoning(): boolean {
    return this.summoning;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) this.hoverIndex = -1;
    this.applyVisibility();
  }

  isVisible(): boolean {
    return this.visible;
  }

  setInputEnabled(v: boolean): void {
    this.inputEnabled = v;
    if (!v && this.hoverIndex !== -1) this.setHover(-1);
    this.applyInputState();
  }

  resetScale(): void {
    this.getTransform().setLocalScale(vec3.one());
  }

  getCubeCm(): number {
    return this.cubeCm;
  }

  getSize(): number {
    return this.size;
  }

  getCubeWorldPos(x: number, y: number, z: number): vec3 {
    const h = this.size / 2;
    const local = new vec3((x + 0.5 - h) * this.cubeCm, (y + 0.5 - h) * this.cubeCm, (z + 0.5 - h) * this.cubeCm);
    return this.getTransform().getWorldTransform().multiplyPoint(local);
  }

  getCenterWorld(): vec3 {
    return this.getTransform().getWorldPosition();
  }

  getHalfExtentCm(): number {
    const tr = this.getTransform();
    const rot = tr.getWorldRotation();
    const scale = tr.getWorldScale().x;
    const half = (this.size * this.cubeCm) / 2;
    const ax = Math.abs(rot.multiplyVec3(vec3.right()).y);
    const ay = Math.abs(rot.multiplyVec3(vec3.up()).y);
    const az = Math.abs(rot.multiplyVec3(vec3.forward()).y);
    return half * scale * (ax + ay + az);
  }

  isGhostsVisible(): boolean {
    return this.visible && this.mode === "restore";
  }

  isManipulationEnabled(): boolean {
    return this.moveEnabled;
  }

  isNumbersVisible(): boolean {
    return this.fixedTile === -1 && this.visible;
  }
}
