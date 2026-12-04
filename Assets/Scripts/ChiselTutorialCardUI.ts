// ChiselTutorialCardUI.ts — passive tutorial step card shown above the active block.
// Shows "Step n of N: title", the step text, and two buttons: Skip step and Exit tutorial.
// Follows the block via setAnchor() (yaw-only billboard, world-up), like the toolbar. Starts hidden.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing, Button) + raw Text.
// Host: scene-root authored SceneObject 'ChiselTutorialCard' carrying this script.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {
  addRoundedRect,
  addText,
  createChild,
  getCameraWorldPos,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type TutorialCardButtonId = "skip" | "exit"

@component
export class ChiselTutorialCardUI extends BaseScriptComponent {
  @input
  @hint("Card width (cm)")
  widthCm: number = 30

  @input
  @hint("Card height (cm)")
  heightCm: number = 11

  @input
  @hint("Gap between the block top and the card bottom, added to the block half extent (cm)")
  followOffsetCm: number = 1.5

  @input
  @hint("Title text size (font units, not cm)")
  titleTextSize: number = 34

  @input
  @hint("Body text size (font units, not cm)")
  bodyTextSize: number = 28

  @input
  @hint("Button label text size (font units, not cm)")
  buttonTextSize: number = 24

  @input
  @widget(new ColorWidget())
  panelColor: vec4 = new vec4(0.62, 0.74, 0.88, 0.65)

  @input
  @widget(new ColorWidget())
  titleColor: vec4 = new vec4(1.0, 0.86, 0.55, 1.0)

  @input
  @widget(new ColorWidget())
  textColor: vec4 = new vec4(1.0, 0.99, 0.95, 1.0)

  private onSkipEvent = new Event<void>()
  public readonly onSkip: PublicApi<void> = this.onSkipEvent.publicApi()

  private onExitEvent = new Event<void>()
  public readonly onExit: PublicApi<void> = this.onExitEvent.publicApi()

  private content: SceneObject | null = null
  private title: Text | null = null
  private body: Text | null = null
  private buttons: Partial<Record<TutorialCardButtonId, Button>> = {}
  private enabledState = true

  onAwake(): void {
    const w = this.widthCm
    const h = this.heightCm
    const content = createChild("TutorialCardContent", this.getSceneObject())
    this.content = content
    addRoundedRect(content, new vec2(w, h), 1.4, this.panelColor, 0)

    const titleObj = createChild("TutorialTitle", content, Z_LIFT)
    titleObj.getTransform().setLocalPosition(new vec3(0, h / 2 - 1.6, Z_LIFT))
    this.title = addText(titleObj, "", this.titleTextSize, w - 2, 2.4, this.titleColor, 1)

    const bodyObj = createChild("TutorialBody", content, Z_LIFT)
    bodyObj.getTransform().setLocalPosition(new vec3(0, 0.6, Z_LIFT))
    this.body = addText(bodyObj, "", this.bodyTextSize, w - 2, h - 6.4, this.textColor, 1)

    this.buildButton(content, "skip", "Skip step", new vec3(-w / 4, -h / 2 + 2.0, Z_LIFT))
    this.buildButton(content, "exit", "Exit tutorial", new vec3(w / 4, -h / 2 + 2.0, Z_LIFT))
    content.enabled = false
  }

  private buildButton(parent: SceneObject, id: TutorialCardButtonId, label: string, pos: vec3): void {
    const obj = createChild("TutorialButton_" + id, parent, Z_LIFT)
    obj.getTransform().setLocalPosition(pos)
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: UI_THEME, shape: "Rectangle", style: id === "skip" ? "Primary" : "Secondary"})
    button.size = new vec3(12, 3, 1)
    button.renderOrder = 2
    button.initialize()
    button.onTriggerUp.add(() => this.handlePress(id))
    addContentToElement(obj, {text: label, textAlignment: TextAlignment.Center, textSize: this.buttonTextSize})
    this.buttons[id] = button
  }

  private handlePress(id: TutorialCardButtonId): void {
    if (!this.enabledState || !this.isShowing()) {
      return
    }
    if (id === "skip") this.onSkipEvent.invoke()
    else this.onExitEvent.invoke()
  }

  // ---------------------------------------------------------------- public API

  public showStep(step: number, total: number, title: string, text: string): void {
    if (this.title) this.title.text = "Step " + step + " of " + total + ": " + title
    if (this.body) this.body.text = text
    if (this.content) this.content.enabled = true
  }

  public hide(): void {
    if (this.content) this.content.enabled = false
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false
  }

  public getText(): string {
    return (this.title ? this.title.text : "") + "\n" + (this.body ? this.body.text : "")
  }

  public setEnabled(enabled: boolean): void {
    this.enabledState = enabled
    for (const id of ["skip", "exit"] as TutorialCardButtonId[]) {
      const b = this.buttons[id]
      if (b) b.inactive = !enabled
    }
  }

  /** Simulates a pinch on a card button (same path as the real onTriggerUp): for LEAF / test hooks. */
  public pressButton(id: TutorialCardButtonId): void {
    this.handlePress(id)
  }

  public getButtonWorldPos(id: TutorialCardButtonId): vec3 {
    const b = this.buttons[id]
    return b ? b.getSceneObject().getTransform().getWorldPosition() : this.getTransform().getWorldPosition()
  }

  /** Above the block, in front of its front face; same apparent size whatever the block size. */
  public setAnchor(blockCenterWorld: vec3, blockHalfExtentCm: number): void {
    const cam = getCameraWorldPos()
    const toward = towardCameraFlat(blockCenterWorld, cam)
    const t = this.getTransform()
    const s0 = cam ? Math.max(0.5, Math.min(1.4, blockCenterWorld.distance(cam) / 60)) : 1
    const pos = blockCenterWorld
      .add(new vec3(0, blockHalfExtentCm + this.followOffsetCm + (this.heightCm * s0) / 2, 0))
      .add(toward.uniformScale(blockHalfExtentCm * 0.5))
    t.setWorldPosition(pos)
    t.setWorldScale(new vec3(s0, s0, s0))
    t.setWorldRotation(yawTowardCamera(pos, cam))
  }
}
