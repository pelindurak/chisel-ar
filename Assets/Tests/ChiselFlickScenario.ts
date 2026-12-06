// ChiselFlickScenario.ts — LEAF scenario: a flick in empty space puts the open puzzle away; a slow pinch-and-move does not.
// Input: real InteractionKit pinches via ChiselLeafInteractor (statue, cube, and pinches that target nothing).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselMain} from "../Scripts/ChiselMain"
import {CUBE_CHISELLED} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {cubeState, emptyAim, flickDelta, getMain, log, pickStatue, pinchCube, waitReady} from "./ChiselTestUtils"

@component
export class ChiselFlickScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()

    await pickStatue(ix, main, 0)
    await pinchCube(ix, main, 0, 0, main.blockController.getSize() - 1) // some progress to keep
    expect(cubeState(main, 0, 0, main.blockController.getSize() - 1)).toBe(CUBE_CHISELLED)

    // A slow pinch-and-move in empty space does nothing.
    await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 90)
    await sleep(300)
    let s = main.getState()
    log(`FLICK slow drag: active=${s.activePuzzle} block=${s.blockVisible}`)
    expect(s.activePuzzle).toBe(0)
    expect(s.blockVisible).toBe(true)

    // A plain pinch (no movement) does nothing either.
    await ix.pinchMoveEmpty(emptyAim(main), vec3.zero(), 4)
    await sleep(300)
    expect(main.getState().activePuzzle).toBe(0)

    // A flick puts the puzzle away: the block flies home to its statue (busy meanwhile), then hides; the start hint returns.
    const statue = main.silhouettes.getStatueWorldPose(0).pos
    await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 6)
    await waitUntil(() => main.isBusy(), 1000, () => "flick did not start the flight home")
    expect(main.toolbar.isVisible()).toBe(false)
    await waitUntil(() => main.getState().activePuzzle === -1, 3000, () => "flick did not close the puzzle")
    s = main.getState()
    const landed = main.blockController.getSceneObject().getTransform().getWorldPosition()
    log(`FLICK closed: block=${s.blockVisible} hint=${main.startHint.isShowing()} landedOffStatue=${landed.distance(statue).toFixed(1)}cm`)
    expect(s.blockVisible).toBe(false)
    expect(main.startHint.isShowing()).toBe(true)
    expect(main.isBusy()).toBe(false)
    expect(landed.distance(statue)).toBeLessThan(1)
    expect(s.statueSolved[0]).toBe(false)

    // Its progress is kept.
    await pickStatue(ix, main, 0)
    expect(cubeState(main, 0, 0, main.blockController.getSize() - 1)).toBe(CUBE_CHISELLED)
    log("FLICK reopened: progress kept")
  }
}
