// ChiselLeafInteractor.ts — LEAF test interactor for Chisel (test-only; not used by the Lens).
// Extends DefaultLeafInteractor so every action goes through the real InteractionKit pipeline
// (hover -> onTriggerStart/End -> Interactable listeners). Adds:
//   - pinchAt(target, worldPoint): aims the interactor ray from the camera at a specific world point
//     (e.g. one cube of the block) instead of the target's centre, so ChiselBlockController's voxel
//     raycast picks that cube.
//   - grabMove(target, delta): far-field (indirect) pinch-and-drag that translates a manipulable object.
//   - grabTwist(target, yawDeg): near-field (direct) pinch-and-turn; single-hand rotation in IK
//     InteractableManipulation only applies to Direct targeting, so the interactor reports Direct for
//     the duration of the gesture.
//   - grabPath(target, keys, opts): far-field pinch that follows an eased, slightly shaky hand path of turns and
//     moves, keeping the object turning about a pivot (used by the hand-rotation demo).

import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {nextFrame} from "Leaf.lspkg/Utils/common/Utils"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractorTriggerType, TargetingMode} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"

/** One stretch of a hand path: the turn and move (both relative to the pinch) reached after `sec`, eased in and out. */
export interface HandKey {
  sec: number
  /** World-space hand turn since the pinch; omitted = keep the previous one. */
  turn?: quat
  /** Hand travel in cm since the pinch (on top of the pivot correction); omitted = keep the previous one. */
  move?: vec3
}

export interface HandPathOpts {
  /** World point the object should turn about (the hand moves to keep it there, as a person does). Default: the grip. */
  pivot?: vec3
  /** Slow hand sway, cm (default 0.03) and degrees (default 0.08). 0 for none. */
  tremorCm?: number
  tremorDeg?: number
  /** Changes the tremor's phases, so repeated grabs don't shake the same way. */
  seed?: number
}

export class ChiselLeafInteractor extends DefaultLeafInteractor {
  private aim: vec3 | null = null
  private aimFrom: vec3 | null = null
  private cam = WorldCameraFinderProvider.getInstance()

  constructor() {
    super("ChiselLeafInteractor")
    this.eventTimeoutMs = 10000
  }

  protected async setTarget(target: Interactable): Promise<void> {
    if (this.aim === null) {
      return super.setTarget(target)
    }
    if (isNull(target)) {
      throw new Error("ChiselLeafInteractor.setTarget: target is null")
    }
    this.overrideInteractable = target
    this.startPoint = this.aimFrom ?? this.cam.getWorldPosition()
    this.endPoint = this.aim
  }

  /** Pinch (hover + select + release) on `target` with the ray aimed at `worldPoint`, from `from` (default: the camera). */
  async pinchAt(target: Interactable, worldPoint: vec3, from: vec3 | null = null): Promise<void> {
    this.aim = worldPoint
    this.aimFrom = from
    try {
      await this.trigger(target)
    } finally {
      this.aim = null
      this.aimFrom = null
      this.resetStartEndPoint()
    }
  }

  /** Far-field pinch on `target`, move the ray origin+tip by `delta` over `frames`, then release. */
  async grabMove(target: Interactable, delta: vec3, frames: number = 30, holdFrames: number = 20): Promise<void> {
    this.aim = target.getTransform().getWorldPosition()
    this.aimFrom = null
    // LEAF's DefaultSikInteractor reports maxRaycastDistance = 0, which makes IK's z-stretch clamp
    // collapse a far-field grab onto the ray origin. Report the IK HandInteractor default (500 cm).
    const sik = this.sikInteractor as any
    Object.defineProperty(sik, "maxRaycastDistance", {get: () => 500, configurable: true})
    try {
      await this.enterHover(target)
      await nextFrame()
      await nextFrame()
      this.setTriggerType(InteractorTriggerType.Select)
      await nextFrame()
      await nextFrame()
      const s0 = this.startPoint
      const e0 = this.endPoint
      for (let i = 1; i <= frames; i++) {
        const d = delta.uniformScale(i / frames)
        this.startPoint = s0.add(d)
        this.endPoint = e0.add(d)
        await nextFrame()
      }
      for (let i = 0; i < holdFrames; i++) {
        await nextFrame()
      }
      this.setTriggerType(InteractorTriggerType.None)
      await nextFrame()
      await nextFrame()
      await this.exitHover()
    } finally {
      this.setTriggerType(InteractorTriggerType.None)
      delete sik.maxRaycastDistance
      this.aim = null
      this.resetStartEndPoint()
    }
  }

