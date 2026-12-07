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
  WORLD_RENDER_ORDER,
} from "./ChiselSceneContracts";
import { PuzzleDef } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildBlockMesh, buildGhostMesh } from "./ChiselBlockMesh";
import { buildLowPolyMesh, getLowPolyShape } from "./ChiselLowPoly";
import { ChiselFigures } from "./ChiselFigures";
import { pickVoxel, worldRayToGrid } from "./ChiselVoxelPick";
import { ChiselCubeFx } from "./ChiselCubeFx";

@component
export class ChiselBlockController extends BaseScriptComponent {
  @input atlasMaterial: Material;
  @input ghostMaterial: Material;
  @input baseBlockWidthCm: number = 18;
  @input minCubeCm: number = 3;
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
  @input @hint("Speed of the cube pop effect (1 = normal; lower to watch it slowly)") popTimeScale: number = 1;
  @input @hint("Seconds the wrong cubes flash coral after Check, before they return to their own colour") wrongFlashSec: number = 1;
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
  private colliderHalf: vec3 = vec3.zero(); // half size of the collider box (cm, local)
  private mode: ChiselMode = "chisel";
  private hoverIndex = -1;
  private wrongSet: Set<number> | null = null;
  private wrongFlashLeft = 0; // seconds the wrong cubes still show coral after Check
  private highlightSet: Set<number> | null = null;
  private fixedTile = -1;
  private solutionColorT = 0;
  private mergeT = 0;
  private colorWave = false;
  private lowPolyT = 0; // solve: 0 = cube figure, up to 1 = the low poly figure (replaces the cube mesh)
  private figureObj: SceneObject | null = null; // the puzzle's finished 3D figure (ChiselFigures), once spawned
  private figureScale = 1; // its fitted scale
  private figureT = 0; // 0 = cubes only, 1 = figure only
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
    this.blockVisual.setRenderOrder(WORLD_RENDER_ORDER);
    if (this.atlasMaterial) this.blockVisual.mainMaterial = this.atlasMaterial;

    // Drawn after the block (lower sibling), same geometry as the lit rings, so LessEqual depth lets it overlay.
    this.ringObj = global.scene.createSceneObject("ChiselHighlightRings");
    this.ringObj.setParent(root);
    this.ringVisual = this.ringObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    this.ringVisual.setRenderOrder(WORLD_RENDER_ORDER); // same order as the block: hierarchy keeps it after
    if (this.atlasMaterial) {
      this.ringMaterial = this.atlasMaterial.clone();
      this.ringVisual.mainMaterial = this.ringMaterial;
    }
    this.ringVisual.enabled = false;

    this.ghostObj = global.scene.createSceneObject("ChiselGhosts");
    this.ghostObj.setParent(root);
    this.ghostVisual = this.ghostObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    this.ghostVisual.setRenderOrder(WORLD_RENDER_ORDER);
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
    if (this.fx) this.fx.update(getDeltaTime() * Math.max(0, this.popTimeScale));
    if (this.wrongFlashLeft > 0) {
      this.wrongFlashLeft -= getDeltaTime();
      if (this.wrongFlashLeft <= 0) {
        this.wrongFlashLeft = 0;
        this.wrongSet = null;
        this.refresh();
      }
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
    if (this.lowPolyT > 0) {
      const mesh = buildLowPolyMesh(getLowPolyShape(this.clues, this.cubeCm), this.clues, this.lowPolyT, null);
      if (mesh) this.blockVisual.mesh = mesh;
      this.blockVisual.enabled = !!mesh;
      this.ringVisual.enabled = false;
      return;
    }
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
      wrongSet: this.wrongSet,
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
    this.blockObj.enabled = this.visible && this.figureT < 1;
    this.ringObj.enabled = this.visible && this.figureT <= 0;
    if (this.figureObj) this.figureObj.enabled = this.visible && this.figureT > 0;
    this.ghostObj.enabled = this.visible && this.mode === "restore";
    this.body.enabled = this.visible;
    this.applyInputState();
  }

  private applyInputState(): void {
    const on = this.visible && this.inputEnabled;
    this.interactable.enabled = on;
    this.moveEnabled = on && this.mode === "move" && !this.summoning;
  }


  /**
   * Collider box (centred on the block): on each axis, wide enough for every non-void cube. A puzzle uses its
   * whole grid; a tutorial row or slab gets a thin box, so the empty grid around it can't block pinches on
   * the tutorial card's buttons.
   */
  private colliderSize(cubes: Uint8Array): vec3 {
    const n = this.size;
    const half = [0, 0, 0];
    for (let k = 0; k < cubes.length; k++) {
      if (cubes[k] === CUBE_VOID) continue;
      const p = [k % n, Math.floor(k / n) % n, Math.floor(k / (n * n))];
      for (let a = 0; a < 3; a++) {
        half[a] = Math.max(half[a], Math.abs(p[a] - n / 2), Math.abs(p[a] + 1 - n / 2));
      }
    }
    const w = this.size * this.cubeCm;
    if (half[0] === 0) return new vec3(w, w, w);
    return new vec3(2 * half[0] * this.cubeCm, 2 * half[1] * this.cubeCm, 2 * half[2] * this.cubeCm);
  }

