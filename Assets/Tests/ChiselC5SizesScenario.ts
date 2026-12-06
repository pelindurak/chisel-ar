// ChiselScenarios.ts — LEAF scenarios, one per Done criterion in devpost/design-brief.md.
// Input: real InteractionKit pinches on statue / toolbar-button / block Interactables via ChiselLeafInteractor.
// Hooks (ChiselMain) are used only where noted: applySolution() to set up a near-solved block, and
// getState()/getCubeWorldPos() for reading state.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil, findSceneObjectByName} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {CUBE_CHISELLED, CUBE_MARKED, CUBE_PRESENT} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {
  angleDeg,
  blockInteractable,
  camForward,
  camPos,
  cubeState,
  fmt,
  getMain,
  log,
  pickStatue,
  pinchCube,
  pressButton,
  recordSolvePhases,
  statueName,
  waitReady,
  waitSolved,
} from "./ChiselTestUtils"

// ------------------------------------------------------------------ criterion 5
@component
export class ChiselC5SizesScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    for (const i of [1, 5]) {
      // apple 4^3, cat 5^3
      if (main.solveAnimator.isWaiting()) {
        // The solved apple still waits: picking the cat's statue puts it away at once and opens the cat.
        await pickStatue(ix, main, i)
        expect(main.getState().statueSolved[1]).toBe(true)
        log(`C5 picking ${PUZZLES[i].id} while the apple waited: apple solved and home, ${PUZZLES[i].id} open`)
      } else {
        await pickStatue(ix, main, i)
      }
      const n = main.blockController.getSize()
      const step = main.getCubeWorldPos(1, 0, 0).sub(main.getCubeWorldPos(0, 0, 0)).length
      const front = main.getCubeWorldPos(Math.floor(n / 2), Math.floor(n / 2), n - 1)
      const viewDist = front.sub(camPos()).length
      log(`C5 ${PUZZLES[i].id} ${n}^3 cube=${step.toFixed(2)}cm frontCubeDist=${viewDist.toFixed(1)}cm angular=${((Math.atan2(step, viewDist) * 180) / Math.PI).toFixed(2)}deg numbersVisible=${main.getState().numbersVisible}`)
      expect(n).toBe(PUZZLES[i].size)
      expect(step).toBeGreaterThan(3.99)
      expect(main.getState().numbersVisible).toBe(true)
      main.applySolution(0) // HOOK: fill in the solution
      await pressButton(ix, "check")
      if (i === 1) {
        // Leave the apple waiting for its flick; the next pick puts it away.
        await waitUntil(() => main.solveAnimator.isWaiting(), 8000, () => "solved apple never waited")
      } else {
        await waitSolved(main, i, ix)
      }
      log(`C5 ${PUZZLES[i].id} solved`)
    }
    const s = main.getState()
    expect(s.statueSolved[1]).toBe(true)
    expect(s.statueSolved[5]).toBe(true)
  }
}
