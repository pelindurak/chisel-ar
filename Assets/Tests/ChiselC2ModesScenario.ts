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

// ------------------------------------------------------------------ criterion 2
@component
export class ChiselC2ModesScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    await pickStatue(ix, main, 0) // house 3x3x3
    const toolbar = main.toolbar as any

    // Mode buttons: mode + highlight ring
    for (const m of ["mark", "restore", "move", "chisel"]) {
      await pressButton(ix, m)
      expect(main.getState().mode).toBe(m)
      expect(main.toolbar.getMode()).toBe(m)
      for (const o of ["chisel", "mark", "restore", "move"]) {
        expect(toolbar.rings[o].opacity).toBe(o === m ? 1 : 0)
      }
      log(`C2 mode ${m}: state+highlight ok`)
    }

    // Chisel: pinch front-centre cube (1,1,2) -> removed
    const c0 = main.getState().chiselledCount
    expect(cubeState(main, 1, 1, 2)).toBe(CUBE_PRESENT)
    await pinchCube(ix, main, 1, 1, 2)
    expect(cubeState(main, 1, 1, 2)).toBe(CUBE_CHISELLED)
    expect(main.getState().chiselledCount).toBe(c0 + 1)
    log("C2 chisel pinch removed cube (1,1,2)")

    // Mark: pinch front cube (0,2,2) -> marked
    await pressButton(ix, "mark")
    const m0 = main.getState().markedCount
    expect(cubeState(main, 0, 2, 2)).toBe(CUBE_PRESENT)
    await pinchCube(ix, main, 0, 2, 2)
    expect(cubeState(main, 0, 2, 2)).toBe(CUBE_MARKED)
    expect(main.getState().markedCount).toBe(m0 + 1)
    log("C2 mark pinch marked cube (0,2,2)")

    // Restore: ghosts visible; pinch the ghost of (1,1,2) -> back
    await pressButton(ix, "restore")
    expect(main.getState().ghostsVisible).toBe(true)
    await pinchCube(ix, main, 1, 1, 2)
    expect(cubeState(main, 1, 1, 2)).toBe(CUBE_PRESENT)
    expect(main.getState().chiselledCount).toBe(c0)
    log("C2 restore pinch on ghost restored cube (1,1,2)")

    // Move/Rotate: grab and turn the block
    await pressButton(ix, "move")
    expect(main.getState().manipulationEnabled).toBe(true)
    const tr = main.blockController.getTransform()
    const r0 = tr.getWorldRotation()
    const p0 = tr.getWorldPosition()
    await ix.grabTwist(blockInteractable(), 60)
    await sleep(300)
    const turned = angleDeg(r0, tr.getWorldRotation())
    log(`C2 move: rotated ${turned.toFixed(1)} deg, pos ${fmt(p0)} -> ${fmt(tr.getWorldPosition())}`)
    expect(turned).toBeGreaterThan(20)
    // far-field grab moves it too
    const p1 = tr.getWorldPosition()
    await ix.grabMove(blockInteractable(), new vec3(10, 0, 0))
    await sleep(300)
    const moved = tr.getWorldPosition().sub(p1).length
    log(`C2 move: translated ${moved.toFixed(1)} cm`)
    expect(moved).toBeGreaterThan(3)
  }
}
