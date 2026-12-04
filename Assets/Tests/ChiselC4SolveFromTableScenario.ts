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
  interactable,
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

    // Move the block over the coffee table (top y=-118, x -50..50, z -217..-163), clear of the cactus statue.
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
    // Block footprint (24 cm) must sit inside the table top (x -50..50, z -217..-163) and clear the cactus
    // statue collider (x -31..-19); physics then drops it from whatever height it is at.
    let overTable = tr.getWorldPosition()
    const reached =
      overTable.x > -7 && overTable.x < 38 && overTable.z < -175 && overTable.z > -205 && overTable.y > -105
    if (!reached) {
      // FALLBACK (setup only): place the block above the table through the controller's public setPose.
      log(`C4 FALLBACK: grab did not reach the table (block ${fmt(overTable)}); using blockController.setPose`)
      main.blockController.setPose(target, tr.getWorldRotation())
      await sleep(100)
      overTable = tr.getWorldPosition()
    }
    log(`C4 above table at ${fmt(overTable)} via ${reached ? "grab" : "setPose fallback"}`)

    // Physics ON (real button) -> wait for it to land
    let landed = false
    main.blockController.onLanded.add(() => (landed = true))
    await pressButton(ix, "physics")
    expect(main.getState().physics).toBe(true)
    await waitUntil(() => landed, 6000, () => `block never landed; at ${fmt(tr.getWorldPosition())}`)
    await sleep(1500)
    const rest = tr.getWorldPosition()
    const half = main.blockController.getHalfExtentCm()
    log(`C4 landed at ${fmt(rest)} bottom=${(rest.y - half).toFixed(1)} (coffee table top -118)`)
    expect(Math.abs(rest.y - half - -118)).toBeLessThan(4)

    // Observation (not asserted): can the user still see / ray-hit the Check button while the block rests on the table?
    const btn = interactable("Button_check").getTransform().getWorldPosition()
    const hits = Physics.createGlobalProbe().rayCastAllSync(camPos(), btn)
    const names = hits.map((h) => h.collider.getSceneObject().name)
    log(`C4 toolbar Check button at ${fmt(btn)}; colliders on camera->button ray: ${JSON.stringify(names)}`)
    if ((config?.get("stop_after_landing") ?? "no") === "yes") {
      return
    }

    // Complete puzzle (HOOK), then real Check
    main.applySolution(0)
    const phases = recordSolvePhases(main)
    let numbersOffSeen = false
    await pressButton(ix, "check")
    await waitUntil(() => main.isBusy(), 3000, () => "solve did not start")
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
