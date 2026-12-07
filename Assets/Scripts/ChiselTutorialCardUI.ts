// ChiselTutorialCardUI.ts — passive tutorial step card shown above the active block.
// v2 U4: gold-rim glass card, 26 x 13.4 cm: a header row with the "Step n of N" counter and the two
// buttons (Skip step, Exit tutorial), then the gold step title and the body.
// Follows the block via setAnchor() (yaw-only billboard, world-up), like the toolbar. Starts hidden.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing, Button) + raw Text.
// Host: scene-root authored SceneObject 'ChiselTutorialCard' carrying this script.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {ElementContent, TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {
  addGlassPanel,
  addRoundedRect,
  addText,
  applyContentFont,
  createChild,
  getCameraWorldPos,
  GlassPanel,
  hex,
  PanelTints,
  setContentColors,
  TextColors,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type TutorialCardButtonId = "skip" | "exit"

type PillState = "idle" | "hover" | "pressed" | "disabled"
type PillLook = {fill: vec4; rim: vec4; rimCm: number; glow: vec4; text: vec4; scale: number}

const NONE = new vec4(0, 0, 0, 0)
const GLOW_CM = 0.5

/** B6 (Skip step) and B7 (Exit tutorial, quieter rim and label): outline pills on glass. */
function pillLook(id: TutorialCardButtonId, st: PillState): PillLook {
  const quiet = id === "exit"
  switch (st) {
    case "hover":
      return {fill: hex("#8E9CF5", 0.36), rim: hex("#FFF4E0", 1), rimCm: 0.375, glow: hex("#FFF4E0", 0.3), text: TextColors.primary, scale: 1.06}
    case "pressed":
      return {fill: hex("#FFF4E0", 0.32), rim: hex("#FFF4E0", 1), rimCm: 0.375, glow: NONE, text: TextColors.primary, scale: 0.92}
    case "disabled":
      return {fill: NONE, rim: hex("#FFF4E0", 0.25), rimCm: 0.25, glow: NONE, text: hex("#FFFAF0", 0.32), scale: 1}
    default:
      return {
        fill: hex("#8E9CF5", 0.12),
        rim: hex("#FFF4E0", quiet ? 0.55 : 0.9),
        rimCm: 0.25,
        glow: NONE,
        text: quiet ? TextColors.secondary : TextColors.primary,
        scale: 1
      }
  }
}

type Pill = {
  id: TutorialCardButtonId
  face: SceneObject
  rect: RoundedRectangle
  glow: RoundedRectangle
  content: ElementContent
  hovered: boolean
  pressed: boolean
  pressedAt: number
  scale: number
  lastState: PillState | null
}

// Compact layout, so card + block + toolbar fit the view together:
// header row (counter left, Skip / Exit right), gold title, then the body.
const PAD_X = 1.6 // card padding left/right (cm)
const PAD_Y = 1.2 // card padding top/bottom (cm)
const HEADER_H = 2.6 // header row height = button height (cm)
const TITLE_H = 2.2 // title line height (cm)
const ROW_GAP = 0.3 // gap between header, title and body (cm)
const BUTTON_W = 6.5 // B6 Skip step (cm)
const EXIT_W = 7.5 // B7 Exit tutorial: wider so its label stays on one line
const BUTTON_GAP = 0.5
const BUTTON_H = HEADER_H

@component
export class ChiselTutorialCardUI extends BaseScriptComponent {
  @input
  @hint("Card width (cm)")
  widthCm: number = 26

  @input
  @hint("Card height (cm)")
  heightCm: number = 13.4

  @input
  @hint("Gap between the block top and the card bottom, added to the block half extent (cm)")
  followOffsetCm: number = 1.5

  @input
  @hint("Step counter text size (font units, not cm): about 0.85 cm caps")
  counterTextSize: number = 60

  @input
  @hint("Step title text size (font units, not cm): about 1.3 cm caps")
  titleTextSize: number = 92

  @input
  @hint("Body text size (font units, not cm): about 0.9 cm caps")
  bodyTextSize: number = 64

  @input
  @hint("Button label text size (font units, not cm)")
  buttonTextSize: number = 44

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
  private pills: Pill[] = []
  private enabledState = true

