// ChiselBlockController.ts — the active puzzle block (Chisel, 3D nonogram).
// Size reason: one owner for block transform, picking and manipulation keeps IK event state in one place.
// Owns: the block root "ChiselBlock" — its RenderMeshVisual children ("ChiselBlockVisual" opaque
//   atlas block, "ChiselHighlightRings" pulsing tutorial rings on a runtime clone of the atlas material,
//   "ChiselGhosts" alpha ghosts of chiselled cubes), the root ColliderComponent (box),
//   Interactable + a rigid Move-mode grab (block held at the grip), voxel hover/pick from the interactor ray, the
//   summon tween, and pose/extent queries.
// @inputs: atlasMaterial, ghostMaterial, baseBlockWidthCm, minCubeCm, cube looks (C1-C6: face + ring
//   colours per state, hover whiten, highlight ring + pulse), ghostColor, ghostHoverColor, debugColliders.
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
  CubeLook,
  CubeActEvent,
  PuzzleClues,
  cubeCmFor,
  chiselLog,
} from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildBlockMesh, buildGhostMesh, buildSingleCubeMesh, cubeFaceTiles } from "./ChiselBlockMesh";
import { indexToXYZ } from "./ChiselSceneContracts";
import { pickVoxel, worldRayToGrid } from "./ChiselVoxelPick";
import { ChiselCubeFx } from "./ChiselCubeFx";

@component
export class ChiselBlockController extends BaseScriptComponent {
  @input atlasMaterial: Material;
  @input ghostMaterial: Material;
  @input baseBlockWidthCm: number = 24;
  @input minCubeCm: number = 4;
  // Cube looks (v2 spec C1-C6). Face colours are shaded per face in the mesh; rings are not.
  @input @widget(new ColorWidget()) @hint("C1 marble face") unsolvedColor: vec4 = new vec4(1.0, 0.937, 0.824, 1); // #FFEFD2
  @input @widget(new ColorWidget()) @hint("C1 bevel ring") unsolvedRing: vec4 = new vec4(1, 1, 1, 1);
  @input @widget(new ColorWidget()) @hint("C3 marked face") markedColor: vec4 = new vec4(0.373, 0.827, 0.953, 1); // #5FD3F3
  @input @widget(new ColorWidget()) @hint("C3 ring, inner edge") markedRingIn: vec4 = new vec4(1, 1, 1, 1);
  @input @widget(new ColorWidget()) @hint("C3 ring, outer edge") markedRingOut: vec4 = new vec4(0.741, 0.941, 1.0, 1); // #BDF0FF
  @input @widget(new ColorWidget()) @hint("C4 wrong face") wrongColor: vec4 = new vec4(1.0, 0.478, 0.388, 1); // #FF7A63
  @input @widget(new ColorWidget()) @hint("C4 wrong ring") wrongRing: vec4 = new vec4(1.0, 0.816, 0.776, 1); // #FFD0C6
  @input @hint("C2 hover: how far the face goes toward white (0-1)") hoverWhiten: number = 0.35;
  @input @widget(new ColorWidget()) @hint("C2 hover ring") hoverRing: vec4 = new vec4(1, 1, 1, 1);
  @input @widget(new ColorWidget()) @hint("C5 ghost (Restore)") ghostColor: vec4 = new vec4(0.788, 0.722, 1.0, 0.26); // #C9B8FF 26%
  @input @widget(new ColorWidget()) @hint("C5 ghost under the hand") ghostHoverColor: vec4 = new vec4(0.788, 0.722, 1.0, 0.6);
  @input @widget(new ColorWidget()) @hint("C6 ring on the cubes a tutorial step points at") highlightColor: vec4 = new vec4(1.0, 0.827, 0.42, 1); // #FFD36B
  @input @hint("C6 ring pulse period, seconds") highlightPulseSec: number = 1.2;
  @input @hint("C6 ring brightness at the bottom of the pulse (0-1)") highlightPulseMin: number = 0.4;
  @input @hint("Speed of the cube effects, pop and wrong wobble (1 = normal; lower to watch them slowly)") popTimeScale: number = 1;
  @input debugColliders: boolean = false;

  // ------------------------------------------------------------ events
  private cubeActedEvent: Event<CubeActEvent> = new Event<CubeActEvent>();
  public onCubeActed: PublicApi<CubeActEvent> = this.cubeActedEvent.publicApi();

  // ------------------------------------------------------------ own components
  private blockObj: SceneObject;
  private ghostObj: SceneObject;
  private ringObj: SceneObject;
  private blockVisual: RenderMeshVisual;
  private ringVisual: RenderMeshVisual;
  private ringMaterial: Material | null = null;
  private pulseT = 0;
  private ghostVisual: RenderMeshVisual;
  private body: ColliderComponent;
  private interactable: Interactable;
  private fx: ChiselCubeFx | null = null;

