// ChiselFurniture.ts — stand-in furniture for Chisel.
// Owns: the 2 open shelves, dining table and coffee table (built at runtime with MeshBuilder as
//   chamfered wood boxes, per-face vertex shading), a static box collider per shelf board /
//   tabletop, and an invisible static floor collider ("StandInFloorCollider", top at world y=FLOOR_Y).
//   Produces getSlotPose(slot) (delegates to ChiselSceneContracts.getSlotPose).
// @inputs: furnitureMaterial: Material (unlit vertex-colour), woodColor: vec4 (ColorWidget),
//   cornerRadiusCm: number, debugColliders: boolean.
// Must NOT: call into sibling components, add BodyComponent / Interactable, touch objects other than
//   its own SceneObject and the children it creates, or hold puzzle state.

import {
  FURNITURE,
  FurnitureSpec,
  SHELF_BOARD_TOPS,
  SHELF_BOARD_THICK_CM,
  TABLE_TOP_THICK_CM,
  FLOOR_Y,
  DEG2RAD,
  getSlotPose as contractsGetSlotPose,
  chiselLog,
} from "./ChiselSceneContracts";

interface BoxDef {
  /** Box centre in piece-local cm. */
  cx: number;
  cy: number;
  cz: number;
  /** Full size in cm. */
  sx: number;
  sy: number;
  sz: number;
  /** Colour multiplier (1 = tops/boards, 0.97 = legs/panels). */
  tone: number;
}

const PANEL_THICK_CM = 2;
const DARKER = 0.97;

@component
export class ChiselFurniture extends BaseScriptComponent {
  @input furnitureMaterial: Material;
  @input @widget(new ColorWidget()) woodColor: vec4 = new vec4(0.93, 0.85, 0.72, 1);
  @input cornerRadiusCm: number = 2;
  @input debugColliders: boolean = false;

  private pieces: SceneObject[] = [];
  private colliderCount = 0;

  onAwake(): void {
    if (!this.furnitureMaterial) {
      print("[Chisel] ChiselFurniture: furnitureMaterial is not set - furniture meshes will be skipped (colliders still built)");
    }
    const rootTr = this.getSceneObject().getTransform();
    const inv = rootTr.getInvertedWorldTransform();
    const invRot = rootTr.getWorldRotation().invert();

    for (let i = 0; i < FURNITURE.length; i++) {
      this.buildPiece(FURNITURE[i], inv, invRot);
    }
    this.buildFloorCollider(inv);

    chiselLog("furniture_built", {
      pieces: this.pieces.map((p) => p.name),
      colliders: this.colliderCount,
    });
  }

  /** Statue slot pose in WORLD cm (delegates to ChiselSceneContracts). */
  getSlotPose(slot: number): { pos: vec3; yawDeg: number } {
    return contractsGetSlotPose(slot);
  }

  // ------------------------------------------------------------------ build

