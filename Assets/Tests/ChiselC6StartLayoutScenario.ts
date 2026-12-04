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

// ------------------------------------------------------------------ criterion 6
@component
export class ChiselC6StartLayoutScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const sil = main.silhouettes as any
    const probe = Physics.createGlobalProbe()
    for (let i = 0; i < PUZZLES.length; i++) {
      const so = findSceneObjectByName(statueName(i))
      expect(so !== undefined && so.enabled).toBe(true)
      const entry = sil.statues[i]
      expect(main.getState().statueSolved[i]).toBe(false)
      expect(entry.visual.mainMaterial === sil.silhouetteMaterial).toBe(true)
      const c = so.getTransform().getWorldPosition()
      const extent = PUZZLES[i].size * entry.cubeCm
      const baseY = c.y - extent / 2
      const slot = SLOTS[PUZZLES[i].slot]
      // what is directly under the statue?
      const hits = probe.rayCastAllSync(new vec3(c.x, baseY + 0.5, c.z), new vec3(c.x, baseY - 30, c.z))
      let under = "none"
      let underY = NaN
      for (const h of hits) {
        const n = h.collider.getSceneObject().name
        if (n.indexOf("Statue_") === 0 || h.collider.getSceneObject().getParent()?.name.indexOf("Statue_") === 0) continue
        under = n
        underY = h.position.y
        break
      }
      log(`C6 ${statueName(i)} centre=${fmt(c)} base=${baseY.toFixed(1)} slotY=${slot.y} under="${under}" surfaceY=${underY.toFixed(1)}`)
      expect(Math.abs(baseY - slot.y)).toBeLessThan(0.5)
      expect(under.indexOf("Board") >= 0 || under.indexOf("Top") >= 0).toBe(true)
      expect(Math.abs(underY - baseY)).toBeLessThan(1.5)
    }
  }
}
