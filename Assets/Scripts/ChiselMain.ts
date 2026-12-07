// ChiselMain.ts — entry orchestrator for Chisel (3D nonogram on Specs).
// Size reason: hosts the full LEAF test-hook API (getState etc.) alongside the flow table; splitting would scatter the hook surface.
// Owns: the game flow table (silhouette pick -> block summon -> mode/act/check -> solve -> statue),
//       the tutorial flow (tutorial statue pick -> steps from ChiselTutorial -> trophy statue; skip / exit),
//       the ChiselState instances (puzzles + tutorial), input lock, LEAF test-hook API and [Chisel] logs.
// @inputs: blockController, silhouettes, solveAnimator, audio, toolbar, toast, startHint, tutorialCard,
//          tutorialStatue (typed script handles),
//          cameraObject (scene Camera), tuning knobs. All wired by bootstrap.
// Must NOT: build meshes, create UI (Hard Rule 3), or call sibling components from onAwake
//           (everything cross-component happens in onStart via OnStartEvent).

import { InteractionManager } from "InteractionKit.lspkg/Core/InteractionManager/InteractionManager";
import { Interactor, InteractorInputType, InteractorTriggerType } from "InteractionKit.lspkg/Core/Interactor/Interactor";
import { HandInputData } from "InteractionKit.lspkg/Providers/HandInputData/HandInputData";
import { PUZZLES, PuzzleDef, TUTORIAL_PUZZLES } from "./ChiselPuzzleData";
import {
  ChiselMode,
  CHISEL_MODES,
  CubeActEvent,
  SolveTargets,
  chiselLog,
  computeBlockPose,
  cameraLookDir,
  cubeIndex,
  lineAxisForFace,
  CUBE_CHISELLED,
  CUBE_MARKED,
  CUBE_VOID,
  StatuePose,
  TILE_FLAT,
} from "./ChiselSceneContracts";
import { ChiselState } from "./ChiselState";
import { ChiselBlockController } from "./ChiselBlockController";
import { ChiselSilhouettes } from "./ChiselSilhouettes";
import { ChiselSolveAnimator } from "./ChiselSolveAnimator";
import { ChiselAudioController } from "./ChiselAudioController";
import { ChiselToolbarUI } from "./ChiselToolbarUI";
import { ChiselToastUI } from "./ChiselToastUI";
import { ChiselStartHintUI } from "./ChiselStartHintUI";
import { ChiselTutorialCardUI } from "./ChiselTutorialCardUI";
import { ChiselTutorialStatue } from "./ChiselTutorialStatue";
import { ChiselBlockTitle } from "./ChiselBlockTitle";
import { TUTORIAL_STEPS, TUTORIAL_ROTATE_DEG, TUTORIAL_PUZZLE_TROPHY, tutorialGoalMet } from "./ChiselTutorial";
import { getClues } from "./ChiselClues";
import { PLINTH_HEIGHT_CM, PLINTH_EXTRA_CM } from "./ChiselBlockMesh";
import { FlickRule, FlickTrack } from "./ChiselFlick";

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
  @input tutorialCard!: ChiselTutorialCardUI;
  @input tutorialStatue!: ChiselTutorialStatue;

  @input
  @allowUndefined
  @hint("3D bouncing 'Solved!' title, shown where the toolbar was while the block rises and merges (replaces the Solved message)")
  solvedTitle: ChiselBlockTitle;

  @input
  @hint("Distance of the active block centre in front of the eye (cm)")
  summonDistanceCm: number = 65;

  @input
  @hint("How far below eye height the block hovers (cm)")
  summonDropCm: number = 6;

  @input
  @hint("Tutorial trophy (steps 11-12): distance in front of the eye (cm), farther so the trophy and the step card both fit the view")
  tutorialTrophyDistanceCm: number = 65;

  @input
  @hint("Tutorial trophy (steps 11-12): block width (cm), smaller than a puzzle so the card, trophy and toolbar fit the view together")
  tutorialTrophyWidthCm: number = 13;

  @input
  @hint("How much higher the 'Solved!' title sits than the toolbar's spot under the solved figure (cm)")
  solvedTitleLiftCm: number = 3;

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

  @input
  @hint("Tutorial card title when a step is done (the card turns mint until the next step)")
  messageStepDone: string = "Nice!";

  @input
  @hint("Toast when Check is pressed before the tutorial's last step")
  messageTutorialCheckEarly: string = "Follow the card above the block";

  @input
  @hint("Seconds between finishing a tutorial step and the next one")
  tutorialStepDelaySec: number = 1.1;

  @input
  @hint("Seconds the statue's plinth lights up when a solved statue lands on it")
  landFlashSec: number = 0.35;

  @input
  @hint("If no statue is placed after this many seconds, the hint asks the user to look at a surface")
  noSurfaceAfterSec: number = 30;

  @input
  @hint("Hint first line shown when no surface has been found")
  messageNoSurface: string = "No surface found. Look at a table";

  @input
  @hint("Flick to close: longest pinch in empty space that still counts as a flick (s)")
  flickMaxSec: number = 0.6;

  @input
  @hint("Flick to close: shortest distance the hand (or the pointer, at block distance) travels (cm)")
  flickMinCm: number = 8;

  @input
  @hint("Flick to close: peak speed the hand (or pointer) must reach (cm/s)")
  flickMinSpeed: number = 60;

  @input
  @hint("A solved puzzle waits for a flick; after this many seconds in colour a tip says how to put it away")
  flickTipAfterSec: number = 6;

  @input
  @hint("Tip shown on a solved puzzle that is still waiting to be put away (\\n starts the second line)")
  messageFlickTip: string = "Pinch empty space and flick\nto put it away";

  @input
  @hint("Gap between the bottom of the 'Solved!' title and the top of the flick tip (cm)")
  flickTipGapCm: number = 1.5;

  private state!: ChiselState;
  private started = false;
  private busy = false;
  private lockUntil = 0;
  private refsOk = false;
  private startTime = 0;
  private noSurfaceShown = false;

  // Tutorial: its own ChiselState over TUTORIAL_PUZZLES. tutStep = -1 when not in the tutorial.
  private tutState!: ChiselState;
  private tutStep = -1;
  private tutDone = false;
  private tutAdvancing = false;
  private tutGen = 0; // bumped on start / exit so a pending step advance can tell it is stale
  private tutRot0: quat = quat.quatIdentity();
  private tutDelay: DelayedCallbackEvent | null = null;
  private tutDelayGen = -1;

  // A flick (quick pinch-and-flick in empty space) closes the open puzzle; a slow pinch-and-move does nothing.
  // Tracked hands: the pinch point between thumb and index. Mouse / test interactors: a point on their ray at block distance.
  private rayDown = new Map<Interactor, boolean>();
  private rayFlicks = new Map<Interactor, FlickTrack>();
  private handFlicks: { [side: string]: FlickTrack | null } = { left: null, right: null };
  private tutFlickReady = false; // the tutorial's last step: the solved trophy waits for a flick
  private solvedWaiting = -1; // a solved puzzle (index) waiting in front of the user for a flick
  private solvedSince = -1; // when it turned fully coloured (the tip timer starts here)
  private tipShown = false;
  private tipPos: vec3 | null = null; // where the flick tip sits: under the "Solved!" title
  private inspecting = -1; // a solved puzzle (index) brought out to look at: no toolbar, pinch and drag moves it

  onAwake(): void {
    this.refsOk = this.validateRefs();
    if (!this.refsOk) {
      return;
    }
    this.state = new ChiselState(PUZZLES);
    this.tutState = new ChiselState(TUTORIAL_PUZZLES);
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
    if (!this.tutorialCard) missing.push("tutorialCard");
    if (!this.tutorialStatue) missing.push("tutorialStatue");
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
    this.toolbar.onCheck.add(() => {
      this.check();
    });
    this.blockController.onCubeActed.add((e: CubeActEvent) => {
      this.actOnCube(e.x, e.y, e.z, e.face);
    });
    this.tutorialStatue.onPicked.add(() => this.startTutorial());
    this.silhouettes.onTutorialSpot.add((p: vec3) => this.tutorialStatue.placeAt(p));
    this.tutorialCard.onSkip.add(() => this.skipTutorialStep());
    this.tutorialCard.onExit.add(() => this.exitTutorial());
    for (const side of ["left", "right"]) {
      const hand = HandInputData.getInstance().getHand(side as "left" | "right");
      hand.onPinchDown.add(() => this.onHandPinchDown(side));
      hand.onPinchUp.add(() => this.onHandPinchUp(side));
      hand.onPinchCancel.add(() => (this.handFlicks[side] = null));
    }
    this.tutDelay = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent;
    this.tutDelay.bind(() => this.onTutorialDelay());

    this.blockController.setVisible(false);
    this.toolbar.setMode(this.state.mode);
    this.toolbar.setVisible(false);
    this.tutorialCard.hide();
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);

    if (this.debugColliders) {
      for (let i = 0; i < global.scene.getRootObjectsCount(); i++) {
        this.setColliderDebugAll(global.scene.getRootObject(i), true);
      }
    }
    this.started = true;
    this.startTime = getTime();
    chiselLog("ready", { puzzles: PUZZLES.length });
  }

  private onUpdate(): void {
    if (this.started) {
      this.updateNoSurfaceHint();
      this.updateFlicks();
      this.updateFlickTip();
      this.tutorialStatue.setGuideHidden(this.blockController.isVisible());
    }
    if (!this.started || this.cur().activePuzzle < 0) {
      return;
    }
    if (!this.blockController.isVisible()) {
      return;
    }
    const c = this.blockController.getCenterWorld();
    const h = this.blockController.getHalfExtentCm();
    if (!this.busy) {
      if (this.inTutorial()) {
        // From the block's collider, not its whole grid: tutorial rows sit inside a grid of void cubes. The card
        // has to clear the collider (or the block would catch pinches meant for its buttons), and both card and
        // toolbar hug the real cubes so the stack stays short enough to fit the view.
        const ch = this.blockController.getColliderHalfHeightCm();
        this.toolbar.setAnchor(c, ch);
        this.tutorialCard.setAnchor(c, ch);
      } else {
        this.toolbar.setAnchor(c, h);
      }
    }
    if (this.tipPos) this.toast.placeAt(this.tipPos);
    else this.toast.setAnchor(c, h);
    this.updateTutorialRotateGoal();
  }

  /** The state input goes to: the tutorial's while it runs, else the puzzles'. */
  private cur(): ChiselState {
    return this.tutStep >= 0 ? this.tutState : this.state;
  }

  private inTutorial(): boolean {
    return this.tutStep >= 0;
  }

  /** While no statue has been placed for noSurfaceAfterSec, the hint's first line says so. */
  private updateNoSurfaceHint(): void {
    const want = this.silhouettes.getPlacedCount() === 0 && !this.tutorialStatue.isSpawned() && getTime() - this.startTime >= this.noSurfaceAfterSec;
    if (want === this.noSurfaceShown) {
      return;
    }
    this.noSurfaceShown = want;
    this.startHint.setFirstLine(want ? this.messageNoSurface : null);
    chiselLog("no_surface_hint", { shown: want });
  }

  /** Where a mouse / test interactor points, at the block's distance (so a pointer flick is measured like a hand one). */
  private rayPoint(it: Interactor): vec3 | null {
    const s = it.startPoint;
    const d = it.direction;
    return s && d ? s.add(d.normalize().uniformScale(this.summonDistanceCm)) : null;
  }

  /** The pinch point of a tracked hand, or null. */
  private handPoint(side: string): vec3 | null {
    const hand = HandInputData.getInstance().getHand(side as "left" | "right");
    if (!hand.isTracked()) return null;
    return hand.thumbTip.position.add(hand.indexTip.position).uniformScale(0.5);
  }

  /** A hand pinch while that hand's interactors target nothing starts a flick track. */
  private onHandPinchDown(side: string): void {
    const type = side === "left" ? InteractorInputType.LeftHand : InteractorInputType.RightHand;
    for (const it of InteractionManager.getInstance().getInteractorsByType(type)) {
      if (it.currentInteractable !== null) return;
    }
    const p = this.handPoint(side);
    this.handFlicks[side] = p ? new FlickTrack(getTime(), p) : null;
  }

  private onHandPinchUp(side: string): void {
    const track = this.handFlicks[side];
    this.handFlicks[side] = null;
    if (!track) return;
    const p = this.handPoint(side);
    if (p) track.sample(getTime(), p);
    this.judgeFlick(track, side + "_hand");
  }

  /**
   * Samples every open track. Mouse / test interactors are polled (not every interactor fires onTriggerStart):
   * a trigger that starts while targeting nothing opens a track, which is judged when the trigger ends.
   * Hands are tracked from HandInputData instead (onHandPinchDown / onHandPinchUp).
   */
  private updateFlicks(): void {
    const t = getTime();
    for (const side of ["left", "right"]) {
      const track = this.handFlicks[side];
      const p = track ? this.handPoint(side) : null;
      if (track && p) track.sample(t, p);
    }
    for (const it of InteractionManager.getInstance().getInteractorsByType(InteractorInputType.All)) {
      if ((it.inputType & InteractorInputType.BothHands) !== 0) continue;
      const down = it.currentTrigger !== InteractorTriggerType.None;
      const was = this.rayDown.get(it) === true;
      this.rayDown.set(it, down);
      const track = this.rayFlicks.get(it);
      if (down && !was) {
        const p = it.currentInteractable === null ? this.rayPoint(it) : null;
        if (p) this.rayFlicks.set(it, new FlickTrack(t, p));
      } else if (down && track) {
        const p = this.rayPoint(it);
        if (p) track.sample(t, p);
      } else if (!down && track) {
        this.rayFlicks.delete(it);
        this.judgeFlick(track, "ray");
      }
    }
  }

  private flickRule(): FlickRule {
    return { maxSec: this.flickMaxSec, minCm: this.flickMinCm, minSpeed: this.flickMinSpeed };
  }

  private judgeFlick(track: FlickTrack, source: string): void {
    const r = track.finish(getTime(), this.flickRule());
    chiselLog("empty_pinch", {
      source: source,
      flick: r.isFlick,
      sec: Math.round(r.sec * 100) / 100,
      travelCm: Math.round(r.travelCm * 10) / 10,
      peakSpeed: Math.round(r.peakSpeed),
    });
    if (r.isFlick) this.onFlick();
  }

  /** A flick in empty space: finishes the tutorial's last step, sends a waiting solved puzzle home, or puts the open puzzle away. */
  onFlick(): void {
    if (this.tutFlickReady) {
      this.finishFlickStep("flick");
      return;
    }
    if (this.solvedWaiting >= 0) {
      this.sendSolvedHome();
      return;
    }
    this.closePuzzle("flick");
  }

  /** A solved puzzle still waiting after flickTipAfterSec in colour gets a tip on how to put it away. */
  private updateFlickTip(): void {
    if (this.solvedWaiting < 0 || this.tipShown || this.solvedSince < 0) return;
    if (getTime() - this.solvedSince < this.flickTipAfterSec) return;
    this.tipShown = true;
    this.toast.showTip(this.messageFlickTip); // first, so getHeightCm() is the tip's (two lines) height
    if (this.solvedTitle && this.solvedTitle.isShowing()) {
      // Under the "Solved!" title: its centre, down by half its height, the gap and half the pill.
      const title = this.solvedTitle.getTransform().getWorldPosition();
      const down = this.solvedTitle.getSizeCm().y / 2 + this.flickTipGapCm + this.toast.getHeightCm() / 2;
      this.tipPos = title.sub(new vec3(0, down, 0));
      this.toast.placeAt(this.tipPos);
    }
    chiselLog("flick_tip_shown", { puzzle: this.solvedWaiting });
  }

  private clearSolvedWait(): void {
    this.solvedWaiting = -1;
    this.solvedSince = -1;
    if (this.tipShown) this.toast.hideCheckResult();
    this.tipShown = false;
    this.tipPos = null;
  }

  /** The flick on a waiting solved puzzle: it flies home (finishSolve runs when it lands). */
  private sendSolvedHome(): void {
    const i = this.solvedWaiting;
    this.clearSolvedWait();
    this.silhouettes.setPickable(false);
    this.tutorialStatue.setPickable(false);
    chiselLog("solved_sent_home", { puzzle: i });
    this.solveAnimator.release();
  }

  /** Picking a statue while a solved puzzle waits: it goes home at once (no flight), so the pick can go ahead. */
  private settleSolvedNow(): void {
    const i = this.solvedWaiting;
    if (i < 0) return;
    this.clearSolvedWait();
    this.solveAnimator.stop();
    chiselLog("solved_put_away_by_pick", { puzzle: i });
    this.finishSolve(i);
  }

  // ------------------------------------------------------------------ flow
  /**
   * Put the open puzzle away (a flick in empty space): the block flies home to its grey statue like a solved one
   * (same arc and timing), lands with a dust puff (no plinth flash), then hides. Its progress is kept; the start hint returns.
   * Not during the tutorial (it has Exit tutorial; its last step uses the flick itself), a solve, or the summon.
   */
  closePuzzle(reason: string = "test"): boolean {
    const i = this.state ? this.state.activePuzzle : -1;
    if (!this.started || this.busy || this.inTutorial() || i < 0) {
      return false;
    }
    if (this.blockController.isSummoning() || getTime() < this.lockUntil) {
      return false;
    }
    const def = PUZZLES[i];
    this.busy = true;
    this.blockController.setInputEnabled(false);
    this.blockController.setMode("chisel"); // hides ghosts + ends a Move grab; the puzzle's own mode is kept in state
    this.blockController.setHighlight(null);
    this.blockController.setWrongSet(null);
    this.toolbar.setEnabled(false);
    this.toolbar.setVisible(false);
    this.toast.hideCheckResult();
    const statue = this.silhouettes.getStatueWorldPose(i);
    const extent = def.size * statue.cubeCm;
    const landBase = statue.pos.sub(new vec3(0, extent / 2 + PLINTH_HEIGHT_CM, 0));
    const landHalf = (extent + PLINTH_EXTRA_CM) / 2;
    const here = this.blockController.getSceneObject().getTransform();
    const targets: SolveTargets = {
      hoverPos: here.getWorldPosition(),
      hoverRot: here.getWorldRotation(),
      uprightRot: here.getWorldRotation(),
      targetPos: statue.pos,
      targetRot: statue.rot,
      targetScale: statue.cubeCm / this.blockController.getCubeCm(),
    };
    chiselLog("puzzle_closing", { puzzle: i, id: def.id, reason: reason });
    this.solveAnimator.flyHome(
      this.blockController,
      targets,
      (phase: string) => {
        if (phase === "landed") this.blockController.puffAt(landBase, landHalf);
      },
      () => this.finishClose(i, reason)
    );
    return true;
  }

  /** The unfinished block has landed on its statue: hide it, keep its progress, back to the start hint. */
  private finishClose(i: number, reason: string): void {
    this.blockController.setVisible(false);
    this.blockController.resetScale();
    this.state.clearActive();
    const inspected = this.inspecting === i;
    this.inspecting = -1;
    this.toolbar.setMode(this.state.mode);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);
    this.tutorialStatue.setPickable(true);
    this.busy = false;
    chiselLog("puzzle_closed", { puzzle: i, id: PUZZLES[i].id, reason: reason, inspected: inspected });
  }

  /**
   * Picking a solved statue: its finished, coloured figure flies in to look at. No toolbar; the block is in
   * Move mode, so pinch and drag moves and turns it. A flick puts it back (closePuzzle).
   */
  private inspectPuzzle(i: number): void {
    if (this.inTutorial()) {
      this.exitTutorial();
    }
    const def: PuzzleDef = PUZZLES[i];
    this.state.select(i);
    this.inspecting = i;
    this.blockController.load(def, this.state.activeCubes() as Uint8Array);
    this.blockController.setVisualStyle(TILE_FLAT, 1); // merged and fully coloured, like the end of the solve
    this.blockController.setFigure(1); // ...shown as its finished 3D figure
    this.blockController.setMode("move"); // the puzzle's own mode in state is kept
    const pose = this.blockPose(def);
    this.blockController.summon(this.silhouettes.getSilhouetteWorldPos(i), pose.pos, pose.rot, this.summonSeconds);
    this.blockController.setInputEnabled(true);
    this.lockUntil = getTime() + this.summonSeconds + this.inputLockSeconds;
    this.toolbar.setEnabled(false);
    this.toolbar.setVisible(false);
    this.toast.hideCheckResult();
    this.startHint.hideStartHint();
    this.audio.playPuzzleSummon();
    chiselLog("puzzle_inspected", { puzzle: i, id: def.id });
  }

  /** True while a solved puzzle is out to look at (test hook). */
  isInspecting(): boolean {
    return this.inspecting >= 0;
  }

  selectPuzzle(i: number): void {
    this.settleSolvedNow(); // a solved puzzle still waiting goes home at once
    if (!this.started || this.busy) {
      chiselLog("select_ignored", { puzzle: i, reason: this.busy ? "busy" : "not_started" });
      return;
    }
    if (i < 0 || i >= PUZZLES.length) {
      chiselLog("select_ignored", { puzzle: i, reason: "out_of_range" });
      return;
    }
    if (this.state.solved[i]) {
      this.inspectPuzzle(i);
      return;
    }
    this.inspecting = -1;
    if (this.inTutorial()) {
      this.exitTutorial(); // picking a statue abandons the tutorial (its progress is reset)
    }
    const def: PuzzleDef = PUZZLES[i];
    this.state.select(i);
    const cubes = this.state.activeCubes() as Uint8Array;

    this.blockController.load(def, cubes);
    this.blockController.setMode(this.state.mode);
    this.blockController.setWrongSet(null);

    const pose = this.blockPose(def);
    const from = this.silhouettes.getSilhouetteWorldPos(i);
    this.blockController.summon(from, pose.pos, pose.rot, this.summonSeconds);
    this.blockController.setInputEnabled(true);
    this.lockUntil = getTime() + this.summonSeconds + this.inputLockSeconds;

    this.toolbar.setMode(this.state.mode);
    this.toolbar.setEnabled(true);
    this.toolbar.setVisible(true);
    this.toolbar.setAnchor(pose.pos, this.blockController.getHalfExtentCm());
    this.startHint.hideStartHint();
    this.audio.playPuzzleSummon();
    chiselLog("puzzle_selected", { puzzle: i, id: def.id, size: def.size, cubeCm: this.blockController.getCubeCm() });
  }

  setMode(m: ChiselMode): void {
    if (!this.started || CHISEL_MODES.indexOf(m) < 0 || this.inspecting >= 0) {
      return;
    }
    const st = this.cur();
    const prev = st.mode;
    st.mode = m;
    this.toolbar.setMode(m);
    if (st.activePuzzle >= 0 && !this.busy) {
      this.blockController.setMode(m);
    }
    if (prev !== m) {
      this.audio.playModeClick();
    }
    chiselLog("mode_changed", { mode: m, prev: prev });
  }

  /** face: the face the pinch ray entered through (Restore brings back that whole line); -1 = front-to-back line. */
  actOnCube(x: number, y: number, z: number, face: number = -1): boolean {
    const st = this.cur();
    if (!this.started || this.busy || st.activePuzzle < 0 || this.tutAdvancing || this.inspecting >= 0) {
      return false;
    }
    if (getTime() < this.lockUntil) {
      chiselLog("act_ignored", { reason: "input_lock" });
      return false;
    }
    const def = st.activeDef() as PuzzleDef;
    const n = def.size;
    if (x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= n) {
      return false;
    }
    const idx = cubeIndex(x, y, z, n);
    const before = (st.activeCubes() as Uint8Array)[idx];
    const r = st.act(idx, lineAxisForFace(face));
    if (!r.changed || r.event === null) {
      return false;
    }
    this.blockController.refresh();
    if (r.event === "cube_chiselled") this.blockController.popCube(x, y, z, before === CUBE_MARKED);
    if (r.event === "cube_chiselled") this.audio.playChiselPop();
    else if (r.event === "cube_restored") this.audio.playRestoreWhoosh();
    else this.audio.playMarkTick();
    chiselLog(r.event, { puzzle: st.activePuzzle, x: x, y: y, z: z, index: idx, count: r.count, tutorial: this.inTutorial() });
    this.checkTutorialCubeGoal();
    return true;
  }

  check(): { wrong: number; solved: boolean } {
    const st = this.cur();
    if (!this.started || this.busy || st.activePuzzle < 0 || this.tutAdvancing || this.inspecting >= 0) {
      return { wrong: -1, solved: false };
    }
    if (this.inTutorial() && TUTORIAL_STEPS[this.tutStep].goal !== "check") {
      this.toast.showCheckResult(this.messageTutorialCheckEarly, false);
      chiselLog("check_result", { tutorialStep: this.tutStep + 1, early: true });
      return { wrong: -1, solved: false };
    }
    const r = st.check();
    const n = r.wrong.length;
    chiselLog("check_result", { puzzle: st.activePuzzle, wrong: n, solved: r.solved, cubes: r.wrong.slice(0, 40), tutorial: this.inTutorial() });
    if (r.solved) {
      if (this.solvedTitle) this.toast.hideCheckResult();
      else this.toast.showCheckResult(this.messageSolved, true);
      this.blockController.setWrongSet(null);
      this.startSolve();
    } else {
      const msg = n === 1 ? this.messageWrongSingular : this.messageWrongTemplate.replace("{n}", "" + n);
      this.toast.showCheckResult(msg, false);
      this.blockController.flashWrong(st.wrongSet); // coral for a second, then their own colour
      this.audio.playCheckWrong();
    }
    return { wrong: n, solved: r.solved };
  }

  private startSolve(): void {
    const tutorial = this.inTutorial();
    const st = this.cur();
    const i = st.activePuzzle;
    const def = st.activeDef() as PuzzleDef;
    this.busy = true;
    this.blockController.setInputEnabled(false);
    this.blockController.setMode("chisel"); // hides ghosts + disables manipulation
    this.blockController.setHighlight(null);
    this.toolbar.setEnabled(false);
    this.toolbar.setVisible(false);
    this.tutorialCard.hide();
    this.silhouettes.setPickable(false);
    this.tutorialStatue.setPickable(false);

    const hover = this.blockPose(def);
    if (tutorial) {
      // The solve lifts the block by riseCm. Start that much lower, so the solved trophy waits exactly where the
      // step's block was and the last step's card (anchored to it) stays in view.
      hover.pos = hover.pos.sub(new vec3(0, this.solveAnimator.riseCm, 0));
    }
    const statue: StatuePose = tutorial ? this.tutorialStatue.getStatueWorldPose() : this.silhouettes.getStatueWorldPose(i);
    const cur = this.blockController.getSceneObject().getTransform().getWorldRotation();
    const targets: SolveTargets = {
      hoverPos: hover.pos,
      hoverRot: cur,
      uprightRot: hover.rot,
      targetPos: statue.pos,
      targetRot: statue.rot,
      targetScale: statue.cubeCm / this.blockController.getCubeCm(),
    };
    // Landing spot for the puff: the base of the statue's plinth.
    const extent = def.size * statue.cubeCm;
    const landBase = statue.pos.sub(new vec3(0, extent / 2 + PLINTH_HEIGHT_CM, 0));
    const landHalf = (extent + PLINTH_EXTRA_CM) / 2;
    // Shown from Check until the statue flies home (about 3.4 s): under where the solved figure waits (hover + rise).
    this.showSolvedTitle(hover.pos.add(new vec3(0, this.solveAnimator.riseCm, 0)), this.solvedTitleLiftCm);
    this.solveAnimator.play(
      this.blockController,
      targets,
      (phase: string) => {
        if (phase === "color_start") {
          this.audio.playSolveFanfare(); // its peak lands with the colour reaching the top
        } else if (phase === "color_peak") {
          if (!tutorial) this.solvedSince = getTime(); // the tip timer counts from the fully coloured figure
        } else if (phase === "waiting") {
          if (tutorial) this.showFlickStep(); // the gold trophy waits for the last step's flick
          else this.startSolvedWait(i);
        } else if (phase === "merged") {
          this.hideSolvedTitle(); // the statue flies home now
        } else if (phase === "arrived") {
          this.blockController.puffAt(landBase, landHalf);
          if (!tutorial) this.silhouettes.flashPlinth(i, this.landFlashSec);
        }
      },
      () => (tutorial ? this.finishTutorial() : this.finishSolve(i)),
      true // every solved puzzle waits until the user flicks it home
    );
  }

  /** A solved puzzle now waits for the flick. Statues can be picked meanwhile (that puts it away at once). */
  private startSolvedWait(i: number): void {
    this.solvedWaiting = i;
    if (this.solvedSince < 0) this.solvedSince = getTime();
    this.tipShown = false;
    this.silhouettes.setPickable(true);
    this.tutorialStatue.setPickable(true);
    chiselLog("solved_waiting", { puzzle: i });
  }

  /** Tutorial's last step: the solved trophy waits in front of the user until a flick (or Skip / Exit) puts it away. */
  private showFlickStep(): void {
    const k = TUTORIAL_STEPS.length - 1;
    if (!this.inTutorial() || TUTORIAL_STEPS[k].goal !== "flick") {
      this.solveAnimator.release();
      return;
    }
    const step = TUTORIAL_STEPS[k];
    this.tutStep = k;
    this.tutFlickReady = true;
    this.tutorialCard.setEnabled(true);
    this.tutorialCard.showStep(k + 1, TUTORIAL_STEPS.length, step.title, step.text);
    this.tutorialCard.setAnchor(this.blockController.getCenterWorld(), this.blockController.getColliderHalfHeightCm());
    chiselLog("tutorial_step", { step: k + 1, title: step.title, puzzle: TUTORIAL_PUZZLES[step.puzzle].id });
  }

  /** The last step is done: the card says so and the trophy flies home (finishTutorial runs when it lands). */
  private finishFlickStep(how: string): void {
    if (!this.tutFlickReady) return;
    this.tutFlickReady = false;
    this.tutorialCard.showSuccess(this.messageStepDone);
    this.audio.playMarkTick();
    chiselLog("tutorial_step_done", { step: this.tutStep + 1, how: how });
    this.solveAnimator.release();
  }

  /** Bouncing "Solved!" in the toolbar's place under the solved figure, liftCm higher. */
  private showSolvedTitle(hoverPos: vec3, liftCm: number = 0): void {
    if (!this.solvedTitle) return;
    const pos = this.toolbar.anchorPoint(hoverPos, this.blockController.getHalfExtentCm()).add(new vec3(0, liftCm, 0));
    this.solvedTitle.getTransform().setWorldPosition(pos);
    this.solvedTitle.show();
    chiselLog("solved_title_shown", { x: pos.x, y: pos.y, z: pos.z });
  }

  private hideSolvedTitle(): void {
    if (this.solvedTitle && this.solvedTitle.isShowing()) {
      this.solvedTitle.hide();
      chiselLog("solved_title_hidden", {});
    }
  }

  private finishSolve(i: number): void {
    this.clearSolvedWait();
    this.hideSolvedTitle();
    this.silhouettes.setSolved(i, true);
    this.blockController.setVisible(false);
    this.blockController.resetScale();
    this.state.clearActive();
    this.state.mode = "chisel";
    this.toolbar.setMode("chisel");
    this.toolbar.setVisible(false);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);
    this.tutorialStatue.setPickable(true);
    this.busy = false;
    chiselLog("puzzle_solved", { puzzle: i, id: PUZZLES[i].id, solvedCount: this.state.solved.filter((s) => s).length });
  }

  // ------------------------------------------------------------------ tutorial
  /** Pinching the tutorial statue: start from step 1 (a puzzle in progress is put away, its progress kept). */
  startTutorial(): void {
    this.settleSolvedNow(); // a solved puzzle still waiting goes home at once
    if (!this.started || this.busy) {
      chiselLog("tutorial_start_ignored", { reason: this.busy ? "busy" : "not_started" });
      return;
    }
    if (this.inTutorial()) {
      return;
    }
    if (this.state.activePuzzle >= 0) {
      this.state.clearActive();
      this.blockController.setVisible(false);
    }
    this.inspecting = -1;
    this.tutGen++;
    this.resetTutorialProgress();
    this.tutState.mode = "chisel";
    this.tutStep = 0;
    this.toast.hideCheckResult();
    this.startHint.hideStartHint();
    this.tutorialStatue.setActive(true);
    this.tutorialCard.setEnabled(true);
    this.loadTutorialStep(0, this.tutorialStatue.getStatueWorldPose().pos);
    chiselLog("tutorial_started", { steps: TUTORIAL_STEPS.length });
  }

  /** Abandon the tutorial at any point: everything it did is reset, so the next start is step 1. */
  exitTutorial(): void {
    if (this.tutFlickReady) {
      this.finishFlickStep("exit"); // the trophy is already solved: send it home rather than throw it away
      return;
    }
    if (!this.inTutorial() || this.busy) {
      return;
    }
    const step = this.tutStep;
    this.tutGen++;
    this.tutStep = -1;
    this.tutAdvancing = false;
    this.resetTutorialProgress();
    this.blockController.setHighlight(null);
    this.blockController.setWrongSet(null);
    this.blockController.setVisible(false);
    this.toolbar.setVisible(false);
    this.toolbar.setMode(this.state.mode);
    this.tutorialCard.hide();
    this.toast.hideCheckResult();
    this.tutorialStatue.setActive(false);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);
    chiselLog("tutorial_exited", { atStep: step + 1 });
  }

  /** Skip the current step. On the last step the answer is filled in and checked, so the trophy is still earned. */
  skipTutorialStep(): void {
    if (this.tutFlickReady) {
      this.finishFlickStep("skip");
      return;
    }
    if (!this.inTutorial() || this.busy || this.tutAdvancing) {
      return;
    }
    const k = this.tutStep;
    chiselLog("tutorial_step_skipped", { step: k + 1 });
    if (TUTORIAL_STEPS[k].goal === "check") {
      this.tutState.applySolution(0);
      this.blockController.setWrongSet(null);
      this.blockController.refresh();
      this.check();
      return;
    }
    this.loadTutorialStep(k + 1, null);
  }

  private resetTutorialProgress(): void {
    for (let i = 0; i < TUTORIAL_PUZZLES.length; i++) {
      this.tutState.resetPuzzle(i);
    }
    this.tutState.clearActive();
  }

  /** Show step k. A fresh block flies in from `from` (or from where the block is now). */
  private loadTutorialStep(k: number, from: vec3 | null): void {
    const step = TUTORIAL_STEPS[k];
    const def = TUTORIAL_PUZZLES[step.puzzle];
    this.tutStep = k;
    const keep = step.keepBlock === true && this.tutState.activePuzzle === step.puzzle && this.blockController.isVisible();
    if (keep) {
      this.tutRot0 = this.blockController.getSceneObject().getTransform().getWorldRotation();
    } else {
      this.tutState.resetPuzzle(step.puzzle);
      this.tutState.select(step.puzzle);
      const cubes = this.tutState.activeCubes() as Uint8Array;
      const pre = step.startChiselled || [];
      for (let j = 0; j < pre.length; j++) {
        cubes[pre[j]] = CUBE_CHISELLED;
      }
      const start = from ? from : this.blockController.isVisible() ? this.blockController.getCenterWorld() : null;
      const trophy = step.puzzle === TUTORIAL_PUZZLE_TROPHY;
      this.blockController.load(def, cubes, trophy ? this.tutorialTrophyWidthCm : 0);
      const pose = this.blockPose(def);
      this.blockController.summon(start ? start : pose.pos, pose.pos, pose.rot, this.summonSeconds);
      this.blockController.setInputEnabled(true);
      this.lockUntil = getTime() + this.summonSeconds + this.inputLockSeconds;
      this.tutRot0 = pose.rot;
      this.audio.playPuzzleSummon();
    }
    this.blockController.setMode(this.tutState.mode);
    this.blockController.setWrongSet(null);
    this.blockController.setHighlight(step.highlight && step.highlight.length > 0 ? new Set<number>(step.highlight) : null);
    this.toolbar.setMode(this.tutState.mode);
    this.toolbar.setEnabled(true);
    this.toolbar.setVisible(true);
    this.toolbar.setAnchor(this.blockController.getCenterWorld(), this.blockController.getColliderHalfHeightCm());
    this.tutorialCard.showStep(k + 1, TUTORIAL_STEPS.length, step.title, step.text);
    this.tutorialCard.setAnchor(this.blockController.getCenterWorld(), this.blockController.getColliderHalfHeightCm());
    chiselLog("tutorial_step", { step: k + 1, title: step.title, puzzle: def.id });
  }

  /** After a cube changes: is a cubes / solve step done? */
  private checkTutorialCubeGoal(): void {
    if (!this.inTutorial() || this.tutAdvancing) {
      return;
    }
    const step = TUTORIAL_STEPS[this.tutStep];
    if (step.goal !== "cubes" && step.goal !== "solve") {
      return;
    }
    const cubes = this.tutState.activeCubes();
    const def = this.tutState.activeDef();
    if (cubes && def && tutorialGoalMet(step, cubes, getClues(def).solution)) {
      this.completeTutorialStep();
    }
  }

  /** Rotate step: done once the block has turned TUTORIAL_ROTATE_DEG from where the step started. */
  private updateTutorialRotateGoal(): void {
    if (!this.inTutorial() || this.tutAdvancing || this.busy || TUTORIAL_STEPS[this.tutStep].goal !== "rotate") {
      return;
    }
    const q = this.blockController.getSceneObject().getTransform().getWorldRotation();
    const a = this.tutRot0;
    const dot = Math.min(1, Math.abs(q.w * a.w + q.x * a.x + q.y * a.y + q.z * a.z));
    const deg = (2 * Math.acos(dot) * 180) / Math.PI;
    if (deg >= TUTORIAL_ROTATE_DEG) {
      this.completeTutorialStep();
    }
  }

  /** Getting the rotation the rotate step measures from (test hook). */
  getTutorialTurnDeg(): number {
    const q = this.blockController.getSceneObject().getTransform().getWorldRotation();
    const a = this.tutRot0;
    const dot = Math.min(1, Math.abs(q.w * a.w + q.x * a.x + q.y * a.y + q.z * a.z));
    return (2 * Math.acos(dot) * 180) / Math.PI;
  }

  private completeTutorialStep(): void {
    this.tutAdvancing = true;
    this.toast.hideCheckResult(); // e.g. an early-Check toast still showing
    this.tutorialCard.showSuccess(this.messageStepDone);
    this.audio.playMarkTick();
    chiselLog("tutorial_step_done", { step: this.tutStep + 1 });
    this.tutDelayGen = this.tutGen;
    if (this.tutDelay) {
      this.tutDelay.reset(this.tutorialStepDelaySec);
    }
  }

  private onTutorialDelay(): void {
    if (this.tutDelayGen !== this.tutGen || !this.inTutorial() || !this.tutAdvancing) {
      return; // the tutorial was exited or restarted meanwhile
    }
    this.tutAdvancing = false;
    if (this.tutStep + 1 < TUTORIAL_STEPS.length) {
      this.loadTutorialStep(this.tutStep + 1, null);
    }
  }

  /** The trophy flew back: it stays as a gold statue; the tutorial can be replayed. */
  private finishTutorial(): void {
    this.hideSolvedTitle();
    this.tutStep = -1;
    this.tutDone = true;
    this.tutFlickReady = false;
    this.tutorialCard.hide();
    this.tutGen++;
    this.resetTutorialProgress();
    this.tutorialStatue.setSolved(true);
    this.tutorialStatue.setActive(false);
    this.tutorialStatue.setPickable(true);
    this.blockController.setVisible(false);
    this.blockController.resetScale();
    this.toolbar.setMode(this.state.mode);
    this.toolbar.setVisible(false);
    this.startHint.showStartHint();
    this.silhouettes.setPickable(true);
    this.busy = false;
    chiselLog("tutorial_finished", {});
  }

  private blockPose(def: PuzzleDef): { pos: vec3; rot: quat } {
    const camT = this.cameraObject.getTransform();
    const cubeCm = this.blockController.getCubeCm();
    let dist = this.summonDistanceCm;
    if (this.inTutorial()) {
      // Card above, block, toolbar below: the whole stack is centred on the gaze so all three are in view
      // without moving the head. The trophy (a full 5-cube block) also sits farther away.
      // The card keeps its apparent size up to 1.4x (it scales with distance like ChiselTutorialCardUI.setAnchor).
      if (def.id === TUTORIAL_PUZZLES[TUTORIAL_PUZZLE_TROPHY].id) dist = this.tutorialTrophyDistanceCm;
      const s = Math.max(0.5, Math.min(1.4, dist / 60));
      const half = this.blockController.getColliderHalfLocal().y; // load() has set it for this block
      const above = half + this.tutorialCard.followOffsetCm + this.tutorialCard.heightCm * s;
      const tb = this.toolbar;
      const below = half + tb.followOffsetCm + tb.modeButtonCm + 2 * tb.barPaddingCm.y; // toolbar centre + half its tilted bar and glow
      // Centred on where the head points (pitch included), not on a level eye line: people look a little down.
      const camPos = camT.getWorldPosition();
      const look = cameraLookDir(this.cameraObject);
      const pose = computeBlockPose(camPos, look, def.size, cubeCm, dist, 0, def.frontYawDeg);
      const flatLen = Math.sqrt(look.x * look.x + look.z * look.z);
      const maxSlope = Math.tan((35 * Math.PI) / 180);
      const slope = Math.max(-maxSlope, Math.min(maxSlope, look.y / Math.max(flatLen, 1e-3)));
      const flatDist = Math.sqrt((pose.pos.x - camPos.x) ** 2 + (pose.pos.z - camPos.z) ** 2);
      const centreY = camPos.y + slope * flatDist - (above - below) / 2;
      return { pos: new vec3(pose.pos.x, centreY, pose.pos.z), rot: pose.rot };
    }
    return computeBlockPose(camT.getWorldPosition(), cameraLookDir(this.cameraObject), def.size, cubeCm, dist, this.summonDropCm, def.frontYawDeg);
  }

  // ------------------------------------------------------------------ LEAF test hooks
  /** Test hook: chisel every non-shape cube, then leave `leaveWrong` errors. */
  applySolution(leaveWrong: number): void {
    const st = this.cur();
    if (!this.started || this.busy || st.activePuzzle < 0) {
      return;
    }
    st.applySolution(Math.max(0, Math.floor(leaveWrong)));
    this.blockController.setWrongSet(null);
    this.blockController.refresh();
    chiselLog("solution_applied", { puzzle: st.activePuzzle, leaveWrong: leaveWrong, tutorial: this.inTutorial() });
    this.checkTutorialCubeGoal();
  }

  getCubeWorldPos(x: number, y: number, z: number): vec3 {
    if (!this.started || this.cur().activePuzzle < 0) {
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
    tutorialActive: boolean;
    tutorialStep: number;
    tutorialSteps: number;
    tutorialDone: boolean;
    tutorialCardVisible: boolean;
    tutorialCardText: string;
    tutorialArrowVisible: boolean;
    tutorialStatueSolved: boolean;
    solvedTitleVisible: boolean;
    logoVisible: boolean;
  } {
    const st = this.state ? this.cur() : null;
    const counts = st ? st.counts() : { present: 0, chiselled: 0, marked: 0 };
    const wrong: number[] = [];
    if (st) {
      st.wrongSet.forEach((v: number) => wrong.push(v));
    }
    const ready = this.started;
    const statueSolved: boolean[] = [];
    for (let i = 0; i < PUZZLES.length; i++) {
      statueSolved.push(ready ? this.silhouettes.isSolved(i) : false);
    }
    return {
      activePuzzle: this.state ? this.state.activePuzzle : -1,
      mode: st ? st.mode : "chisel",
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
      tutorialActive: this.tutStep >= 0,
      tutorialStep: this.tutStep + 1,
      tutorialSteps: TUTORIAL_STEPS.length,
      tutorialDone: this.tutDone,
      tutorialCardVisible: ready ? this.tutorialCard.isShowing() : false,
      tutorialCardText: ready ? this.tutorialCard.getText() : "",
      tutorialArrowVisible: ready ? this.tutorialStatue.isArrowVisible() : false,
      tutorialStatueSolved: ready ? this.tutorialStatue.isSolved() : false,
      solvedTitleVisible: this.solvedTitle ? this.solvedTitle.isShowing() : false,
      logoVisible: this.startHint ? this.startHint.isLogoShowing() : false,
    };
  }

  /** Test helper: first cube index that is not chiselled yet (in the shape or not), or -1. */
  findCubeToChisel(): number {
    const cubes = this.state ? this.cur().activeCubes() : null;
    if (!cubes) return -1;
    for (let i = 0; i < cubes.length; i++) {
      if (cubes[i] !== CUBE_CHISELLED && cubes[i] !== CUBE_VOID) {
        return i;
      }
    }
    return -1;
  }

  // ------------------------------------------------------------------ debug colliders (Hard Rule 6.7)
  private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
    const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null;
    if (c) c.debugDrawEnabled = enable;
    for (let i = 0; i < obj.getChildrenCount(); i++) {
      this.setColliderDebugAll(obj.getChild(i), enable);
    }
  }
}
