// ChiselSilhouettes.ts — statue silhouettes on the room's real shelves / tables (Chisel, 3D nonogram).
// Owns: one "Statue_<id>" child per PUZZLES entry under the authored "ChiselSilhouettes" root,
//   its "Visual" RenderMeshVisual (grey silhouette or solved palette mesh), its box collider and
//   its IK Interactable; per-puzzle clue cache; solved flags; the onSilhouettePicked signal; and a
//   ChiselSurfaceFinder that puts each statue on a free spot of a real level surface as the user looks
//   around (statues stay hidden until placed). The FIRST spot found goes to the tutorial trophy: it is handed
//   out through onTutorialSpot (ChiselMain passes it on), and the puzzle statues get the spots after it.
// @inputs: silhouetteMaterial, solvedMaterial, silhouetteColor, statueCubeMaxCm,
//   statueFootprintCm, minPinchColliderCm, debugColliders, minSpacingCm, relaxedSpacingCm,
//   minAboveFloorCm, relaxAfterSec.
// Must NOT: call into sibling ScriptComponents, track game state beyond solved flags, start puzzles
//   itself (it only reports picks), or subscribe IK events in onAwake.

import { Interactable } from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable";
import Event, { PublicApi } from "InteractionKit.lspkg/Utils/Event";
import { yawQuat, statueCubeCmFor, StatuePose, TILE_FLAT, chiselLog, PuzzleClues, WORLD_RENDER_ORDER } from "./ChiselSceneContracts";
import { PUZZLES } from "./ChiselPuzzleData";
import { getClues } from "./ChiselClues";
import { buildStatueMesh, buildPlinthMesh, PLINTH_HEIGHT_CM, PLINTH_EXTRA_CM, PLINTH_BEVEL_CM, PLINTH_HALO_CM } from "./ChiselBlockMesh";
import { ChiselSurfaceFinder } from "./ChiselSurfaceFinder";
import { buildLowPolyMesh, getLowPolyShape } from "./ChiselLowPoly";
import { ChiselFigures } from "./ChiselFigures";
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider";

interface StatueEntry {
  obj: SceneObject;
  visual: RenderMeshVisual;
  plinthVisual: RenderMeshVisual;
  plinthIdle: RenderMesh | null;
  plinthLit: RenderMesh | null;
  hovered: boolean;
  lift: number;
  flash: number; // seconds left of the landing flash (lit plinth)
  collider: ColliderComponent;
  interactable: Interactable;
  clues: PuzzleClues;
  cubeCm: number;
  solved: boolean;
  placed: boolean;
  figure: SceneObject | null; // the finished 3D figure shown once solved (ChiselFigures), under the Visual object
}

@component
export class ChiselSilhouettes extends BaseScriptComponent {
  @input silhouetteMaterial: Material;
  @input solvedMaterial: Material;
  @input
  @widget(new ColorWidget())
  silhouetteColor: vec4 = new vec4(0.839, 0.863, 0.918, 1);
  @input
  @widget(new ColorWidget())
  @hint("Bevel ring colour of the grey statue cubes")
  silhouetteRingColor: vec4 = new vec4(1, 1, 1, 1);
  @input
  @widget(new ColorWidget())
  @hint("Plinth slab colour (marble)")
  plinthColor: vec4 = new vec4(1.0, 0.937, 0.824, 1);
  @input
  @widget(new ColorWidget())
  @hint("Plinth top-edge ring colour")
  plinthRingColor: vec4 = new vec4(1, 1, 1, 1);
  @input
  @widget(new ColorWidget())
  @hint("Plinth top-edge ring colour while the statue is hovered")
  plinthHoverRingColor: vec4 = new vec4(1.0, 0.788, 0.235, 1);
  @input
  @hint("How far a hovered statue lifts off its plinth (cm)")
  hoverLiftCm: number = 1.5;
  @input
  @hint("Breathing glow of the grey statues: one cycle (s)")
  breathePeriodSec: number = 2.4;
  @input
  @hint("Breathing glow: darkest tint (1 = no breathing)")
  breatheMinTint: number = 0.86;
  @input statueCubeMaxCm: number = 5;
  @input statueFootprintCm: number = 16;
  @input minPinchColliderCm: number = 12;
  @input debugColliders: boolean = false;
  @input
  @hint("Minimum distance between statues (cm) while looking for raised surfaces")
  minSpacingCm: number = 50;
  @input
  @hint("Minimum distance between statues (cm) once placement is relaxed")
  relaxedSpacingCm: number = 30;
  @input
  @hint("A surface must be this far above the floor to count as furniture (cm)")
  minAboveFloorCm: number = 25;
  @input
  @hint("After this many seconds, statues may also go on the floor and closer together")
  relaxAfterSec: number = 20;

