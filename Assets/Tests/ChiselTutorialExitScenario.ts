// ChiselTutorialExitScenario.ts — LEAF scenario: skip steps, abandon the tutorial, its progress resets.
// Input: real InteractionKit pinches via ChiselLeafInteractor; state read through getState().

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {CUBE_CHISELLED} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {getMain, interactable, log, pickStatue, pinchCube, waitReady} from "./ChiselTestUtils"
import {startTutorial, tutCube, waitStep} from "./ChiselTutorialScenario"

// ------------------------------------------------------------------ skip a step, abandon, progress resets
@component
export class ChiselTutorialExitScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    await startTutorial(ix, main)

    await pinchCube(ix, main, 2, 1, 1) // some progress on step 1
    expect(tutCube(main, 2, 1, 1)).toBe(CUBE_CHISELLED)
    await ix.trigger(interactable("TutorialButton_skip"))
    await waitStep(main, 2)
    await ix.trigger(interactable("TutorialButton_skip"))
    await waitStep(main, 3)

    await ix.trigger(interactable("TutorialButton_exit"))
    await waitUntil(() => !main.getState().tutorialActive, 3000, () => "tutorial did not exit")
    let s = main.getState()
    log(`TUT exit: block=${s.blockVisible} card=${s.tutorialCardVisible} arrow=${s.tutorialArrowVisible} hint=${main.startHint.isShowing()}`)
    expect(s.blockVisible).toBe(false)
    expect(s.tutorialCardVisible).toBe(false)
    expect(s.tutorialArrowVisible).toBe(true)
    expect(main.startHint.isShowing()).toBe(true)

    // Starting again begins at step 1 with a fresh block.
    await startTutorial(ix, main)
    s = main.getState()
    log(`TUT restart: step=${s.tutorialStep} present=${s.presentCount} chiselled=${s.chiselledCount}`)
    expect(s.tutorialStep).toBe(1)
    expect(s.presentCount).toBe(3)
    expect(s.chiselledCount).toBe(0)

    // Picking a puzzle statue abandons the tutorial too.
    await pickStatue(ix, main, 0)
    s = main.getState()
    expect(s.tutorialActive).toBe(false)
    expect(s.tutorialCardVisible).toBe(false)
    log("TUT picking a statue abandoned the tutorial")
  }
}
