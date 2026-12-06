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
  cubeState,
  flickAway,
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

// ------------------------------------------------------------------ criterion 4
@component
export class ChiselC4SolveFromTableScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = 0
    await pickStatue(ix, main, i)

    // Move/Rotate: grab the block and carry it away, out over the coffee table.
    await pressButton(ix, "move")
    const target = new vec3(20, -85, -190)
    const tr = main.blockController.getTransform()
    // IK z-stretch amplifies depth motion ~5x and only grows with distance from the body, so push
    // depth in small steps (never overshoot), then correct x/y with lateral-only moves.
    for (let k = 0; k < 6; k++) {
      const err = target.sub(tr.getWorldPosition())
      if (err.z > -12) break
      await ix.grabMove(blockInteractable(), new vec3(0, 0, Math.max(err.z * 0.12, -8)), 30, 25)
      await sleep(200)
      log(`C4 push step ${k}: block ${fmt(tr.getWorldPosition())}`)
    }
    // The block stays wherever it was left (no physics). The solve must still bring it back in front of the user.
    let moved = tr.getWorldPosition()
    if (moved.distance(new vec3(0, -6, -65)) < 30) {
      // FALLBACK (setup only): the grab did not carry the block far enough; place it via the public setPose.
      log(`C4 FALLBACK: grab left the block at ${fmt(moved)}; using blockController.setPose`)
      main.blockController.setPose(target, tr.getWorldRotation())
      await sleep(100)
      moved = tr.getWorldPosition()
    }
    log(`C4 block left at ${fmt(moved)}`)
    expect(moved.distance(new vec3(0, -6, -65))).toBeGreaterThan(30)

    // Complete puzzle (HOOK), then real Check
    main.applySolution(0)
    const phases = recordSolvePhases(main)
    let numbersOffSeen = false
    await pressButton(ix, "check")
    await waitUntil(() => main.isBusy(), 3000, () => "solve did not start")
    // The solved figure waits in front of the user: it does not go home on its own.
    await waitUntil(() => main.solveAnimator.isWaiting(), 8000, () => `solved puzzle never waited; phases=${JSON.stringify(phases)}`)
    if (main.getState().blockVisible && !main.blockController.isNumbersVisible()) numbersOffSeen = true
    const t0 = getTime()
    // After 6 s in colour a tip says how to put it away.
    await waitUntil(() => main.toast.isShowing() && main.toast.getText() === main.messageFlickTip, 9000, () => "flick tip did not show")
    log(`C4 tip "${main.toast.getText()}" after ${(getTime() - t0).toFixed(1)} s of waiting`)
    expect(main.solveAnimator.isWaiting()).toBe(true)
    expect(phases.indexOf("merged")).toBe(-1)
    await flickAway(ix, main)
    await waitUntil(() => !main.toast.isShowing(), 1000, () => "tip did not hide after the flick")
    await waitUntil(
      () => {
        if (main.getState().blockVisible && !main.blockController.isNumbersVisible()) numbersOffSeen = true
        return !main.isBusy()
      },
      15000,
      () => `solve did not finish; phases=${JSON.stringify(phases)}`,
    )
    const s = main.getState()
    const sil = main.silhouettes as any
    const entry = sil.statues[i]
    log(`C4 phases=${JSON.stringify(phases)} statueSolved=${s.statueSolved[i]} mat=${entry.visual.mainMaterial === sil.solvedMaterial ? "solved" : "grey"}`)
    expect(JSON.stringify(phases)).toBe(JSON.stringify(["rise", "numbers_hidden", "upright", "merged", "arrived"]))
    expect(numbersOffSeen).toBe(true)
    expect(s.statueSolved[i]).toBe(true)
    expect(s.solved[i]).toBe(true)
    expect(s.blockVisible).toBe(false)
    expect(entry.visual.mainMaterial === sil.solvedMaterial).toBe(true)
  }
}