  private onSilhouettePickedEvent: Event<number> = new Event<number>();
  /** Puzzle index (into PUZZLES) of a pinched silhouette. Fired from Interactable onTriggerEnd. */
  public readonly onSilhouettePicked: PublicApi<number> = this.onSilhouettePickedEvent.publicApi();

  private statues: StatueEntry[] = [];
  private pickable: boolean = true;
  private finder: ChiselSurfaceFinder | null = null;
  private placedCount = 0;
  private statuePlacedEvent: Event<number> = new Event<number>();
  /** Puzzle index of a statue that was just put on a real surface. */
  public readonly onStatuePlaced: PublicApi<number> = this.statuePlacedEvent.publicApi();
  private tutorialSpotEvent: Event<vec3> = new Event<vec3>();
  /** The first free surface spot found (world point on the surface), meant for the tutorial trophy. */
  public readonly onTutorialSpot: PublicApi<vec3> = this.tutorialSpotEvent.publicApi();
  private tutorialSpotGiven = false;
  private time = 0;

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
      const extent = size * cubeCm;

      const obj = global.scene.createSceneObject("Statue_" + def.id);
      obj.setParent(this.sceneObject);
      const t = obj.getTransform();
      t.setLocalScale(vec3.one());
      obj.enabled = false; // shown once placed on a real surface

      const clues = getClues(def);

      const visualObj = global.scene.createSceneObject("Visual");
      visualObj.setParent(obj);
      const vt = visualObj.getTransform();
      vt.setLocalPosition(vec3.zero());
      vt.setLocalRotation(quat.quatIdentity());
      vt.setLocalScale(vec3.one());
      const visual = visualObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      visual.setRenderOrder(WORLD_RENDER_ORDER);
      const mesh = buildStatueMesh(clues, cubeCm, this.silhouetteColor, TILE_FLAT, this.silhouetteRingColor);
      if (mesh) {
        visual.mesh = mesh;
      }
      if (this.silhouetteMaterial) {
        visual.mainMaterial = this.silhouetteMaterial;
      }

