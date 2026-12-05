// ChiselToolbarUI.ts — passive UIKit toolbar view for Chisel.
// Row of five big pinch targets under the active puzzle block: four radio-style mode buttons
// (Chisel / Mark / Restore / Move-Rotate) and a primary Check button.
// The current mode is highlighted with a vibrant ring; hover/press highlight comes from the
// UIKit System3 button states. Follows the block via setAnchor() (yaw-only billboard, world-up).
//
// Installed line: UIKit 4.0.1 / InteractionKit 4.0.
// Host: scene-root authored SceneObject 'ChiselToolbar' carrying this script; the button
// cells are attached at runtime under one content host on that root.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexAlign, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {ChiselMode} from "./ChiselSceneContracts"
import {
  addGlassPanel,
  addRoundedRect,
  applyContentFont,
  createChild,
  getCameraWorldPos,
  PanelTints,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type ChiselToolbarButtonId = "chisel" | "mark" | "restore" | "move" | "check"

type ButtonSpec = {id: ChiselToolbarButtonId; label: string; icon: string; style: string}

// Icon paths are the exact assets imported by the icon step (.clad/steps/icon.json), relative to this script.
const BUTTONS: ButtonSpec[] = [
  {id: "chisel", label: "Chisel", icon: "../Icons/carpenter.png", style: "Primary"},
  {id: "mark", label: "Mark", icon: "../Icons/pin_drop.png", style: "Primary"},
  {id: "restore", label: "Restore", icon: "../Icons/settings_backup_restore.png", style: "Primary"},
  {id: "move", label: "Move\nRotate", icon: "../Icons/open_with.png", style: "Primary"},
  {id: "check", label: "Check", icon: "../Icons/task_alt.png", style: "Prism"}
]

const MODE_IDS: ChiselMode[] = ["chisel", "mark", "restore", "move"]

@component
export class ChiselToolbarUI extends BaseScriptComponent {
  @input
  @hint("Square button cell size (cm). Buttons are big pinch targets.")
  toolbarButtonCm: number = 4.8

  @input
  @hint("Gap between button cells (cm)")
  buttonGapCm: number = 0.6

  @input
  @hint("Panel padding around the row (cm)")
  panelPaddingCm: number = 1.0

  @input
  @hint("Vertical gap between block bottom and toolbar centre, added to the block half extent (cm)")
  followOffsetCm: number = 5.5

  @input
  @hint("Horizontal offset toward the camera from the block centre (cm)")
  towardCameraCm: number = 5.0

  @input
  @widget(new ColorWidget())
  @hint("Ring colour marking the current mode")
  activeColor: vec4 = new vec4(0.45, 1.0, 0.78, 1.0)

  @input
  @hint("Label text size (font units, not cm)")
  labelTextSize: number = 32

  @input
  @hint("Icon size (cm)")
  iconSizeCm: number = 1.9

  private onModeSelectedEvent = new Event<ChiselMode>()
  public readonly onModeSelected: PublicApi<ChiselMode> = this.onModeSelectedEvent.publicApi()

  private onCheckEvent = new Event<void>()
  public readonly onCheck: PublicApi<void> = this.onCheckEvent.publicApi()

  private content: SceneObject | null = null
  private buttons: Partial<Record<ChiselToolbarButtonId, Button>> = {}
  private rings: Partial<Record<ChiselToolbarButtonId, RoundedRectangle>> = {}
  private mode: ChiselMode = "chisel"
  private enabledState: boolean = true
  private built: boolean = false

  onAwake(): void {
    this.build()
  }

  // ---------------------------------------------------------------- public API (ui_api contract)

  public setMode(mode: ChiselMode): void {
    this.mode = mode
    this.refreshHighlights()
  }

  public setVisible(visible: boolean): void {
    if (this.content) {
      this.content.enabled = visible
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabledState = enabled
    for (const spec of BUTTONS) {
      const b = this.buttons[spec.id]
      if (b) {
        b.inactive = !enabled
      }
    }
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
    t.setWorldRotation(yawTowardCamera(pos, cam))
  }

  public getButtonWorldPos(id: ChiselToolbarButtonId): vec3 {
    const b = this.buttons[id]
    if (!b) {
      return this.getTransform().getWorldPosition()
    }
    return b.getSceneObject().getTransform().getWorldPosition()
  }

  // ---------------------------------------------------------------- extensions (additive)

  /** Current mode shown as selected. */
  public getMode(): ChiselMode {
    return this.mode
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

    const cell = Math.max(this.toolbarButtonCm, 1)
    const gap = Math.max(this.buttonGapCm, 0)
    const pad = Math.max(this.panelPaddingCm, 0)
    const panelW = BUTTONS.length * cell + (BUTTONS.length - 1) * gap + 2 * pad
    const panelH = cell + 2 * pad

    // One host carries the backing AND the content, so setVisible toggles a single object.
    const content = createChild("ToolbarContent", this.getSceneObject())
    this.content = content
    addGlassPanel(content, new vec2(panelW, panelH), PanelTints.toolbar, 0, -1)

    // Row layout: Flex, never hand-placed X/Y.
    const row = content.createComponent(FlexLayout.getTypeName()) as FlexLayout
    row.direction = FlexDirection.Row
    row.width = panelW
    row.height = panelH
    row.justifyContent = FlexJustify.Center
    row.alignItems = FlexAlign.Center
    row.columnGap = gap
    row.paddingTop = pad
    row.paddingBottom = pad
    row.paddingLeft = pad
    row.paddingRight = pad

    for (const spec of BUTTONS) {
      this.buildCell(content, spec, cell)
    }
    row.refreshChildren()

    this.refreshHighlights()
    this.setEnabled(this.enabledState)
  }

  private buildCell(parent: SceneObject, spec: ButtonSpec, cell: number): void {
    // Cell = flex item + selection ring surface (layer 1, lifted +Z over the backing).
    const cellObj = createChild("Cell_" + spec.id, parent, Z_LIFT)
    const item = cellObj.createComponent(FlexItem.getTypeName()) as FlexItem
    item.flexGrow = 0
    item.flexShrink = 0
    const ring = addRoundedRect(cellObj, new vec2(cell, cell), 0.9, new vec4(0, 0, 0, 0), 1, {
      size: 0.32,
      color: this.activeColor
    })
    ring.opacity = 0
    this.rings[spec.id] = ring

    // Button face (layer 2, lifted +Z over the ring), inset so the ring frames it.
    const btnObj = createChild("Button_" + spec.id, cellObj, Z_LIFT)
    const button = btnObj.createComponent(Button.getTypeName()) as Button
    button.setVariant({theme: UI_THEME, shape: "Rectangle", style: spec.style})
    const face = cell - 0.5
    button.size = new vec3(face, face, 1)
    button.renderOrder = 2
    button.initialize()
    button.onTriggerUp.add(() => this.handlePress(spec.id))
    this.buttons[spec.id] = button

    const icon = this.loadIcon(spec.icon)
    const content = addContentToElement(btnObj, {
      text: spec.label,
      leadingIcon: icon ?? undefined,
      iconLayout: "top",
      textAlignment: TextAlignment.Center,
      textSize: this.labelTextSize,
      spacing: 0.25
    })
    applyContentFont(content, "button")
    if (spec.label.indexOf("\n") >= 0) {
      // Two-line label: UIKit gives the text a one-line slot and truncates; let the second line show.
      content.onInitialized.add(() => {
        const t = content.textComponent
        if (t) t.verticalOverflow = VerticalOverflow.Overflow
      })
    }
    if (icon) {
      content.leadingIconSize = this.iconSizeCm
    }
  }

  // Literal requireAsset calls so Lens Studio resolves and bundles each icon statically.
  private loadIcon(path: string): Texture | null {
    try {
      switch (path) {
        case "../Icons/carpenter.png": return requireAsset("../Icons/carpenter.png") as Texture
        case "../Icons/pin_drop.png": return requireAsset("../Icons/pin_drop.png") as Texture
        case "../Icons/settings_backup_restore.png": return requireAsset("../Icons/settings_backup_restore.png") as Texture
        case "../Icons/open_with.png": return requireAsset("../Icons/open_with.png") as Texture
        case "../Icons/task_alt.png": return requireAsset("../Icons/task_alt.png") as Texture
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
    this.refreshHighlights()
    this.onModeSelectedEvent.invoke(mode)
  }

  private refreshHighlights(): void {
    for (const m of MODE_IDS) {
      const ring = this.rings[m]
      if (ring) {
        ring.borderColor = this.activeColor
        ring.opacity = m === this.mode ? 1 : 0
      }
    }
    const cr = this.rings.check
    if (cr) {
      cr.opacity = 0
    }
  }
}
