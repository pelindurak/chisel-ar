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

// ------------------------------------------------------------------ criterion 6
// Statues sit on the room's real level surfaces (found with World Query hit tests, no Lens furniture),
// spaced apart, grey, and hidden until placed.
@component
export class ChiselC6StartLayoutScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const sil = main.silhouettes
    expect(findSceneObjectByName("Stand-in Furniture") === undefined).toBe(true)
    // From the start view the finder should find at least 3 raised surfaces within 15 s.
    await waitUntil(() => sil.getPlacedCount() >= 3, 15000, () => `only ${sil.getPlacedCount()} statues placed`)
    const wq = require("LensStudio:WorldQueryModule") as WorldQueryModule
    const session = wq.createHitTestSession()
    session.start()
    const placed: vec3[] = []
    for (let i = 0; i < PUZZLES.length; i++) {
      const so = findSceneObjectByName(statueName(i))
      expect(so !== undefined).toBe(true)
      const entry = (sil as any).statues[i]
      if (!sil.isPlaced(i)) {
        expect(so.enabled).toBe(false) // hidden until placed
        continue
      }
      expect(so.enabled).toBe(true)
      expect(main.getState().statueSolved[i]).toBe(false)
      expect(entry.visual.mainMaterial === (sil as any).silhouetteMaterial).toBe(true)
      const c = so.getTransform().getWorldPosition()
      const baseY = c.y - (PUZZLES[i].size * entry.cubeCm) / 2
      // what real surface is directly under the statue?
      let hitY = NaN
      let hitUp = 0
      let done = false
      session.hitTest(new vec3(c.x, baseY + 20, c.z), new vec3(c.x, baseY - 30, c.z), (hit) => {
        if (hit) {
          hitY = hit.position.y
          hitUp = hit.normal.y
        }
        done = true
      })
      await waitUntil(() => done, 3000, () => "hit test did not answer")
      log(`C6 ${statueName(i)} centre=${fmt(c)} base=${baseY.toFixed(1)} surfaceY=${hitY.toFixed(1)} normalY=${hitUp.toFixed(2)}`)
      expect(Math.abs(hitY - baseY)).toBeLessThan(3)
      expect(hitUp).toBeGreaterThan(0.9)
      for (const p of placed) {
        const d = Math.sqrt((p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z))
        expect(d).toBeGreaterThan(29)
      }
      placed.push(c)
    }
    session.stop()
    log(`C6 placed ${placed.length}/${PUZZLES.length} statues from the start view`)
  }
}
