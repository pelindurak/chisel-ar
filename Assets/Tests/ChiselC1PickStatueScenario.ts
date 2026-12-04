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

// ------------------------------------------------------------------ criterion 1
@component
export class ChiselC1PickStatueScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    // the two-line start hint stays up until a puzzle is picked
    expect(main.startHint.isShowing()).toBe(true)
    // nothing can be moved before a puzzle is selected
    expect(main.getState().manipulationEnabled).toBe(false)
    for (const i of [0, 6]) {
      await pickStatue(ix, main, i)
      expect(main.startHint.isShowing()).toBe(false)
      const s = main.getState()
      expect(s.activePuzzle).toBe(i)
      expect(s.blockVisible).toBe(true)
      const cam = camPos()
      const fwd = camForward(main)
      const toBlock = s.blockWorldPos.sub(cam)
      const dist = toBlock.length
      const flat = Math.sqrt(toBlock.x * toBlock.x + toBlock.z * toBlock.z)
      const ahead = toBlock.normalize().dot(fwd)
      const half = (main.blockController.getSize() * main.blockController.getCubeCm()) / 2
      log(`C1 puzzle=${PUZZLES[i].id} cam=${fmt(cam)} block=${fmt(s.blockWorldPos)} dist=${dist.toFixed(1)} flat=${flat.toFixed(1)} frontFace=${(flat - half).toFixed(1)} ahead=${ahead.toFixed(3)}`)
      expect(ahead).toBeGreaterThan(0.95) // in front of the camera
      // Brief: small blocks appear ~60-70 cm in front. Large blocks (cube >= 4 cm) are pushed back in proportion
      // so they keep the small block's framing and stay inside the view: angular half-size <= the 24 cm block's.
      expect(flat - half).toBeGreaterThan(45)
      expect(half / (flat - half)).toBeLessThan(12 / 53 + 0.01)
      if (i === 0) {
        expect(dist).toBeGreaterThan(58)
        expect(dist).toBeLessThan(72)
      }
    }
  }
}