  /**
   * Far-field pinch on `target`, then roll the hand (its reported orientation) about the pointing
   * direction by `rollDeg` like a wrist twist, while optionally dragging by `delta`; then release.
   */
  async grabRoll(
    target: Interactable,
    rollDeg: number,
    delta: vec3 = vec3.zero(),
    frames: number = 40,
    holdFrames: number = 20,
  ): Promise<void> {
    this.aim = target.getTransform().getWorldPosition()
    this.aimFrom = null
    const sik = this.sikInteractor as any
    Object.defineProperty(sik, "maxRaycastDistance", {get: () => 500, configurable: true})
    const dir = this.aim.sub(this.cam.getWorldPosition()).normalize()
    const base: quat = sik.orientation ?? quat.lookAt(dir, vec3.up())
    let roll = quat.quatIdentity()
    Object.defineProperty(sik, "orientation", {get: () => roll.multiply(base), configurable: true})
    try {
      await this.enterHover(target)
      await nextFrame()
      await nextFrame()
      this.setTriggerType(InteractorTriggerType.Select)
      await nextFrame()
      await nextFrame()
      const s0 = this.startPoint
      const e0 = this.endPoint
      for (let i = 1; i <= frames; i++) {
        roll = quat.angleAxis(((rollDeg * Math.PI) / 180) * (i / frames), dir)
        const d = delta.uniformScale(i / frames)
        this.startPoint = s0.add(d)
        this.endPoint = e0.add(d)
        await nextFrame()
      }
      for (let i = 0; i < holdFrames; i++) {
        await nextFrame()
      }
      this.setTriggerType(InteractorTriggerType.None)
      await nextFrame()
      await nextFrame()
      await this.exitHover()
    } finally {
      this.setTriggerType(InteractorTriggerType.None)
      delete sik.maxRaycastDistance
      delete sik.orientation
      this.aim = null
      this.resetStartEndPoint()
    }
  }

  /**
   * Far-field pinch on `target`, then follow a hand path like a person turning a held object: each key is
   * reached with minimum-jerk easing (smooth start and stop), the hand moves so the object turns about
   * `pivot`, and a faint tremor keeps it from looking robotic. Returns the planned final turn (no tremor).
   */
  async grabPath(target: Interactable, keys: HandKey[], opts: HandPathOpts = {}): Promise<quat> {
    this.aim = target.getTransform().getWorldPosition()
    this.aimFrom = null
    const sik = this.sikInteractor as any
    Object.defineProperty(sik, "maxRaycastDistance", {get: () => 500, configurable: true})
    const dir = this.aim.sub(this.cam.getWorldPosition()).normalize()
    const base: quat = sik.orientation ?? quat.lookAt(dir, vec3.up())
    let turnNow = quat.quatIdentity()
    Object.defineProperty(sik, "orientation", {get: () => turnNow.multiply(base), configurable: true})
    let fromTurn = quat.quatIdentity()
    let fromMove = vec3.zero()
    try {
      await this.enterHover(target)
      await nextFrame()
      await nextFrame()
      this.setTriggerType(InteractorTriggerType.Select)
      await nextFrame()
      await nextFrame()
      const s0 = this.startPoint
      const e0 = this.endPoint
      const grip: vec3 = sik.targetHitPosition ?? this.aim
      const arm = (opts.pivot ?? grip).sub(grip)
      const tremorCm = opts.tremorCm ?? 0.03
      const tremorRad = ((opts.tremorDeg ?? 0.08) * Math.PI) / 180
      const seed = opts.seed ?? 1
      const ph = [0, 1, 2, 3].map((k) => (((seed * 7919 + k * 104729) % 1000) / 1000) * Math.PI * 2)
      // Zero at t = 0, so the tremor never jumps the grip.
      const shake = (t: number, hz: number, p: number) => Math.sin(t * hz * 2 * Math.PI + p) - Math.sin(p)
      const wobAxis = new vec3(0.6, 0.3, 0.74).normalize()
      const t0 = getTime()
      for (const k of keys) {
        const toTurn = k.turn ?? fromTurn
        const toMove = k.move ?? fromMove
        const k0 = getTime()
        const dur = Math.max(0.001, k.sec)
        let u = 0
        while (u < 1) {
          await nextFrame()
          u = Math.min(1, (getTime() - k0) / dur)
          const s = u * u * u * (10 - 15 * u + 6 * u * u)
          const t = getTime() - t0
          const wob = quat.angleAxis(tremorRad * shake(t, 1.7, ph[3]), wobAxis)
          turnNow = wob.multiply(quat.slerp(fromTurn, toTurn, s))
          const jitter = new vec3(shake(t, 1.3, ph[0]), shake(t, 1.9, ph[1]), shake(t, 2.4, ph[2])).uniformScale(tremorCm)
          const d = vec3.lerp(fromMove, toMove, s).add(arm).sub(turnNow.multiplyVec3(arm)).add(jitter)
          this.startPoint = s0.add(d)
          this.endPoint = e0.add(d)
        }
        fromTurn = toTurn
        fromMove = toMove
      }
      this.setTriggerType(InteractorTriggerType.None)
      await nextFrame()
      await nextFrame()
      await this.exitHover()
    } finally {
      this.setTriggerType(InteractorTriggerType.None)
      delete sik.maxRaycastDistance
      delete sik.orientation
      this.aim = null
      this.resetStartEndPoint()
    }
    return fromTurn
  }