  private buildPiece(spec: FurnitureSpec, inv: mat4, invRot: quat): void {
    const obj = global.scene.createSceneObject(spec.name);
    obj.setParent(this.getSceneObject());
    const tr = obj.getTransform();
    tr.setLocalPosition(inv.multiplyPoint(new vec3(spec.x, spec.y, spec.z)));
    tr.setLocalRotation(invRot.multiply(quat.angleAxis(spec.yawDeg * DEG2RAD, vec3.up())));
    tr.setLocalScale(vec3.one());

    const boxes: BoxDef[] = [];
    const colliders: BoxDef[] = [];
    const hx = spec.sizeX / 2;
    const hz = spec.sizeZ / 2;

    if (spec.kind === "shelf") {
      // side panels, full height and depth
      const px = hx - PANEL_THICK_CM / 2;
      boxes.push({ cx: -px, cy: spec.sizeY / 2, cz: 0, sx: PANEL_THICK_CM, sy: spec.sizeY, sz: spec.sizeZ, tone: DARKER });
      boxes.push({ cx: px, cy: spec.sizeY / 2, cz: 0, sx: PANEL_THICK_CM, sy: spec.sizeY, sz: spec.sizeZ, tone: DARKER });
      const innerW = spec.sizeX - 2 * PANEL_THICK_CM;
      const tops = [SHELF_BOARD_THICK_CM].concat(SHELF_BOARD_TOPS);
      for (let i = 0; i < tops.length; i++) {
        const b: BoxDef = {
          cx: 0,
          cy: tops[i] - SHELF_BOARD_THICK_CM / 2,
          cz: 0,
          sx: innerW,
          sy: SHELF_BOARD_THICK_CM,
          sz: spec.sizeZ,
          tone: 1,
        };
        boxes.push(b);
        colliders.push(b);
      }
    } else {
      const legSize = spec.kind === "dining" ? 5 : 6;
      const inset = spec.kind === "dining" ? 8 : 6;
      const topY0 = spec.sizeY - TABLE_TOP_THICK_CM;
      const top: BoxDef = {
        cx: 0,
        cy: topY0 + TABLE_TOP_THICK_CM / 2,
        cz: 0,
        sx: spec.sizeX,
        sy: TABLE_TOP_THICK_CM,
        sz: spec.sizeZ,
        tone: 1,
      };
      boxes.push(top);
      colliders.push(top);
      const lx = hx - inset - legSize / 2;
      const lz = hz - inset - legSize / 2;
      const signs = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];
      for (let i = 0; i < signs.length; i++) {
        boxes.push({
          cx: signs[i][0] * lx,
          cy: topY0 / 2,
          cz: signs[i][1] * lz,
          sx: legSize,
          sy: topY0,
          sz: legSize,
          tone: DARKER,
        });
      }
    }

