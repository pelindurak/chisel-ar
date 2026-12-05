// ChiselStartHintUI.ts — passive two-line start-hint card, visible until the user picks a puzzle.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing) + raw Text.
// Host: scene-root authored SceneObject 'ChiselStartHint' carrying this script. On the first frame the camera is known
// it moves to spawnForwardCm ahead of the user (level, along the look direction) and spawnUpCm up, turned to face
// the user, then stays there without moving or turning.

import {addGlassPanel, addText, createChild, PanelTints, TextColors, yawTowardCamera, Z_LIFT} from "./UIKitHelpers"
import {ChiselBlockTitle} from "./ChiselBlockTitle"
import {chiselLog} from "./ChiselSceneContracts"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"

@component
export class ChiselStartHintUI extends BaseScriptComponent {
  @input
  @hint("First line: how to find the puzzles")
  lookText: string = "Look around to find the grey statues"

  @input
  @hint("Second line: how to start one")
  hintText: string = "Pinch a grey statue to start solving"

  @input
  @hint("Card width (cm)")
  widthCm: number = 36

  @input
  @hint("Card height (cm)")
  heightCm: number = 12

  @input
  @hint("First line text size (font units, not cm); the second line is 84% of it")
  textSize: number = 80

  @input
  @hint("Spawn point relative to the user at Lens start: forward along the level look direction, and up (cm). -5.6 at 80 cm = 4 degrees below the eyes.")
  spawnForwardCm: number = 80

  @input
  spawnUpCm: number = -5.6

  @input
  @hint("Gap between the card's top edge and the logo's bottom (cm)")
  logoGapCm: number = 1.5

  @input
  @allowUndefined
  @hint("3D logo shown above the card while the hint shows (a child of this object)")
  logo: ChiselBlockTitle

  private content: SceneObject | null = null
  private spawned = false
  private line1: Text | null = null
  private line2: Text | null = null

  onAwake(): void {
    const content = createChild("HintContent", this.getSceneObject())
    this.content = content
    addGlassPanel(content, new vec2(this.widthCm, this.heightCm), PanelTints.info, 0)
    const w = this.widthCm - 4
    const lineH = 2.2 // line pitch (cm): the two lines sit together, centred on the card
    const o1 = createChild("HintText", content, Z_LIFT)
    o1.getTransform().setLocalPosition(new vec3(0, lineH / 2, Z_LIFT))
    this.line1 = addText(o1, this.lookText, this.textSize, w, lineH, TextColors.primary, 1)
    const o2 = createChild("HintText2", content, Z_LIFT)
    o2.getTransform().setLocalPosition(new vec3(0, -lineH / 2, Z_LIFT))
    this.line2 = addText(o2, this.hintText, this.textSize * 0.84, w, lineH, TextColors.secondary, 1, "secondary")
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---------------------------------------------------------------- public API (ui_api contract)

  public showStartHint(): void {
    if (this.content) {
      this.content.enabled = true
    }
    if (this.logo) {
      this.logo.show()
    }
  }

  public hideStartHint(): void {
    if (this.content) {
      this.content.enabled = false
    }
    if (this.logo) {
      this.logo.hide()
    }
  }

  // ---------------------------------------------------------------- extensions

  /** Replace the first line (pass null to restore lookText). */
  public setFirstLine(line: string | null): void {
    if (this.line1) {
      this.line1.text = line === null ? this.lookText : line
    }
  }

  /** Both lines, joined by a line break. */
  public getText(): string {
    return (this.line1 ? this.line1.text : "") + "\n" + (this.line2 ? this.line2.text : "")
  }

  /** Logo centred above the card, logoGapCm above its top edge (the logo's size is known once it has built). */
  private placeLogo(): void {
    if (!this.logo) return
    const h = this.logo.getSizeCm().y
    this.logo.getTransform().setLocalPosition(new vec3(0, this.heightCm / 2 + this.logoGapCm + h / 2, 0))
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false
  }

  public isLogoShowing(): boolean {
    return this.logo ? this.logo.isShowing() : false
  }

  /** Place the card in front of the user, once, on the first frame the camera is known. */
  private spawn(): void {
    const camT = WorldCameraFinderProvider.getInstance().getTransform()
    if (!camT) return
    const cam = camT.getWorldPosition()
    const look = camT.getWorldRotation().multiplyVec3(new vec3(0, 0, -1))
    let f = new vec3(look.x, 0, look.z)
    f = f.length < 1e-4 ? new vec3(0, 0, -1) : f.normalize()
    const pos = cam.add(f.uniformScale(this.spawnForwardCm)).add(new vec3(0, this.spawnUpCm, 0))
    const t = this.getTransform()
    t.setWorldPosition(pos)
    t.setWorldRotation(yawTowardCamera(pos, cam)) // faces the user once; fixed after that
    this.placeLogo()
    this.spawned = true
    chiselLog("start_hint_spawned", {x: pos.x, y: pos.y, z: pos.z})
  }

  public isSpawned(): boolean {
    return this.spawned
  }

  private onUpdate(): void {
    if (!this.spawned) {
      this.spawn()
    }
  }
}
