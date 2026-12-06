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

import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {nextFrame} from "Leaf.lspkg/Utils/common/Utils"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {InteractorTriggerType, TargetingMode} from "InteractionKit.lspkg/Core/Interactor/Interactor"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"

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

  /** Pinch (hover + select + release) on `target` with the ray aimed from the camera at `worldPoint`. */
  async pinchAt(target: Interactable, worldPoint: vec3): Promise<void> {
    this.aim = worldPoint
    this.aimFrom = null
    try {
      await this.trigger(target)
    } finally {
      this.aim = null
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
