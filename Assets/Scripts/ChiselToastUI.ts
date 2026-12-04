// ChiselToastUI.ts — passive check-result message card shown near the top of the puzzle block.
// Shows for displaySeconds, then fades out over fadeSeconds. Starts hidden.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing) + raw Text for live coloured text.
// Host: scene-root authored SceneObject 'ChiselToast' carrying this script.

import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {
  addRoundedRect,
  addText,
  createChild,
  getCameraWorldPos,
  towardCameraFlat,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

@component
export class ChiselToastUI extends BaseScriptComponent {
  @input
  @hint("Seconds the message stays fully visible")
  displaySeconds: number = 3

  @input
  @hint("Fade-out duration (s)")
  fadeSeconds: number = 0.6

  @input
  @hint("Card width (cm)")
  widthCm: number = 22

  @input
  @hint("Card height (cm)")
  heightCm: number = 6

  @input
  @hint("Gap above the block top, added to the block half extent (cm)")
  followOffsetCm: number = 5

  @input
  @hint("Horizontal offset toward the camera from the block centre (cm)")
  towardCameraCm: number = 2

  @input
  @hint("Message text size (font units, not cm)")
  textSize: number = 44

  @input
  @widget(new ColorWidget())
  okColor: vec4 = new vec4(0.55, 0.95, 0.78, 0.55)

  @input
  @widget(new ColorWidget())
  wrongColor: vec4 = new vec4(1.0, 0.62, 0.55, 0.5)

  @input
  @widget(new ColorWidget())
  textColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0)

  private content: SceneObject | null = null
  private backing: RoundedRectangle | null = null
  private label: Text | null = null
  private currentText: string = ""
  private showing: boolean = false
  private elapsed: number = 0
  private baseAlpha: number = 1

  onAwake(): void {
    this.build()
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---------------------------------------------------------------- public API (ui_api contract)

  public showCheckResult(text: string, ok: boolean): void {
    if (!this.content || !this.backing || !this.label) {
      return
    }
    this.currentText = text
    this.label.text = text
    const fill = ok ? this.okColor : this.wrongColor
    this.backing.backgroundColor = fill
    this.baseAlpha = 1
    this.applyAlpha(1)
    this.elapsed = 0
    this.showing = true
    this.content.enabled = true
  }

  public hideCheckResult(): void {
    this.showing = false
    this.elapsed = 0
    if (this.content) {
      this.content.enabled = false
    }
  }

  public setAnchor(blockCenterWorld: vec3, blockHalfExtentCm: number): void {
    const cam = getCameraWorldPos()
    const toward = towardCameraFlat(blockCenterWorld, cam)
    // In front of the upper half of the block (inside the view), not above it where it leaves the field of view.
    const pos = blockCenterWorld
      .add(new vec3(0, blockHalfExtentCm * 0.45, 0))
      .add(toward.uniformScale(blockHalfExtentCm + this.towardCameraCm))
    const t = this.getTransform()
    t.setWorldPosition(pos)
    t.setWorldRotation(yawTowardCamera(pos, cam))
  }

  public isShowing(): boolean {
    return this.showing
  }

  public getText(): string {
    return this.currentText
  }

  // ---------------------------------------------------------------- internals

  private build(): void {
    const content = createChild("ToastContent", this.getSceneObject())
    this.content = content
    this.backing = addRoundedRect(content, new vec2(this.widthCm, this.heightCm), 1.4, this.okColor, 0)
    const textObj = createChild("ToastText", content, Z_LIFT)
    this.label = addText(textObj, "", this.textSize, this.widthCm - 1.6, this.heightCm - 1.0, this.textColor, 1)
    content.enabled = false
  }

  private onUpdate(): void {
    if (!this.showing) {
      return
    }
    this.elapsed += getDeltaTime()
    const hold = Math.max(this.displaySeconds, 0)
    const fade = Math.max(this.fadeSeconds, 0.01)
    if (this.elapsed <= hold) {
      return
    }
    const k = (this.elapsed - hold) / fade
    if (k >= 1) {
      this.hideCheckResult()
      return
    }
    this.applyAlpha(1 - k)
  }

  private applyAlpha(a: number): void {
    if (this.backing) {
      this.backing.opacity = a * this.baseAlpha
    }
    if (this.label) {
      const c = this.textColor
      this.label.textFill.color = new vec4(c.x, c.y, c.z, c.w * a)
    }
  }
}
