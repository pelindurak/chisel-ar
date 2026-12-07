// ChiselCubeFx.ts — cube effects on the puzzle block (v2 Motion board).
// Owns: the C7 pop (a stand-in cube flashes sun, squashes to 85%, then breaks into 5 marble chips
//   that fly, fall and fade by 600 ms). A small pool of pop objects at the scene root, each with
//   its own clone of the atlas material whose tint is animated (darkening = fading on the
//   additive Specs display). Also the M6 bursts: the sparkle at the colour peak and the landing puff.
// Must NOT: be a @component, touch puzzle state, or move anything but its own pool objects.

import { buildSingleCubeMesh } from "./ChiselBlockMesh";
import { WORLD_RENDER_ORDER } from "./ChiselSceneContracts";

const POOL = 4;
const CHIPS = 5;

// Timeline (seconds), from the Motion board M3.
const FLASH_PEAK = 0.06;
const SQUASH_END = 0.15;
const FADE_START = 0.35;
const END = 0.6;

const SQUASH = 0.85; // height at the end of the squash
const GRAVITY_CM = 160; // chips fall (cm/s²)
const SUN_TINT = new vec4(1, 0.86, 0.36, 1); // tint that turns marble into sun #FFC93C
const WHITE = new vec4(1, 1, 1, 1);

interface Chip {
  obj: SceneObject;
  visual: RenderMeshVisual;
  vel: vec3;
  axis: vec3;
  spin: number; // rad/s
}

interface Pop {
  root: SceneObject;
  cube: SceneObject;
  cubeVisual: RenderMeshVisual;
  material: Material;
  chips: Chip[];
  t: number;
  active: boolean;
  scale: number;
}

// Bursts (M6): the sparkle when the colour reaches the top, and the dust puff on landing.
const BURSTS = 2;
const BURST_N = 18;
const SPARKLE_COLORS = [new vec4(1, 0.788, 0.235, 1), new vec4(1, 0.827, 0.42, 1), new vec4(1, 0.98, 0.94, 1)]; // sun, gold, cream
const PUFF_COLOR = new vec4(1, 0.95, 0.86, 1);

interface BurstPart {
  obj: SceneObject;
  visual: RenderMeshVisual;
  vel: vec3;
  axis: vec3;
  spin: number;
}

interface Burst {
  root: SceneObject;
  material: Material;
  parts: BurstPart[];
  t: number;
  life: number;
  grow: number; // scale change per second (dust grows, sparkles shrink)
  drag: number;
  active: boolean;
}

export class ChiselCubeFx {
  private pops: Pop[] = [];
  private next = 0;
  private meshKey = "";
  private chipMeshKey = "";
  private bursts: Burst[] = [];
  private nextBurst = 0;
  private sparkleMeshes: (RenderMesh | null)[] = [];
  private puffMesh: RenderMesh | null = null;

  constructor(private material: Material) {
    for (let i = 0; i < POOL; i++) {
      this.pops.push(this.makePop(i));
    }
    for (let i = 0; i < BURSTS; i++) {
      this.bursts.push(this.makeBurst(i));
    }
  }

  // ------------------------------------------------------------ bursts (sparkle, puff)
  private makeBurst(i: number): Burst {
    const root = global.scene.createSceneObject("ChiselBurst_" + i);
    const mat = this.material.clone();
    const parts: BurstPart[] = [];
    for (let k = 0; k < BURST_N; k++) {
      const o = global.scene.createSceneObject("Bit");
      o.setParent(root);
      const v = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      v.setRenderOrder(WORLD_RENDER_ORDER);
      v.mainMaterial = mat;
      parts.push({ obj: o, visual: v, vel: vec3.zero(), axis: vec3.up(), spin: 0 });
    }
    root.enabled = false;
    return { root: root, material: mat, parts: parts, t: 0, life: 1, grow: 0, drag: 0, active: false };
  }

  private takeBurst(): Burst {
    const b = this.bursts[this.nextBurst];
    this.nextBurst = (this.nextBurst + 1) % this.bursts.length;
    b.t = 0;
    b.active = true;
    b.material.mainPass.tint = new vec4(1, 1, 1, 1);
    b.root.getTransform().setWorldPosition(vec3.zero());
    b.root.getTransform().setWorldRotation(quat.quatIdentity());
    b.root.getTransform().setWorldScale(vec3.one());
    b.root.enabled = true;
    return b;
  }

