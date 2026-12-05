// ChiselTutorialCardUI.ts — passive tutorial step card shown above the active block.
// v2 U4: gold-rim glass card, 22 x 18 cm: "Step n of N" counter, gold step title, body, and two buttons
// along the bottom: Skip step and Exit tutorial.
// Follows the block via setAnchor() (yaw-only billboard, world-up), like the toolbar. Starts hidden.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing, Button) + raw Text.
// Host: scene-root authored SceneObject 'ChiselTutorialCard' carrying this script.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {
  addGlassPanel,
  addText,
  applyContentFont,
  createChild,
  getCameraWorldPos,
  GlassPanel,
  PanelTints,
  TextColors,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type TutorialCardButtonId = "skip" | "exit"

const PAD_X = 2.0 // card padding left/right (cm)
const PAD_Y = 1.6 // card padding top/bottom (cm)
const COUNTER_H = 1.6 // counter line height (cm)
const TITLE_H = 2.4 // title line height (cm)
const BUTTON_W = 8 // B6/B7 (cm)
const BUTTON_H = 4

@component
export class ChiselTutorialCardUI extends BaseScriptComponent {
  @input
  @hint("Card width (cm)")
  widthCm: number = 22

  @input
  @hint("Card height (cm)")
  heightCm: number = 18

  @input
  @hint("Gap between the block top and the card bottom, added to the block half extent (cm)")
  followOffsetCm: number = 8

  @input
  @hint("Step counter text size (font units, not cm): about 0.95 cm caps")
  counterTextSize: number = 66

  @input
  @hint("Step title text size (font units, not cm): about 1.5 cm caps")
  titleTextSize: number = 105

  @input
  @hint("Body text size (font units, not cm): about 1.1 cm caps")
  bodyTextSize: number = 77

  @input
  @hint("Button label text size (font units, not cm)")
  buttonTextSize: number = 56

  private onSkipEvent = new Event<void>()
  public readonly onSkip: PublicApi<void> = this.onSkipEvent.publicApi()

  private onExitEvent = new Event<void>()
  public readonly onExit: PublicApi<void> = this.onExitEvent.publicApi()

  private content: SceneObject | null = null
  private panel: GlassPanel | null = null
  private success = false
  private counter: Text | null = null
  private title: Text | null = null
  private body: Text | null = null
  private stepLine = ""
  private buttons: Partial<Record<TutorialCardButtonId, Button>> = {}
  private enabledState = true

  onAwake(): void {
    const w = this.widthCm
    const h = this.heightCm
    const inner = w - 2 * PAD_X
    const content = createChild("TutorialCardContent", this.getSceneObject())
    this.content = content
    this.panel = addGlassPanel(content, new vec2(w, h), PanelTints.tutorial, 0)

    // Top to bottom: counter, gold title, body, then the two buttons along the bottom edge.
    let y = h / 2 - PAD_Y
    const counterObj = createChild("TutorialCounter", content, Z_LIFT)
    counterObj.getTransform().setLocalPosition(new vec3(0, y - COUNTER_H / 2, Z_LIFT))
    this.counter = addText(counterObj, "", this.counterTextSize, inner, COUNTER_H, TextColors.secondary, 1, "secondary")
    this.counter.horizontalAlignment = HorizontalAlignment.Left
    y -= COUNTER_H

    const titleObj = createChild("TutorialTitle", content, Z_LIFT)
    titleObj.getTransform().setLocalPosition(new vec3(0, y - TITLE_H / 2, Z_LIFT))
    this.title = addText(titleObj, "", this.titleTextSize, inner, TITLE_H, TextColors.gold, 1, "title")
    this.title.horizontalAlignment = HorizontalAlignment.Left
    y -= TITLE_H + 0.4

    const bottom = -h / 2 + PAD_Y
    const bodyTop = y
    const bodyBottom = bottom + BUTTON_H + 0.6
    const bodyObj = createChild("TutorialBody", content, Z_LIFT)
    bodyObj.getTransform().setLocalPosition(new vec3(0, (bodyTop + bodyBottom) / 2, Z_LIFT))
    this.body = addText(bodyObj, "", this.bodyTextSize, inner, bodyTop - bodyBottom, TextColors.primary, 1)
    this.body.horizontalAlignment = HorizontalAlignment.Left
    this.body.verticalAlignment = VerticalAlignment.Top

    const by = bottom + BUTTON_H / 2
    this.buildButton(content, "skip", "Skip step", new vec3(-w / 2 + PAD_X + BUTTON_W / 2, by, Z_LIFT))
    this.buildButton(content, "exit", "Exit tutorial", new vec3(-w / 2 + PAD_X + BUTTON_W * 1.5 + 0.8, by, Z_LIFT))
    content.enabled = false
  }

  private buildButton(parent: SceneObject, id: TutorialCardButtonId, label: string, pos: vec3): void {
    const obj = createChild("TutorialButton_" + id, parent, Z_LIFT)
    obj.getTransform().setLocalPosition(pos)
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: UI_THEME, shape: "Rectangle", style: id === "skip" ? "Primary" : "Secondary"})
    button.size = new vec3(BUTTON_W, BUTTON_H, 1)
    button.renderOrder = 2
    button.initialize()
    button.onTriggerUp.add(() => this.handlePress(id))
    const content = addContentToElement(obj, {text: label, textAlignment: TextAlignment.Center, textSize: this.buttonTextSize})
    applyContentFont(content, "button")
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
    this.stepLine = "Step " + step + " of " + total + ": " + title
    this.setSuccessLook(false)
    if (this.counter) this.counter.text = "Step " + step + " of " + total
    if (this.title) this.title.text = title
    if (this.body) this.body.text = text
    if (this.content) this.content.enabled = true
  }

  public hide(): void {
    if (this.content) this.content.enabled = false
  }

  /** Step done: the card turns mint and its title reads `message` (e.g. "Nice!") until the next showStep. */
  public showSuccess(message: string): void {
    this.setSuccessLook(true)
    if (this.title) this.title.text = message
    if (this.body) this.body.text = ""
  }

  public isSuccessShowing(): boolean {
    return this.success && this.isShowing()
  }

  private setSuccessLook(on: boolean): void {
    this.success = on
    if (this.panel) this.panel.setTint(on ? PanelTints.success : PanelTints.tutorial)
    if (this.title) this.title.textFill.color = on ? TextColors.primary : TextColors.gold
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false
  }

  public getText(): string {
    // Same form as before the v2 layout ("Step n of N: title"), which the tutorial tests match.
    return this.stepLine + "\n" + (this.body ? this.body.text : "")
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
