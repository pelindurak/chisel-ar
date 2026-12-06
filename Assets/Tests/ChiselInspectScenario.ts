// ChiselInspectScenario.ts — LEAF scenario: picking a solved statue brings its finished figure out to look at.
// No toolbar; pinch and drag moves and turns it (like Move mode); cubes can't be changed; a flick puts it back.
// Input: real InteractionKit pinches via ChiselLeafInteractor. Hook: applySolution() to solve quickly.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {
  angleDeg,
  blockInteractable,
  flickAway,
  getMain,
  log,
  pickStatue,
  pinchCube,
  pressButton,
  waitReady,
  waitSolved,
} from "./ChiselTestUtils"

@component
export class ChiselInspectScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()

    // Solve puzzle 0 and send it home.
    await pickStatue(ix, main, 0)
    main.applySolution(0)
    await pressButton(ix, "check")
    await waitSolved(main, 0, ix)

    // Pick the solved statue: its coloured figure comes out, no toolbar, numbers off, Move-style grab on.
    await pickStatue(ix, main, 0)
    let s = main.getState()
    const cubes0 = s.presentCount
    log(`INSPECT open: active=${s.activePuzzle} inspecting=${main.isInspecting()} toolbar=${main.toolbar.isVisible()} numbers=${s.numbersVisible} grab=${s.manipulationEnabled} hint=${main.startHint.isShowing()}`)
    expect(main.isInspecting()).toBe(true)
    expect(s.blockVisible).toBe(true)
    expect(main.toolbar.isVisible()).toBe(false)
    expect(s.numbersVisible).toBe(false)
    expect(s.manipulationEnabled).toBe(true)
    expect(main.startHint.isShowing()).toBe(false)

    // Pinch and twist turns it; pinch and move moves it.
    const tr = main.blockController.getTransform()
    const r0 = tr.getWorldRotation()
    await ix.grabRoll(blockInteractable(), 60)
    await sleep(300)
    const turned = angleDeg(r0, tr.getWorldRotation())
    const p1 = tr.getWorldPosition()
    await ix.grabMove(blockInteractable(), new vec3(10, 0, 0))
    await sleep(300)
    const moved = tr.getWorldPosition().sub(p1).length
    log(`INSPECT grab: turned ${turned.toFixed(1)} deg, moved ${moved.toFixed(1)} cm`)
    expect(turned).toBeGreaterThan(50)
    expect(moved).toBeGreaterThan(3)

    // A pinch on it changes no cube, and Check does nothing.
    await pinchCube(ix, main, 1, 1, 2)
    expect(main.getState().presentCount).toBe(cubes0)
    expect(main.check().wrong).toBe(-1)

    // A flick puts it back; it stays solved.
    await flickAway(ix, main)
    await waitUntil(() => main.getState().activePuzzle === -1 && !main.isBusy(), 3000, () => "flick did not put the figure back")
    s = main.getState()
    log(`INSPECT closed: block=${s.blockVisible} inspecting=${main.isInspecting()} solved=${s.statueSolved[0]} hint=${main.startHint.isShowing()}`)
    expect(s.blockVisible).toBe(false)
    expect(main.isInspecting()).toBe(false)
    expect(s.statueSolved[0]).toBe(true)
    expect(main.startHint.isShowing()).toBe(true)

    // An unsolved puzzle still opens normally, with the toolbar.
    await pickStatue(ix, main, 1)
    expect(main.isInspecting()).toBe(false)
    expect(main.toolbar.isVisible()).toBe(true)
    log("INSPECT then unsolved puzzle: toolbar back")
  }
}