  /** Sparkle: gold, sun and cream bits fly out from the surface of a block of half-size `half`. */
  sparkle(center: vec3, half: number): void {
    if (this.sparkleMeshes.length === 0) {
      for (let c = 0; c < SPARKLE_COLORS.length; c++) {
        this.sparkleMeshes.push(buildSingleCubeMesh(0.7, SPARKLE_COLORS[c], WHITE, WHITE, false));
      }
    }
    const b = this.takeBurst();
    b.life = 0.5;
    b.grow = -1.4;
    b.drag = 2.5;
    for (let k = 0; k < b.parts.length; k++) {
      const p = b.parts[k];
      const dir = new vec3(Math.random() - 0.5, Math.random() * 0.9 - 0.2, Math.random() - 0.5).normalize();
      p.visual.mesh = this.sparkleMeshes[k % this.sparkleMeshes.length];
      const tr = p.obj.getTransform();
      tr.setLocalPosition(center.add(dir.uniformScale(half * 0.9)));
      tr.setLocalRotation(quat.quatIdentity());
      tr.setLocalScale(vec3.one());
      p.vel = dir.uniformScale(40 + Math.random() * 25);
      p.axis = new vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      p.spin = 6 + Math.random() * 6;
    }
  }

  /** Landing puff: a ring of dust spreading out from a statue's base, radius `r`. */
  puff(base: vec3, r: number): void {
    if (!this.puffMesh) this.puffMesh = buildSingleCubeMesh(0.5, PUFF_COLOR, WHITE, WHITE, false);
    const b = this.takeBurst();
    b.life = 0.4;
    b.grow = 2.5;
    b.drag = 4;
    for (let k = 0; k < b.parts.length; k++) {
      const p = b.parts[k];
      const a = (k / b.parts.length) * Math.PI * 2 + Math.random() * 0.3;
      const dir = new vec3(Math.cos(a), 0, Math.sin(a));
      p.visual.mesh = this.puffMesh;
      const tr = p.obj.getTransform();
      tr.setLocalPosition(base.add(dir.uniformScale(r)).add(new vec3(0, 0.3, 0)));
      tr.setLocalRotation(quat.quatIdentity());
      tr.setLocalScale(vec3.one());
      p.vel = dir.uniformScale(14 + Math.random() * 8).add(new vec3(0, 3 + Math.random() * 4, 0));
      p.axis = vec3.up();
      p.spin = 0;
    }
  }

  private stepBurst(b: Burst, dt: number): void {
    b.t += dt;
    if (b.t >= b.life) {
      b.active = false;
      b.root.enabled = false;
      return;
    }
    const u = b.t / b.life;
    const fade = u < 0.5 ? 1 : Math.max(0, 1 - (u - 0.5) / 0.5);
    b.material.mainPass.tint = new vec4(fade, fade, fade, 1);
    const keep = Math.max(0, 1 - b.drag * dt);
    const g = Math.max(0.05, 1 + b.grow * dt);
    for (let k = 0; k < b.parts.length; k++) {
      const p = b.parts[k];
      p.vel = p.vel.uniformScale(keep);
      const tr = p.obj.getTransform();
      tr.setLocalPosition(tr.getLocalPosition().add(p.vel.uniformScale(dt)));
      if (p.spin > 0) tr.setLocalRotation(quat.angleAxis(p.spin * dt, p.axis).multiply(tr.getLocalRotation()));
      tr.setLocalScale(tr.getLocalScale().uniformScale(g));
    }
  }

  // ------------------------------------------------------------ C7 pop
  private makePop(i: number): Pop {
    const root = global.scene.createSceneObject("ChiselPop_" + i);
    const mat = this.material.clone();
    const cube = global.scene.createSceneObject("Cube");
    cube.setParent(root);
    const cubeVisual = cube.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    cubeVisual.setRenderOrder(WORLD_RENDER_ORDER);
    cubeVisual.mainMaterial = mat;
    const chips: Chip[] = [];
    for (let k = 0; k < CHIPS; k++) {
      const o = global.scene.createSceneObject("Chip");
      o.setParent(root);
      const v = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      v.setRenderOrder(WORLD_RENDER_ORDER);
      v.mainMaterial = mat;
      chips.push({ obj: o, visual: v, vel: vec3.zero(), axis: vec3.up(), spin: 0 });
    }
    root.enabled = false;
    return { root: root, cube: cube, cubeVisual: cubeVisual, material: mat, chips: chips, t: 0, active: false, scale: 1 };
  }

  /** Meshes depend on the cube size and colour; rebuild them only when those change. */
  private ensureMeshes(cubeCm: number, face: vec4, ring: vec4): void {
    const key = cubeCm.toFixed(3) + "|" + face.toString() + "|" + ring.toString();
    if (key !== this.meshKey) {
      this.meshKey = key;
      const mesh = buildSingleCubeMesh(cubeCm, face, ring, ring, true);
      for (let i = 0; i < this.pops.length; i++) this.pops[i].cubeVisual.mesh = mesh;
    }
    const chipKey = cubeCm.toFixed(3) + "|" + face.toString();
    if (chipKey !== this.chipMeshKey) {
      this.chipMeshKey = chipKey;
      const chip = buildSingleCubeMesh(cubeCm * 0.3, face, face, face, false);
      for (let i = 0; i < this.pops.length; i++) {
        const chips = this.pops[i].chips;
        for (let k = 0; k < chips.length; k++) chips[k].visual.mesh = chip;
      }
    }
  }

