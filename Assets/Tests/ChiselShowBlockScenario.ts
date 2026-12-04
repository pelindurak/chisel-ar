// ChiselScenarios.ts — LEAF scenarios, one per Done criterion in devpost/design-brief.md.
// Input: real InteractionKit pinches on statue / toolbar-button / block Interactables via ChiselLeafInteractor.
// Hooks (ChiselMain) are used only where noted: applySolution() to set up a near-solved block, and
// getState()/getCubeWorldPos() for reading state.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil, findSceneObjectByName} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {CUBE_CHISELLED, CUBE_MARKED, CUBE_PRESENT, SLOTS} from "../Scripts/ChiselSceneContracts"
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

// ------------------------------------------------------------------ helper: leave a block summoned for screenshots
@component
export class ChiselShowBlockScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = parseInt(config?.get("puzzle") ?? "0")
    const solveFirst = (config?.get("solve") ?? "no") === "yes"
    if (solveFirst) {
      for (let k = 0; k < PUZZLES.length; k++) {
        await pickStatue(ix, main, k)
        main.applySolution(0) // HOOK
        await pressButton(ix, "check")
        await waitSolved(main, k)
      }
      expect(main.getState().statueSolved.every((v) => v)).toBe(true)
      return
    }
    await pickStatue(ix, main, i)
    expect(main.getState().activePuzzle).toBe(i)
    // Observation: first collider a camera ray meets on its way to each toolbar button.
    const probe = Physics.createGlobalProbe()
    const out: string[] = []
    for (const id of ["chisel", "mark", "restore", "move", "physics", "check"]) {
      const b = findSceneObjectByName("Button_" + id).getTransform().getWorldPosition()
      const hits = probe.rayCastAllSync(camPos(), b)
      out.push(`${id}:${hits.length > 0 ? hits[0].collider.getSceneObject().name : "none"}`)
    }
    log(`SHOW ${PUZZLES[i].id} first hit camera->button: ${out.join(" ")}`)
  }
}