  // ------------------------------------------------------------ state
  private def: PuzzleDef | null = null;
  private cubes: Uint8Array | null = null;
  private clues: PuzzleClues | null = null;
  private size = 0;
  private cubeCm = 0;
  private mode: ChiselMode = "chisel";
  private hoverIndex = -1;
  private wrongSet: Set<number> | null = null;
  // M5 wrong wobble: while it plays, only the cubes whose turn has come show as wrong, and the
  // ones rocking right now are left out of the mesh (their stand-ins are drawn instead).
  private wrongReveal: Set<number> | null = null;
  private wobbleHidden: Set<number> = new Set<number>();
  private highlightSet: Set<number> | null = null;
  private fixedTile = -1;
  private solutionColorT = 0;
  private mergeT = 0;
  private colorWave = false;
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

    // Drawn after the block (lower sibling), same geometry as the lit rings, so LessEqual depth lets it overlay.
    this.ringObj = global.scene.createSceneObject("ChiselHighlightRings");
    this.ringObj.setParent(root);
    this.ringVisual = this.ringObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    if (this.atlasMaterial) {
      this.ringMaterial = this.atlasMaterial.clone();
      this.ringVisual.mainMaterial = this.ringMaterial;
    }
    this.ringVisual.enabled = false;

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

    if (this.atlasMaterial) this.fx = new ChiselCubeFx(this.atlasMaterial);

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
    this.updatePulse();
    if (this.fx) {
      this.fx.update(getDeltaTime() * Math.max(0, this.popTimeScale));
      this.fx.updateWobble(getDeltaTime() * Math.max(0, this.popTimeScale), (i: number) => {
        const p = indexToXYZ(i, this.size);
        const tr = this.getTransform();
        return { pos: this.getCubeWorldPos(p.x, p.y, p.z), rot: tr.getWorldRotation(), scale: tr.getWorldScale().x };
      });
    }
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

  /** C6: the highlight-ring overlay's brightness follows a sine between highlightPulseMin and 1. */
  private updatePulse(): void {
    if (!this.ringMaterial || !this.ringVisual.enabled) return;
    const period = Math.max(0.1, this.highlightPulseSec);
    this.pulseT = (this.pulseT + getDeltaTime()) % period;
    const k = 0.5 + 0.5 * Math.cos((this.pulseT / period) * Math.PI * 2);
    const v = this.highlightPulseMin + (1 - this.highlightPulseMin) * k;
    this.ringMaterial.mainPass.tint = new vec4(v, v, v, 1);
  }

  // ------------------------------------------------------------ picking
  private pick(e: InteractorEvent): { x: number; y: number; z: number; index: number; face: number } | null {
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
    return hit ? { x: hit.x, y: hit.y, z: hit.z, index: hit.index, face: hit.face } : null;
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
    this.cubeActedEvent.invoke({ x: hit.x, y: hit.y, z: hit.z, index: hit.index, face: hit.face });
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
    const look = (face: vec4, ringIn: vec4, ringOut: vec4): CubeLook => ({ face: face, ringIn: ringIn, ringOut: ringOut });
    const opts: BlockMeshOpts = {
      cubeCm: this.cubeCm,
      fixedTile: this.fixedTile,
      base: look(this.unsolvedColor, this.unsolvedRing, this.unsolvedRing),
      marked: look(this.markedColor, this.markedRingIn, this.markedRingOut),
      wrong: look(this.wrongColor, this.wrongRing, this.wrongRing),
      hoverWhiten: this.hoverWhiten,
      hoverRing: this.hoverRing,
      hoverIndex: this.mode === "restore" || this.mode === "move" ? -1 : this.hoverIndex,
      wrongSet: this.wrongReveal ? this.wrongReveal : this.wrongSet,
      hiddenSet: this.wobbleHidden.size > 0 ? this.wobbleHidden : null,
      highlightSet: this.fixedTile === -1 ? this.highlightSet : null,
      highlightRing: this.highlightColor,
      solutionColorT: this.solutionColorT,
      mergeT: this.mergeT,
      colorWave: this.colorWave,
    };
    const meshes = buildBlockMesh(this.def, this.cubes, this.clues, opts);
    if (meshes.block) {
      this.blockVisual.mesh = meshes.block;
      this.blockVisual.enabled = true;
    } else {
      this.blockVisual.enabled = false;
    }
    if (meshes.highlightRings && this.ringMaterial) {
      this.ringVisual.mesh = meshes.highlightRings;
      this.ringVisual.enabled = true;
    } else {
      this.ringVisual.enabled = false;
    }
  }

