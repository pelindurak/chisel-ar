// ChiselVideoPickScenario.ts — video 0:15–0:35: pinch a grey statue, the block flies in.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {ensurePlaced, getMain, log, pickStatue, waitReady} from "./ChiselTestUtils"
import {puzzleIndex} from "./ChiselVideoUtils"

@component
export class ChiselVideoPickScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = puzzleIndex(config)
    await ensurePlaced(main, i)
    log(`VIDEO pick: ${PUZZLES[i].id} in 3 s`)
    await sleep(3000)
    await pickStatue(ix, main, i)
    await sleep(5000)
    log("VIDEO pick: done")
  }
}
