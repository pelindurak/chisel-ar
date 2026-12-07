// ChiselSolveAnimator.ts — plays the solve sequence on the active puzzle block (v2 Motion board M6).
// Owns: the UpdateEvent-driven solve timeline, about 3 s in three beats:
//   1. the block becomes a figurine: rise 6 cm and turn upright -> numbers off -> gaps close;
//   2. colour blooms up from the base (wave), then the cube figure morphs into its low poly figure (morphSec),
//      with the sparkle when the morph ends;
//   3. it flies home on an arc and lands (the caller plays the landing flash and puff).
//   Phases emitted (tests rely on these, in order): rise, numbers_hidden, upright, merged, arrived.
//   Beats sent to the same callback but not emitted as phases: color_start, color_peak, waiting.
//   play(..., waitForRelease = true): after the hold the figurine stays put and sends "waiting"; it flies home
//   only once release() is called (the player flicks).
//   flyHome(): only beat 3, for an unfinished puzzle put away with a flick; it sends "landed" (not a phase).
// @inputs: riseSec, hideAtSec, closeSec, colorSec, morphSec, holdSec, flyHomeSec, rebuildInterval, riseCm.
// Must NOT: read/write puzzle state, call into any sibling from onAwake,
//           or move anything but the block root passed to play().

import { ChiselBlockController } from "./ChiselBlockController";
import { SolveTargets, TILE_BLANK, TILE_FLAT, chiselLog } from "./ChiselSceneContracts";

type SolvePhase = "idle" | "rise" | "hide" | "close" | "color" | "morph" | "hold" | "fly";

const ARC_CM = 10;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

@component
export class ChiselSolveAnimator extends BaseScriptComponent {
  @input
  @hint("Seconds to rise and turn upright")
  riseSec: number = 0.4;

  @input
  @hint("Seconds after the rise until the numbers go")
  hideAtSec: number = 0.15;

  @input
  @hint("Seconds for the gaps to close (counted from the end of the rise + 0.3 s)")
  closeSec: number = 0.4;

  @input
  @hint("Seconds for the colour wave from base to top")
  colorSec: number = 0.8;

  @input
  @hint("Seconds for the coloured cube figure to morph into its low poly figure")
  morphSec: number = 1.5;

  @input
  @hint("Seconds the coloured figurine holds (sparkle, Solved!) before flying home")
  holdSec: number = 1.5;

  @input
  @hint("Seconds to fly home on the arc")
  flyHomeSec: number = 0.6;

  @input
  @hint("Cm the block rises at the start")
  riseCm: number = 6;

  @input
  @hint("Minimum seconds between mesh rebuilds while the gaps close and the colour sweeps")
  rebuildInterval: number = 0.05;

  private phase: SolvePhase = "idle";
  private elapsed: number = 0;
  private sinceRebuild: number = 0;

  private block: ChiselBlockController | null = null;
  private blockTr: Transform | null = null;
  private targets: SolveTargets | null = null;
  private onPhaseCb: ((phase: string) => void) | null = null;
  private onDoneCb: (() => void) | null = null;
  private waitForRelease = false;
  private released = false;
  private waitingSent = false;
  private homeOnly = false; // flyHome(): no solve, "landed" instead of "arrived"

  private startPos: vec3 = vec3.zero();
  private startRot: quat = quat.quatIdentity();
  private risePos: vec3 = vec3.zero();