  // ------------------------------------------------------------ public API
  /** widthCm > 0: the block is exactly this wide (cm), whatever its size (the tutorial trophy, so its step fits the view). */
  load(def: PuzzleDef, cubes: Uint8Array, widthCm: number = 0): void {
    this.def = def;
    this.cubes = cubes;
    this.size = def.size;
    this.clues = getClues(def);
    this.cubeCm = widthCm > 0 ? widthCm / def.size : cubeCmFor(def.size, this.baseBlockWidthCm, this.minCubeCm);
    const box = Shape.createBoxShape();
    box.size = this.colliderSize(cubes);
    this.colliderHalf = box.size.uniformScale(0.5);
    this.body.shape = box;
    this.resetScale();
    this.fixedTile = -1;
    this.solutionColorT = 0;
    this.mergeT = 0;
    this.colorWave = false;
    this.lowPolyT = 0;
    this.clearFigure();
    this.hoverIndex = -1;
    this.wrongFlashLeft = 0;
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
    this.wrongFlashLeft = 0;
    this.wrongSet = set;
    this.refresh();
  }

  /** After a failed Check: the wrong cubes flash coral for wrongFlashSec, then return to their own colour. */
  flashWrong(set: Set<number>): void {
    this.wrongSet = new Set<number>(set);
    this.wrongFlashLeft = Math.max(0.01, this.wrongFlashSec);
    this.refresh();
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

  /**
   * Solve: morph the coloured, merged figure into its low poly figure (0 = cubes, 1 = low poly). Above 0 the block
   * shows the solution's low poly mesh in solution colours instead of the cubes. load() sets it back to 0.
   */
  setLowPoly(t: number): void {
    this.lowPolyT = Math.max(0, Math.min(1, t));
    this.rebuildBlock();
  }

  /**
   * Solve: the coloured cube figure turns into the puzzle's finished 3D figure (0 = cubes, 1 = figure). The cubes
   * shrink toward the grid centre while the figure grows up from the grid's bottom, with a small overshoot.
   * A puzzle without a figure prefab morphs into its voxel low poly shape instead (setLowPoly). load() resets it.
   */
  setFigure(t: number): void {
    if (!this.def) return;
    const k = Math.max(0, Math.min(1, t));
    if (!ChiselFigures.has(this.def.id)) {
      this.setLowPoly(k);
      return;
    }
    if (!this.figureObj && k > 0) {
      this.figureObj = ChiselFigures.spawnFigure(this.def.id, this.getSceneObject(), this.size * this.cubeCm);
      if (!this.figureObj) {
        this.setLowPoly(k);
        return;
      }
      this.figureScale = this.figureObj.getTransform().getLocalScale().x;
    }
    this.figureT = k;
    const shrink = Math.max(0.001, 1 - k * k * (3 - 2 * k));
    this.blockObj.getTransform().setLocalScale(new vec3(shrink, shrink, shrink));
    if (this.figureObj) {
      // easeOutBack: grows a little past full size, then settles.
      const c = 1.4;
      const u = k - 1;
      const grow = Math.max(0.001, 1 + (c + 1) * u * u * u + c * u * u);
      const s = this.figureScale * grow;
      this.figureObj.getTransform().setLocalScale(new vec3(s, s, s));
    }
    this.applyVisibility();
  }

  private clearFigure(): void {
    if (this.figureObj) this.figureObj.destroy();
    this.figureObj = null;
    this.figureT = 0;
    this.blockObj.getTransform().setLocalScale(vec3.one());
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
    if (!v && this.fx) this.fx.clear();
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

  /** Half size of the collider box (cm, local, unscaled and unrotated): the block's real cubes, not its whole grid. */
  getColliderHalfLocal(): vec3 {
    return this.colliderHalf;
  }

  /** Vertical half-height (cm, world) of the collider box: how far it reaches above the block centre. */
  getColliderHalfHeightCm(): number {
    const tr = this.getTransform();
    const rot = tr.getWorldRotation();
    const scale = tr.getWorldScale().x;
    const h = this.colliderHalf;
    const ax = Math.abs(rot.multiplyVec3(vec3.right()).y);
    const ay = Math.abs(rot.multiplyVec3(vec3.up()).y);
    const az = Math.abs(rot.multiplyVec3(vec3.forward()).y);
    return scale * (h.x * ax + h.y * ay + h.z * az);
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
