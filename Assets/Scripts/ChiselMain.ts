// ChiselMain.ts — entry orchestrator for Chisel (3D nonogram on Specs).
// Size reason: hosts the full LEAF test-hook API (getState etc.) alongside the flow table; splitting would scatter the hook surface.
// Owns: the game flow table (silhouette pick -> block summon -> mode/act/check -> solve -> statue),
//       the ChiselState instance, input lock, LEAF test-hook API and [Chisel] structured logs.
// @inputs: blockController, silhouettes, solveAnimator, audio, toolbar, toast, startHint (typed script handles),
//          cameraObject (scene Camera), tuning knobs. All wired by bootstrap.
// Must NOT: build meshes, create UI (Hard Rule 3), or call sibling components from onAwake
//           (everything cross-component happens in onStart via OnStartEvent).

import { PUZZLES, PuzzleDef } from "./ChiselPuzzleData";
import {
  ChiselMode,
  CHISEL_MODES,
  CubeActEvent,
  SolveTargets,
  chiselLog,
  computeBlockPose,
  cameraLookDir,
  cubeIndex,
  CUBE_CHISELLED,
} from "./ChiselSceneContracts";
import { ChiselState } from "./ChiselState";
import { ChiselBlockController } from "./ChiselBlockController";
import { ChiselSilhouettes } from "./ChiselSilhouettes";
import { ChiselSolveAnimator } from "./ChiselSolveAnimator";
import { ChiselAudioController } from "./ChiselAudioController";
import { ChiselToolbarUI } from "./ChiselToolbarUI";
import { ChiselToastUI } from "./ChiselToastUI";
import { ChiselStartHintUI } from "./ChiselStartHintUI";

@component
export class ChiselMain extends BaseScriptComponent {
  @input
  @hint("Flip on to wireframe every collider/body in the scene (takes effect on preview restart)")
  debugColliders: boolean = false;

  @input
  @hint("Scene Camera object (summon/solve poses are computed from it)")
  cameraObject!: SceneObject;

  @input blockController!: ChiselBlockController;
  @input silhouettes!: ChiselSilhouettes;
  @input solveAnimator!: ChiselSolveAnimator;
  @input audio!: ChiselAudioController;
  @input toolbar!: ChiselToolbarUI;
  @input toast!: ChiselToastUI;
  @input startHint!: ChiselStartHintUI;

  @input
  @hint("Distance of the active block centre in front of the eye (cm)")
  summonDistanceCm: number = 65;

  @input
  @hint("How far below eye height the block hovers (cm)")
  summonDropCm: number = 6;

  @input
  @hint("Seconds of the fly-in tween when a puzzle is summoned")
  summonSeconds: number = 0.6;

  @input
  @hint("Seconds cube input stays locked after summon")
  inputLockSeconds: number = 0.4;

  @input
  messageWrongTemplate: string = "{n} cubes are wrong";

  @input
  messageWrongSingular: string = "1 cube is wrong";

  @input
  messageSolved: string = "Solved!";

  private state!: ChiselState;
  private started = false;
  private busy = false;
  private lockUntil = 0;
  private refsOk = false;

