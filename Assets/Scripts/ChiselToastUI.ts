// ChiselToastUI.ts — passive check-result message shown in front of the upper half of the puzzle block.
// v2 U3: a glass pill (coral wrong / mint right) whose width follows the text, with a light round badge
// holding the wrong-cube count or a tick. Shows for displaySeconds, then fades out over fadeSeconds. Starts hidden.
// Installed line: UIKit 4.0.1 (RoundedRectangle backing) + raw Text for live coloured text.
// Host: scene-root authored SceneObject 'ChiselToast' carrying this script.

import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {setTextRect} from "UIKit.lspkg/Scripts/Utility/UIKitUtilities"
import {
  addGlassPanel,
  addRoundedRect,
  addText,
  createChild,
  getCameraWorldPos,
  GlassPanel,
  hex,
  PanelTint,
  PanelTints,
  TextColors,
  towardCameraFlat,
  yawTowardCamera,
  Z_LIFT
} from "./UIKitHelpers"

const BADGE_CM = 3.1 // round badge diameter
const PAD_L = 1.3 // pill padding left of the badge
const GAP = 1.0 // badge to text
const PAD_R = 2.1 // pill padding right of the text

/**
 * The toast sits in front of the light cubes, so it gets deeper, nearly opaque fills (same hues, same bright rims)
 * instead of the faint shared glass: the cubes behind are covered and the cream text stands out.
 */
const TOAST_TINTS: Record<"info" | "wrong" | "success", PanelTint> = {
  info: {fill: hex("#36408F", 0.88), rim: PanelTints.info.rim},
  wrong: {fill: hex("#8A3020", 0.88), rim: PanelTints.wrong.rim},
  success: {fill: hex("#1A6646", 0.88), rim: PanelTints.success.rim}
}

/** Badge fill = the tint's rim colour; ink is dark so the number reads as carved on the glasses. */
const BADGE = {
  wrongFill: new vec4(1.0, 0.816, 0.776, 1), // #FFD0C6
  wrongInk: new vec4(0.416, 0.118, 0.071, 1), // #6A1E12
  okFill: new vec4(0.784, 1.0, 0.894, 1), // #C8FFE4
  okInk: new vec4(0.086, 0.322, 0.227, 1) // #16523A
}

@component
export class ChiselToastUI extends BaseScriptComponent {
  @input
  @hint("Seconds the message stays fully visible")
  displaySeconds: number = 2.4

  @input
  @hint("Fade-out duration (s)")
  fadeSeconds: number = 0.3

  @input
  @hint("Average width of one character at textSize (cm): the pill's width follows the text")
  charWidthCm: number = 0.85

  @input
  @hint("Pill height (cm)")
  heightCm: number = 5.4

  @input
  @hint("Gap above the block top, added to the block half extent (cm)")
  followOffsetCm: number = 5

  @input
  @hint("Horizontal offset toward the camera from the block centre (cm)")
  towardCameraCm: number = 2

  @input
  @hint("Message text size (font units, not cm)")
  textSize: number = 80

  @input
  @hint("Extra pill height for each line after the first (a tip with a line break) (cm)")
  lineHeightCm: number = 2.0

  private curHeightCm: number = 5.4
  private content: SceneObject | null = null
  private backing: GlassPanel | null = null
  private label: Text | null = null
  private labelObj: SceneObject | null = null
  private badge: RoundedRectangle | null = null
  private badgeObj: SceneObject | null = null
  private badgeText: Text | null = null
  private textColor: vec4 = TextColors.primary
  private currentText: string = ""
  private showing: boolean = false
  private elapsed: number = 0
  private baseAlpha: number = 1
  private persist: boolean = false // a tip: no timed fade-out

