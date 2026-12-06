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
  ensurePlaced,
  interactable,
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
    const toolbar = main.toolbar

    // Mode buttons: mode + only that button shows as selected (solid mode colour)
    for (const m of ["mark", "restore", "move", "chisel"]) {
      await pressButton(ix, m)
      expect(main.getState().mode).toBe(m)
      expect(toolbar.getMode()).toBe(m)
      for (const o of ["chisel", "mark", "restore", "move"] as const) {
        expect(toolbar.getButtonState(o) === "selected").toBe(o === m)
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

    // Pop the cube behind it too, so the front-to-back line through (1,1,*) has two ghosts
    await pressButton(ix, "chisel")
    await pinchCube(ix, main, 1, 1, 1)
    expect(cubeState(main, 1, 1, 1)).toBe(CUBE_CHISELLED)
    expect(main.getState().chiselledCount).toBe(c0 + 2)

    // Restore: ghosts visible; one pinch on the front ghost brings back the whole line it points along
    await pressButton(ix, "restore")
    expect(main.getState().ghostsVisible).toBe(true)
    await pinchCube(ix, main, 1, 1, 2)
    expect(cubeState(main, 1, 1, 2)).toBe(CUBE_PRESENT)
    expect(cubeState(main, 1, 1, 1)).toBe(CUBE_PRESENT)
    expect(main.getState().chiselledCount).toBe(c0)
    log("C2 restore pinch on ghost (1,1,2) restored its line, (1,1,2) and (1,1,1)")

    // Move/Rotate: pinch and twist the hand -> the block turns by the twist around its own centre
    await pressButton(ix, "move")
    expect(main.getState().manipulationEnabled).toBe(true)
    const tr = main.blockController.getTransform()
    const r0 = tr.getWorldRotation()
    const p0 = tr.getWorldPosition()
    await ix.grabRoll(blockInteractable(), 60)
    await sleep(300)
    const turned = angleDeg(r0, tr.getWorldRotation())
    const drift = tr.getWorldPosition().sub(p0).length
    log(`C2 move: twist rotated ${turned.toFixed(1)} deg, centre drift ${drift.toFixed(2)} cm`)
    expect(turned).toBeGreaterThan(50)
    expect(turned).toBeLessThan(70)
    expect(drift).toBeLessThan(1.5)
    // pinch and move (no twist) translates without turning
    const p1 = tr.getWorldPosition()
    const r1 = tr.getWorldRotation()
    await ix.grabMove(blockInteractable(), new vec3(10, 0, 0))
    await sleep(300)
    const moved = tr.getWorldPosition().sub(p1).length
    const turnedOnMove = angleDeg(r1, tr.getWorldRotation())
    log(`C2 move: translated ${moved.toFixed(1)} cm, turned ${turnedOnMove.toFixed(1)} deg`)
    expect(moved).toBeGreaterThan(3)
    expect(turnedOnMove).toBeLessThan(2)
    // move and twist together
    const p2 = tr.getWorldPosition()
    const r2 = tr.getWorldRotation()
    await ix.grabRoll(blockInteractable(), 45, new vec3(-10, 0, 0))
    await sleep(300)
    const moved2 = tr.getWorldPosition().sub(p2).length
    const turned2 = angleDeg(r2, tr.getWorldRotation())
    log(`C2 move+twist: translated ${moved2.toFixed(1)} cm, rotated ${turned2.toFixed(1)} deg`)
    expect(moved2).toBeGreaterThan(3)
    expect(turned2).toBeGreaterThan(35)

    // Only the selected puzzle moves: a statue resting on a surface stays put, even when grabbed in Move mode.
    await ensurePlaced(main, 1)
    const st = findSceneObjectByName(statueName(1)).getTransform()
    const sp0 = st.getWorldPosition()
    const sr0 = st.getWorldRotation()
    await ix.grabRoll(interactable(statueName(1)), 45, new vec3(10, 5, 0))
    await sleep(200)
    const sMoved = st.getWorldPosition().distance(sp0)
    const sTurned = angleDeg(sr0, st.getWorldRotation())
    log(`C2 statue grab in Move mode: moved ${sMoved.toFixed(2)} cm, turned ${sTurned.toFixed(2)} deg (pinching it selects that puzzle)`)
    expect(sMoved).toBeLessThan(0.01)
    expect(sTurned).toBeLessThan(0.1)
  }
}