      // Plinth: marble slab under the statue, from the surface up to the grid's bottom.
      const plinthObj = global.scene.createSceneObject("Plinth");
      plinthObj.setParent(obj);
      plinthObj.getTransform().setLocalPosition(new vec3(0, -extent / 2 - PLINTH_HEIGHT_CM, 0));
      const plinthVisual = plinthObj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      plinthVisual.setRenderOrder(WORLD_RENDER_ORDER);
      const plinthIdle = buildPlinthMesh(extent + PLINTH_EXTRA_CM, PLINTH_HEIGHT_CM, PLINTH_BEVEL_CM, this.plinthColor, this.plinthRingColor);
      const plinthLit = buildPlinthMesh(extent + PLINTH_EXTRA_CM, PLINTH_HEIGHT_CM, PLINTH_BEVEL_CM, this.plinthColor, this.plinthHoverRingColor, PLINTH_HALO_CM);
      if (plinthIdle) plinthVisual.mesh = plinthIdle;
      if (this.silhouetteMaterial) plinthVisual.mainMaterial = this.silhouetteMaterial;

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
        plinthVisual: plinthVisual,
        plinthIdle: plinthIdle,
        plinthLit: plinthLit,
        hovered: false,
        lift: 0,
        flash: 0,
        collider: collider,
        interactable: interactable,
        clues: clues,
        cubeCm: cubeCm,
        solved: false,
        placed: false,
        figure: null,
      });
    }

    chiselLog("statues_built", { count: this.statues.length });

    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  private onUpdate(): void {
    const dt = getDeltaTime();
    this.animateStatues(dt);
    if (!this.finder) return;
    this.finder.update(WorldCameraFinderProvider.getInstance().getTransform(), dt);
  }

  /** Hover lift (eased) on each placed statue, and the slow breathing glow of the grey statues. */
  private animateStatues(dt: number): void {
    this.time += dt;
    if (this.silhouetteMaterial && this.breathePeriodSec > 0) {
      const wave = 0.5 + 0.5 * Math.sin((this.time * 2 * Math.PI) / this.breathePeriodSec);
      const k = this.breatheMinTint + (1 - this.breatheMinTint) * wave;
      this.silhouetteMaterial.mainPass.tint = new vec4(k, k, k, 1);
    }
    const ease = 1 - Math.exp(-dt * 14); // about 0.2 s to settle
    for (let i = 0; i < this.statues.length; i++) {
      const e = this.statues[i];
      if (!e.placed) continue;
      if (e.flash > 0) {
        e.flash -= dt;
        if (e.flash <= 0 && !e.hovered && e.plinthIdle) e.plinthVisual.mesh = e.plinthIdle;
      }
      const target = e.hovered ? this.hoverLiftCm : 0;
      if (Math.abs(target - e.lift) < 0.001) continue;
      e.lift += (target - e.lift) * ease;
      if (Math.abs(target - e.lift) < 0.01) e.lift = target;
      e.visual.getSceneObject().getTransform().setLocalPosition(new vec3(0, e.lift, 0));
    }
  }

  private setHovered(i: number, on: boolean): void {
    const e = this.statues[i];
    if (!e || e.hovered === on) return;
    e.hovered = on;
    const mesh = on || e.flash > 0 ? e.plinthLit : e.plinthIdle;
    if (mesh) e.plinthVisual.mesh = mesh;
  }

  /** M6 landing: the plinth's lit ring and outline flash on for `sec` seconds. */
  public flashPlinth(i: number, sec: number): void {
    const e = this.statues[i];
    if (!e) return;
    e.flash = sec;
    if (e.plinthLit) e.plinthVisual.mesh = e.plinthLit;
  }

  /** Base of statue i's plinth (world point on the surface) and the plinth's half-width (cm). */
  public getPlinthBase(i: number): { pos: vec3; half: number } {
    const e = this.statues[i];
    if (!e) return { pos: vec3.zero(), half: 0 };
    const extent = PUZZLES[i].size * e.cubeCm;
    const p = e.obj.getTransform().getWorldPosition();
    return { pos: p.sub(new vec3(0, extent / 2 + PLINTH_HEIGHT_CM, 0)), half: (extent + PLINTH_EXTRA_CM) / 2 };
  }

  /** True while statue `i` is hovered (lifted, plinth ring lit). For tests. */
  public isHovered(i: number): boolean {
    const e = this.statues[i];
    return e ? e.hovered : false;
  }

  /** Put the next unplaced statue on `surface` (world point on the surface), facing the user. */
  private placeNext(surface: vec3): void {
    if (!this.tutorialSpotGiven) {
      this.tutorialSpotGiven = true;
      chiselLog("tutorial_spot_found", { x: surface.x, y: surface.y, z: surface.z });
      this.tutorialSpotEvent.invoke(surface);
      this.stopFinderIfDone();
      return;
    }
    const i = this.statues.findIndex((e) => !e.placed);
    if (i < 0) return;
    this.placeStatueAt(i, surface);
  }

  /** Put statue `i` on `surface` (world point on a level surface), facing the user. Also used by tests. */
  public placeStatueAt(i: number, surface: vec3): void {
    const entry = this.statues[i];
    if (!entry || entry.placed) return;
    const def = PUZZLES[i];
    const extent = def.size * entry.cubeCm;
    const cam = WorldCameraFinderProvider.getInstance().getTransform().getWorldPosition();
    const yawDeg = (Math.atan2(cam.x - surface.x, cam.z - surface.z) * 180) / Math.PI;
    const t = entry.obj.getTransform();
    // Grid centre sits on the plinth: plinth height plus half a grid above the surface point.
    t.setWorldPosition(surface.add(new vec3(0, PLINTH_HEIGHT_CM + extent / 2, 0)));
    t.setWorldRotation(yawQuat(yawDeg + def.frontYawDeg));
    entry.placed = true;
    entry.obj.enabled = true;
    entry.interactable.enabled = this.pickable;
    entry.collider.enabled = this.pickable;
    this.placedCount++;
    chiselLog("statue_placed", { puzzle: i, x: surface.x, y: surface.y, z: surface.z, relaxed: this.finder ? this.finder.isRelaxed() : false });
    this.statuePlacedEvent.invoke(i);
    this.stopFinderIfDone();
  }

  private stopFinderIfDone(): void {
    if (this.tutorialSpotGiven && this.placedCount >= this.statues.length && this.finder) {
      this.finder.stop();
      this.finder = null;
    }
  }

  public isTutorialSpotGiven(): boolean {
    return this.tutorialSpotGiven;
  }

  public isPlaced(i: number): boolean {
    const entry = this.statues[i];
    return entry ? entry.placed : false;
  }

  public getPlacedCount(): number {
    return this.placedCount;
  }

  private onStart(): void {
    this.finder = new ChiselSurfaceFinder(
      {
        footprintCm: this.statueFootprintCm,
        minSpacingCm: this.minSpacingCm,
        relaxedSpacingCm: this.relaxedSpacingCm,
        minAboveFloorCm: this.minAboveFloorCm,
        relaxAfterSec: this.relaxAfterSec,
        raysPerUpdate: 6,
        halfFovDeg: 22,
        maxRangeCm: 700, // 500 only just reached a sideboard 4.7 m away (its ends not at all), so spots trickled in
      },
      (p: vec3) => this.placeNext(p)
    );
    this.finder.request(this.statues.length + 1); // +1: the tutorial trophy, first
    for (let i = 0; i < this.statues.length; i++) {
      const index = i;
      const entry = this.statues[i];
      entry.interactable.onHoverEnter.add(() => this.setHovered(index, this.pickable));
      entry.interactable.onHoverExit.add(() => this.setHovered(index, false));
      entry.interactable.onTriggerEnd.add(() => {
        if (!this.pickable) {
          return;
        }
        chiselLog("silhouette_picked", { puzzle: index });
        this.onSilhouettePickedEvent.invoke(index);
      });
    }
  }

  /** Solved = palette-coloured low poly figure on solvedMaterial; unsolved = grey cube silhouette on silhouetteMaterial. */
  public setSolved(i: number, solved: boolean): void {
    const entry = this.statues[i];
    if (!entry) {
      return;
    }
    entry.solved = solved;
    const id = PUZZLES[i].id;
    if (solved && !entry.figure && ChiselFigures.has(id)) {
      entry.figure = ChiselFigures.spawnFigure(id, entry.visual.getSceneObject(), PUZZLES[i].size * entry.cubeCm);
    }
    if (entry.figure) entry.figure.enabled = solved;
    entry.visual.enabled = !(solved && entry.figure);
    const mesh = solved
      ? buildLowPolyMesh(getLowPolyShape(entry.clues, entry.cubeCm), entry.clues, 1, null)
      : buildStatueMesh(entry.clues, entry.cubeCm, this.silhouetteColor, TILE_FLAT, this.silhouetteRingColor);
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
      if (!enabled) this.setHovered(i, false);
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
