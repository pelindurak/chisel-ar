// ChiselToolbarUI.ts — passive UIKit toolbar view for Chisel.
// Row of six big pinch targets under the active puzzle block: four radio-style mode buttons
// (Chisel / Mark / Restore / Move-Rotate), a Physics toggle and a primary Check button.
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
  addRoundedRect,
  createChild,
  getCameraWorldPos,
  towardCameraFlat,
  UI_THEME,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

export type ChiselToolbarButtonId = "chisel" | "mark" | "restore" | "move" | "physics" | "check"

type ButtonSpec = {id: ChiselToolbarButtonId; label: string; icon: string; style: string}

// Icon paths are the exact assets imported by the icon step (.clad/steps/icon.json), relative to this script.
const BUTTONS: ButtonSpec[] = [
  {id: "chisel", label: "Chisel", icon: "../Icons/carpenter.png", style: "Primary"},
  {id: "mark", label: "Mark", icon: "../Icons/pin_drop.png", style: "Primary"},
  {id: "restore", label: "Restore", icon: "../Icons/settings_backup_restore.png", style: "Primary"},
  {id: "move", label: "Move/Rotate", icon: "../Icons/open_with.png", style: "Primary"},
  {id: "physics", label: "Physics", icon: "../Icons/vertical_align_bottom.png", style: "Primary"},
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
  @widget(new ColorWidget())
  @hint("Ring colour marking Physics ON")
  physicsOnColor: vec4 = new vec4(1.0, 0.85, 0.45, 1.0)

  @input
  @widget(new ColorWidget())
  @hint("Translucent panel backing colour (keep it light: dark renders transparent on Specs)")
  panelColor: vec4 = new vec4(0.62, 0.74, 0.88, 0.38)

  @input
  @hint("Label text size (font units, not cm)")
  labelTextSize: number = 22

  @input
  @hint("Icon size (cm)")
  iconSizeCm: number = 1.9

  private onModeSelectedEvent = new Event<ChiselMode>()
  public readonly onModeSelected: PublicApi<ChiselMode> = this.onModeSelectedEvent.publicApi()

  private onPhysicsToggledEvent = new Event<boolean>()
  public readonly onPhysicsToggled: PublicApi<boolean> = this.onPhysicsToggledEvent.publicApi()

  private onCheckEvent = new Event<void>()
  public readonly onCheck: PublicApi<void> = this.onCheckEvent.publicApi()

  private content: SceneObject | null = null
  private buttons: Partial<Record<ChiselToolbarButtonId, Button>> = {}
  private rings: Partial<Record<ChiselToolbarButtonId, RoundedRectangle>> = {}
  private mode: ChiselMode = "chisel"
  private physicsOn: boolean = false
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

  public setPhysics(on: boolean): void {
    this.physicsOn = on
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

  public setAnchor(blockCenterWorld: vec3, blockHalfExtentCm: number): void {
    const cam = getCameraWorldPos()
    const toward = towardCameraFlat(blockCenterWorld, cam)
    // Always in front of the block's front face (big blocks would otherwise hide the row).
    // With physics on the block may rest on furniture, so the row goes above it, never inside a table.
    const above = this.physicsOn
    const dy = above ? blockHalfExtentCm + this.followOffsetCm : -(blockHalfExtentCm + this.followOffsetCm)
    const pos = blockCenterWorld
      .add(new vec3(0, dy, 0))
      .add(toward.uniformScale(blockHalfExtentCm + 1))
    const t = this.getTransform()
    t.setWorldPosition(pos)
    // Keep the row's apparent size constant (as if it were 60 cm away) whatever the block size.
    const s = Math.max(0.5, Math.min(1.4, pos.distance(cam) / 60))
    t.setWorldScale(new vec3(s, s, s))
    t.setWorldRotation(yawTowardCamera(pos, cam))
  }

  public getButtonWorldPos(id: "chisel" | "mark" | "restore" | "move" | "physics" | "check"): vec3 {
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

  /** Current physics toggle state shown. */
  public getPhysics(): boolean {
    return this.physicsOn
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
    addRoundedRect(content, new vec2(panelW, panelH), 1.2, this.panelColor, 0)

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
        case "../Icons/vertical_align_bottom.png": return requireAsset("../Icons/vertical_align_bottom.png") as Texture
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
    if (id === "physics") {
      this.physicsOn = !this.physicsOn
      this.refreshHighlights()
      this.onPhysicsToggledEvent.invoke(this.physicsOn)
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
    const pr = this.rings.physics
    if (pr) {
      pr.borderColor = this.physicsOnColor
      pr.opacity = this.physicsOn ? 1 : 0
    }
    const cr = this.rings.check
    if (cr) {
      cr.opacity = 0
    }
  }
}
