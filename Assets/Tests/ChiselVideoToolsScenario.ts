// ChiselVideoToolsScenario.ts — video 1:25–2:05: the tools, one at a time on the little house: Chisel, Mark,
// Restore, Move, then a Check that finds 2 wrong cubes. Log lines name each tool as it is used, to time the labels.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {camForward, getMain, log, pickStatue, pinchCube, pressButton, waitReady} from "./ChiselTestUtils"
import {RAD, paceOf, turnBlock, turnBlockTo} from "./ChiselVideoUtils"

@component
export class ChiselVideoToolsScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const pace = paceOf(config)
    const hold = (ms: number) => sleep(ms * pace)
    const i = PUZZLES.findIndex((p) => p.id === "house")
    await pickStatue(ix, main, i)
    await hold(1500)

    log("VIDEO tools: Chisel")
    await pressButton(ix, "chisel")
    await hold(700)
    await pinchCube(ix, main, 1, 1, 2)
    await hold(900)
    await pinchCube(ix, main, 1, 1, 1)
    await hold(1500)

    log("VIDEO tools: Mark")
    await pressButton(ix, "mark")
    await hold(700)
    await pinchCube(ix, main, 0, 2, 2)
    await hold(900)
    await pinchCube(ix, main, 2, 2, 2)
    await hold(1500)

    log("VIDEO tools: Restore")
    await pressButton(ix, "restore")
    await hold(1200) // the ghosts show
    await pinchCube(ix, main, 1, 1, 2) // brings back the whole front-to-back line
    await hold(1800)

    log("VIDEO tools: Move")
    await pressButton(ix, "move")
    await hold(700)
    const fwd = camForward(main)
    const right = new vec3(-fwd.z, 0, fwd.x)
    const turn = (yaw: number, pitch: number) => quat.angleAxis(pitch * RAD, right).multiply(quat.angleAxis(yaw * RAD, vec3.up()))
    const r0 = main.blockController.getTransform().getWorldRotation()
    await turnBlock(ix, main, turn(55, 8), pace, 3)
    await hold(900)
    await turnBlock(ix, main, turn(-20, 30), pace, 4)
    await hold(900)
    await turnBlockTo(ix, main, r0, pace)
    await hold(1500)

    // The block jumps to an almost-solved state here: cut on this log line.
    log("VIDEO tools: CUT, nearly solved block with 2 wrong cubes")
    main.applySolution(2) // HOOK
    await hold(2500)
    log("VIDEO tools: Check")
    await pressButton(ix, "check")
    await hold(4000)
    log(`VIDEO tools: done, toast "${main.toast.getText()}"`)
  }
}