  onAwake(): void {
    this.build()
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---------------------------------------------------------------- public API (ui_api contract)

  /**
   * A tip in the info (periwinkle) pill, no badge, that stays until hideCheckResult() or the next message.
   * "\n" in the text starts a new line: the pill grows taller and the lines are centred.
   */
  public showTip(text: string): void {
    if (!this.content || !this.backing || !this.label) {
      return
    }
    this.currentText = text
    this.label.text = text
    this.label.horizontalAlignment = HorizontalAlignment.Center
    this.backing.setTint(TOAST_TINTS.info)
    this.persist = true
    if (this.badgeObj) this.badgeObj.enabled = false
    const lines = text.split("\n")
    this.layout(Math.max(...lines.map((l) => l.length)), false, lines.length)
    this.baseAlpha = 1
    this.applyAlpha(1)
    this.elapsed = 0
    this.showing = true
    this.content.enabled = true
  }

  public showCheckResult(text: string, ok: boolean): void {
    if (!this.content || !this.backing || !this.label) {
      return
    }
    this.persist = false
    if (this.badgeObj) this.badgeObj.enabled = true
    this.currentText = text
    this.label.text = text
    this.label.horizontalAlignment = HorizontalAlignment.Left
    this.backing.setTint(ok ? TOAST_TINTS.success : TOAST_TINTS.wrong)
    // Badge: the wrong-cube count ("2 cubes are wrong" -> 2), or a tick for a right result.
    const m = /^(\d+)\s/.exec(text)
    if (this.badge && this.badgeText) {
      this.badge.backgroundColor = ok ? BADGE.okFill : BADGE.wrongFill
      this.badgeText.text = ok ? "✓" : m ? m[1] : "!"
      this.badgeText.textFill.color = ok ? BADGE.okInk : BADGE.wrongInk
    }
    this.layout(text.length)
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

  /** Centre the pill at a world point, facing the user (e.g. the flick tip under the "Solved!" title). */
  public placeAt(pos: vec3): void {
    const t = this.getTransform()
    t.setWorldPosition(pos)
    t.setWorldRotation(yawTowardCamera(pos, getCameraWorldPos()))
  }

  /** Height (cm) of the pill as last shown (taller for a two-line tip), for placing it against other things. */
  public getHeightCm(): number {
    return this.curHeightCm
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
    this.backing = addGlassPanel(content, new vec2(20, this.heightCm), TOAST_TINTS.success, 0, -1)
    this.badgeObj = createChild("ToastBadge", content, Z_LIFT)
    this.badge = addRoundedRect(this.badgeObj, new vec2(BADGE_CM, BADGE_CM), BADGE_CM / 2, BADGE.okFill, 1)
    const badgeTextObj = createChild("ToastBadgeText", this.badgeObj, Z_LIFT)
    this.badgeText = addText(badgeTextObj, "", this.textSize, BADGE_CM, BADGE_CM, BADGE.okInk, 2, "strong")
    this.labelObj = createChild("ToastText", content, Z_LIFT)
    this.label = addText(this.labelObj, "", this.textSize, 12, this.heightCm - 1.0, this.textColor, 1, "strong")
    this.label.horizontalAlignment = HorizontalAlignment.Left
    this.label.horizontalOverflow = HorizontalOverflow.Overflow // one line; the pill grows instead
    content.enabled = false
  }

  /**
   * Pill width follows the longest line: [pad | badge | gap | text | pad] (or [pad | text | pad] without the badge), centred.
   * Each line after the first adds lineHeightCm to the height.
   */
  private layout(chars: number, withBadge: boolean = true, lines: number = 1): void {
    if (!this.backing || !this.badgeObj || !this.labelObj || !this.label) return
    const textW = Math.max(4, chars * this.charWidthCm)
    const lead = withBadge ? PAD_L + BADGE_CM + GAP : PAD_R
    const w = lead + textW + PAD_R
    const h = this.heightCm + Math.max(0, lines - 1) * this.lineHeightCm
    this.curHeightCm = h
    this.backing.setSize(new vec2(w, h), -1)
    const left = -w / 2
    this.badgeObj.getTransform().setLocalPosition(new vec3(left + PAD_L + BADGE_CM / 2, 0, Z_LIFT))
    this.labelObj.getTransform().setLocalPosition(new vec3(left + lead + textW / 2, 0, Z_LIFT))
    setTextRect(this.label, this.labelObj, textW, h - 1.0)
  }

  private onUpdate(): void {
    if (!this.showing || this.persist) {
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
      this.backing.setOpacity(a * this.baseAlpha)
    }
    if (this.label) {
      const c = this.textColor
      this.label.textFill.color = new vec4(c.x, c.y, c.z, c.w * a)
    }
    if (this.badge) {
      this.badge.opacity = a * this.baseAlpha
    }
    if (this.badgeText) {
      const c = this.badgeText.textFill.color
      this.badgeText.textFill.color = new vec4(c.x, c.y, c.z, a)
    }
  }
}
