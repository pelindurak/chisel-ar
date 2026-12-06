// ChiselSolvedTitleScenario.ts — the bouncing 3D "Solved!" title.
// Auto-solves a puzzle (applySolution hook), presses Check with a real pinch, then checks that the title
// replaces the flat message, sits under the block (in the toolbar's place) facing the user and on screen, bounces, and hides
// when the statue flies home.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor} from "./ChiselLeafInteractor"
import {angleDeg, camPos, fmt, getMain, log, pickStatue, pressButton, recordSolvePhases, waitReady, waitSolved} from "./ChiselTestUtils"
import {yawTowardCamera} from "../Scripts/UIKitHelpers"

@component
export class ChiselSolvedTitleScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = parseInt(config?.get("puzzle") ?? "0")
    const title = main.solvedTitle
    expect(!!title).toBe(true)
    expect(title.getText()).toBe("Solved!")
    expect(main.getState().solvedTitleVisible).toBe(false)

    await pickStatue(ix, main, i)
    await sleep(800) // summon done; the toolbar follows the (unmoved) block
    const tb = main.toolbar.getTransform().getWorldPosition()
    log(`S1 toolbar before Check: world=${fmt(tb)} block=${fmt(main.getState().blockWorldPos)}`)
    const phases = recordSolvePhases(main)
    main.applySolution(0) // HOOK: auto-solve the block
    await sleep(100)
    await pressButton(ix, "check")
    // M6: "Solved!" bounces in when the colour wave reaches the top, about 1.9 s after Check.
    await waitUntil(() => main.getState().solvedTitleVisible, 3000, () => "Solved! title did not show after Check")
    await sleep(200)

    // Replaces the flat message.
    log(`S1 toast showing=${main.toast.isShowing()} text="${main.toast.getText()}"`)
    expect(main.toast.isShowing()).toBe(false)

    // In the toolbar's place under the block (the toolbar is hidden), facing the user.
    // Like the toolbar, it sits below a straight-ahead view: the screen position is logged, and only x is checked.
    const t = title.getTransform()
    const p = t.getWorldPosition()
    const block = main.getState().blockWorldPos
    const size = title.getSizeCm()
    const face = angleDeg(t.getWorldRotation(), yawTowardCamera(p, camPos()))
    const cam = main.cameraObject.getComponent("Component.Camera") as Camera
    const sc = cam.worldSpaceToScreenSpace(p)
    const top = cam.worldSpaceToScreenSpace(p.add(new vec3(0, size.y / 2, 0)))
    const lft = cam.worldSpaceToScreenSpace(p.add(new vec3(-size.x / 2, 0, 0)))
    const rgt = cam.worldSpaceToScreenSpace(p.add(new vec3(size.x / 2, 0, 0)))
    log(
      `S1 title=${fmt(p)} size=${size.x.toFixed(1)}x${size.y.toFixed(1)}cm block=${fmt(block)} below=${(block.y - p.y).toFixed(1)}cm ` +
        `faceErr=${face.toFixed(1)}deg screen centre=(${sc.x.toFixed(2)}, ${sc.y.toFixed(2)}) topY=${top.y.toFixed(2)} ` +
        `leftX=${lft.x.toFixed(2)} rightX=${rgt.x.toFixed(2)} (0..1 = on screen, y=0 top)`
    )
    expect(p.y < block.y).toBe(true)
    expect(main.toolbar.isVisible()).toBe(false)
    expect(face < 5).toBe(true)
    log(`S1 title to toolbar spot: ${p.distance(tb).toFixed(2)}cm`)
    expect(p.distance(tb) < 1).toBe(true)
    expect(lft.x > 0 && rgt.x < 1).toBe(true)

    // Bounces: letter heights change over time and stay within a 1.4-cube hop.
    const letters = (title as any).letterTs as Transform[]
    const rest = (title as any).rest as vec3[]
    expect(letters.length).toBe(7)
    let maxHop = 0
    let moved = 0
    const first: number[] = letters.map((l) => l.getLocalPosition().y)
    for (let k = 0; k < 6; k++) {
      await sleep(100)
      letters.forEach((l, j) => {
        const y = l.getLocalPosition().y
        maxHop = Math.max(maxHop, y - rest[j].y)
        if (Math.abs(y - first[j]) > 0.01) moved++
      })
    }
    log(`S1 bounce maxHop=${maxHop.toFixed(2)}cm moved=${moved} phases so far=${phases.join(",")}`)
    expect(moved > 0).toBe(true)
    expect(maxHop <= 1.4 * title.cellCm + 0.01).toBe(true)

    // Hidden once the statue flies home, and stays hidden after the solve.
    await waitUntil(() => phases.indexOf("merged") >= 0, 10000, () => "solve never reached merged")
    await sleep(50)
    log(`S1 after merged: visible=${main.getState().solvedTitleVisible}`)
    expect(main.getState().solvedTitleVisible).toBe(false)
    await waitSolved(main, i)
    expect(main.getState().solvedTitleVisible).toBe(false)
    expect(main.getState().statueSolved[i]).toBe(true)
    log(`S1 ${PUZZLES[i].id} solved; Solved! title shown and hidden as expected`)
  }
}
