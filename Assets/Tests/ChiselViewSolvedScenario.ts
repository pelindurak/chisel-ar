// ChiselViewSolvedScenario.ts — LEAF scenario to look at finished puzzles in Preview 1 (not a brief criterion).
// One puzzle: solve it, hold the solved figure in view, flick it home, then pick the coloured statue again so the
// finished figure stays out in inspect mode (pinch and drag to turn it).
// "all": solve every puzzle in turn, each held in view for viewSec, then flicked home; all statues end coloured.
// Input: real InteractionKit pinches via ChiselLeafInteractor. Hook: applySolution() to solve quickly.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {flickAway, getMain, log, pickStatue, pressButton, waitReady} from "./ChiselTestUtils"

@component
export class ChiselViewSolvedScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const which = config?.get("puzzle") ?? "all"
    const viewMs = parseFloat(config?.get("viewSec") ?? "4") * 1000

    const list: number[] = []
    if (which === "all") {
      for (let k = 0; k < PUZZLES.length; k++) list.push(k)
    } else {
      const k = PUZZLES.findIndex((p) => p.id === which)
      if (k < 0) throw new Error(`unknown puzzle "${which}"`)
      list.push(k)
    }

    for (const i of list) {
      await pickStatue(ix, main, i)
      main.applySolution(0) // HOOK: fill in the solution
      await pressButton(ix, "check")
      await waitUntil(() => main.isBusy(), 3000, () => "solve did not start (not busy after Check)")
      await waitUntil(() => main.solveAnimator.isWaiting(), 15000, () => `${PUZZLES[i].id}: solved figure never waited`)
      log(`VIEW ${PUZZLES[i].id}: solved figure in view for ${viewMs / 1000} s`)
      await sleep(viewMs)
      await flickAway(ix, main)
      await waitUntil(() => !main.isBusy() && main.getState().statueSolved[i] === true, 15000, () => `${PUZZLES[i].id}: did not go home`)
      log(`VIEW ${PUZZLES[i].id}: home, statue coloured`)
    }

    if (list.length === 1) {
      // Bring the finished figure back out and leave it there to look at.
      const i = list[0]
      await pickStatue(ix, main, i)
      expect(main.isInspecting()).toBe(true)
      log(`VIEW ${PUZZLES[i].id}: finished figure out in inspect mode (pinch and drag to turn it, flick to put it away)`)
    } else {
      expect(main.getState().statueSolved.every((v) => v)).toBe(true)
      log("VIEW all puzzles solved, every statue coloured")
    }
  }
}
