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
import {PLINTH_HEIGHT_CM} from "../Scripts/ChiselBlockMesh"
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
    // Start hint: both lines on one card, shown from the start.
    const hint = main.startHint
    const bothLines = "Look around to find the grey statues\nPinch a grey statue to start solving"
    log(`C6 hint at start: ${JSON.stringify(hint.getText())} showing=${hint.isShowing()}`)
    expect(hint.getText()).toBe(bothLines)
    expect(hint.isShowing()).toBe(true)
    // From the start view, at least 3 statues within 30 s (the rules relax after 20 s).
    await waitUntil(() => sil.getPlacedCount() >= 3, 30000, () => `only ${sil.getPlacedCount()} statues placed`)
    // The tutorial trophy took the first spot the finder accepted, before any puzzle statue.
    log(`C6 tutorial trophy placed=${main.tutorialStatue.isSpawned()} at ${fmt(main.tutorialStatue.getStatueWorldPose().pos)}`)
    expect(sil.isTutorialSpotGiven()).toBe(true)
    expect(main.tutorialStatue.isSpawned()).toBe(true)
    // still showing both lines once statues are up (it hides only when a puzzle is picked)
    expect(hint.getText()).toBe(bothLines)
    expect(hint.isShowing()).toBe(true)
    const wq = require("LensStudio:WorldQueryModule") as WorldQueryModule
    const opts = HitTestSessionOptions.create()
    opts.filter = false // same settings as the surface finder; the default smoothing filter can return nothing for fresh rays
    const session = wq.createHitTestSessionWithOptions(opts)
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
      // bottom of the plinth the statue stands on
      const baseY = c.y - (PUZZLES[i].size * entry.cubeCm) / 2 - PLINTH_HEIGHT_CM
      // what real surface is directly under the statue?
      let hitY = NaN
      let hitUp = 0
      // World Query answers from a 5 Hz depth map of the view and returns nothing where that map has a gap,
      // so a burst of rays can all miss a real surface. Try for about 3 s: 10 rays, the later ones up to
      // 6 cm off centre (still under the 16 cm plinth).
      const offs = [vec3.zero(), new vec3(2, 0, 0), new vec3(-2, 0, 0), new vec3(0, 0, 2), new vec3(0, 0, -2),
        vec3.zero(), new vec3(6, 0, 0), new vec3(-6, 0, 0), new vec3(0, 0, 6), new vec3(0, 0, -6)]
      for (const off of offs) {
        let done = false
        const top = new vec3(c.x, baseY + 20, c.z).add(off)
        const bottom = new vec3(c.x, baseY - 30, c.z).add(off)
        session.hitTest(top, bottom, (hit) => {
          if (hit) {
            hitY = hit.position.y
            hitUp = hit.normal.y
          }
          done = true
        })
        await waitUntil(() => done, 3000, () => "hit test did not answer")
        if (!isNaN(hitY)) break
        await sleep(300)
      }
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
