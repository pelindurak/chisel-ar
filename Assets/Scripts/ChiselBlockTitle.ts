// ChiselBlockTitle.ts — a 3D block-letter title (the "Chisel" logo, the "Solved!" title).
// Owns: one RenderMeshVisual per letter (meshes from ChiselTitleMesh), the view tilt, the letter stagger
//   and the optional bounce: a wave of hops runs along the word and each letter wobbles as it jumps.
// Host: an authored SceneObject carrying this script. Hidden until show() is called (or startVisible).
// @inputs: material (ChiselAtlasUnlit), text, sizes, colour mode, tilt, bounce, faceCamera.
// Must NOT: decide when it shows (ChiselMain / ChiselStartHintUI do that).

import { buildGlowMesh, buildTitle, TitleColorMode } from "./ChiselTitleMesh";
import { chiselLog, DEG2RAD, WORLD_RENDER_ORDER } from "./ChiselSceneContracts";
import { createChild, getCameraWorldPos, yawTowardCamera } from "./UIKitHelpers";

@component
export class ChiselBlockTitle extends BaseScriptComponent {
  @input
  @hint("Unlit vertex-colour material (ChiselAtlasUnlit)")
  material: Material;

  @input text: string = "Chisel";

  @input
  @hint("Size of one cube of a letter (cm)")
  cellCm: number = 0.7;

  @input
  @hint("Extrusion depth, in cubes")
  depthCubes: number = 3;

  @input
  @widget(new ComboBoxWidget([new ComboBoxItem("Marble fronts, colour on the sides", "marble"), new ComboBoxItem("One colour", "single"), new ComboBoxItem("Rainbow", "rainbow")]))
  colorMode: string = "marble";

  @input
  @widget(new ColorWidget())
  color: vec4 = new vec4(1.0, 0.788, 0.235, 1.0); // sun #FFC93C

  @input
  @widget(new ColorWidget())
  inkColor: vec4 = new vec4(0.118, 0.125, 0.212, 1.0); // ink #1E2036

  @input
  @hint("Ink outlines on the cube faces (off for the logo: ink is see-through on Specs)")
  outline: boolean = true;

  @input
  @widget(new ComboBoxWidget([new ComboBoxItem("Ink", "ink"), new ComboBoxItem("Letter colour (shows on Specs)", "letter")]))
  @hint("Colour of the outline bands")
  edgeColor: string = "ink";

  @input
  @hint("Soft glow around each letter's front outline (on for the logo)")
  glow: boolean = false;

  @input
  @allowUndefined
  @hint("Additive unlit material for the glow (ChiselTitleGlow)")
  glowMaterial: Material;

  @input
  @hint("How far the glow reaches past the outline (cm)")
  glowCm: number = 0.4;

  @input
  @widget(new ColorWidget())
  glowColor: vec4 = new vec4(1.0, 0.957, 0.878, 1.0); // cream #FFF4E0

  @input
  @hint("Glow brightness at the outline (0-1; additive)")
  glowStrength: number = 0.5;

  @input
  @hint("Empty cubes between letters")
  kern: number = 0;

  @input
  @hint("Extra cubes on top of each l (0 = off)")
  tallL: number = 3;

  @input
  @hint("Every other letter sits this many cubes further back")
  stagger: number = 1;

  @input
  @hint("Turn of the letters, to show their left sides (degrees)")
  yawDeg: number = 18;

  @input
  @hint("Tip of the letters toward the viewer, to show their tops (degrees)")
  pitchDeg: number = 12;

  @input
  @hint("Letters hop in a wave along the word")
  bounce: boolean = false;

  @input
  @hint("Yaw toward the user every frame while visible (off when the parent already does)")
  faceCamera: boolean = false;

  @input startVisible: boolean = false;

  private content!: SceneObject;
  private letterTs: Transform[] = [];
  private rest: vec3[] = [];
  private widthCm = 0;
  private heightCm = 0;
  private time = 0;

  onAwake(): void {
    this.content = createChild("TitleContent", this.getSceneObject());
    this.content.getTransform().setLocalRotation(
      quat.fromEulerAngles(this.pitchDeg * DEG2RAD, this.yawDeg * DEG2RAD, 0)
    );
    const layout = buildTitle(this.text, {
      cellCm: this.cellCm,
      depthCubes: this.depthCubes,
      colorMode: this.colorMode as TitleColorMode,
      color: this.color,
      inkColor: this.inkColor,
      kern: this.kern,
      tallL: this.tallL,
      outline: this.outline,
      edgeColor: this.edgeColor === "letter" ? "letter" : "ink",
    });
    this.widthCm = layout.widthCm;
    this.heightCm = layout.heightCm;
    for (const L of layout.letters) {
      const obj = createChild("Letter_" + L.index, this.content);
      const t = obj.getTransform();
      const pos = new vec3(L.centre.x, L.centre.y, -(L.index % 2) * this.stagger * this.cellCm);
      t.setLocalPosition(pos);
      const vis = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      vis.setRenderOrder(WORLD_RENDER_ORDER);
      if (L.mesh) vis.mesh = L.mesh;
      if (this.material) vis.mainMaterial = this.material;
      if (this.glow && this.glowMaterial) {
        const k = this.glowStrength;
        const gc = new vec4(this.glowColor.x * k, this.glowColor.y * k, this.glowColor.z * k, 1);
        const glowMesh = buildGlowMesh(L.rows, this.cellCm, this.depthCubes, this.glowCm, gc);
        if (glowMesh) {
          const gv = createChild("Glow", obj).createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
          gv.mesh = glowMesh;
          gv.mainMaterial = this.glowMaterial;
          gv.setRenderOrder(WORLD_RENDER_ORDER); // same order as the letters; as their child it draws after them, so their depth hides the glow behind them
        }
      }
      this.letterTs.push(t);
      this.rest.push(pos);
    }
    this.content.enabled = this.startVisible;
    chiselLog("title_built", { text: this.text, letters: layout.letters.length, widthCm: this.widthCm, heightCm: this.heightCm });
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  // ---------------------------------------------------------------- public API

  public show(): void {
    this.time = 0;
    this.content.enabled = true;
    this.onUpdate();
  }

  public hide(): void {
    this.content.enabled = false;
  }

  public isShowing(): boolean {
    return this.content ? this.content.enabled : false;
  }

  public getText(): string {
    return this.text;
  }

  /** Size of the laid-out title before the tilt (cm). */
  public getSizeCm(): vec2 {
    return new vec2(this.widthCm, this.heightCm);
  }

  // ---------------------------------------------------------------- animation

  private onUpdate(): void {
    if (!this.content.enabled) return;
    if (this.faceCamera) {
      const t = this.getTransform();
      t.setWorldRotation(yawTowardCamera(t.getWorldPosition(), getCameraWorldPos()));
    }
    if (!this.bounce) return;
    this.time += getDeltaTime();
    for (let i = 0; i < this.letterTs.length; i++) {
      // As the canvas: wave = sin(5.2 t - 0.7 i); hop up to 1.4 cubes, wobble +-4 degrees (~1.2 s cycle).
      const wave = Math.sin(this.time * 5.2 - i * 0.7);
      const hop = Math.max(0, wave) * 1.4 * this.cellCm;
      const r = this.rest[i];
      this.letterTs[i].setLocalPosition(new vec3(r.x, r.y + hop, r.z));
      this.letterTs[i].setLocalRotation(quat.angleAxis(-wave * 4 * DEG2RAD, vec3.forward()));
    }
  }
}
