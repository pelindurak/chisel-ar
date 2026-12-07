// ChiselVideoTutorialScenario.ts — video 0:35–0:55: the Tutorial trophy and its arrow, then the "Step 1 of 12" card.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {getMain, log, waitReady} from "./ChiselTestUtils"
import {ensureTutorialPlaced, startTutorial} from "./ChiselTutorialScenario"

@component
export class ChiselVideoTutorialScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    await ensureTutorialPlaced(main)
    log("VIDEO tutorial: trophy and arrow, 5 s")
    await sleep(5000)
    await startTutorial(ix, main)
    log("VIDEO tutorial: step 1 card, 8 s")
    await sleep(8000)
    log("VIDEO tutorial: done")
  }
}
