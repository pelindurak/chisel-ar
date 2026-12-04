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

// ------------------------------------------------------------------ criterion 3
@component
export class ChiselC3CheckWrongScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    await pickStatue(ix, main, 0)
    main.applySolution(2) // HOOK: set up exactly 2 wrong cubes
    await sleep(100)
    await pressButton(ix, "check")
    await sleep(300)
    const s = main.getState()
    const text = main.toast.getText()
    const wrongSet = (main.blockController as any).wrongSet as Set<number> | null
    log(`C3 toast="${text}" showing=${main.toast.isShowing()} wrong=${JSON.stringify(s.wrongCubes)} highlighted=${wrongSet ? wrongSet.size : 0}`)
    expect(text).toBe("2 cubes are wrong")
    expect(main.toast.isShowing()).toBe(true)
    expect(s.wrongCount).toBe(2)
    expect(wrongSet !== null && wrongSet.size === 2).toBe(true)
    for (const w of s.wrongCubes) {
      expect(wrongSet.has(w)).toBe(true)
    }
    expect(s.statueSolved[0]).toBe(false)

    // Observation: where do the toast and the wrong cubes project on the main camera's screen?
    const cam = main.cameraObject.getComponent("Component.Camera") as Camera
    const toastObj = findSceneObjectByName("ToastContent")
    const tp = toastObj.getTransform().getWorldPosition()
    const ts = cam.worldSpaceToScreenSpace(tp)
    const toastTop = cam.worldSpaceToScreenSpace(tp.add(new vec3(0, 3, 0)))
    log(`C3 toast enabled=${toastObj.enabled} world=${fmt(tp)} screen=(${ts.x.toFixed(2)}, ${ts.y.toFixed(2)}) topEdgeScreenY=${toastTop.y.toFixed(2)} (0..1 = on screen, y=0 top)`)
    for (const w of s.wrongCubes) {
      const n = main.blockController.getSize()
      const x = w % n
      const y = Math.floor(w / n) % n
      const z = Math.floor(w / (n * n))
      const sp = cam.worldSpaceToScreenSpace(main.getCubeWorldPos(x, y, z))
      log(`C3 wrong cube ${w} = (${x},${y},${z}) screen=(${sp.x.toFixed(2)}, ${sp.y.toFixed(2)})`)
    }
  }
}
