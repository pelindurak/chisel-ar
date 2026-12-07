// ChiselSolveDemoScenario.ts — demo: a player solves a whole puzzle by hand, step by step, for a video.
// Not a brief criterion; it is meant to be watched in Preview.
// Flow: pick the statue -> Mark the front cubes that stay -> Chisel every cube the eye can reach, one by one,
// nearest first -> when nothing more is reachable, Move mode and turn the block (wrist-sized turns) to the face
// that reaches the most remaining cubes -> Chisel again -> ... -> turn it back to the front, set it back in
// place -> Check -> the solved figure waits, a flick sends it home.
// Every chisel is a real pinch aimed from the eye at that cube; before each one the game's own voxel picker
// (pickVoxel) confirms the ray hits that cube first, so a cube of the figure is never chiselled.
// No applySolution hook: the solve is all real input.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {getClues} from "../Scripts/ChiselClues"
import {CUBE_CHISELLED, CUBE_MARKED, CUBE_PRESENT, CUBE_VOID, cubeIndex} from "../Scripts/ChiselSceneContracts"
import {pickVoxel} from "../Scripts/ChiselVoxelPick"
import {ChiselMain} from "../Scripts/ChiselMain"
import {ChiselLeafInteractor, HandKey} from "./ChiselLeafInteractor"
import {
  angleDeg,
  blockInteractable,
  camForward,
  camPos,
  cubeState,
  flickAway,
  getMain,
  log,
  pickStatue,
  pinchCube,
  pressButton,
  recordSolvePhases,
  waitReady,
} from "./ChiselTestUtils"

const RAD = Math.PI / 180

interface Cell {
  x: number
  y: number
  z: number
}

/** A face to show the user: which grid axis to turn about (from the front view) and by how much. */
interface View {
  name: string
  /** Outward grid normal of the face. */
  n: [number, number, number]
  /** 0 = turn about the block's grid X axis, 1 = its Y axis (as they were in the front view). */
  axis: number
  deg: number
}

// Turning the front view by `deg` about `axis` brings face `n` to face the user (right-handed: +90 about Y
// takes -X to +Z, +90 about X takes +Y to +Z).
const VIEWS: View[] = [
  {name: "front", n: [0, 0, 1], axis: 1, deg: 0},
  {name: "left side", n: [-1, 0, 0], axis: 1, deg: 90},
  {name: "right side", n: [1, 0, 0], axis: 1, deg: -90},
  {name: "back", n: [0, 0, -1], axis: 1, deg: 180},
  {name: "top", n: [0, 1, 0], axis: 0, deg: 75},
  {name: "bottom", n: [0, -1, 0], axis: 0, deg: -75},
]

