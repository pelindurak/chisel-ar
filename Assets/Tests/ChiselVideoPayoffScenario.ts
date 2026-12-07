// ChiselVideoPayoffScenario.ts — video 2:05–2:30: a correct Check. Numbers fade, cubes merge, colour sweeps up,
// "Solved!" bounces; a flick sends it home with a dust puff.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {flickAway, getMain, log, pickStatue, pressButton, waitReady} from "./ChiselTestUtils"
import {puzzleIndex} from "./ChiselVideoUtils"

@component
export class ChiselVideoPayoffScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = puzzleIndex(config)
    await pickStatue(ix, main, i)
    main.applySolution(0) // HOOK: the block is shown already carved
    log("VIDEO payoff: carved block, Check in 3 s")
    await sleep(3000)
    await pressButton(ix, "check")
    await waitUntil(() => main.solveAnimator.isWaiting(), 15000, () => "solved figure never waited")
    await sleep(3500)
    await flickAway(ix, main)
    await waitUntil(() => !main.isBusy() && main.getState().statueSolved[i] === true, 15000, () => "did not fly home")
    await sleep(3000)
    log("VIDEO payoff: done")
  }
}
