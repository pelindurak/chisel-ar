// ChiselSurfaceFinder.ts — finds free spots on the room's real, level surfaces (Chisel).
// Plain helper class (not a component), owned by ChiselSilhouettes.
// Each update it casts a few rays across the camera's view with the World Query hit test, keeps
// level hits (normal pointing up), and accepts a spot when:
//   - it is a raised surface (table, shelf, sideboard): above the lowest level surface seen (the floor)
//     by minAboveFloorCm (floor = lowest level surface 150+ cm below the eyes; until seen, 170 cm below) and below eye height, or — after relaxAfterSec — any level surface incl. the floor;
//   - a footprint-sized patch around it is flat (vertical rays at the spot and 4 around it land within flatTolCm);
//   - it is at least minSpacingCm (relaxed: relaxedSpacingCm) from every spot already accepted.
// Works the same in the Lens Studio preview (simulated room) and on Specs (real depth).

export interface SurfaceFinderOptions {
  footprintCm: number;
  minSpacingCm: number;
  relaxedSpacingCm: number;
  minAboveFloorCm: number;
  relaxAfterSec: number;
  raysPerUpdate: number;
  halfFovDeg: number;
  maxRangeCm: number;
}

const UP_NORMAL_MIN = 0.92;
const FLAT_TOL_CM = 2.5;
const FLOOR_MIN_BELOW_EYE_CM = 150;
const ASSUMED_FLOOR_BELOW_EYE_CM = 170;

export class ChiselSurfaceFinder {
  private session: HitTestSession;
  private spots: vec3[] = [];
  private wanted = 0;
  private floorY = Number.POSITIVE_INFINITY;
  private elapsed = 0;
  private checking = 0;

  constructor(private opts: SurfaceFinderOptions, private onSpot: (pos: vec3) => void) {
    const wq = require("LensStudio:WorldQueryModule") as WorldQueryModule;
    const o = HitTestSessionOptions.create();
    o.filter = false;
    this.session = wq.createHitTestSessionWithOptions(o);
    this.session.start();
  }

  /** Ask for `n` more spots; they arrive through onSpot as they are found. */
  request(n: number): void {
    this.wanted += n;
  }

  remaining(): number {
    return this.wanted;
  }

  isRelaxed(): boolean {
    return this.elapsed >= this.opts.relaxAfterSec;
  }

  /** Call every frame with the camera transform. */
  update(cam: Transform, dt: number): void {
    if (this.wanted <= 0) return;
    this.elapsed += dt;
    if (this.checking > 0) return; // one batch of flatness checks at a time
    const eye = cam.getWorldPosition();
    const fwd = cam.forward.uniformScale(-1);
    const right = cam.right;
    const up = cam.up;
    const t = Math.tan((this.opts.halfFovDeg * Math.PI) / 180);
    for (let k = 0; k < this.opts.raysPerUpdate; k++) {
      const u = (Math.random() * 2 - 1) * t;
      const v = (Math.random() * 2 - 1) * t;
      const dir = fwd.add(right.uniformScale(u)).add(up.uniformScale(v)).normalize();
      this.session.hitTest(eye, eye.add(dir.uniformScale(this.opts.maxRangeCm)), (hit) => {
        if (hit && hit.normal.y >= UP_NORMAL_MIN) this.consider(hit.position, eye);
      });
    }
  }

  stop(): void {
    this.wanted = 0;
    this.session.stop();
  }

  private consider(p: vec3, eye: vec3): void {
    // Only a level surface well below the eyes can be the floor (low tables are ~40 cm high).
    if (p.y < eye.y - FLOOR_MIN_BELOW_EYE_CM && p.y < this.floorY) this.floorY = p.y;
    if (this.wanted <= 0 || this.checking > 0) return;
    if (p.y > eye.y - 10) return; // keep statues below eye height
    const relaxed = this.isRelaxed();
    // Raised = clearly above the floor. Until the floor has been seen, assume it is 170 cm below the eyes.
    const floor = isFinite(this.floorY) ? this.floorY : eye.y - ASSUMED_FLOOR_BELOW_EYE_CM;
    const raisedMin = floor + this.opts.minAboveFloorCm;
    if (!relaxed && p.y <= raisedMin) return;
    const spacing = relaxed ? this.opts.relaxedSpacingCm : this.opts.minSpacingCm;
    for (const s of this.spots) {
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      if (dx * dx + dz * dz < spacing * spacing) return;
    }
    const flatDx = eye.x - p.x;
    const flatDz = eye.z - p.z;
    if (flatDx * flatDx + flatDz * flatDz < 40 * 40) return; // not right under the user
    this.checkFlat(p);
  }

  /** A vertical ray at the spot and four around it must land on the same level surface
   *  (the centre too: a camera ray can hit something a ray from above misses, like a record on a sideboard). */
  private checkFlat(p: vec3): void {
    const r = this.opts.footprintCm / 2 + 2;
    const offsets = [vec3.zero(), new vec3(r, 0, 0), new vec3(-r, 0, 0), new vec3(0, 0, r), new vec3(0, 0, -r)];
    let ok = true;
    this.checking = offsets.length;
    for (const off of offsets) {
      const top = p.add(off).add(new vec3(0, 30, 0));
      const bottom = p.add(off).add(new vec3(0, -30, 0));
      this.session.hitTest(top, bottom, (hit) => {
        if (!hit || hit.normal.y < UP_NORMAL_MIN || Math.abs(hit.position.y - p.y) > FLAT_TOL_CM) ok = false;
        this.checking--;
        if (this.checking === 0 && ok && this.wanted > 0) this.accept(p);
      });
    }
  }

  private accept(p: vec3): void {
    const spacing = this.isRelaxed() ? this.opts.relaxedSpacingCm : this.opts.minSpacingCm;
    for (const s of this.spots) {
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      if (dx * dx + dz * dz < spacing * spacing) return;
    }
    this.spots.push(p);
    this.wanted--;
    this.onSpot(p);
  }
}