@component
export class ChiselSolveDemoScenario extends Scenario {
  async run(config?: ScenarioConfig): Promise<void> {
    const main = getMain()
    await waitReady(main)
    const ix = new ChiselLeafInteractor()
    const id = config?.get("puzzle") ?? "apple"
    const i = PUZZLES.findIndex((p) => p.id === id)
    if (i < 0) throw new Error(`unknown puzzle "${id}"; one of ${PUZZLES.map((p) => p.id).join(", ")}`)
    const pace = (config?.get("pace") ?? "normal") === "slow" ? 1.6 : 1
    const sec = (ms: number) => ms * pace
    const def = PUZZLES[i]
    const n = def.size
    const solution = getClues(def).solution

    log(`SOLVE DEMO start: ${def.id} ${n}^3, pace ${pace === 1 ? "normal" : "slow"}`)
    await pickStatue(ix, main, i)
    expect(main.getState().activePuzzle).toBe(i)
    expect(main.getState().chiselledCount).toBe(0)
    await sleep(sec(900))

    const block = main.blockController
    const tr = block.getTransform()
    const c0 = tr.getWorldPosition()
    const r0 = tr.getWorldRotation()
    // The block's grid axes in the front view: the turns to each face are about these.
    const ax0 = gridAxes(main)
    const fwd = camForward(main)
    const toMe = fwd.uniformScale(-1)

    const toChisel: Cell[] = []
    forEachCell(n, (c) => {
      const k = cubeIndex(c.x, c.y, c.z, n)
      if (solution[k] !== 1 && cubeState(main, c.x, c.y, c.z) !== CUBE_VOID) toChisel.push(c)
    })
    const left = () => toChisel.filter((c) => cubeState(main, c.x, c.y, c.z) === CUBE_PRESENT)
    log(`SOLVE DEMO ${toChisel.length} cubes to chisel, ${n * n * n - toChisel.length} stay`)

    // ---- 1. Mark the cubes on the front that stay (what the clues prove), up to 4, nearest the middle first.
    await pressButton(ix, "mark")
    expect(main.getState().mode).toBe("mark")
    await sleep(sec(500))
    const mid = (n - 1) / 2
    const keep: Cell[] = []
    forEachCell(n, (c) => {
      if (c.z === n - 1 && solution[cubeIndex(c.x, c.y, c.z, n)] === 1 && reaches(main, c)) keep.push(c)
    })
    keep.sort((a, b) => Math.abs(a.x - mid) + Math.abs(a.y - mid) - (Math.abs(b.x - mid) + Math.abs(b.y - mid)))
    for (const c of keep.slice(0, 4)) {
      await pinchCube(ix, main, c.x, c.y, c.z)
      expect(cubeState(main, c.x, c.y, c.z)).toBe(CUBE_MARKED)
      log(`SOLVE DEMO marked (${c.x},${c.y},${c.z}): it stays`)
      await sleep(sec(450))
    }
    const marked = main.getState().markedCount

    // ---- 2+. Chisel what the eye reaches; turn the block when nothing more is reachable.
    await pressButton(ix, "chisel")
    expect(main.getState().mode).toBe("chisel")
    await sleep(sec(500))

    let view = VIEWS[0]
    let pulledCloser = false
    const tried = new Set<string>()
    for (let round = 0; round < 10 && left().length > 0; round++) {
      const popped = await this.chiselReachable(main, ix, left, sec)
      log(`SOLVE DEMO ${view.name}: chiselled ${popped}, ${left().length} left`)
      if (left().length === 0) break
      if (popped > 0) tried.clear()
      tried.add(view.name)

      // The face whose straight lines reach the most of the remaining cubes.
      let best: View | null = null
      let bestCount = 0
      for (const v of VIEWS) {
        if (tried.has(v.name)) continue
        const count = left().filter((c) => lineClear(main, c, v.n)).length
        if (count > bestCount) {
          best = v
          bestCount = count
        }
      }
      if (!best) {
        throw new Error(`no face reaches the ${left().length} cubes left: ${JSON.stringify(left())}`)
      }
      log(`SOLVE DEMO turning to the ${best.name}: reaches ${bestCount} of ${left().length}`)

      await pressButton(ix, "move")
      expect(main.getState().manipulationEnabled).toBe(true)
      await sleep(sec(400))
      const axis = best.axis === 0 ? ax0.x : ax0.y
      const target = quat.angleAxis(best.deg * RAD, axis).multiply(r0)
      // The first turn also brings the block a little closer and up, as a person lifts what they inspect.
      const lift = pulledCloser ? vec3.zero() : toMe.uniformScale(4).add(vec3.up().uniformScale(1.5))
      pulledCloser = true
      await this.turnTo(ix, main, target, lift, sec)
      view = best

      await pressButton(ix, "chisel")
      expect(main.getState().mode).toBe("chisel")
      await sleep(sec(500))
    }
    expect(left().length).toBe(0)
    expect(main.getState().chiselledCount).toBe(toChisel.length)
    expect(main.getState().markedCount).toBe(marked)
    log(`SOLVE DEMO all ${toChisel.length} cubes chiselled`)

    // ---- Back to the front, back where it was, for a last look before Check.
    if (angleDeg(tr.getWorldRotation(), r0) > 3 || tr.getWorldPosition().distance(c0) > 2) {
      await pressButton(ix, "move")
      await sleep(sec(400))
      await this.turnTo(ix, main, r0, c0.sub(tr.getWorldPosition()), sec)
      log(`SOLVE DEMO back to the front: ${angleDeg(tr.getWorldRotation(), r0).toFixed(1)} deg, ${tr.getWorldPosition().distance(c0).toFixed(1)} cm from the start`)
      expect(angleDeg(tr.getWorldRotation(), r0)).toBeLessThan(8)
    }
    await sleep(sec(1200))

    // ---- Check: solved, the figure rises in colour and waits; a flick sends it home.
    const phases = recordSolvePhases(main)
    await pressButton(ix, "check")
    await waitUntil(() => main.isBusy(), 3000, () => "solve did not start after Check")
    expect(main.getState().solved[i]).toBe(true)
    expect(main.getState().wrongCount).toBe(0)
    log("SOLVE DEMO Check: no wrong cubes, solved")
    await waitUntil(() => main.solveAnimator.isWaiting(), 10000, () => `solved figure never waited; phases=${JSON.stringify(phases)}`)
    await sleep(sec(2500)) // let the coloured figure be seen (the flick tip comes at 6 s)
    await flickAway(ix, main)
    await waitUntil(() => !main.isBusy() && main.getState().statueSolved[i] === true, 15000, () => `solve did not finish; phases=${JSON.stringify(phases)}`)
    const s = main.getState()
    log(`SOLVE DEMO end: phases=${JSON.stringify(phases)} statueSolved=${s.statueSolved[i]}`)
    expect(JSON.stringify(phases)).toBe(JSON.stringify(["rise", "numbers_hidden", "upright", "merged", "arrived"]))
    expect(s.statueSolved[i]).toBe(true)
    expect(s.blockVisible).toBe(false)
    await sleep(sec(1500))
  }

