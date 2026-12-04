// ChiselSilhouettes.ts — statue silhouettes on shelves / tables (Chisel, 3D nonogram).
// Owns: one "Statue_<id>" child per PUZZLES entry under the authored "ChiselSilhouettes" root,
//   its "Visual" RenderMeshVisual (grey silhouette or solved palette mesh), its box collider and
//   its IK Interactable; per-puzzle clue cache; solved flags; the onSilhouettePicked signal.
// @inputs: silhouetteMaterial, solvedMaterial, silhouetteColor, statueCubeMaxCm,
//   statueFootprintCm, minPinchColliderCm, debugColliders.
// Must NOT: call into sibling ScriptComponents, track game state beyond solved flags, start puzzles
//   itself (it only reports picks), or subscribe IK events in onAwake.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event";
import { getSlotPose, yawQuat, statueCubeCmFor, StatuePose, TILE_FLAT, chiselLog, PuzzleClues } from "./ChiselSceneContracts";
import { PUZZLES } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildStatueMesh } from "./ChiselBlockMesh";

interface StatueEntry {
  obj: SceneObject;
  visual: RenderMeshVisual;
  collider: ColliderComponent;
  interactable: Interactable;
  clues: PuzzleClues;
  cubeCm: number;
  solved: boolean;
}

@component
export class ChiselSilhouettes extends BaseScriptComponent {
  @input silhouetteMaterial: Material;
  @input solvedMaterial: Material;
  @input
  @widget(new ColorWidget())
  silhouetteColor: vec4 = new vec4(0.82, 0.84, 0.88, 0.6);
  @input statueCubeMaxCm: number = 5;
  @input statueFootprintCm: number = 16;
  @input minPinchColliderCm: number = 12;
  @input debugColliders: boolean = false;

  private onSilhouettePickedEvent: Event<number> = new Event<number>();
  /** Puzzle index (into PUZZLES) of a pinched silhouette. Fired from Interactable onTriggerEnd. */
  public readonly onSilhouettePicked: PublicApi<number> = this.onSilhouettePickedEvent.publicApi();

  private statues: StatueEntry[] = [];
  private pickable: boolean = true;

  onAwake(): void {
    if (!this.silhouetteMaterial) {
      print("[Chisel] ChiselSilhouettes: silhouetteMaterial input is not set");
    }
    if (!this.solvedMaterial) {
      print("[Chisel] ChiselSilhouettes: solvedMaterial input is not set");
    }

    for (let i = 0; i < PUZZLES.length; i++) {
      const def = PUZZLES[i];
      const size = def.size;
      const cubeCm = statueCubeCmFor(size, this.statueCubeMaxCm, this.statueFootprintCm);
      const slot = getSlotPose(def.slot);
      const extent = size * cubeCm;

      const obj = global.scene.createSceneObject("Statue_" + def.id);
      obj.setParent(this.sceneObject);
      const t = obj.getTransform();
      // Grid centre sits half a grid above the slot surface point (world).
      t.setWorldPosition(slot.pos.add(new vec3(0, extent / 2, 0)));
      t.setWorldRotation(yawQuat(slot.yawDeg + def.frontYawDeg));
      t.setLocalScale(vec3.one());

      const clues = getClues(def);

      const visualObj = global.scene.createSceneObject("Visual");
      visualObj.setParent(obj);
      const vt = visualObj.getTransform();
      vt.setLocalPosition(vec3.zero());
      vt.setLocalRotation(quat.quatIdentity());
      vt.setLocalScale(vec3.one());
      const visual = visualObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      const mesh = buildStatueMesh(clues, cubeCm, this.silhouetteColor, TILE_FLAT);
      if (mesh) {
        visual.mesh = mesh;
      }
      if (this.silhouetteMaterial) {
        visual.mainMaterial = this.silhouetteMaterial;
      }

      const collider = obj.createComponent("Physics.ColliderComponent") as ColliderComponent;
      const box = Shape.createBoxShape();
      const side = Math.max(extent, this.minPinchColliderCm);
      box.size = new vec3(side, side, side);
      collider.shape = box;
      collider.fitVisual = false;
      collider.debugDrawEnabled = this.debugColliders;

      const interactable = obj.createComponent(Interactable.getTypeName()) as Interactable;

      this.statues.push({
        obj: obj,
        visual: visual,
        collider: collider,
        interactable: interactable,
        clues: clues,
        cubeCm: cubeCm,
        solved: false,
      });
    }

    chiselLog("statues_built", { count: this.statues.length });

    this.createEvent("OnStartEvent").bind(() => this.onStart());
  }

  private onStart(): void {
    for (let i = 0; i < this.statues.length; i++) {
      const index = i;
      const entry = this.statues[i];
      entry.interactable.onTriggerEnd.add(() => {
        if (!this.pickable) {
          return;
        }
        chiselLog("silhouette_picked", { puzzle: index });
        this.onSilhouettePickedEvent.invoke(index);
      });
    }
  }

  /** Solved = palette-coloured statue on solvedMaterial; unsolved = grey silhouette on silhouetteMaterial. */
  public setSolved(i: number, solved: boolean): void {
    const entry = this.statues[i];
    if (!entry) {
      return;
    }
    entry.solved = solved;
    const mesh = solved
      ? buildStatueMesh(entry.clues, entry.cubeCm, null, TILE_FLAT)
      : buildStatueMesh(entry.clues, entry.cubeCm, this.silhouetteColor, TILE_FLAT);
    if (mesh) {
      entry.visual.mesh = mesh;
    }
    const mat = solved ? this.solvedMaterial : this.silhouetteMaterial;
    if (mat) {
      entry.visual.mainMaterial = mat;
    }
  }

  public isSolved(i: number): boolean {
    const entry = this.statues[i];
    return entry ? entry.solved : false;
  }

  /** Enable / disable every statue Interactable; picks are ignored while disabled. */
  public setPickable(enabled: boolean): void {
    this.pickable = enabled;
    for (let i = 0; i < this.statues.length; i++) {
      const entry = this.statues[i];
      entry.interactable.enabled = enabled;
      entry.collider.enabled = enabled;
    }
  }

  /** World pose of the statue's grid centre, plus the cube size it is displayed at. */
  public getStatueWorldPose(i: number): StatuePose {
    const entry = this.statues[i];
    if (!entry) {
      return { pos: vec3.zero(), rot: quat.quatIdentity(), cubeCm: 1 };
    }
    const t = entry.obj.getTransform();
    return { pos: t.getWorldPosition(), rot: t.getWorldRotation(), cubeCm: entry.cubeCm };
  }

  public getSilhouetteWorldPos(i: number): vec3 {
    return this.getStatueWorldPose(i).pos;
  }
}
