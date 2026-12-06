// ChiselInspectScenario.ts — LEAF scenario: picking a solved statue brings its finished figure out to look at.
// No toolbar; pinch and drag moves and turns it (like Move mode); cubes can't be changed; a flick puts it back.
// The figure is turned with natural hand movement (grabPath: eased, faint sway, re-grips), like the d1 demo.
// Input: real InteractionKit pinches via ChiselLeafInteractor. Hook: applySolution() to solve quickly.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {ChiselLeafInteractor, HandKey} from "./ChiselLeafInteractor"
import {
  angleDeg,
  blockInteractable,
  camForward,
  flickAway,
  getMain,
  log,
  pickStatue,
  pinchCube,
  pressButton,
  waitReady,
  waitSolved,
} from "./ChiselTestUtils"

const RAD = Math.PI / 180

function quatAngleDeg(q: quat): number {
  return (2 * Math.acos(Math.min(1, Math.abs(q.w)))) / RAD
}

@component
export class ChiselInspectScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()

    // Solve puzzle 0 and send it home.
    await pickStatue(ix, main, 0)
    main.applySolution(0)
    await pressButton(ix, "check")
    await waitSolved(main, 0, ix)

    // Pick the solved statue: its coloured figure comes out, no toolbar, numbers off, Move-style grab on.
    await pickStatue(ix, main, 0)
    let s = main.getState()
    const cubes0 = s.presentCount
    log(`INSPECT open: active=${s.activePuzzle} inspecting=${main.isInspecting()} toolbar=${main.toolbar.isVisible()} numbers=${s.numbersVisible} grab=${s.manipulationEnabled} hint=${main.startHint.isShowing()}`)
    expect(main.isInspecting()).toBe(true)
    expect(s.blockVisible).toBe(true)
    expect(main.toolbar.isVisible()).toBe(false)
    expect(s.numbersVisible).toBe(false)
    expect(s.manipulationEnabled).toBe(true)
    expect(main.startHint.isShowing()).toBe(false)

    // Turn it by hand like a player looking it over (eased, slightly shaky, re-gripping between wrist-sized turns,
    // as in the d1 demo); then pull it a little closer. Each turn must match the hand's plan.
    const tr = main.blockController.getTransform()
    const c0 = tr.getWorldPosition()
    const fwd = camForward(main)
    const up = vec3.up()
    const right = new vec3(-fwd.z, 0, fwd.x)
    const toMe = fwd.uniformScale(-1)
    const turn = (yaw: number, pitch: number) => quat.angleAxis(pitch * RAD, right).multiply(quat.angleAxis(yaw * RAD, up))
    const at = (me: number, u: number, r: number) => toMe.uniformScale(me).add(up.uniformScale(u)).add(right.uniformScale(r))
    let seed = 1
    const grab = async (label: string, keys: HandKey[]) => {
      const before = tr.getWorldRotation()
      const planned = await ix.grabPath(blockInteractable(), keys, {pivot: tr.getWorldPosition(), seed: seed++})
      await sleep(100)
      const want = quatAngleDeg(planned)
      const got = angleDeg(before, tr.getWorldRotation())
      log(`INSPECT ${label}: turned ${got.toFixed(1)} deg (planned ${want.toFixed(1)}), centre ${tr.getWorldPosition().distance(c0).toFixed(1)} cm from start`)
      expect(Math.abs(got - want)).toBeLessThan(5)
      expect(got).toBeGreaterThan(want * 0.5) // it really turned (not just held still)
    }

    await grab("look at the side", [
      {sec: 0.25, move: at(1, 0.5, 0)},
      {sec: 0.85, turn: turn(60, 5), move: at(3, 1.5, 2)},
      {sec: 0.3, turn: turn(56, 5), move: at(3, 1.2, 1.6)},
      {sec: 0.6},
    ])
    await sleep(350) // the hand opens and grips again
    await grab("tip the top toward me and pull it closer", [
      {sec: 0.2},
      {sec: 0.9, turn: turn(-6, 36), move: at(8, 2, -1)},
      {sec: 0.25, turn: turn(-5, 33), move: at(8, 1.6, -0.8)},
      {sec: 0.6},
    ])
    const pulled = tr.getWorldPosition().distance(c0)
    expect(pulled).toBeGreaterThan(5)
    await sleep(350)
    await grab("turn it to face me again", [
      {sec: 0.2},
      {sec: 1.0, turn: turn(-45, -20), move: at(0, -1, 0)},
      {sec: 0.5},
    ])

    // A pinch on it changes no cube, and Check does nothing.
    await pinchCube(ix, main, 1, 1, 2)
    expect(main.getState().presentCount).toBe(cubes0)
    expect(main.check().wrong).toBe(-1)

    // A flick puts it back; it stays solved.
    await flickAway(ix, main)
    await waitUntil(() => main.getState().activePuzzle === -1 && !main.isBusy(), 3000, () => "flick did not put the figure back")
    s = main.getState()
    log(`INSPECT closed: block=${s.blockVisible} inspecting=${main.isInspecting()} solved=${s.statueSolved[0]} hint=${main.startHint.isShowing()}`)
    expect(s.blockVisible).toBe(false)
    expect(main.isInspecting()).toBe(false)
    expect(s.statueSolved[0]).toBe(true)
    expect(main.startHint.isShowing()).toBe(true)

    // An unsolved puzzle still opens normally, with the toolbar.
    await pickStatue(ix, main, 1)
    expect(main.isInspecting()).toBe(false)
    expect(main.toolbar.isVisible()).toBe(true)
    log("INSPECT then unsolved puzzle: toolbar back")
  }
}