  /** Chisels, one pinch at a time, every remaining cube the eye can reach; nearest first. Returns how many. */
  private async chiselReachable(main: ChiselMain, ix: ChiselLeafInteractor, left: () => Cell[], sec: (ms: number) => number): Promise<number> {
    let popped = 0
    for (;;) {
      const eye = camPos()
      const next = left()
        .filter((c) => reaches(main, c))
        .sort((a, b) => main.getCubeWorldPos(a.x, a.y, a.z).distance(eye) - main.getCubeWorldPos(b.x, b.y, b.z).distance(eye))[0]
      if (!next) return popped
      const before = main.getState().chiselledCount
      await pinchCube(ix, main, next.x, next.y, next.z)
      expect(cubeState(main, next.x, next.y, next.z)).toBe(CUBE_CHISELLED)
      expect(main.getState().chiselledCount).toBe(before + 1)
      popped++
      log(`SOLVE DEMO chiselled (${next.x},${next.y},${next.z})`)
      await sleep(sec(420))
    }
  }

  /** Turns the block to world rotation `target` in wrist-sized grabs (60 deg at most), moving it by `move` overall. */
  private async turnTo(ix: ChiselLeafInteractor, main: ChiselMain, target: quat, move: vec3, sec: (ms: number) => number): Promise<void> {
    const tr = main.blockController.getTransform()
    const total = angleDeg(tr.getWorldRotation(), target)
    const grabs = Math.max(1, Math.ceil(total / 60))
    for (let g = 0; g < grabs; g++) {
      const cur = tr.getWorldRotation()
      const delta = target.multiply(cur.invert())
      const part = 1 / (grabs - g)
      const turn = quat.slerp(quat.quatIdentity(), delta, part)
      const keys: HandKey[] = [
        {sec: sec(200) / 1000},
        {sec: sec(950) / 1000, turn: turn, move: move.uniformScale(1 / grabs)},
        {sec: sec(450) / 1000},
      ]
      await ix.grabPath(blockInteractable(), keys, {pivot: tr.getWorldPosition(), seed: 11 + g})
      await sleep(100)
      log(`SOLVE DEMO turn ${g + 1}/${grabs}: ${angleDeg(tr.getWorldRotation(), target).toFixed(1)} deg from the goal`)
      if (g < grabs - 1) await sleep(sec(380)) // the hand opens and grips again
    }
    expect(angleDeg(tr.getWorldRotation(), target)).toBeLessThan(10)
    await sleep(sec(300))
  }
}

function forEachCell(n: number, f: (c: Cell) => void): void {
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f({x, y, z})
}

/** The block's grid axes in world space (unit length), from its cube centres. */
function gridAxes(main: ChiselMain): {x: vec3; y: vec3; z: vec3} {
  const o = main.getCubeWorldPos(0, 0, 0)
  return {
    x: main.getCubeWorldPos(1, 0, 0).sub(o).normalize(),
    y: main.getCubeWorldPos(0, 1, 0).sub(o).normalize(),
    z: main.getCubeWorldPos(0, 0, 1).sub(o).normalize(),
  }
}

function solid(main: ChiselMain, n: number): (k: number) => boolean {
  const cubes = (main as any).state.activeCubes() as Uint8Array
  return (k: number) => cubes[k] !== CUBE_CHISELLED && cubes[k] !== CUBE_VOID
}

/** True if a pinch ray from the eye at cube c's centre hits c first (the game's own voxel picker decides). */
function reaches(main: ChiselMain, c: Cell): boolean {
  const n = main.blockController.getSize()
  const o = main.getCubeWorldPos(0, 0, 0)
  const ex = main.getCubeWorldPos(1, 0, 0).sub(o)
  const ey = main.getCubeWorldPos(0, 1, 0).sub(o)
  const ez = main.getCubeWorldPos(0, 0, 1).sub(o)
  const toGrid = (v: vec3) => new vec3(v.dot(ex) / ex.lengthSquared, v.dot(ey) / ey.lengthSquared, v.dot(ez) / ez.lengthSquared)
  const eye = camPos()
  const origin = toGrid(eye.sub(o)).add(new vec3(0.5, 0.5, 0.5))
  const dir = toGrid(main.getCubeWorldPos(c.x, c.y, c.z).sub(eye))
  const hit = pickVoxel(origin, dir, n, solid(main, n))
  return hit !== null && hit.x === c.x && hit.y === c.y && hit.z === c.z
}

/** True if the straight grid line from cube c out through face normal `nrm` has nothing solid on it. */
function lineClear(main: ChiselMain, c: Cell, nrm: [number, number, number]): boolean {
  const n = main.blockController.getSize()
  const isSolid = solid(main, n)
  let x = c.x + nrm[0]
  let y = c.y + nrm[1]
  let z = c.z + nrm[2]
  while (x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < n) {
    if (isSolid(cubeIndex(x, y, z, n))) return false
    x += nrm[0]
    y += nrm[1]
    z += nrm[2]
  }
  return true
}
