// ChiselRotateDemoScenario.ts — demo: a player turns a puzzle block by hand in Move mode, the way a person
// inspects a held object. Not a brief criterion; it is meant to be watched in Preview 1.
// The hand turns at most about 65 degrees per pinch (a wrist's comfortable range) and re-grabs to keep turning,
// eases in and out, overshoots a little and settles, pulls the block slightly closer, drifts a few cm as it
// turns, and sways faintly.
// Checks: each pinch turns the block by the planned amount, the block stays near where it was, cubes are
// untouched, and the last two pinches bring it back to its starting pose. The block is left open.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {ChiselLeafInteractor, HandKey} from "./ChiselLeafInteractor"
import {angleDeg, blockInteractable, camForward, getMain, log, pickStatue, pressButton, waitReady} from "./ChiselTestUtils"

const RAD = Math.PI / 180

function quatAngleDeg(q: quat): number {
  return (2 * Math.acos(Math.min(1, Math.abs(q.w)))) / RAD
}

@component
export class ChiselRotateDemoScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const i = parseInt(config?.get("puzzle") ?? "0")
    const pace = (config?.get("pace") ?? "normal") === "slow" ? 1.6 : 1
    const sec = (s: number) => s * pace

    await pickStatue(ix, main, i)
    await sleep(sec(500))
    await pressButton(ix, "move")
    expect(main.getState().manipulationEnabled).toBe(true)
    await sleep(sec(400))

    const block = main.blockController
    const tr = block.getTransform()
    const c0 = tr.getWorldPosition()
    const r0 = tr.getWorldRotation()
    const chiselled0 = main.getState().chiselledCount
    const marked0 = main.getState().markedCount

    // Axes as the player sees them: up, and the level "right" of the view.
    const fwd = camForward(main)
    const up = vec3.up()
    const right = new vec3(-fwd.z, 0, fwd.x)
    const toMe = fwd.uniformScale(-1)
    // yaw > 0 brings the block's left side into view; pitch > 0 tips its top toward the player.
    const turn = (yaw: number, pitch: number) => quat.angleAxis(pitch * RAD, right).multiply(quat.angleAxis(yaw * RAD, up))

    // Furthest the block's centre gets from where it started, sampled every frame.
    let maxDrift = 0
    let sampling = true
    const sampler = (async () => {
      while (sampling) {
        maxDrift = Math.max(maxDrift, tr.getWorldPosition().distance(c0))
        await nextFrame()
      }
    })()

    let seed = 1
    const grab = async (label: string, keys: HandKey[]) => {
      const before = tr.getWorldRotation()
      const timed = keys.map((k) => ({sec: sec(k.sec), turn: k.turn, move: k.move}))
      const planned = await ix.grabPath(blockInteractable(), timed, {pivot: tr.getWorldPosition(), seed: seed++})
      await sleep(100)
      const want = quatAngleDeg(planned)
      const got = angleDeg(before, tr.getWorldRotation())
      log(`DEMO ${label}: turned ${got.toFixed(1)} deg (planned ${want.toFixed(1)}), centre ${tr.getWorldPosition().distance(c0).toFixed(1)} cm from start`)
      expect(Math.abs(got - want)).toBeLessThan(5)
    }
    // The pause while the hand opens and moves back to grip again.
    const regrip = (ms: number) => sleep(sec(ms))

    log(`DEMO start: ${PUZZLES[i].id}, pace ${pace === 1 ? "normal" : "slow"}`)

    // 1. Pinch, lift it a touch and pull it closer, turn to see the left side; overshoot a little and settle.
    // The hand drifts as it turns: the block slides a little the way it turns and rises slightly,
    // then eases back a bit as the turn settles.
    const at = (me: number, u: number, r: number) => toMe.uniformScale(me).add(up.uniformScale(u)).add(right.uniformScale(r))
    await grab("look at the left side", [
      {sec: 0.25, move: at(1, 0.5, 0)},
      {sec: 0.85, turn: turn(66, 6), move: at(4, 2, 2.5)},
      {sec: 0.3, turn: turn(62, 6), move: at(4, 1.6, 2)},
      {sec: 0.8},
    ])
    await regrip(350)

    // 2. Re-grab and keep turning the same way, round toward the back.
    await grab("keep turning toward the back", [
      {sec: 0.2},
      {sec: 0.9, turn: turn(58, 0), move: at(0.5, 0.6, 1.8)},
      {sec: 0.25, turn: turn(55, 0), move: at(0.5, 0.4, 1.5)},
      {sec: 0.8},
    ])
    await regrip(400)

    // 3. Tip the top toward the eyes to read the top numbers, with a small corrective twist.
    await grab("tip the top toward me", [
      {sec: 0.2},
      {sec: 0.8, turn: turn(-8, 38), move: at(1.5, 2, -0.8)},
      {sec: 0.25, turn: turn(-6, 35), move: at(1.2, 1.6, -0.6)},
      {sec: 0.9},
    ])
    await regrip(450)

    // 4-5. Bring it back to how it was, in two wrist-sized turns, and set it back in place.
    for (const [label, part] of [["turn it back, first half", 0.5], ["turn it back, second half", 1]] as [string, number][]) {
      const back = r0.multiply(tr.getWorldRotation().invert())
      const home = c0.sub(tr.getWorldPosition())
      const t = quat.slerp(quat.quatIdentity(), back, part)
      await grab(label, [
        {sec: 0.2},
        {sec: 1.0, turn: t, move: home.uniformScale(part)},
        {sec: 0.5},
      ])
      if (part < 1) await regrip(350)
    }

    sampling = false
    await sampler

    const endAngle = angleDeg(r0, tr.getWorldRotation())
    const endDist = tr.getWorldPosition().distance(c0)
    log(`DEMO end: ${endAngle.toFixed(1)} deg and ${endDist.toFixed(1)} cm from the start pose; furthest ${maxDrift.toFixed(1)} cm`)
    expect(endAngle).toBeLessThan(5)
    expect(endDist).toBeLessThan(2.5)
    expect(maxDrift).toBeLessThan(10)
    expect(main.getState().chiselledCount).toBe(chiselled0)
    expect(main.getState().markedCount).toBe(marked0)
    expect(main.getState().activePuzzle).toBe(i)
  }
}