  private rebuildGhosts(): void {
    if (!this.cubes || this.size <= 0 || !this.isGhostsVisible()) return;
    const hov = this.mode === "restore" ? this.hoverIndex : -1;
    const clues = this.fixedTile === -1 ? this.clues : null; // C5: ghosts show their clues, inked cream by the ghost material
    const mesh = buildGhostMesh(this.cubes, this.size, this.cubeCm, this.ghostColor, hov, this.ghostHoverColor, clues);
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
    this.ringObj.enabled = this.visible;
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
    this.mergeT = 0;
    this.colorWave = false;
    this.hoverIndex = -1;
    this.stopWobble();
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
    this.stopWobble();
    this.wrongSet = set;
    this.refresh();
  }

  /**
   * M5: show the wrong cubes after Check one after another (front first): each turns coral and
   * rocks once. The set stays shown as wrong afterwards, as with setWrongSet.
   */
  revealWrong(set: Set<number>): void {
    this.stopWobble();
    this.wrongSet = set;
    if (!this.fx || !this.clues || set.size === 0) {
      this.refresh();
      return;
    }
    const order: number[] = [];
    set.forEach((i: number) => order.push(i));
    order.sort((a: number, b: number) => b - a); // highest z first: the front of the block
    const step = Math.min(0.08, 0.8 / order.length);
    const meshes: (RenderMesh | null)[] = [];
    const delays: number[] = [];
    for (let k = 0; k < order.length; k++) {
      const p = indexToXYZ(order[k], this.size);
      meshes.push(buildSingleCubeMesh(this.cubeCm, this.wrongColor, this.wrongRing, this.wrongRing, true, cubeFaceTiles(this.clues, p.x, p.y, p.z)));
      delays.push(0.12 + k * step);
    }
    this.wrongReveal = new Set<number>();
    this.fx.startWobble(
      order,
      meshes,
      delays,
      (i: number) => {
        if (this.wrongReveal) this.wrongReveal.add(i);
        this.wobbleHidden.add(i);
        this.rebuildBlock();
      },
      (i: number) => {
        this.wobbleHidden.delete(i);
        if (this.wobbleHidden.size === 0 && this.fx && !this.fx.isWobbling()) this.wrongReveal = null;
        this.rebuildBlock();
      }
    );
    this.refresh();
  }

  /** True while the wrong wobble plays (tests). */
  isWobbling(): boolean {
    return !!this.fx && this.fx.isWobbling();
  }

  private stopWobble(): void {
    if (this.fx) this.fx.clearWobble();
    this.wrongReveal = null;
    this.wobbleHidden.clear();
  }

  /** Cubes that glow (tutorial targets), or null for none. */
  setHighlight(set: Set<number> | null): void {
    this.highlightSet = set;
    this.refresh();
  }

  /** Solve looks: fixedTile (TILE_BLANK / TILE_FLAT / -1), palette blend, gap close (0..1), colour as a rising wave. */
  setVisualStyle(fixedTile: number, solutionColorT: number, mergeT: number = 0, colorWave: boolean = false): void {
    this.fixedTile = fixedTile;
    this.solutionColorT = solutionColorT;
    this.mergeT = mergeT;
    this.colorWave = colorWave;
    this.refresh();
  }

  /** M6 sparkle burst around the block (the colour reaching the top). */
  sparkle(): void {
    if (!this.fx || !this.visible) return;
    const tr = this.getTransform();
    const half = (this.size * this.cubeCm * tr.getWorldScale().x) / 2;
    this.fx.sparkle(tr.getWorldPosition(), half);
  }

  /** M6 landing puff: a ring of dust at a statue's base. */
  puffAt(pos: vec3, radiusCm: number): void {
    if (this.fx) this.fx.puff(pos, radiusCm);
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

  /**
   * C7: play the pop where cube (x, y, z) was. `wasMarked` picks its colour. Call after the cube
   * has left the block mesh (it is drawn by the effect from here on).
   */
  popCube(x: number, y: number, z: number, wasMarked: boolean): void {
    if (!this.fx || !this.visible || this.size <= 0) return;
    const tr = this.getTransform();
    const face = wasMarked ? this.markedColor : this.unsolvedColor;
    const ring = wasMarked ? this.markedRingIn : this.unsolvedRing;
    this.fx.pop(this.getCubeWorldPos(x, y, z), tr.getWorldRotation(), tr.getWorldScale().x, this.cubeCm, face, ring);
  }

  /** True while a pop is still playing (tests). */
  isPopPlaying(): boolean {
    return !!this.fx && this.fx.isPlaying();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) this.hoverIndex = -1;
    if (!v && this.fx) {
      this.fx.clear();
      this.wrongReveal = null;
      this.wobbleHidden.clear();
    }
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
