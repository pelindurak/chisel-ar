// ChiselVideoRoomScenario.ts — video 0:00–0:15 and 2:30–2:50: sets up the room for a hand-held pan
// (a scenario cannot move the preview camera). Waits up to 30 s for the statues to land on furniture in view.
// solved=yes: those statues are solved first, so they stand in colour. Ends with nothing open; then pan with
// WASD and right-drag.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {ensurePlaced, getMain, log, pickStatue, pressButton, waitReady, waitSolved} from "./ChiselTestUtils"
import {ensureTutorialPlaced} from "./ChiselTutorialScenario"

@component
export class ChiselVideoRoomScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    await ensureTutorialPlaced(main)
    // Give the surface finder time to put every statue on real furniture (its rules relax after 20 s); only a
    // statue still missing after that is dropped in front of the camera.
    const sil = main.silhouettes
    const t0 = getTime()
    while (sil.getPlacedCount() < PUZZLES.length && getTime() - t0 < 30) await sleep(250)
    log(`VIDEO room: ${sil.getPlacedCount()}/${PUZZLES.length} statues on furniture after ${(getTime() - t0).toFixed(0)} s`)
    // fallback=yes drops the missing ones in a row in front of the camera; otherwise they appear on furniture as
    // the camera pans (the surface finder only uses surfaces in view).
    if ((config?.get("fallback") ?? "no") === "yes") for (let i = 0; i < PUZZLES.length; i++) await ensurePlaced(main, i, 0)
    const missing = PUZZLES.filter((_, i) => !sil.isPlaced(i)).map((p) => p.id)
    if (missing.length > 0) log(`VIDEO room: not placed yet (they appear as you look around): ${missing.join(", ")}`)
    if ((config?.get("solved") ?? "no") === "yes") {
      for (let i = 0; i < PUZZLES.length; i++) {
        if (!sil.isPlaced(i)) continue
        await pickStatue(ix, main, i)
        main.applySolution(0) // HOOK: fill in the solution
        await pressButton(ix, "check")
        await waitSolved(main, i, ix)
        log(`VIDEO room: ${PUZZLES[i].id} solved and home`)
      }
    }
    log("VIDEO room: ready, start recording and pan with WASD + right-drag")
  }
}
