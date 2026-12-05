// ChiselStartHintUI.ts — passive two-line start-hint card, visible until the user picks a puzzle.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing) + raw Text.
// Host: scene-root authored SceneObject 'ChiselStartHint' at (0,-8,-80) carrying this script.

import {addRoundedRect, addText, createChild, getCameraWorldPos, yawTowardCamera, Z_LIFT} from "./UIKitHelpers"
import {ChiselBlockTitle} from "./ChiselBlockTitle"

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
  heightCm: number = 9

  @input
  @hint("Text size (font units, not cm)")
  textSize: number = 80

  @input
  @hint("Yaw the card toward the user every frame while visible")
  faceCamera: boolean = true

  @input
  @widget(new ColorWidget())
  panelColor: vec4 = new vec4(0.62, 0.74, 0.88, 0.65)

  @input
  @widget(new ColorWidget())
  textColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0)

  @input
  @allowUndefined
  @hint("3D logo shown above the card while the hint shows (a child of this object)")
  logo: ChiselBlockTitle

  private content: SceneObject | null = null
  private text: Text | null = null

  onAwake(): void {
    const content = createChild("HintContent", this.getSceneObject())
    this.content = content
    addRoundedRect(content, new vec2(this.widthCm, this.heightCm), 1.4, this.panelColor, 0)
    const textObj = createChild("HintText", content, Z_LIFT)
    this.text = addText(textObj, this.lookText + "\n" + this.hintText, this.textSize, this.widthCm - 2, this.heightCm - 1, this.textColor, 1)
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
    if (this.text) {
      this.text.text = (line === null ? this.lookText : line) + "\n" + this.hintText
    }
  }

  public getText(): string {
    return this.text ? this.text.text : ""
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false
  }

  public isLogoShowing(): boolean {
    return this.logo ? this.logo.isShowing() : false
  }

  private onUpdate(): void {
    if (!this.faceCamera || !this.content || !this.content.enabled) {
      return
    }
    const t = this.getTransform()
    t.setWorldRotation(yawTowardCamera(t.getWorldPosition(), getCameraWorldPos()))
  }
}
