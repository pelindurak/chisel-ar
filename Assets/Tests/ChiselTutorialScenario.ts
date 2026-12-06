// ChiselTutorialScenario.ts — LEAF scenario: the whole tutorial, step by step (helpers shared with ChiselTutorialExitScenario).
// Input: real InteractionKit pinches on the tutorial statue, toolbar buttons, card buttons and tutorial
// cubes via ChiselLeafInteractor. No hooks are used to make progress; state is read through getState().

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselMain} from "../Scripts/ChiselMain"
import {CUBE_CHISELLED, CUBE_MARKED, CUBE_PRESENT, cubeIndex} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {emptyAim, flickDelta} from "./ChiselFlickScenario"
import {blockInteractable, camForward, camPos, fmt, getMain, interactable, log, pickStatue, pinchCube, pressButton, waitReady} from "./ChiselTestUtils"

export function tutCube(main: ChiselMain, x: number, y: number, z: number): number {
  const cubes = (main as any).tutState.activeCubes() as Uint8Array
  return cubes[cubeIndex(x, y, z, main.blockController.getSize())]
}

/**
 * The trophy goes on the first real surface the statue finder accepts. Wait for it; if the finder found
 * nothing in time, FALLBACK (setup only): place it through the public placeAt, in front of the camera.
 */
export async function ensureTutorialPlaced(main: ChiselMain, waitMs: number = 8000): Promise<void> {
  const t0 = getTime()
  while (!main.tutorialStatue.isSpawned() && (getTime() - t0) * 1000 < waitMs) await sleep(100)
  if (main.tutorialStatue.isSpawned()) return
  const fwd = camForward(main)
  const spot = camPos().add(fwd.uniformScale(100)).add(new vec3(fwd.z, 0, -fwd.x).uniformScale(-25)).add(new vec3(0, -45, 0))
  log(`FALLBACK: tutorial statue not placed by the surface finder within ${waitMs} ms; placeAt ${fmt(spot)}`)
  main.tutorialStatue.placeAt(spot)
  await sleep(100)
}

export async function startTutorial(ix: ChiselLeafInteractor, main: ChiselMain): Promise<void> {
  await ensureTutorialPlaced(main)
  await ix.trigger(interactable("Statue_tutorial"))
  await waitUntil(() => main.getState().tutorialActive, 3000, () => "tutorial did not start after pinching its statue")
  await settle(main)
}

/** Wait out the summon tween and the input lock. */
export async function settle(main: ChiselMain): Promise<void> {
  await waitUntil(() => !main.blockController.isSummoning(), 5000, () => "block still summoning")
  await sleep(700)
}

/** Wait for the tutorial to move on to step n (1-based). */
export async function waitStep(main: ChiselMain, n: number): Promise<void> {
  await waitUntil(() => main.getState().tutorialStep === n, 6000, () => `tutorial did not reach step ${n} (at ${main.getState().tutorialStep})`)
  await settle(main)
  log(`TUT step ${n}: ${main.getState().tutorialCardText.split("\n")[0]}`)
}

async function pinchRow(ix: ChiselLeafInteractor, main: ChiselMain, xs: number[], y: number, z: number): Promise<void> {
  for (const x of xs) {
    await pinchCube(ix, main, x, y, z)
  }
}

