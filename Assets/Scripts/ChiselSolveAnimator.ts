// ChiselSolveAnimator.ts — plays the solve sequence on the active puzzle block.
// Owns: the UpdateEvent-driven solve state machine (rise -> numbers_hidden -> upright -> merge -> fly),
//       easing, and the throttled merge-colour rebuild cadence.
// @inputs: riseSeconds, uprightSeconds, mergeSeconds, flySeconds, mergeRebuildInterval (all number).
// Must NOT: touch physics (caller guarantees it is off), read/write puzzle state, call into any
//           sibling from onAwake, or move anything but the block root passed to play().

import { ChiselBlockController } from "./ChiselBlockController";
import { SolveTargets, TILE_BLANK, TILE_FLAT, chiselLog } from "./ChiselSceneContracts";

type SolvePhase = "idle" | "rise" | "upright" | "merge" | "fly";

const ARC_CM = 12;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

@component
export class ChiselSolveAnimator extends BaseScriptComponent {
  @input
  @hint("Seconds to rise from the current pose to the hover position")
  riseSeconds: number = 1.0;

  @input
  @hint("Seconds to rotate to the upright orientation")
  uprightSeconds: number = 1.4;

  @input
  @hint("Seconds to blend face colours into the solution palette")
  mergeSeconds: number = 1.0;

  @input
  @hint("Seconds to fly to the statue slot")
  flySeconds: number = 1.6;

  @input
  @hint("Minimum seconds between mesh rebuilds during the merge phase")
  mergeRebuildInterval: number = 0.08;

  private phase: SolvePhase = "idle";
  private elapsed: number = 0;
  private sinceRebuild: number = 0;

  private block: ChiselBlockController | null = null;
  private blockTr: Transform | null = null;
  private targets: SolveTargets | null = null;
  private onPhaseCb: ((phase: string) => void) | null = null;
  private onDoneCb: (() => void) | null = null;

  private startPos: vec3 = vec3.zero();
  private startRot: quat = quat.quatIdentity();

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
    onDone: () => void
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
    this.startPos = this.blockTr.getWorldPosition();
    this.startRot = this.blockTr.getWorldRotation();
    this.enter("rise");
    chiselLog("solve_start", {});
  }

  // ------------------------------------------------------------------ internals

  private reset(): void {
    this.phase = "idle";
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

  private emit(phase: string): void {
    chiselLog("solve_phase", { phase: phase });
    const cb = this.onPhaseCb;
    if (cb) {
      try {
        cb(phase);
      } catch (e) {
        chiselLog("solve_callback_error", { phase: phase, error: "" + e });
      }
    }
  }

  private progress(duration: number): number {
    if (duration <= 0) {
      return 1;
    }
    return Math.min(1, this.elapsed / duration);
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
        const raw = this.progress(this.riseSeconds);
        tr.setWorldPosition(vec3.lerp(this.startPos, tg.hoverPos, smoothstep(raw)));
        if (raw >= 1) {
          tr.setWorldPosition(tg.hoverPos);
          this.emit("rise");
          this.block.setVisualStyle(TILE_BLANK, 0);
          this.emit("numbers_hidden");
          this.startRot = tr.getWorldRotation();
          this.enter("upright");
        }
        break;
      }
      case "upright": {
        const raw = this.progress(this.uprightSeconds);
        tr.setWorldRotation(quat.slerp(this.startRot, tg.uprightRot, smoothstep(raw)));
        if (raw >= 1) {
          tr.setWorldRotation(tg.uprightRot);
          this.emit("upright");
          this.enter("merge");
          this.block.setVisualStyle(TILE_FLAT, 0);
        }
        break;
      }
      case "merge": {
        const raw = this.progress(this.mergeSeconds);
        this.sinceRebuild += dt;
        if (raw >= 1) {
          this.block.setVisualStyle(TILE_FLAT, 1);
          this.emit("merged");
          this.startPos = tr.getWorldPosition();
          this.startRot = tr.getWorldRotation();
          this.enter("fly");
        } else if (this.sinceRebuild >= this.mergeRebuildInterval) {
          this.sinceRebuild = 0;
          this.block.setVisualStyle(TILE_FLAT, smoothstep(raw));
        }
        break;
      }
      case "fly": {
        const raw = this.progress(this.flySeconds);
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
          this.emit("arrived");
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