  /**
   * Pinch in empty space (no Interactable targeted) with the ray from the camera at `aim`, move the ray tip by
   * `delta` over `frames`, then release. Few frames = a flick; many frames = a slow pinch-and-move.
   */
  async pinchMoveEmpty(aim: vec3, delta: vec3, frames: number): Promise<void> {
    this.overrideInteractable = undefined
    this.startPoint = this.cam.getWorldPosition()
    this.endPoint = aim
    try {
      await nextFrame()
      this.setTriggerType(InteractorTriggerType.Select)
      await nextFrame()
      await nextFrame()
      for (let i = 1; i <= frames; i++) {
        this.endPoint = aim.add(delta.uniformScale(i / frames))
        await nextFrame()
      }
      this.setTriggerType(InteractorTriggerType.None)
      await nextFrame()
      await nextFrame()
      await nextFrame()
    } finally {
      this.setTriggerType(InteractorTriggerType.None)
      this.resetStartEndPoint()
    }
  }

  /**
   * Near-field pinch on the centre of `target` and turn the pinch about world Y by `yawDeg`
   * (the ray tip stays on the object centre, the ray origin orbits it), then release.
   */
  async grabTwist(target: Interactable, yawDeg: number, frames: number = 40, holdFrames: number = 20): Promise<void> {
    const centre = target.getTransform().getWorldPosition()
    const camPos = this.cam.getWorldPosition()
    const back = camPos.sub(centre)
    const flat = new vec3(back.x, 0, back.z).normalize().uniformScale(8)
    this.aim = centre
    this.aimFrom = centre.add(flat)
    const interactor = this.sikInteractor as any
    Object.defineProperty(interactor, "activeTargetingMode", {
      get: () => TargetingMode.Direct,
      configurable: true,
    })
    try {
      await this.enterHover(target)
      await nextFrame()
      await nextFrame()
      this.setTriggerType(InteractorTriggerType.Select)
      await nextFrame()
      await nextFrame()
      for (let i = 1; i <= frames; i++) {
        const a = ((yawDeg * Math.PI) / 180) * (i / frames)
        const q = quat.angleAxis(a, vec3.up())
        this.startPoint = centre.add(q.multiplyVec3(flat))
        this.endPoint = centre
        await nextFrame()
      }
      for (let i = 0; i < holdFrames; i++) {
        await nextFrame()
      }
      this.setTriggerType(InteractorTriggerType.None)
      await nextFrame()
      await nextFrame()
      await this.exitHover()
    } finally {
      this.setTriggerType(InteractorTriggerType.None)
      delete interactor.activeTargetingMode
      this.aim = null
      this.aimFrom = null
      this.resetStartEndPoint()
    }
  }
}
