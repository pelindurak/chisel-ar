// ChiselVideoRulesScenario.ts — video 0:55–1:25: the rules. Turns the block to a plain number, a circled one, a
// squared one and a blank face, lighting up that line and holding on it. Log lines say which clue is in view,
// to time the overlay.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES, PuzzleDef} from "../Scripts/ChiselPuzzleData"
import {getClues} from "../Scripts/ChiselClues"
import {ATLAS_COLS, TILE_BLANK, cubeIndex} from "../Scripts/ChiselSceneContracts"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {angleDeg, getMain, log, pickStatue, pressButton, waitReady} from "./ChiselTestUtils"
import {RAD, paceOf, turnBlockTo} from "./ChiselVideoUtils"

interface ClueView {
  name: string
  n: [number, number, number]
  axis: number // 0 = turn about the block's grid X axis, 1 = its Y axis
  deg: number
}
const CLUE_VIEWS: ClueView[] = [
  {name: "front", n: [0, 0, 1], axis: 1, deg: 0},
  {name: "left side", n: [-1, 0, 0], axis: 1, deg: 90},
  {name: "right side", n: [1, 0, 0], axis: 1, deg: -90},
  {name: "top", n: [0, 1, 0], axis: 0, deg: 80},
  {name: "back", n: [0, 0, -1], axis: 1, deg: 180},
]
const KINDS = ["plain", "circle", "square", "blank"]

interface ClueLine {
  axis: number
  cells: number[]
  kind: number // index into KINDS
  count: number
  centre: number
}

function clueLines(def: PuzzleDef): ClueLine[] {
  const n = def.size
  const c = getClues(def)
  const out: ClueLine[] = []
  const m = (n - 1) / 2
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const r = Array.from({length: n}, (_, k) => k)
      const lines: [number, number, number[]][] = [
        [0, c.tileX[a + b * n], r.map((x) => cubeIndex(x, a, b, n))],
        [1, c.tileY[a + b * n], r.map((y) => cubeIndex(a, y, b, n))],
        [2, c.tileZ[a + b * n], r.map((z) => cubeIndex(a, b, z, n))],
      ]
      for (const [axis, tile, cells] of lines) {
        const kind = tile === TILE_BLANK ? 3 : Math.floor(tile / ATLAS_COLS)
        const count = tile === TILE_BLANK ? 0 : tile % ATLAS_COLS
        if (kind === 0 && count === 0) continue // a plain 0 is a poor example of "one group"
        out.push({axis, cells, kind, count, centre: Math.abs(a - m) + Math.abs(b - m)})
      }
    }
  }
  return out
}

@component
export class ChiselVideoRulesScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const pace = paceOf(config)
    const highlight = (config?.get("highlight") ?? "yes") === "yes"
    const want = config?.get("puzzle") ?? "auto"
    // auto: the puzzle that shows the most kinds of clue; the smaller one on a tie. No puzzle shows a squared clue
    // (only tutorial step 8 does: util_show_block tutorialStep=8), so this is the duck: plain, circle, blank.
    const kindsIn = (d: PuzzleDef) => KINDS.filter((_, k) => clueLines(d).some((l) => l.kind === k)).length
    let i = PUZZLES.findIndex((p) => p.id === want)
    if (want === "auto") {
      i = 0
      for (let k = 1; k < PUZZLES.length; k++) if (kindsIn(PUZZLES[k]) > kindsIn(PUZZLES[i])) i = k
    }
    if (i < 0) throw new Error(`unknown puzzle "${want}"`)
    const def = PUZZLES[i]
    const lines = clueLines(def)
    log(`VIDEO rules: ${def.id} shows ${KINDS.filter((_, k) => lines.some((l) => l.kind === k)).join(", ")}`)

    await pickStatue(ix, main, i)
    await pressButton(ix, "move")
    const tr = main.blockController.getTransform()
    const r0 = tr.getWorldRotation()
    const o = main.getCubeWorldPos(0, 0, 0)
    const ax0 = [main.getCubeWorldPos(1, 0, 0).sub(o).normalize(), main.getCubeWorldPos(0, 1, 0).sub(o).normalize()]
    const viewRot = (v: ClueView) => quat.angleAxis(v.deg * RAD, ax0[v.axis]).multiply(r0)
    log(`VIDEO rules: ${def.id}, block in view`)
    await sleep(2000 * pace)

    let view = CLUE_VIEWS[0]
    for (let k = 0; k < KINDS.length; k++) {
      // The nearest face (least turning) that shows this kind of clue; on it, the line nearest the middle.
      let best: {v: ClueView; l: ClueLine; cost: number} | null = null
      for (const v of CLUE_VIEWS) {
        for (const l of lines) {
          if (l.kind !== k || v.n[l.axis] === 0) continue
          const cost = angleDeg(viewRot(view), viewRot(v)) * 10 + l.centre * 5 - l.count
          if (!best || cost < best.cost) best = {v, l, cost}
        }
      }
      if (!best) {
        log(`VIDEO rules: ${def.id} has no ${KINDS[k]} clue, skipped`)
        continue
      }
      if (best.v !== view) {
        log(`VIDEO rules: turning to the ${best.v.name}`)
        await turnBlockTo(ix, main, viewRot(best.v), pace)
        view = best.v
        await sleep(500 * pace)
      }
      if (highlight) main.blockController.setHighlight(new Set<number>(best.l.cells))
      log(`VIDEO rules: ${KINDS[k]}${k < 3 ? " " + best.l.count : " face"} on the ${view.name} (hold)`)
      await sleep(3500 * pace)
      if (highlight) main.blockController.setHighlight(null)
      await sleep(400 * pace)
    }
    if (view !== CLUE_VIEWS[0]) await turnBlockTo(ix, main, r0, pace)
    await sleep(1500 * pace)
    log("VIDEO rules: done")
  }
}