    if (this.furnitureMaterial) {
      const mesh = this.buildMesh(boxes);
      if (mesh) {
        const rmv = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
        rmv.mesh = mesh;
        rmv.mainMaterial = this.furnitureMaterial;
      }
    }

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const name = spec.kind === "shelf" ? spec.name + "_BoardCollider_" + i : spec.name + "_TopCollider";
      this.addBoxCollider(obj, name, new vec3(c.cx, c.cy, c.cz), new vec3(c.sx, c.sy, c.sz));
    }

    this.pieces.push(obj);
  }

  private buildFloorCollider(inv: mat4): void {
    const rootPos = this.getSceneObject().getTransform().getWorldPosition();
    const worldCentre = new vec3(rootPos.x, FLOOR_Y - 1, rootPos.z); // 2 cm thick, top at FLOOR_Y
    this.addBoxCollider(
      this.getSceneObject(),
      "StandInFloorCollider",
      inv.multiplyPoint(worldCentre),
      new vec3(1000, 2, 1000)
    );
  }

  private addBoxCollider(parent: SceneObject, name: string, localPos: vec3, size: vec3): void {
    const obj = global.scene.createSceneObject(name);
    obj.setParent(parent);
    obj.getTransform().setLocalPosition(localPos);
    obj.getTransform().setLocalRotation(quat.quatIdentity());
    const col = obj.createComponent("Physics.ColliderComponent") as ColliderComponent;
    const shape = Shape.createBoxShape();
    shape.size = size;
    col.shape = shape;
    col.fitVisual = false;
    col.intangible = false;
    col.debugDrawEnabled = this.debugColliders;
    this.colliderCount++;
  }

  // ------------------------------------------------------------------ mesh

  private buildMesh(boxes: BoxDef[]): RenderMesh | null {
    const builder = new MeshBuilder([
      { name: "position", components: 3 },
      { name: "normal", components: 3, normalized: true },
      { name: "texture0", components: 2 },
      { name: "color", components: 4 },
    ]);
    builder.topology = MeshTopology.Triangles;
    builder.indexType = MeshIndexType.UInt16;

    const verts: number[] = [];
    const indices: number[] = [];
    let vcount = 0;
    for (let i = 0; i < boxes.length; i++) {
      vcount = this.appendChamferBox(boxes[i], verts, indices, vcount);
    }
    if (vcount > 65535) {
      print("[Chisel] ChiselFurniture: too many vertices for UInt16 (" + vcount + ")");
      return null;
    }
    builder.appendVerticesInterleaved(verts);
    builder.appendIndices(indices);
    if (!builder.isValid()) {
      print("[Chisel] ChiselFurniture: MeshBuilder invalid");
      return null;
    }
    builder.updateMesh();
    return builder.getMesh();
  }

  /**
   * Appends a 45-degree chamfered box (6 faces + 12 edge bevels + 8 corner triangles), flat-shaded.
   * Vertex V(s, a) = s * (h - r) + s_a * r * e_a for corner sign s and axis a.
   */
  private appendChamferBox(b: BoxDef, verts: number[], indices: number[], base: number): number {
    const h = [b.sx / 2, b.sy / 2, b.sz / 2];
    const r0 = Math.max(0, this.cornerRadiusCm);
    const r = [Math.min(r0, h[0] * 0.45), Math.min(r0, h[1] * 0.45), Math.min(r0, h[2] * 0.45)];
    const chamfer = r0 > 0.01;
    const c = [b.cx, b.cy, b.cz];
    const col = this.woodColor;

    const V = (s: number[], a: number): number[] => {
      const p = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        p[k] = c[k] + s[k] * (k === a ? h[k] : chamfer ? h[k] - r[k] : h[k]);
      }
      return p;
    };

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const d = [dx, dy, dz];
          const nz: number[] = [];
          for (let k = 0; k < 3; k++) {
            if (d[k] !== 0) nz.push(k);
          }
          if (nz.length === 0) continue;
          if (!chamfer && nz.length > 1) continue;

          // collect polygon vertices for this face
          const poly: number[][] = [];
          if (nz.length === 1) {
            const a = nz[0];
            const o1 = (a + 1) % 3;
            const o2 = (a + 2) % 3;
            for (const s1 of [-1, 1]) {
              for (const s2 of [-1, 1]) {
                const s = [0, 0, 0];
                s[a] = d[a];
                s[o1] = s1;
                s[o2] = s2;
                poly.push(V(s, a));
              }
            }
          } else if (nz.length === 2) {
            const a = nz[0];
            const bb = nz[1];
            const o = 3 - a - bb;
            for (const so of [-1, 1]) {
              const s = [0, 0, 0];
              s[a] = d[a];
              s[bb] = d[bb];
              s[o] = so;
              poly.push(V(s, a));
              poly.push(V(s, bb));
            }
          } else {
            poly.push(V(d, 0));
            poly.push(V(d, 1));
            poly.push(V(d, 2));
          }

          // face normal (unit)
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const n = [dx / len, dy / len, dz / len];

          // order CCW around n (seen from outside)
          let cx = 0, cy = 0, cz = 0;
          for (let i = 0; i < poly.length; i++) {
            cx += poly[i][0];
            cy += poly[i][1];
            cz += poly[i][2];
          }
          cx /= poly.length;
          cy /= poly.length;
          cz /= poly.length;
          // tangent t1 perpendicular to n
          let t1 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
          const dt = t1[0] * n[0] + t1[1] * n[1] + t1[2] * n[2];
          t1 = [t1[0] - n[0] * dt, t1[1] - n[1] * dt, t1[2] - n[2] * dt];
          // t2 = n x t1
          const t2 = [
            n[1] * t1[2] - n[2] * t1[1],
            n[2] * t1[0] - n[0] * t1[2],
            n[0] * t1[1] - n[1] * t1[0],
          ];
          const ang = (p: number[]): number => {
            const vx = p[0] - cx, vy = p[1] - cy, vz = p[2] - cz;
            return Math.atan2(vx * t2[0] + vy * t2[1] + vz * t2[2], vx * t1[0] + vy * t1[1] + vz * t1[2]);
          };
          poly.sort((p, q) => ang(p) - ang(q));

          // per-face shade from normal: weighted by squared components
          const sx = 0.86;
          const sy = n[1] >= 0 ? 1.0 : 0.75;
          const sz = 0.92;
          const shade = (n[0] * n[0] * sx + n[1] * n[1] * sy + n[2] * n[2] * sz) * b.tone;

          for (let i = 0; i < poly.length; i++) {
            const p = poly[i];
            verts.push(
              p[0], p[1], p[2],
              n[0], n[1], n[2],
              0, 0,
              col.r * shade, col.g * shade, col.b * shade, col.a
            );
          }
          // fan triangulation
          for (let i = 1; i < poly.length - 1; i++) {
            indices.push(base, base + i, base + i + 1);
          }
          base += poly.length;
        }
      }
    }
    return base;
  }
}
