// ChiselFlickScenario.ts — LEAF scenario: a flick in empty space puts the open puzzle away; a slow pinch-and-move does not.
// Input: real InteractionKit pinches via ChiselLeafInteractor (statue, cube, and pinches that target nothing).

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselMain} from "../Scripts/ChiselMain"
import {CUBE_CHISELLED} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {camForward, camPos, cubeState, getMain, log, pickStatue, pinchCube, waitReady} from "./ChiselTestUtils"

/** A point in empty space up and to the side of the view (no Interactable is targeted anyway). */
export function emptyAim(main: ChiselMain): vec3 {
  const fwd = camForward(main)
  const side = new vec3(-fwd.z, 0, fwd.x)
  return camPos().add(fwd.uniformScale(100)).add(side.uniformScale(30)).add(new vec3(0, 25, 0))
}

/** 30 cm sideways at 100 cm: quick (6 frames) is a flick, slow (90 frames) is a pinch-and-move. */
export function flickDelta(main: ChiselMain): vec3 {
  const fwd = camForward(main)
  return new vec3(-fwd.z, 0, fwd.x).uniformScale(-30)
}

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

    // A flick puts the puzzle away: block and toolbar hide, the start hint returns.
    await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 6)
    await waitUntil(() => main.getState().activePuzzle === -1, 2000, () => "flick did not close the puzzle")
    s = main.getState()
    log(`FLICK closed: block=${s.blockVisible} hint=${main.startHint.isShowing()}`)
    expect(s.blockVisible).toBe(false)
    expect(main.startHint.isShowing()).toBe(true)

    // Its progress is kept.
    await pickStatue(ix, main, 0)
    expect(cubeState(main, 0, 0, main.blockController.getSize() - 1)).toBe(CUBE_CHISELLED)
    log("FLICK reopened: progress kept")
  }
}