  /**
   * Pop one cube: worldPos/rot/scale are the cube's world pose (block rotation and scale),
   * cubeCm the grid pitch, face/ring the cube's colours when it was chiselled.
   */
  pop(worldPos: vec3, rot: quat, scale: number, cubeCm: number, face: vec4, ring: vec4): void {
    this.ensureMeshes(cubeCm, face, ring);
    const p = this.pops[this.next];
    this.next = (this.next + 1) % this.pops.length;
    p.t = 0;
    p.active = true;
    p.scale = scale;
    const tr = p.root.getTransform();
    tr.setWorldPosition(worldPos);
    tr.setWorldRotation(rot);
    tr.setWorldScale(new vec3(scale, scale, scale));
    p.cube.enabled = true;
    p.cube.getTransform().setLocalPosition(vec3.zero());
    p.cube.getTransform().setLocalScale(vec3.one());
    // Velocities in world cm/s, turned into the root's local frame when applied.
    for (let k = 0; k < p.chips.length; k++) {
      const c = p.chips[k];
      const a = Math.random() * Math.PI * 2;
      const dir = new vec3(Math.cos(a), 0.5 + Math.random() * 0.6, Math.sin(a)).normalize();
      c.vel = dir.uniformScale(22 + Math.random() * 18);
      c.axis = new vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      c.spin = 6 + Math.random() * 8;
      c.obj.enabled = false;
      const ctr = c.obj.getTransform();
      ctr.setLocalPosition(new vec3((Math.random() - 0.5) * cubeCm * 0.5, (Math.random() - 0.5) * cubeCm * 0.5, (Math.random() - 0.5) * cubeCm * 0.5));
      ctr.setLocalRotation(quat.quatIdentity());
      ctr.setLocalScale(vec3.one());
    }
    p.material.mainPass.tint = new vec4(1, 1, 1, 1);
    p.root.enabled = true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      if (p.active) this.step(p, dt);
    }
    for (let i = 0; i < this.bursts.length; i++) {
      if (this.bursts[i].active) this.stepBurst(this.bursts[i], dt);
    }
  }

  isPlaying(): boolean {
    for (let i = 0; i < this.pops.length; i++) if (this.pops[i].active) return true;
    return false;
  }

  /** Stop every pop at once (block hidden, puzzle switched). */
  clear(): void {
    for (let i = 0; i < this.pops.length; i++) {
      this.pops[i].active = false;
      this.pops[i].root.enabled = false;
    }
  }

  private step(p: Pop, dt: number): void {
    const t0 = p.t;
    p.t += dt;
    const t = p.t;
    if (t >= END) {
      p.active = false;
      p.root.enabled = false;
      return;
    }

    // Tint: sun flash up to FLASH_PEAK and back by SQUASH_END; fade to black from FADE_START.
    let tint = new vec4(1, 1, 1, 1);
    if (t < SQUASH_END) {
      const k = t < FLASH_PEAK ? t / FLASH_PEAK : 1 - (t - FLASH_PEAK) / (SQUASH_END - FLASH_PEAK);
      tint = new vec4(1 + (SUN_TINT.x - 1) * k, 1 + (SUN_TINT.y - 1) * k, 1 + (SUN_TINT.z - 1) * k, 1);
    } else if (t > FADE_START) {
      const f = 1 - (t - FADE_START) / (END - FADE_START);
      const v = Math.max(0, f * f);
      tint = new vec4(v, v, v, 1);
    }
    p.material.mainPass.tint = tint;

    // Cube: squash from FLASH_PEAK to SQUASH_END, then breaks into the chips.
    if (t < SQUASH_END) {
      const k = t <= FLASH_PEAK ? 0 : (t - FLASH_PEAK) / (SQUASH_END - FLASH_PEAK);
      const e = 1 - (1 - k) * (1 - k);
      const sy = 1 + (SQUASH - 1) * e;
      const sxz = 1 + (1 / Math.sqrt(SQUASH) - 1) * e;
      p.cube.getTransform().setLocalScale(new vec3(sxz, sy, sxz));
      return;
    }
    if (t0 < SQUASH_END) {
      p.cube.enabled = false;
      for (let k = 0; k < p.chips.length; k++) p.chips[k].obj.enabled = true;
    }

    // Chips: velocities and gravity are in world space; the root may be rotated and scaled.
    const inv = p.root.getTransform().getWorldRotation().invert();
    const s = p.scale > 0 ? p.scale : 1;
    for (let k = 0; k < p.chips.length; k++) {
      const c = p.chips[k];
      c.vel = c.vel.add(new vec3(0, -GRAVITY_CM * dt, 0));
      const ctr = c.obj.getTransform();
      ctr.setLocalPosition(ctr.getLocalPosition().add(inv.multiplyVec3(c.vel).uniformScale(dt / s)));
      ctr.setLocalRotation(quat.angleAxis(c.spin * dt, c.axis).multiply(ctr.getLocalRotation()));
    }
  }
}