  onAwake(): void {
    this.refsOk = this.validateRefs();
    if (!this.refsOk) {
      return;
    }
    this.state = new ChiselState(PUZZLES);
    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  private validateRefs(): boolean {
    const missing: string[] = [];
    if (isNull(this.cameraObject)) missing.push("cameraObject");
    if (!this.blockController) missing.push("blockController");
    if (!this.silhouettes) missing.push("silhouettes");
    if (!this.solveAnimator) missing.push("solveAnimator");
    if (!this.audio) missing.push("audio");
    if (!this.toolbar) missing.push("toolbar");
    if (!this.toast) missing.push("toast");
    if (!this.startHint) missing.push("startHint");
    if (missing.length > 0) {
      print("[Chisel] ChiselMain: required @input not wired: " + missing.join(", ") + ". Check bootstrap Phase B.");
      return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ lifecycle
  private onStart(): void {
    this.silhouettes.onSilhouettePicked.add((i: number) => this.selectPuzzle(i));
    this.toolbar.onModeSelected.add((m: ChiselMode) => this.setMode(m));
    this.toolbar.onPhysicsToggled.add((on: boolean) => this.setPhysics(on));
    this.toolbar.onCheck.add(() => {
      this.check();
    });
    this.blockController.onCubeActed.add((e: CubeActEvent) => {
      this.actOnCube(e.x, e.y, e.z);
    });
    this.blockController.onLanded.add(() => this.onBlockLanded());

    this.blockController.setVisible(false);
    this.toolbar.setMode(this.state.mode);
    this.toolbar.setPhysics(false);
    this.toolbar.setVisible(false);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);

    if (this.debugColliders) {
      for (let i = 0; i < global.scene.getRootObjectsCount(); i++) {
        this.setColliderDebugAll(global.scene.getRootObject(i), true);
      }
    }
    this.started = true;
    chiselLog("ready", { puzzles: PUZZLES.length });
  }

  private onUpdate(): void {
    if (!this.started || this.state.activePuzzle < 0) {
      return;
    }
    if (!this.blockController.isVisible()) {
      return;
    }
    const c = this.blockController.getCenterWorld();
    const h = this.blockController.getHalfExtentCm();
    if (!this.busy) {
      this.toolbar.setAnchor(c, h);
    }
    this.toast.setAnchor(c, h);
  }

  // ------------------------------------------------------------------ flow
  selectPuzzle(i: number): void {
    if (!this.started || this.busy) {
      chiselLog("select_ignored", { puzzle: i, reason: this.busy ? "busy" : "not_started" });
      return;
    }
    if (i < 0 || i >= PUZZLES.length) {
      chiselLog("select_ignored", { puzzle: i, reason: "out_of_range" });
      return;
    }
    if (this.state.solved[i]) {
      chiselLog("select_ignored", { puzzle: i, reason: "already_solved" });
      return;
    }
    const def: PuzzleDef = PUZZLES[i];
    this.state.select(i);
    this.state.physicsOn = false;
    const cubes = this.state.activeCubes() as Uint8Array;

    this.blockController.load(def, cubes);
    this.blockController.setMode(this.state.mode);
    this.blockController.setWrongSet(null);
    this.blockController.setPhysics(false);

    const pose = this.blockPose(def);
    const from = this.silhouettes.getSilhouetteWorldPos(i);
    this.blockController.summon(from, pose.pos, pose.rot, this.summonSeconds);
    this.blockController.setInputEnabled(true);
    this.lockUntil = getTime() + this.summonSeconds + this.inputLockSeconds;

    this.toolbar.setMode(this.state.mode);
    this.toolbar.setPhysics(false);
    this.toolbar.setEnabled(true);
    this.toolbar.setVisible(true);
    this.toolbar.setAnchor(pose.pos, this.blockController.getHalfExtentCm());
    this.startHint.hideStartHint();
    this.audio.playPuzzleSummon();
    chiselLog("puzzle_selected", { puzzle: i, id: def.id, size: def.size, cubeCm: this.blockController.getCubeCm() });
  }

  setMode(m: ChiselMode): void {
    if (!this.started || CHISEL_MODES.indexOf(m) < 0) {
      return;
    }
    const prev = this.state.mode;
    this.state.mode = m;
    this.toolbar.setMode(m);
    if (this.state.activePuzzle >= 0 && !this.busy) {
      this.blockController.setMode(m);
    }
    if (prev !== m) {
      this.audio.playModeClick();
    }
    chiselLog("mode_changed", { mode: m, prev: prev });
  }

  setPhysics(on: boolean): void {
    if (!this.started || this.busy) {
      return;
    }
    this.state.physicsOn = on;
    this.toolbar.setPhysics(on);
    if (this.state.activePuzzle >= 0) {
      this.blockController.setPhysics(on);
    }
    this.audio.playModeClick();
    chiselLog("physics_toggled", { on: on });
  }

  actOnCube(x: number, y: number, z: number): boolean {
    if (!this.started || this.busy || this.state.activePuzzle < 0) {
      return false;
    }
    if (getTime() < this.lockUntil) {
      chiselLog("act_ignored", { reason: "input_lock" });
      return false;
    }
    const def = this.state.activeDef() as PuzzleDef;
    const n = def.size;
    if (x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= n) {
      return false;
    }
    const idx = cubeIndex(x, y, z, n);
    const r = this.state.act(idx);
    if (!r.changed || r.event === null) {
      return false;
    }
    this.blockController.setWrongSet(this.state.wrongSet.size > 0 ? this.state.wrongSet : null);
    this.blockController.refresh();
    if (r.event === "cube_chiselled") this.audio.playChiselPop();
    else if (r.event === "cube_restored") this.audio.playRestoreWhoosh();
    else this.audio.playMarkTick();
    chiselLog(r.event, { puzzle: this.state.activePuzzle, x: x, y: y, z: z, index: idx });
    return true;
  }

  check(): { wrong: number; solved: boolean } {
    if (!this.started || this.busy || this.state.activePuzzle < 0) {
      return { wrong: -1, solved: false };
    }
    const r = this.state.check();
    const n = r.wrong.length;
    chiselLog("check_result", { puzzle: this.state.activePuzzle, wrong: n, solved: r.solved, cubes: r.wrong.slice(0, 40) });
    if (r.solved) {
      this.toast.showCheckResult(this.messageSolved, true);
      this.blockController.setWrongSet(null);
      this.startSolve();
    } else {
      const msg = n === 1 ? this.messageWrongSingular : this.messageWrongTemplate.replace("{n}", "" + n);
      this.toast.showCheckResult(msg, false);
      this.blockController.setWrongSet(this.state.wrongSet);
      this.audio.playCheckWrong();
    }
    return { wrong: n, solved: r.solved };
  }

  private onBlockLanded(): void {
    const p = this.blockController.getCenterWorld();
    this.audio.playBlockLand();
    chiselLog("block_landed", { x: p.x, y: p.y, z: p.z });
  }

  private startSolve(): void {
    const i = this.state.activePuzzle;
    const def = this.state.activeDef() as PuzzleDef;
    this.busy = true;
    this.state.physicsOn = false;
    this.blockController.setPhysics(false);
    this.blockController.setInputEnabled(false);
    this.blockController.setMode("chisel"); // hides ghosts + disables manipulation
    this.toolbar.setPhysics(false);
    this.toolbar.setEnabled(false);
    this.toolbar.setVisible(false);
    this.silhouettes.setPickable(false);

    const hover = this.blockPose(def);
    const statue = this.silhouettes.getStatueWorldPose(i);
    const cur = this.blockController.getSceneObject().getTransform().getWorldRotation();
    const targets: SolveTargets = {
      hoverPos: hover.pos,
      hoverRot: cur,
      uprightRot: hover.rot,
      targetPos: statue.pos,
      targetRot: statue.rot,
      targetScale: statue.cubeCm / this.blockController.getCubeCm(),
    };
    this.solveAnimator.play(
      this.blockController,
      targets,
      (phase: string) => {
        if (phase === "merged") {
          this.audio.playSolveFanfare();
        }
      },
      () => this.finishSolve(i)
    );
  }

  private finishSolve(i: number): void {
    this.silhouettes.setSolved(i, true);
    this.blockController.setVisible(false);
    this.blockController.resetScale();
    this.state.clearActive();
    this.state.mode = "chisel";
    this.toolbar.setMode("chisel");
    this.toolbar.setVisible(false);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);
    this.busy = false;
    chiselLog("puzzle_solved", { puzzle: i, id: PUZZLES[i].id, solvedCount: this.state.solved.filter((s) => s).length });
  }

  private blockPose(def: PuzzleDef): { pos: vec3; rot: quat } {
    const camT = this.cameraObject.getTransform();
    const cubeCm = this.blockController.getCubeCm();
    return computeBlockPose(
      camT.getWorldPosition(),
      cameraLookDir(this.cameraObject),
      def.size,
      cubeCm,
      this.summonDistanceCm,
      this.summonDropCm,
      def.frontYawDeg
    );
  }

  // ------------------------------------------------------------------ LEAF test hooks
  /** Test hook: chisel every non-shape cube, then leave `leaveWrong` errors. */
  applySolution(leaveWrong: number): void {
    if (!this.started || this.busy || this.state.activePuzzle < 0) {
      return;
    }
    this.state.applySolution(Math.max(0, Math.floor(leaveWrong)));
    this.blockController.setWrongSet(null);
    this.blockController.refresh();
    chiselLog("solution_applied", { puzzle: this.state.activePuzzle, leaveWrong: leaveWrong });
  }

  getCubeWorldPos(x: number, y: number, z: number): vec3 {
    if (!this.started || this.state.activePuzzle < 0) {
      return vec3.zero();
    }
    return this.blockController.getCubeWorldPos(x, y, z);
  }

  getSilhouetteWorldPos(i: number): vec3 {
    if (!this.started) {
      return vec3.zero();
    }
    return this.silhouettes.getSilhouetteWorldPos(i);
  }

  isBusy(): boolean {
    return this.busy;
  }

  getState(): {
    activePuzzle: number;
    mode: ChiselMode;
    physics: boolean;
    wrongCount: number;
    wrongCubes: number[];
    presentCount: number;
    chiselledCount: number;
    markedCount: number;
    solved: boolean[];
    blockWorldPos: vec3;
    blockVisible: boolean;
    ghostsVisible: boolean;
    manipulationEnabled: boolean;
    numbersVisible: boolean;
    statueSolved: boolean[];
  } {
    const counts = this.state ? this.state.counts() : { present: 0, chiselled: 0, marked: 0 };
    const wrong: number[] = [];
    if (this.state) {
      this.state.wrongSet.forEach((v: number) => wrong.push(v));
    }
    const ready = this.started;
    const statueSolved: boolean[] = [];
    for (let i = 0; i < PUZZLES.length; i++) {
      statueSolved.push(ready ? this.silhouettes.isSolved(i) : false);
    }
    return {
      activePuzzle: this.state ? this.state.activePuzzle : -1,
      mode: this.state ? this.state.mode : "chisel",
      physics: this.state ? this.state.physicsOn : false,
      wrongCount: wrong.length,
      wrongCubes: wrong,
      presentCount: counts.present,
      chiselledCount: counts.chiselled,
      markedCount: counts.marked,
      solved: this.state ? this.state.solved.slice() : [],
      blockWorldPos: ready ? this.blockController.getCenterWorld() : vec3.zero(),
      blockVisible: ready ? this.blockController.isVisible() : false,
      ghostsVisible: ready ? this.blockController.isGhostsVisible() : false,
      manipulationEnabled: ready ? this.blockController.isManipulationEnabled() : false,
      numbersVisible: ready ? this.blockController.isNumbersVisible() : false,
      statueSolved: statueSolved,
    };
  }

  /** Test helper: first cube index that is not chiselled yet (in the shape or not), or -1. */
  findCubeToChisel(): number {
    const cubes = this.state ? this.state.activeCubes() : null;
    if (!cubes) return -1;
    for (let i = 0; i < cubes.length; i++) {
      if (cubes[i] !== CUBE_CHISELLED) {
        return i;
      }
    }
    return -1;
  }

  // ------------------------------------------------------------------ debug colliders (Hard Rule 6.7)
  private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
    const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null;
    if (c) c.debugDrawEnabled = enable;
    const b = obj.getComponent("Physics.BodyComponent") as ColliderComponent | null;
    if (b) b.debugDrawEnabled = enable;
    for (let i = 0; i < obj.getChildrenCount(); i++) {
      this.setColliderDebugAll(obj.getChild(i), enable);
    }
  }
}
