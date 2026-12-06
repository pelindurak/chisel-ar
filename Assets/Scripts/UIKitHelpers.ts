// UIKitHelpers.ts — project-local composition helpers for the Chisel UI modules.
// Written against UIKit 4.0.1 + InteractionKit 4.0 (migrated from the legacy 2.0 line)
// (Lens Studio 5.25.1). The checked-in 4.0 helper snapshot was NOT copied (version gate mismatch).
// Non-component module: no @component here.

import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {setTextRect} from "UIKit.lspkg/Scripts/Utility/UIKitUtilities"
import {ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"

/** UIKit 4.0 theme name (System 3.0). */
export const UI_THEME = "System3"

/** Small absolute +Z lift that starts each stacked coplanar layer (cm). */
export const Z_LIFT = 0.1

/** Light, additive-friendly palette (no dark tones: black renders transparent on Specs). */
export const UIColors = {
  text: new vec4(1.0, 0.99, 0.95, 1.0),
  panel: new vec4(0.62, 0.74, 0.88, 0.38), // soft sky blue, translucent
  active: new vec4(0.45, 1.0, 0.78, 1.0), // vibrant mint selection ring
  ok: new vec4(0.55, 0.95, 0.78, 0.55), // mint toast
  wrong: new vec4(1.0, 0.62, 0.55, 0.5), // warm coral toast
  hint: new vec4(0.98, 0.93, 0.82, 0.4) // warm cream hint
}

/** v2 panel tints ("light on glass"): faint tinted fill, bright rim, faint outer glow in the rim colour. */
export type PanelTint = {fill: vec4; rim: vec4}

export function hex(h: string, a: number): vec4 {
  const n = parseInt(h.replace("#", ""), 16)
  return new vec4(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a)
}

export const PanelTints: Record<"info" | "wrong" | "success" | "tutorial" | "toolbar" | "gold", PanelTint> = {
  info: {fill: hex("#8E9CF5", 0.32), rim: hex("#FFF4E0", 0.9)},
  wrong: {fill: hex("#FF7A63", 0.38), rim: hex("#FFD0C6", 0.9)},
  success: {fill: hex("#5EE0A0", 0.36), rim: hex("#C8FFE4", 0.9)},
  tutorial: {fill: hex("#8E9CF5", 0.32), rim: hex("#FFD36B", 0.9)},
  toolbar: {fill: hex("#8E9CF5", 0.24), rim: hex("#FFF4E0", 0.75)},
  gold: {fill: hex("#FFD36B", 0.32), rim: hex("#FFD36B", 0.9)}
}

/** v2 text colours. */
export const TextColors = {
  primary: hex("#FFFAF0", 1),
  secondary: hex("#D9E0FF", 1),
  gold: hex("#FFD36B", 1),
  ink: hex("#2E2550", 1)
}

/** v2 fonts: Mogra (one weight) for titles and button labels, Rubik (variable) for everything else. */
export const Fonts = {
  mogra: requireAsset("../Fonts/Mogra.ttf") as Font,
  rubik: requireAsset("../Fonts/Rubik.ttf") as Font
}

/** title / button: Mogra 400. body: Rubik 500. secondary: Rubik 400. strong (toast, badges): Rubik 700. */
export type FontRole = "title" | "button" | "body" | "secondary" | "strong"

const FONT_ROLES: Record<FontRole, {font: Font; weight: number}> = {
  title: {font: Fonts.mogra, weight: 400},
  button: {font: Fonts.mogra, weight: 400},
  body: {font: Fonts.rubik, weight: 500},
  secondary: {font: Fonts.rubik, weight: 400},
  strong: {font: Fonts.rubik, weight: 700}
}

/** Set a Text's font and weight for its role (weight is not in the typings; UIKit sets it the same way). */
export function applyFont(t: Text, role: FontRole): void {
  const r = FONT_ROLES[role]
  t.font = r.font
  ;(t as any).weight = r.weight
}

/** Font for a UIKit ElementContent label (it has no public font setter): set on its Text once built. */
export function applyContentFont(content: ElementContent, role: FontRole): void {
  content.onInitialized.add(() => {
    const t = content.textComponent
    if (t) applyFont(t, role)
  })
}

/**
 * Fixed text colour and icon tint for a UIKit ElementContent, whatever the host button's state.
 * The per-state colour slots are private in UIKit 4.0.1, so they are set through `any`; all four
 * states get the same colour so UIKit's own state changes don't repaint it.
 */
export function setContentColors(content: ElementContent, text: vec4, icon: vec4): void {
  const c = content as any
  c._useThemeColors = false
  c._defaultTextColor = text
  c._hoveredTextColor = text
  c._triggeredTextColor = text
  c._inactiveTextColor = text
  c._defaultIconTint = icon
  c._hoveredIconTint = icon
  c._triggeredIconTint = icon
  c._inactiveIconTint = icon
  content.markColorsDirty()
}

export const PANEL_RIM_CM = 0.35
export const PANEL_GLOW_CM = 0.8
export const PANEL_GLOW_ALPHA = 0.22
export const PANEL_RADIUS_CM = 2.2

/** One v2 glass panel: glow band (outside), fill + rim. Tint and opacity can change later. */
export class GlassPanel {
  constructor(
    public readonly body: RoundedRectangle,
    public readonly glow: RoundedRectangle
  ) {}

  setTint(t: PanelTint): void {
    this.body.backgroundColor = t.fill
    this.body.borderColor = t.rim
    this.glow.borderColor = new vec4(t.rim.x, t.rim.y, t.rim.z, PANEL_GLOW_ALPHA)
  }

  setOpacity(a: number): void {
    this.body.opacity = a
    this.glow.opacity = a
  }

  /** Resize (pill when radius < 0). */
  setSize(size: vec2, radius: number = PANEL_RADIUS_CM): void {
    const r = radius < 0 ? size.y / 2 : Math.min(radius, size.y / 2)
    this.body.size = size
    this.body.cornerRadius = r
    this.glow.size = new vec2(size.x + 2 * PANEL_GLOW_CM, size.y + 2 * PANEL_GLOW_CM)
    this.glow.cornerRadius = r + PANEL_GLOW_CM
  }
}

/**
 * Add a v2 glass panel on `obj` (centred, facing +Z). The glow is a border-only rounded rect 2 × glow larger,
 * so its band sits just outside the rim. radius < 0 = pill (half the height).
 */
export function addGlassPanel(obj: SceneObject, size: vec2, tint: PanelTint, renderOrder: number, radius: number = PANEL_RADIUS_CM): GlassPanel {
  const r = radius < 0 ? size.y / 2 : Math.min(radius, size.y / 2)
  const glowObj = createChild(obj.name + "_Glow", obj, -Z_LIFT / 2)
  const glow = addRoundedRect(
    glowObj,
    new vec2(size.x + 2 * PANEL_GLOW_CM, size.y + 2 * PANEL_GLOW_CM),
    r + PANEL_GLOW_CM,
    new vec4(0, 0, 0, 0),
    renderOrder,
    {size: PANEL_GLOW_CM, color: new vec4(tint.rim.x, tint.rim.y, tint.rim.z, PANEL_GLOW_ALPHA)}
  )
  const body = addRoundedRect(obj, size, r, tint.fill, renderOrder, {size: PANEL_RIM_CM, color: tint.rim})
  return new GlassPanel(body, glow)
}

/** Create a child SceneObject that inherits the parent's render layer (no SceneUtilities helper in UIKit 2.0). */
export function createChild(name: string, parent: SceneObject, zLift: number = 0): SceneObject {
  const obj = global.scene.createSceneObject(name)
  obj.setParent(parent)
  obj.layer = parent.layer
  const t = obj.getTransform()
  t.setLocalPosition(new vec3(0, 0, zLift))
  t.setLocalRotation(quat.quatIdentity())
  t.setLocalScale(vec3.one())
  return obj
}

/** Add + initialize a UIKit RoundedRectangle surface on `obj`. Configure-before-initialize. */
export function addRoundedRect(
  obj: SceneObject,
  size: vec2,
  cornerRadius: number,
  fill: vec4,
  renderOrder: number,
  border?: {size: number; color: vec4}
): RoundedRectangle {
  const rr = obj.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
  rr.size = size
  rr.cornerRadius = cornerRadius
  rr.backgroundColor = fill
  rr.blendMode = 1 // Normal (alpha blended) so translucency and fades work
  rr.renderOrder = renderOrder
  if (border) {
    rr.border = true
    rr.borderSize = border.size
    rr.borderColor = border.color
  }
  rr.initialize()
  return rr
}

/** Raw Text for live / coloured / fading text (ElementContent has no colour setter). */
export function addText(
  obj: SceneObject,
  text: string,
  size: number,
  rectW: number,
  rectH: number,
  color: vec4,
  renderOrder: number,
  role: FontRole = "body"
): Text {
  const t = obj.createComponent("Component.Text") as Text
  applyFont(t, role)
  t.text = text
  t.size = size
  t.horizontalAlignment = HorizontalAlignment.Center
  t.verticalAlignment = VerticalAlignment.Center
  t.horizontalOverflow = HorizontalOverflow.Wrap
  t.verticalOverflow = VerticalOverflow.Shrink
  t.textFill.color = color
  t.renderOrder = renderOrder
  setTextRect(t, obj, rectW, rectH)
  return t
}

/** World position of the active world camera, or null if none is found yet. */
export function getCameraWorldPos(): vec3 | null {
  try {
    const cam = WorldCameraFinderProvider.getInstance()
    return cam ? cam.getWorldPosition() : null
  } catch (e) {
    return null
  }
}

/** Yaw-only, world-up rotation that makes local +Z (the UI's readable face) point at the camera. */
export function yawTowardCamera(fromWorld: vec3, camWorld: vec3 | null): quat {
  if (!camWorld) {
    return quat.quatIdentity()
  }
  const d = camWorld.sub(fromWorld)
  const flat = new vec3(d.x, 0, d.z)
  if (flat.length < 1e-4) {
    return quat.quatIdentity()
  }
  return quat.lookAt(flat.normalize(), vec3.up())
}

/** Horizontal unit vector from `fromWorld` toward the camera (zero if unknown). */
export function towardCameraFlat(fromWorld: vec3, camWorld: vec3 | null): vec3 {
  if (!camWorld) {
    return new vec3(0, 0, 1)
  }
  const d = camWorld.sub(fromWorld)
  const flat = new vec3(d.x, 0, d.z)
  return flat.length < 1e-4 ? new vec3(0, 0, 1) : flat.normalize()
}