// ------------------------------------------------------------------ whole tutorial, step by step
@component
export class ChiselTutorialScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()

    await ensureTutorialPlaced(main) // the trophy, label and arrow show once it is on a surface
    let s = main.getState()
    expect(main.tutorialStatue.getLabelText()).toBe("Tutorial")
    expect(main.tutorialStatue.isLabelVisible()).toBe(true)
    expect(s.tutorialArrowVisible).toBe(true)
    await startTutorial(ix, main)
    s = main.getState()
    expect(s.tutorialStep).toBe(1)
    expect(s.tutorialCardVisible).toBe(true)
    expect(s.tutorialArrowVisible).toBe(false)
    log(`TUT step 1: ${s.tutorialCardText.split("\n")[0]}`)

    // 1 Chisel: pop the two glowing cubes
    await pinchRow(ix, main, [2, 0], 1, 1)
    await waitStep(main, 2)
    // 2 Mark
    await pressButton(ix, "mark")
    await pinchRow(ix, main, [2, 0], 1, 1)
    await waitStep(main, 3)
    // 3 Restore: the middle front-to-back line of the plate starts popped; one pinch on its front ghost brings all 3 back
    await pressButton(ix, "restore")
    await pinchCube(ix, main, 1, 1, 2)
    for (let z = 0; z < 3; z++) expect(tutCube(main, 1, 1, z)).toBe(CUBE_PRESENT)
    log("TUT restore: one pinch on the front ghost brought back the whole line")
    await waitStep(main, 4)
    // 4 Zero: pop the whole row (nearest end first)
    await pressButton(ix, "chisel")
    await pinchRow(ix, main, [3, 2, 1, 0], 1, 2)
    await waitStep(main, 5)
    // 5 Full row: mark all
    await pressButton(ix, "mark")
    await pinchRow(ix, main, [3, 2, 1, 0], 1, 2)
    await waitStep(main, 6)
    // 6 Plain 4 in 5: mark the middle three
    await pinchRow(ix, main, [3, 2, 1], 2, 2)
    await waitStep(main, 7)
    // 7 Circled 2 in 3: pop the middle, mark the ends
    await pressButton(ix, "chisel")
    await pinchCube(ix, main, 1, 1, 1)
    await pressButton(ix, "mark")
    await pinchRow(ix, main, [2, 0], 1, 1)
    await waitStep(main, 8)
    // 8 Squared 3 in 5: pop the gaps, mark the rest
    await pressButton(ix, "chisel")
    await pinchRow(ix, main, [3, 1], 2, 2)
    await pressButton(ix, "mark")
    await pinchRow(ix, main, [4, 2, 0], 2, 2)
    expect(tutCube(main, 2, 2, 2)).toBe(CUBE_MARKED)
    await waitStep(main, 9)
    // 9 Turn the block
    await pressButton(ix, "move")
    await ix.grabRoll(blockInteractable(), 60)
    log(`TUT turned ${main.getTutorialTurnDeg().toFixed(1)} deg`)
    await waitStep(main, 10)
    // 10 Lines cross: early Check only points at the card
    await pressButton(ix, "check")
    expect(main.getState().tutorialStep).toBe(10)
    await pressButton(ix, "chisel")
    await pinchCube(ix, main, 1, 2, 1)
    await pinchCube(ix, main, 0, 0, 1)
    await pinchCube(ix, main, 2, 0, 1)
    expect(tutCube(main, 1, 2, 1)).toBe(CUBE_CHISELLED)
    await waitStep(main, 11)
    // 11 Check: skipping it fills in the trophy and checks it, so the trophy is still earned
    await ix.trigger(interactable("TutorialButton_skip"))
    await waitUntil(() => main.isBusy(), 3000, () => "trophy solve did not start")
    // 12 Put it away: the solved trophy waits in front of the user until a flick
    await waitUntil(() => main.getState().tutorialStep === 12, 10000, () => `tutorial did not reach step 12 (at ${main.getState().tutorialStep})`)
    await waitUntil(() => main.solveAnimator.isWaiting(), 3000, () => "trophy is not waiting for the flick")
    s = main.getState()
    log(`TUT step 12: ${s.tutorialCardText.split("\n")[0]}`)
    expect(s.tutorialCardVisible).toBe(true)
    await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 90) // a slow pinch-and-move is not a flick
    await sleep(500)
    expect(main.solveAnimator.isWaiting()).toBe(true)
    expect(main.getState().tutorialDone).toBe(false)
    await ix.pinchMoveEmpty(emptyAim(main), flickDelta(main), 6)
    await waitUntil(() => !main.isBusy() && main.getState().tutorialDone, 8000, () => "flick did not send the trophy home")
    s = main.getState()
    log(`TUT done: active=${s.tutorialActive} statueSolved=${s.tutorialStatueSolved} arrow=${s.tutorialArrowVisible}`)
    expect(s.tutorialActive).toBe(false)
    expect(s.tutorialStatueSolved).toBe(true)
    expect(s.tutorialArrowVisible).toBe(false)
    expect(main.tutorialStatue.isLabelVisible()).toBe(false)
    expect(s.tutorialCardVisible).toBe(false)
    expect(main.startHint.isShowing()).toBe(true)
  }
}