  onAwake(): void {
    const w = this.widthCm
    const h = this.heightCm
    const inner = w - 2 * PAD_X
    const content = createChild("TutorialCardContent", this.getSceneObject())
    this.content = content
    this.panel = addGlassPanel(content, new vec2(w, h), PanelTints.tutorial, 0)

    // Header row: step counter on the left, Skip step and Exit tutorial on the right.
    // The buttons sit at the top, away from the block below the card.
    let y = h / 2 - PAD_Y
    const hy = y - HEADER_H / 2
    const buttonsW = BUTTON_W + BUTTON_GAP + EXIT_W
    const counterW = inner - buttonsW - BUTTON_GAP
    const counterObj = createChild("TutorialCounter", content, Z_LIFT)
    counterObj.getTransform().setLocalPosition(new vec3(-w / 2 + PAD_X + counterW / 2, hy, Z_LIFT))
    this.counter = addText(counterObj, "", this.counterTextSize, counterW, HEADER_H, TextColors.secondary, 1, "secondary")
    this.counter.horizontalAlignment = HorizontalAlignment.Left
    const right = w / 2 - PAD_X
    this.buildButton(content, "skip", "Skip step", BUTTON_W, new vec3(right - EXIT_W - BUTTON_GAP - BUTTON_W / 2, hy, Z_LIFT))
    this.buildButton(content, "exit", "Exit tutorial", EXIT_W, new vec3(right - EXIT_W / 2, hy, Z_LIFT))
    y -= HEADER_H + ROW_GAP

    const titleObj = createChild("TutorialTitle", content, Z_LIFT)
    titleObj.getTransform().setLocalPosition(new vec3(0, y - TITLE_H / 2, Z_LIFT))
    this.title = addText(titleObj, "", this.titleTextSize, inner, TITLE_H, TextColors.gold, 1, "title")
    this.title.horizontalAlignment = HorizontalAlignment.Left
    y -= TITLE_H + ROW_GAP

    const bodyTop = y
    const bodyBottom = -h / 2 + PAD_Y
    const bodyObj = createChild("TutorialBody", content, Z_LIFT)
    bodyObj.getTransform().setLocalPosition(new vec3(0, (bodyTop + bodyBottom) / 2, Z_LIFT))
    this.body = addText(bodyObj, "", this.bodyTextSize, inner, bodyTop - bodyBottom, TextColors.primary, 1)
    this.body.horizontalAlignment = HorizontalAlignment.Left
    this.body.verticalAlignment = VerticalAlignment.Top
    content.enabled = false
    this.createEvent("UpdateEvent").bind(() => this.animate())
  }

  // Face (scaled on hover / press) carries our pill rect and glow, and the UIKit Button
  // (TutorialButton_<id>, visual hidden) that gives the pinch, hover and the Mogra label.
  private buildButton(parent: SceneObject, id: TutorialCardButtonId, label: string, width: number, pos: vec3): void {
    const cell = createChild("TutorialCell_" + id, parent, Z_LIFT)
    cell.getTransform().setLocalPosition(pos)
    const face = createChild("TutorialFace_" + id, cell)
    const r = BUTTON_H / 2
    const glowObj = createChild("TutorialGlow_" + id, face, -Z_LIFT / 2)
    const glow = addRoundedRect(glowObj, new vec2(width + 2 * GLOW_CM, BUTTON_H + 2 * GLOW_CM), r + GLOW_CM, NONE, 1, {
      size: GLOW_CM,
      color: NONE
    })
    const rect = addRoundedRect(face, new vec2(width, BUTTON_H), r, NONE, 1, {size: 0.25, color: NONE})

    const obj = createChild("TutorialButton_" + id, face, Z_LIFT)
    const button = obj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: UI_THEME, shape: "Capsule", style: "Ghost"})
    button.opacity = 0
    button.size = new vec3(width, BUTTON_H, 1)
    button.renderOrder = 2
    button.initialize()
    const content = addContentToElement(obj, {text: label, textAlignment: TextAlignment.Center, textSize: this.buttonTextSize})
    applyContentFont(content, "button")
    content.wrapText = false // one line, as on the Buttons board
    this.buttons[id] = button

    const pill: Pill = {id, face, rect, glow, content, hovered: false, pressed: false, pressedAt: -1, scale: 1, lastState: null}
    this.pills.push(pill)
    content.onInitialized.add(() => {
      pill.lastState = null
      this.applyLook(pill)
    })
    button.onHoverEnter.add(() => {
      pill.hovered = true
      this.applyLook(pill)
    })
    button.onHoverExit.add(() => {
      pill.hovered = false
      this.applyLook(pill)
    })
    button.onTriggerDown.add(() => {
      pill.pressed = true
      pill.pressedAt = getTime()
      this.applyLook(pill)
    })
    const endPress = () => {
      pill.pressed = false
      this.applyLook(pill)
    }
    button.onTriggerUp.add(() => {
      endPress()
      this.handlePress(id)
    })
    button.onTriggerEndOutside.add(endPress)
    button.onTriggerCanceled.add(endPress)
    this.applyLook(pill)
  }

  private pillState(p: Pill): PillState {
    if (!this.enabledState) return "disabled"
    if (p.pressed || getTime() - p.pressedAt < 0.09) return "pressed"
    if (p.hovered) return "hover"
    return "idle"
  }

  private applyLook(p: Pill): void {
    const st = this.pillState(p)
    if (st === p.lastState) return
    p.lastState = st
    const look = pillLook(p.id, st)
    p.rect.backgroundColor = look.fill
    p.rect.borderColor = look.rim
    p.rect.borderSize = look.rimCm
    p.glow.borderColor = look.glow
    setContentColors(p.content, look.text, look.text)
  }

  /** Ease each pill's scale toward its state's; a press shows for at least 90 ms. */
  private animate(): void {
    if (!this.isShowing()) return
    const k = 1 - Math.exp(-getDeltaTime() * 22)
    for (const p of this.pills) {
      this.applyLook(p)
      const target = pillLook(p.id, this.pillState(p)).scale
      p.scale += (target - p.scale) * k
      p.face.getTransform().setLocalScale(new vec3(p.scale, p.scale, p.scale))
    }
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
    for (const p of this.pills) {
      if (!enabled) {
        p.hovered = false
        p.pressed = false
      }
      this.applyLook(p)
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