  onAwake(): void {
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  isPlaying(): boolean {
    return this.phase !== "idle";
  }

  stop(): void {
    if (this.phase !== "idle") {
      chiselLog("solve_stop", { phase: this.phase });
    }
    this.reset();
  }

  play(
    block: ChiselBlockController,
    targets: SolveTargets,
    onPhase: (phase: string) => void,
    onDone: () => void,
    waitForRelease: boolean = false
  ): void {
    if (!block || isNull(block)) {
      chiselLog("solve_ignored", { reason: "null_block" });
      return;
    }
    if (this.isPlaying()) {
      chiselLog("solve_ignored", { reason: "already_playing", phase: this.phase });
      return;
    }
    if (!targets) {
      chiselLog("solve_ignored", { reason: "null_targets" });
      return;
    }
    const so = block.getSceneObject();
    if (!so || isNull(so)) {
      chiselLog("solve_ignored", { reason: "null_scene_object" });
      return;
    }
    this.block = block;
    this.blockTr = so.getTransform();
    this.targets = targets;
    this.onPhaseCb = onPhase;
    this.onDoneCb = onDone;
    this.waitForRelease = waitForRelease;
    this.released = false;
    this.waitingSent = false;
    this.startPos = this.blockTr.getWorldPosition();
    this.startRot = this.blockTr.getWorldRotation();
    this.risePos = targets.hoverPos.add(new vec3(0, this.riseCm, 0));
    this.enter("rise");
    chiselLog("solve_start", {});
  }

  /** Fly the block home from where it is (same arc and timing as the solve's last beat), without solving it. */
  flyHome(block: ChiselBlockController, targets: SolveTargets, onPhase: (phase: string) => void, onDone: () => void): void {
    if (!block || isNull(block) || !targets || this.isPlaying()) {
      chiselLog("fly_home_ignored", { playing: this.isPlaying() });
      return;
    }
    this.block = block;
    this.blockTr = block.getSceneObject().getTransform();
    this.targets = targets;
    this.onPhaseCb = onPhase;
    this.onDoneCb = onDone;
    this.homeOnly = true;
    this.startPos = this.blockTr.getWorldPosition();
    this.startRot = this.blockTr.getWorldRotation();
    this.enter("fly");
    chiselLog("fly_home_start", {});
  }

  /** Lets a figurine started with waitForRelease fly home (at once if it is already waiting). */
  release(): void {
    this.released = true;
  }

  /** True while a figurine started with waitForRelease has finished its hold and waits for release(). */
  isWaiting(): boolean {
    return this.phase === "hold" && this.waitingSent && !this.released;
  }

  // ------------------------------------------------------------------ internals

  private reset(): void {
    this.phase = "idle";
    this.waitForRelease = false;
    this.released = false;
    this.waitingSent = false;
    this.homeOnly = false;
    this.elapsed = 0;
    this.sinceRebuild = 0;
    this.block = null;
    this.blockTr = null;
    this.targets = null;
    this.onPhaseCb = null;
    this.onDoneCb = null;
  }

  private enter(next: SolvePhase): void {
    this.phase = next;
    this.elapsed = 0;
    this.sinceRebuild = 0;
  }

  /** A phase the tests record, also sent to the caller. */
  private emit(phase: string): void {
    chiselLog("solve_phase", { phase: phase });
    this.beat(phase);
  }

  /** Sent to the caller only (not a recorded phase). */
  private beat(name: string): void {
    const cb = this.onPhaseCb;
    if (cb) {
      try {
        cb(name);
      } catch (e) {
        chiselLog("solve_callback_error", { phase: name, error: "" + e });
      }
    }
  }

  private progress(duration: number): number {
    if (duration <= 0) {
      return 1;
    }
    return Math.min(1, this.elapsed / duration);
  }

  /** Throttled mesh rebuild while a look animates. */
  private due(dt: number): boolean {
    this.sinceRebuild += dt;
    if (this.sinceRebuild < this.rebuildInterval) return false;
    this.sinceRebuild = 0;
    return true;
  }

  private onUpdate(): void {
    if (this.phase === "idle") {
      return;
    }
    if (!this.block || isNull(this.block) || !this.blockTr || !this.targets) {
      chiselLog("solve_aborted", { reason: "block_lost", phase: this.phase });
      this.reset();
      return;
    }
    const dt = getDeltaTime();
    this.elapsed += dt;
    const tr = this.blockTr;
    const tg = this.targets;

    switch (this.phase) {
      case "rise": {
        // Rise 6 cm above the hover spot and turn upright together (ease-in-out).
        const raw = this.progress(this.riseSec);
        const e = smoothstep(raw);
        tr.setWorldPosition(vec3.lerp(this.startPos, this.risePos, e));
        tr.setWorldRotation(quat.slerp(this.startRot, tg.uprightRot, e));
        if (raw >= 1) {
          tr.setWorldPosition(this.risePos);
          tr.setWorldRotation(tg.uprightRot);
          this.emit("rise");
          this.enter("hide");
        }
        break;
      }
      case "hide": {
        // Numbers go, then a short still moment before the gaps close.
        if (this.elapsed >= this.hideAtSec && this.block.isNumbersVisible()) {
          this.block.setVisualStyle(TILE_BLANK, 0);
          this.emit("numbers_hidden");
        }
        if (this.elapsed >= 0.3) {
          if (this.block.isNumbersVisible()) {
            this.block.setVisualStyle(TILE_BLANK, 0);
            this.emit("numbers_hidden");
          }
          this.enter("close");
        }
        break;
      }
      case "close": {
        // Gaps close and the bevels flatten into one figurine.
        const raw = this.progress(this.closeSec);
        if (raw >= 1) {
          this.block.setVisualStyle(TILE_FLAT, 0);
          this.emit("upright");
          this.beat("color_start");
          this.enter("color");
        } else if (this.due(dt)) {
          this.block.setVisualStyle(TILE_BLANK, 0, smoothstep(raw));
        }
        break;
      }
      case "color": {
        // Colour blooms up from the base.
        const raw = this.progress(this.colorSec);
        if (raw >= 1) {
          this.block.setVisualStyle(TILE_FLAT, 1);
          this.beat("color_peak");
          this.enter("morph");
        } else if (this.due(dt)) {
          this.block.setVisualStyle(TILE_FLAT, raw, 0, true);
        }
        break;
      }
      case "morph": {
        // The cube figure slowly becomes its low poly figure (every frame, so the corners glide).
        const raw = this.progress(this.morphSec);
        this.block.setLowPoly(smoothstep(raw));
        if (raw >= 1) {
          this.block.sparkle();
          this.enter("hold");
        }
        break;
      }
      case "hold": {
        if (this.elapsed >= this.holdSec && this.waitForRelease && !this.released) {
          if (!this.waitingSent) {
            this.waitingSent = true;
            this.beat("waiting");
          }
        } else if (this.elapsed >= this.holdSec) {
          this.emit("merged");
          this.startPos = tr.getWorldPosition();
          this.startRot = tr.getWorldRotation();
          this.enter("fly");
        }
        break;
      }
      case "fly": {
        const raw = this.progress(this.flyHomeSec);
        const t = smoothstep(raw);
        const p = vec3.lerp(this.startPos, tg.targetPos, t);
        p.y += ARC_CM * Math.sin(Math.PI * t);
        tr.setWorldPosition(p);
        tr.setWorldRotation(quat.slerp(this.startRot, tg.targetRot, t));
        const s = 1 + (tg.targetScale - 1) * t;
        tr.setLocalScale(new vec3(s, s, s));
        if (raw >= 1) {
          tr.setWorldPosition(tg.targetPos);
          tr.setWorldRotation(tg.targetRot);
          tr.setLocalScale(new vec3(tg.targetScale, tg.targetScale, tg.targetScale));
          if (this.homeOnly) this.beat("landed");
          else this.emit("arrived");
          const done = this.onDoneCb;
          this.reset();
          if (done) {
            try {
              done();
            } catch (e) {
              chiselLog("solve_callback_error", { phase: "done", error: "" + e });
            }
          }
        }
        break;
      }
    }
  }
}
