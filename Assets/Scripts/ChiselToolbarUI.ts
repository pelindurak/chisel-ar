// ChiselToolbarUI.ts — the v2 toolbar under the active puzzle block (buttons B1–B5).
// Four mode squares (Chisel / Mark / Restore / Move-Rotate), a divider, then the Check pill.
// Each mode owns one colour (what it does to cubes). States follow the v2 Buttons board:
// idle, hover (+0.8 cm toward the hand, x1.08, full rim + glow), pressed (x0.9, mode colour 60%),
// selected (solid mode colour, white rim, ink content) and disabled (faint glass, content 35%).
//
// Each cell: Face_<id> (animated: hover lift and scale) carrying our own rounded rect (fill + rim)
// and glow band, and Button_<id>, a UIKit Button whose own visual is hidden (Ghost, opacity 0).
// The Button gives the collider, pinch and hover events, and hosts the icon + Mogra label.
// LEAF tests pinch the Interactable named Button_<id>.
//
// Installed line: UIKit 4.0.1 / InteractionKit 4.0.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {ElementContent, TextAlignment, TextSizing} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {ChiselMode} from "./ChiselSceneContracts"
import {
  addGlassPanel,
  addRoundedRect,
  applyContentFont,
  createChild,
  getCameraWorldPos,
  hex,
  PanelTints,
  setContentColors,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type ChiselToolbarButtonId = "chisel" | "mark" | "restore" | "move" | "check"

type ButtonSpec = {id: ChiselToolbarButtonId; label: string; icon: string}

const BUTTONS: ButtonSpec[] = [
  {id: "chisel", label: "Chisel", icon: "../Icons/v2/chisel-icon-chisel.png"},
  {id: "mark", label: "Mark", icon: "../Icons/v2/chisel-icon-mark.png"},
  {id: "restore", label: "Restore", icon: "../Icons/v2/chisel-icon-restore.png"},
  {id: "move", label: "Move\nRotate", icon: "../Icons/v2/chisel-icon-move.png"},
  {id: "check", label: "Check", icon: "../Icons/v2/chisel-icon-check.png"}
]

const MODE_IDS: ChiselMode[] = ["chisel", "mark", "restore", "move"]

/** Mode colour, and the light rim it gets when pressed. */
const MODE_COLOR: Record<string, vec4> = {
  chisel: hex("#FFC93C", 1),
  mark: hex("#5FD3F3", 1),
  restore: hex("#C9B8FF", 1),
  move: hex("#FFA8D4", 1)
}
const MODE_LIGHT: Record<string, vec4> = {
  chisel: hex("#FFF0C2", 1),
  mark: hex("#DDF7FF", 1),
  restore: hex("#EFE8FF", 1),
  move: hex("#FFE3F1", 1)
}

const CREAM = hex("#FFFAF0", 1)
const RIM = hex("#FFF4E0", 1)
const GLASS = hex("#8E9CF5", 1)
const INK = hex("#2E2550", 1)
const NONE = new vec4(0, 0, 0, 0)

const GLOW_CM = 0.5

type VisState = "idle" | "hover" | "pressed" | "selected" | "disabled"

/** What one cell looks like in one state. */
type Look = {fill: vec4; rim: vec4; rimCm: number; glow: vec4; text: vec4; icon: vec4}

function withA(c: vec4, a: number): vec4 {
  return new vec4(c.x, c.y, c.z, a)
}

function modeLook(id: string, st: VisState): Look {
  const c = MODE_COLOR[id]
  switch (st) {
    case "hover":
      return {fill: withA(GLASS, 0.42), rim: RIM, rimCm: 0.375, glow: withA(RIM, 0.35), text: CREAM, icon: c}
    case "pressed":
      return {fill: withA(c, 0.6), rim: MODE_LIGHT[id], rimCm: 0.375, glow: NONE, text: CREAM, icon: CREAM}
    case "selected":
      return {fill: c, rim: new vec4(1, 1, 1, 1), rimCm: 0.35, glow: withA(c, 0.4), text: INK, icon: INK}
    case "disabled":
      return {fill: withA(GLASS, 0.1), rim: withA(RIM, 0.28), rimCm: 0.25, glow: NONE, text: withA(CREAM, 0.35), icon: withA(CREAM, 0.35)}
    default:
      return {fill: withA(GLASS, 0.22), rim: withA(RIM, 0.55), rimCm: 0.25, glow: NONE, text: CREAM, icon: c}
  }
}

function checkLook(st: VisState): Look {
  switch (st) {
    case "hover":
      return {fill: hex("#7CF0B6", 1), rim: new vec4(1, 1, 1, 1), rimCm: 0.44, glow: hex("#5EE0A0", 0.5), text: hex("#16523A", 1), icon: hex("#16523A", 1)}
    case "pressed":
      return {fill: hex("#3FCB89", 1), rim: hex("#C8FFE4", 1), rimCm: 0.375, glow: NONE, text: hex("#0E3A28", 1), icon: hex("#0E3A28", 1)}
    case "disabled":
      return {fill: hex("#5EE0A0", 0.18), rim: hex("#C8FFE4", 0.35), rimCm: 0.25, glow: NONE, text: withA(CREAM, 0.35), icon: withA(CREAM, 0.35)}
    default:
      return {fill: hex("#5EE0A0", 1), rim: hex("#E9FFF4", 1), rimCm: 0.375, glow: NONE, text: hex("#16523A", 1), icon: hex("#16523A", 1)}
  }
}

type Cell = {
  spec: ButtonSpec
  face: SceneObject
  rect: RoundedRectangle
  glow: RoundedRectangle
  button: Button
  content: ElementContent
  hovered: boolean
  pressed: boolean
  pressedAt: number
  hoverAmt: number
  pressAmt: number
  lastState: VisState | null
}

@component
export class ChiselToolbarUI extends BaseScriptComponent {
  @input
  @hint("Mode button size (cm), square")
  modeButtonCm: number = 3.8

  @input
  @hint("Two-line label (Move / Rotate): extra icon-label spacing so icon, both lines and the gaps are centred (cm)")
  twoLineShiftCm: number = 0.38

  @input
  @hint("Check pill width (cm); its height is the mode button width")
  checkWidthCm: number = 6.6

  @input
  @hint("Gap between mode buttons (cm)")
  modeGapCm: number = 0.5

  @input
  @hint("Gap between the Move button and the divider (cm)")
  dividerGapCm: number = 0.7

  @input
  @hint("Gap between the divider and Check (cm): smaller, because the pill's round end curves away and looks farther")
  dividerGapRightCm: number = 0.55

  @input
  @hint("Bar padding: left/right, top/bottom (cm). Height = button + 2 x top/bottom")
  barPaddingCm: vec2 = new vec2(0.9, 0.9)

  @input
  @hint("Left padding (cm): more than the right, so the square Chisel button clears the bar's rounded end")
  leftPaddingCm: number = 1.6

  @input
  @hint("Vertical gap between block bottom and toolbar centre, added to the block half extent (cm)")
  followOffsetCm: number = 5.5

  @input
  @hint("Horizontal offset toward the camera from the block centre (cm)")
  towardCameraCm: number = 5.0

  @input
  @hint("Tilt of the bar toward the player (degrees, top leans back)")
  tiltDeg: number = 20

  @input
  @hint("Mode label text size (font units, not cm)")
  labelTextSize: number = 32

  @input
  @hint("Check label text size (font units)")
  checkTextSize: number = 44

  @input
  @hint("Mode icon size (cm)")
  modeIconCm: number = 1.4

  @input
  @hint("Check icon size (cm)")
  checkIconCm: number = 1.3

  @input
  @hint("Hover: distance the button comes toward the hand (cm)")
  hoverLiftCm: number = 0.8

  private onModeSelectedEvent = new Event<ChiselMode>()
  public readonly onModeSelected: PublicApi<ChiselMode> = this.onModeSelectedEvent.publicApi()

  private onCheckEvent = new Event<void>()
  public readonly onCheck: PublicApi<void> = this.onCheckEvent.publicApi()

  private content: SceneObject | null = null
  private cells: Partial<Record<ChiselToolbarButtonId, Cell>> = {}
  private mode: ChiselMode = "chisel"
  private enabledState: boolean = true
  private built: boolean = false

  onAwake(): void {
    this.build()
    this.createEvent("UpdateEvent").bind(() => this.animate())
  }

  // ---------------------------------------------------------------- public API

  public setMode(mode: ChiselMode): void {
    this.mode = mode
    this.refreshLooks()
  }

  public setVisible(visible: boolean): void {
    if (this.content) {
      this.content.enabled = visible
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabledState = enabled
    for (const spec of BUTTONS) {
      const c = this.cells[spec.id]
      if (c) {
        c.button.inactive = !enabled
        if (!enabled) {
          c.hovered = false
          c.pressed = false
        }
      }
    }
    this.refreshLooks()
  }

  /** Where the row's centre goes for a block: below it, in front of its front face (big blocks would otherwise hide the row). */
  public anchorPoint(blockCenterWorld: vec3, blockHalfExtentCm: number): vec3 {
    const toward = towardCameraFlat(blockCenterWorld, getCameraWorldPos())
    const dy = -(blockHalfExtentCm + this.followOffsetCm)
    return blockCenterWorld.add(new vec3(0, dy, 0)).add(toward.uniformScale(blockHalfExtentCm + 1))
  }

  public setAnchor(blockCenterWorld: vec3, blockHalfExtentCm: number): void {
    const cam = getCameraWorldPos()
    const pos = this.anchorPoint(blockCenterWorld, blockHalfExtentCm)
    const t = this.getTransform()
    t.setWorldPosition(pos)
    // Keep the row's apparent size constant (as if it were 60 cm away) whatever the block size.
    const s = Math.max(0.5, Math.min(1.4, pos.distance(cam) / 60))
    t.setWorldScale(new vec3(s, s, s))
    // Yaw to face the player, then lean the top back so the face points up toward the eyes.
    const tilt = quat.angleAxis((-this.tiltDeg * Math.PI) / 180, vec3.right())
    t.setWorldRotation(yawTowardCamera(pos, cam).multiply(tilt))
  }

  public getButtonWorldPos(id: ChiselToolbarButtonId): vec3 {
    const c = this.cells[id]
    if (!c) {
      return this.getTransform().getWorldPosition()
    }
    return c.button.getSceneObject().getTransform().getWorldPosition()
  }

  /** Current mode shown as selected. */
  public getMode(): ChiselMode {
    return this.mode
  }

  /** The look a button shows now: idle, hover, pressed, selected or disabled (for tests). */
  public getButtonState(id: ChiselToolbarButtonId): string {
    const c = this.cells[id]
    return c ? this.stateOf(c) : "missing"
  }

  /** Whether the toolbar content host is visible. */
  public isVisible(): boolean {
    return this.content ? this.content.enabled : false
  }

  /** Simulates a pinch on a button (same path as the real onTriggerUp) — for LEAF / test hooks. */
  public pressButton(id: ChiselToolbarButtonId): void {
    this.handlePress(id)
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    if (this.built) {
      return
    }
    this.built = true

    const sq = Math.max(this.modeButtonCm, 1)
    const modeH = sq
    const checkW = Math.max(this.checkWidthCm, sq)
    const gap = Math.max(this.modeGapCm, 0)
    const dGap = Math.max(this.dividerGapCm, 0)
    const dGapR = Math.max(this.dividerGapRightCm, 0)
    const pad = this.barPaddingCm
    const dividerW = 0.3
    const modesW = MODE_IDS.length * sq + (MODE_IDS.length - 1) * gap
    const innerW = modesW + dGap + dividerW + dGapR + checkW
    const padL = Math.max(this.leftPaddingCm, 0)
    const barW = innerW + padL + pad.x
    const barH = modeH + 2 * pad.y

    // One host carries the bar and the buttons, so setVisible toggles a single object.
    const content = createChild("ToolbarContent", this.getSceneObject())
    this.content = content
    addGlassPanel(content, new vec2(barW, barH), PanelTints.toolbar, 0, -1)

    let x = -barW / 2 + padL
    for (const id of MODE_IDS) {
      this.buildCell(content, BUTTONS.find((b) => b.id === id)!, new vec2(sq, modeH), x + sq / 2)
      x += sq + gap
    }
    x += dGap - gap

    // Divider: thin cream bar, 4/5 of the button height.
    const divObj = createChild("ToolbarDivider", content, Z_LIFT)
    divObj.getTransform().setLocalPosition(new vec3(x + dividerW / 2, 0, Z_LIFT))
    addRoundedRect(divObj, new vec2(dividerW, sq * 0.8), dividerW / 2, withA(RIM, 0.5), 1)
    x += dividerW + dGapR

    this.buildCell(content, BUTTONS.find((b) => b.id === "check")!, new vec2(checkW, sq), x + checkW / 2)

    this.refreshLooks()
    this.setEnabled(this.enabledState)
  }

  private buildCell(parent: SceneObject, spec: ButtonSpec, size: vec2, centerX: number): void {
    const isCheck = spec.id === "check"
    const radius = isCheck ? size.y / 2 : size.x * 0.275

    const cellObj = createChild("Cell_" + spec.id, parent, Z_LIFT)
    cellObj.getTransform().setLocalPosition(new vec3(centerX, 0, Z_LIFT))

    // Face: everything that lifts and scales with hover / press.
    const face = createChild("Face_" + spec.id, cellObj)
    const glowObj = createChild("Glow_" + spec.id, face, -Z_LIFT / 2)
    const glow = addRoundedRect(
      glowObj,
      new vec2(size.x + 2 * GLOW_CM, size.y + 2 * GLOW_CM),
      radius + GLOW_CM,
      NONE,
      1,
      {size: GLOW_CM, color: NONE}
    )
    const rect = addRoundedRect(face, size, radius, NONE, 1, {size: 0.25, color: NONE})

    // UIKit Button: input + content host only; its own visual is hidden.
    const btnObj = createChild("Button_" + spec.id, face, Z_LIFT)
    const button = btnObj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: UI_THEME, shape: "Rectangle", style: "Ghost"})
    button.opacity = 0
    button.size = new vec3(size.x, size.y, 1)
    button.renderOrder = 2
    button.initialize()

    const icon = this.loadIcon(spec.icon)
    const content = addContentToElement(btnObj, {
      text: spec.label,
      leadingIcon: icon ?? undefined,
      iconLayout: isCheck ? "left" : "top",
      textAlignment: TextAlignment.Center,
      textSize: isCheck ? this.checkTextSize : this.labelTextSize,
      spacing: isCheck ? 0.25 : spec.label.indexOf("\n") >= 0 ? this.twoLineShiftCm : 0
    })
    // Fit: the label takes its own size, so icon and word sit together in the middle of the button
    // (mode buttons: icon close above the label, with the free space above the icon and below the label).
    content.textSizing = TextSizing.Fit
    applyContentFont(content, "button")
    content.wrapText = false // labels never wrap; the buttons are sized to fit them
    content.padding = {top: 0.2, right: 0.2, bottom: 0.2, left: 0.2}
    if (spec.label.indexOf("\n") >= 0) {
      // Two-line label: UIKit measures a one-line slot and truncates; let both lines show, centred on
      // the slot (half a line spills above, half below). The extra spacing above keeps line 1 off the icon.
      content.onInitialized.add(() => {
        const t = content.textComponent
        if (t) t.verticalOverflow = VerticalOverflow.Overflow
      })
    }
    if (icon) {
      content.leadingIconSize = isCheck ? this.checkIconCm : this.modeIconCm
    }

    const cell: Cell = {
      spec,
      face,
      rect,
      glow,
      button,
      content,
      hovered: false,
      pressed: false,
      pressedAt: 0,
      hoverAmt: 0,
      pressAmt: 0,
      lastState: null
    }
    this.cells[spec.id] = cell

    // Re-apply our colours once UIKit has built the content (its init paints theme colours).
    content.onInitialized.add(() => {
      cell.lastState = null
      this.applyLook(cell)
    })

    button.onHoverEnter.add(() => {
      cell.hovered = true
      this.applyLook(cell)
    })
    button.onHoverExit.add(() => {
      cell.hovered = false
      this.applyLook(cell)
    })
    button.onTriggerDown.add(() => {
      cell.pressed = true
      cell.pressedAt = getTime()
      this.applyLook(cell)
    })
    const endPress = () => {
      cell.pressed = false
      this.applyLook(cell)
    }
    button.onTriggerUp.add(() => {
      endPress()
      this.handlePress(spec.id)
    })
    button.onTriggerEndOutside.add(endPress)
    button.onTriggerCanceled.add(endPress)
  }

  // Literal requireAsset calls so Lens Studio resolves and bundles each icon statically.
  private loadIcon(path: string): Texture | null {
    try {
      switch (path) {
        case "../Icons/v2/chisel-icon-chisel.png": return requireAsset("../Icons/v2/chisel-icon-chisel.png") as Texture
        case "../Icons/v2/chisel-icon-mark.png": return requireAsset("../Icons/v2/chisel-icon-mark.png") as Texture
        case "../Icons/v2/chisel-icon-restore.png": return requireAsset("../Icons/v2/chisel-icon-restore.png") as Texture
        case "../Icons/v2/chisel-icon-move.png": return requireAsset("../Icons/v2/chisel-icon-move.png") as Texture
        case "../Icons/v2/chisel-icon-check.png": return requireAsset("../Icons/v2/chisel-icon-check.png") as Texture
      }
    } catch (e) {
      print("[ChiselToolbarUI] icon missing, text-only: " + path + " " + e)
    }
    return null
  }

  // ---------------------------------------------------------------- behaviour

  private handlePress(id: ChiselToolbarButtonId): void {
    if (!this.enabledState) {
      return
    }
    if (id === "check") {
      this.onCheckEvent.invoke()
      return
    }
    const mode = id as ChiselMode
    this.mode = mode
    this.refreshLooks()
    this.onModeSelectedEvent.invoke(mode)
  }

  private stateOf(c: Cell): VisState {
    if (!this.enabledState) return "disabled"
    if (c.pressed) return "pressed"
    if (c.spec.id !== "check" && c.spec.id === this.mode) return "selected"
    if (c.hovered) return "hover"
    return "idle"
  }

  private refreshLooks(): void {
    for (const spec of BUTTONS) {
      const c = this.cells[spec.id]
      if (c) this.applyLook(c)
    }
  }

  private applyLook(c: Cell): void {
    const st = this.stateOf(c)
    if (st === c.lastState) return
    c.lastState = st
    const look = c.spec.id === "check" ? checkLook(st) : modeLook(c.spec.id, st)
    c.rect.backgroundColor = look.fill
    c.rect.borderColor = look.rim
    c.rect.borderSize = look.rimCm
    c.glow.borderColor = look.glow
    setContentColors(c.content, look.text, look.icon)
  }

  /** Hover lift / scale and press squash, eased every frame. A press shows for at least 90 ms. */
  private animate(): void {
    const dt = getDeltaTime()
    const k = 1 - Math.exp(-dt * 22)
    const now = getTime()
    for (const spec of BUTTONS) {
      const c = this.cells[spec.id]
      if (!c) continue
      const hoverOn = this.enabledState && c.hovered ? 1 : 0
      const pressOn = this.enabledState && (c.pressed || now - c.pressedAt < 0.09) ? 1 : 0
      c.hoverAmt += (hoverOn - c.hoverAmt) * k
      c.pressAmt += (pressOn - c.pressAmt) * k
      const s = (1 + 0.08 * c.hoverAmt) * (1 - 0.1 * c.pressAmt)
      const t = c.face.getTransform()
      t.setLocalScale(new vec3(s, s, s))
      t.setLocalPosition(new vec3(0, 0, this.hoverLiftCm * c.hoverAmt))
    }
  }
}
