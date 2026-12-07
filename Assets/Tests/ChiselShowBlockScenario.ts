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
import {startTutorial, waitStep} from "./ChiselTutorialScenario"
import {
  angleDeg,
  blockInteractable,
  camForward,
  camPos,
  cubeState,
  fmt,
  getMain,
  interactable,
  log,
  pickStatue,
  pinchCube,
  pressButton,
  recordSolvePhases,
  statueName,
  waitReady,
  waitSolved,
} from "./ChiselTestUtils"

// ------------------------------------------------------------------ helper: leave a block summoned for screenshots
@component
export class ChiselShowBlockScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = parseInt(config?.get("puzzle") ?? "0")
    // Optional: open the tutorial and skip to this step (1-based) instead of a puzzle.
    const tutStep = parseInt(config?.get("tutorialStep") ?? "0")
    if (tutStep > 0) {
      await startTutorial(ix, main)
      for (let k = 1; k < tutStep; k++) {
        await ix.trigger(interactable("TutorialButton_skip"))
        // Skipping the Check step solves the trophy: the solve plays (about 5 s) before the last step shows.
        await waitUntil(() => main.getState().tutorialStep === k + 1, 15000, () => `tutorial did not reach step ${k + 1}`)
        await waitStep(main, k + 1)
      }
      log(`SHOW tutorial step ${tutStep}: card=${fmt(main.tutorialCard.getTransform().getWorldPosition())} block=${fmt(main.blockController.getCenterWorld())} toolbar=${fmt(main.toolbar.getTransform().getWorldPosition())} cam=${fmt(camPos())}`)
      return
    }
    const solveFirst = (config?.get("solve") ?? "no") === "yes"
    if (solveFirst) {
      for (let k = 0; k < PUZZLES.length; k++) {
        await pickStatue(ix, main, k)
        main.applySolution(0) // HOOK
        await pressButton(ix, "check")
        await waitSolved(main, k, ix)
      }
      expect(main.getState().statueSolved.every((v) => v)).toBe(true)
      return
    }
    await pickStatue(ix, main, i)
    expect(main.getState().activePuzzle).toBe(i)
    if ((config?.get("check") ?? "no") === "yes") {
      // Leave the solved figure waiting for its flick (to look at the wait and the tip).
      main.applySolution(0) // HOOK
      await pressButton(ix, "check")
      return
    }
    // Observation: first collider a camera ray meets on its way to each toolbar button.
    const probe = Physics.createGlobalProbe()
    const out: string[] = []
    for (const id of ["chisel", "mark", "restore", "move", "check"]) {
      const b = findSceneObjectByName("Button_" + id).getTransform().getWorldPosition()
      const hits = probe.rayCastAllSync(camPos(), b)
      out.push(`${id}:${hits.length > 0 ? hits[0].collider.getSceneObject().name : "none"}`)
    }
    log(`SHOW ${PUZZLES[i].id} first hit camera->button: ${out.join(" ")}`)
    // Optional: leave a marked cube (C3) and two chiselled cubes (C5 ghosts in Restore mode) to look at.
    if ((config?.get("states") ?? "no") === "yes") {
      const n = main.blockController.getSize()
      await pressButton(ix, "mark")
      await pinchCube(ix, main, 0, n - 1, n - 1)
      await pressButton(ix, "chisel")
      await pinchCube(ix, main, n - 1, 0, n - 1)
      await pinchCube(ix, main, n - 2, 0, n - 1)
      log(`SHOW states: marked (0,${n - 1},${n - 1}), chiselled (${n - 1},0,${n - 1}) (${n - 2},0,${n - 1})`)
    }
  }
}
