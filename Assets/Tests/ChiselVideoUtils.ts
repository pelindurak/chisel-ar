// ChiselVideoUtils.ts — shared helpers for the ChiselVideo*Scenario files: LEAF scenarios paced for recording the
// demo video (video-script.md). Not brief criteria: each plays one section slowly, with holds around each action.

import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselMain} from "../Scripts/ChiselMain"
import {ChiselLeafInteractor, HandKey} from "./ChiselLeafInteractor"
import {angleDeg, blockInteractable} from "./ChiselTestUtils"

export const RAD = Math.PI / 180

export function paceOf(config?: ScenarioConfig): number {
  const p = config?.get("pace") ?? "normal"
  return p === "slow" ? 1.5 : p === "fast" ? 0.6 : 1
}

export function puzzleIndex(config?: ScenarioConfig, fallback: string = "house"): number {
  const id = config?.get("puzzle") ?? fallback
  const i = PUZZLES.findIndex((p) => p.id === id)
  if (i < 0) throw new Error(`unknown puzzle "${id}"`)
  return i
}

/** Far-field grab that turns the block by `turn` (world) about its centre, slowly and smoothly. */
export async function turnBlock(ix: ChiselLeafInteractor, main: ChiselMain, turn: quat, pace: number, seed: number): Promise<void> {
  const tr = main.blockController.getTransform()
  const keys: HandKey[] = [{sec: 0.25 * pace}, {sec: 1.3 * pace, turn: turn}, {sec: 0.5 * pace}]
  await ix.grabPath(blockInteractable(), keys, {pivot: tr.getWorldPosition(), seed: seed})
  await sleep(150)
}

/** Turns the block to world rotation `target` in wrist-sized grabs (60 deg at most each). */
export async function turnBlockTo(ix: ChiselLeafInteractor, main: ChiselMain, target: quat, pace: number): Promise<void> {
  const tr = main.blockController.getTransform()
  const grabs = Math.max(1, Math.ceil(angleDeg(tr.getWorldRotation(), target) / 60))
  for (let g = 0; g < grabs; g++) {
    const delta = target.multiply(tr.getWorldRotation().invert())
    await turnBlock(ix, main, quat.slerp(quat.quatIdentity(), delta, 1 / (grabs - g)), pace, 21 + g)
    if (g < grabs - 1) await sleep(400 * pace)
  }
}
