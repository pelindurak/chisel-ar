// ChiselStartHintUI.ts — passive start-hint card, visible while no puzzle is active.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing) + raw Text.
// Host: scene-root authored SceneObject 'ChiselStartHint' at (0,-8,-80) carrying this script.

import {addRoundedRect, addText, createChild, getCameraWorldPos, yawTowardCamera, Z_LIFT} from "./UIKitHelpers"

@component
export class ChiselStartHintUI extends BaseScriptComponent {
  @input
  @hint("Hint text")
  hintText: string = "Pinch a grey statue to start a puzzle"

  @input
  @hint("Hint text before any statue has appeared")
  lookText: string = "Look around to find the grey statues"

  @input
  @hint("Card width (cm)")
  widthCm: number = 30

  @input
  @hint("Card height (cm)")
  heightCm: number = 6

  @input
  @hint("Text size (font units, not cm)")
  textSize: number = 40

  @input
  @hint("Yaw the card toward the user every frame while visible")
  faceCamera: boolean = true

  @input
  @widget(new ColorWidget())
  panelColor: vec4 = new vec4(0.98, 0.93, 0.82, 0.4)

  @input
  @widget(new ColorWidget())
  textColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0)

  private content: SceneObject | null = null
  private text: Text | null = null

  onAwake(): void {
    const content = createChild("HintContent", this.getSceneObject())
    this.content = content
    addRoundedRect(content, new vec2(this.widthCm, this.heightCm), 1.4, this.panelColor, 0)
    const textObj = createChild("HintText", content, Z_LIFT)
    this.text = addText(textObj, this.lookText, this.textSize, this.widthCm - 2, this.heightCm - 1, this.textColor, 1)
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---------------------------------------------------------------- public API (ui_api contract)

  public showStartHint(): void {
    if (this.content) {
      this.content.enabled = true
    }
  }

  public hideStartHint(): void {
    if (this.content) {
      this.content.enabled = false
    }
  }

  // ---------------------------------------------------------------- extensions

  /** false: "Look around…" (no statue visible yet); true: "Pinch a grey statue…". */
  public setStatuesFound(found: boolean): void {
    if (this.text) {
      this.text.text = found ? this.hintText : this.lookText
    }
  }

  public getText(): string {
    return this.text ? this.text.text : ""
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false
  }

  private onUpdate(): void {
    if (!this.faceCamera || !this.content || !this.content.enabled) {
      return
    }
    const t = this.getTransform()
    t.setWorldRotation(yawTowardCamera(t.getWorldPosition(), getCameraWorldPos()))
  }
}
