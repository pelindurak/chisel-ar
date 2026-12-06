// ChiselTestUtils.ts — shared helpers for the Chisel LEAF scenarios (test-only).
// Reads game state through ChiselMain's public test hooks; never mutates game scripts.

import {findSceneObjectByName, sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import WorldCameraFinderProvider from "InteractionKit.lspkg/Providers/CameraProvider/WorldCameraFinderProvider"
import {ChiselMain} from "../Scripts/ChiselMain"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {cameraLookDir, cubeIndex} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"

export const TAG = "[ChiselTest]"

export function log(msg: string): void {
  print(TAG + " " + msg)
}

export function getMain(): ChiselMain {
  const so = findSceneObjectByName("ChiselMain")
  if (!so) throw new Error("Scene object 'ChiselMain' not found")
  const main = so.getComponent(ChiselMain.getTypeName()) as ChiselMain
  if (!main) throw new Error("ChiselMain script component not found on 'ChiselMain'")
  return main
}

/** Waits until ChiselMain has run onStart (statues pickable, 'ready' logged). */
export async function waitReady(main: ChiselMain): Promise<void> {
  await waitUntil(() => (main as any).started === true, 10000, () => "ChiselMain never started")
  await sleep(500)
}

export function camPos(): vec3 {
  return WorldCameraFinderProvider.getInstance().getWorldPosition()
}

export function camForward(main: ChiselMain): vec3 {
  return cameraLookDir(main.cameraObject)
}

export function statueName(i: number): string {
  return "Statue_" + PUZZLES[i].id
}

export function interactable(name: string): Interactable {
  const it = findInteractableByName(name)
  if (!it) throw new Error(`Interactable "${name}" not found`)
  return it
}

/**
 * Statues appear on real surfaces as the user looks around; a test cannot turn the preview camera.
 * Wait for statue i to be placed by the surface finder; if it is not (it is outside the start view),
 * FALLBACK (setup only): place it through the public placeStatueAt, in front of the camera.
 */
export async function ensurePlaced(main: ChiselMain, i: number, waitMs: number = 4000): Promise<void> {
  const sil = main.silhouettes
  const t0 = getTime()
  while (!sil.isPlaced(i) && (getTime() - t0) * 1000 < waitMs) await sleep(100)
  if (sil.isPlaced(i)) return
  const cam = camPos()
  const fwd = camForward(main)
  const side = new vec3(-fwd.z, 0, fwd.x)
  const spot = cam.add(fwd.uniformScale(90)).add(side.uniformScale((i - 3) * 22)).add(new vec3(0, -45, 0))
  log(`FALLBACK: statue ${i} not placed by the surface finder within ${waitMs} ms; placeStatueAt ${fmt(spot)}`)
  sil.placeStatueAt(i, spot)
  await sleep(100)
}

/** Real pinch on the statue Interactable; waits for summon + input lock to finish. */
export async function pickStatue(ix: ChiselLeafInteractor, main: ChiselMain, i: number): Promise<void> {
  await ensurePlaced(main, i)
  await ix.trigger(interactable(statueName(i)))
  await waitUntil(() => main.getState().activePuzzle === i, 5000, () => `puzzle ${i} not selected after statue pinch`)
  await waitUntil(() => !main.blockController.isSummoning(), 5000, () => "block still summoning")
  await sleep(700) // input lock (0.4 s) after the 0.6 s summon
}

/** Real pinch on a toolbar UIKit button (Button_<id>). */
export async function pressButton(ix: ChiselLeafInteractor, id: string): Promise<void> {
  await ix.trigger(interactable("Button_" + id))
  await sleep(200)
}

export function blockInteractable(): Interactable {
  return interactable("ChiselBlock")
}

export function cubeState(main: ChiselMain, x: number, y: number, z: number): number {
  const cubes = (main as any).state.activeCubes() as Uint8Array
  const n = main.blockController.getSize()
  return cubes[cubeIndex(x, y, z, n)]
}

/** Real pinch aimed from the camera at the centre of cube (x,y,z). */
export async function pinchCube(ix: ChiselLeafInteractor, main: ChiselMain, x: number, y: number, z: number): Promise<void> {
  await ix.pinchAt(blockInteractable(), main.getCubeWorldPos(x, y, z))
  await sleep(150)
}

export function fmt(v: vec3): string {
  return `(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`
}

export function angleDeg(a: quat, b: quat): number {
  const d = Math.abs(a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z)
  return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI
}

/** Records solve phases by wrapping the solve animator's phase emitter on this instance (test-time only). */
export function recordSolvePhases(main: ChiselMain): string[] {
  const phases: string[] = []
  const anim = main.solveAnimator as any
  const orig = anim.emit.bind(anim)
  anim.emit = (p: string) => {
    phases.push(p)
    orig(p)
  }
  return phases
}

/** A point in empty space up and to the side of the view (no Interactable is targeted anyway). */
export function emptyAim(main: ChiselMain): vec3 {
  const fwd = camForward(main)
  const side = new vec3(-fwd.z, 0, fwd.x)
  return camPos().add(fwd.uniformScale(100)).add(side.uniformScale(30)).add(new vec3(0, 25, 0))
}

/** 30 cm sideways at 100 cm: quick (6 frames) is a flick, slow (90 frames) is a pinch-and-move. */
export function flickDelta(main: ChiselMain): vec3 {
  const fwd = camForward(main)
  return new vec3(-fwd.z, 0, fwd.x).uniformScale(-30)
}

/** Real pinch in empty space with a quick flick. */
export async function flickAway(ix: ChiselLeafInteractor, main: ChiselMain): Promise<void> {
  await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 6)
}

/** Waits for a solve started by Check to reach its wait, flicks it home, and waits for puzzle_solved. */
export async function waitSolved(main: ChiselMain, i: number, ix: ChiselLeafInteractor, timeoutMs: number = 15000): Promise<void> {
  await waitUntil(() => main.isBusy(), 3000, () => "solve did not start (not busy after Check)")
  await waitUntil(() => main.solveAnimator.isWaiting(), timeoutMs, () => "solved puzzle never waited for the flick")
  await flickAway(ix, main)
  await waitUntil(() => !main.isBusy() && main.getState().statueSolved[i] === true, timeoutMs, () => "solve did not finish after the flick")
}
