// ChiselSolveDemoScenario.ts — demo: a player solves a whole puzzle by hand, clue by clue, for a video.
// Not a brief criterion; it is meant to be watched in Preview.
// It solves like a person: it only uses the clues printed on the block (never the answer). A line's clue is
// printed on the two end faces of that line, so to use a clue the block is first turned (Move mode, wrist-sized
// grabs) until that face looks at the user. Then the line is worked from that face: cubes the clue proves gone
// are chiselled one by one from the face inward, and the front cube the clue proves stays is marked.
// It keeps using clues on the face it is looking at, and turns to another face only when none is left there,
// choosing the face with the most usable clues (then the smallest turn).
// A cube known to go but hidden behind another one waits until a view reaches it down a clear line.
// Every action is a real pinch, its ray running straight down the line from that face; the game's own voxel
// picker confirms the ray hits that cube first. Ends: back to the front, Check, the solved figure waits, flick.

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {ScenarioConfig} from "Leaf.lspkg/Scenarios/scenario/ScenarioConfig"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {PUZZLES} from "../Scripts/ChiselPuzzleData"
import {getClues} from "../Scripts/ChiselClues"
import {ATLAS_COLS, CUBE_CHISELLED, CUBE_MARKED, CUBE_PRESENT, CUBE_VOID, TILE_BLANK, cubeIndex, indexToXYZ} from "../Scripts/ChiselSceneContracts"
import {pickVoxel} from "../Scripts/ChiselVoxelPick"
import {ChiselMain} from "../Scripts/ChiselMain"
import {ChiselLeafInteractor, HandKey} from "./ChiselLeafInteractor"
import {angleDeg, blockInteractable, camForward, camPos, flickAway, getMain, log, pickStatue, pressButton, recordSolvePhases, waitReady} from "./ChiselTestUtils"

const RAD = Math.PI / 180
const UNKNOWN = -1
const GOES = 0
const STAYS = 1

/** A face to show the user: its outward grid normal, and the turn from the front view that brings it round. */
interface View {
  name: string
  n: [number, number, number]
  /** 0 = turn about the block's grid X axis, 1 = its Y axis (as they were in the front view). */
  axis: number
  deg: number
}

// Right-handed: +90 about Y takes -X to +Z, +90 about X takes +Y to +Z. Top/bottom stop a little short of
// 90 deg, since the eye is a little above the block.
const VIEWS: View[] = [
  {name: "front", n: [0, 0, 1], axis: 1, deg: 0},
  {name: "left side", n: [-1, 0, 0], axis: 1, deg: 90},
  {name: "right side", n: [1, 0, 0], axis: 1, deg: -90},
  {name: "back", n: [0, 0, -1], axis: 1, deg: 180},
  {name: "top", n: [0, 1, 0], axis: 0, deg: 80},
  {name: "bottom", n: [0, -1, 0], axis: 0, deg: -80},
]

/** One clued line: its axis, its cube indices in +axis order, and the clue as printed (count + group style). */
interface Line {
  axis: number
  cells: number[]
  count: number
  /** 0 plain (one group, or none), 1 circle (two groups), 2 square (three or more). */
  style: number
  label: string
}

const AXIS = ["X", "Y", "Z"]
const STYLE = ["", " in a circle", " in a square"]

@component
export class ChiselSolveDemoScenario extends Scenario {
  private main!: ChiselMain
  private ix!: ChiselLeafInteractor
  private n = 0
  private pace = 1
  private r0: quat = quat.quatIdentity()
  private c0: vec3 = vec3.zero()
  private ax0: vec3[] = []
  private view: View = VIEWS[0]
  private pulledCloser = false

  async run(config?: ScenarioConfig): Promise<void> {
    const main = (this.main = getMain())
    await waitReady(main)
    this.ix = new ChiselLeafInteractor()
    const id = config?.get("puzzle") ?? "apple"
    const i = PUZZLES.findIndex((p) => p.id === id)
    if (i < 0) throw new Error(`unknown puzzle "${id}"; one of ${PUZZLES.map((p) => p.id).join(", ")}`)
    const paceName = config?.get("pace") ?? "normal"
    this.pace = paceName === "slow" ? 1.6 : paceName === "fast" ? 0.55 : 1
    const def = PUZZLES[i]
    const n = (this.n = def.size)
    const lines = cluedLines(def)

    log(`SOLVE DEMO start: ${def.id} ${n}^3, ${lines.length} clues shown, pace ${paceName}`)
    await pickStatue(this.ix, main, i)
    expect(main.getState().activePuzzle).toBe(i)
    expect(main.getState().chiselledCount).toBe(0)
    await this.wait(900)

    const tr = main.blockController.getTransform()
    this.c0 = tr.getWorldPosition()
    this.r0 = tr.getWorldRotation()
    const o = main.getCubeWorldPos(0, 0, 0)
    this.ax0 = [
      main.getCubeWorldPos(1, 0, 0).sub(o).normalize(),
      main.getCubeWorldPos(0, 1, 0).sub(o).normalize(),
      main.getCubeWorldPos(0, 0, 1).sub(o).normalize(),
    ]

    // What the player has worked out so far, per cube: UNKNOWN, GOES or STAYS. Void cubes are known gone.
    const known = new Int8Array(n * n * n).fill(UNKNOWN)
    const cubes = this.cubes()
    for (let k = 0; k < known.length; k++) if (cubes[k] === CUBE_VOID) known[k] = GOES

    let clueSteps = 0
    let turns = 0
    for (let guard = 0; guard < 1000; guard++) {
      // Clues that teach something new now, and the faces they can be read on.
      const usable = lines.map((l) => ({line: l, d: deduce(l, known)})).filter((u) => u.d.goes.length + u.d.stays.length > 0)
      const pending = this.pendingGoes(known)
      if (usable.length === 0 && pending.length === 0) break

      const here = usable.filter((u) => this.readableFrom(u.line, this.view))
      if (here.length > 0) {
        // Lines that visibly free cubes first, then ones that mark; then the one nearest the middle of the face.
        const rank = (u: (typeof here)[number]) => -this.visibleWork(this.view, [u], known, false)
        here.sort((a, b) => rank(a) - rank(b) || centreDist(a.line, n) - centreDist(b.line, n))
        const u = here[0]
        clueSteps++
        await this.useClue(u.line, u.d, known)
        await this.chiselPendingInView(known)
        continue
      }
      // Nothing more on this face: a known-gone cube may now be reachable from here.
      if ((await this.chiselPendingInView(known)) > 0) continue

      // Turn to the face where the most will visibly happen (chisels and marks its clues allow, plus known-gone
      // cubes it reaches). If no face has any, the face whose clues teach the most (a step that only thinks).
      const rot = this.main.blockController.getTransform().getWorldRotation()
      const pick = (score: (v: View) => number) => {
        let best: View | null = null
        let bestScore = 0
        let bestTurn = 1e9
        for (const v of VIEWS) {
          if (v === this.view) continue
          const s = score(v)
          const turn = angleDeg(rot, this.viewRot(v))
          if (s > bestScore || (s === bestScore && s > 0 && turn < bestTurn)) {
            best = v
            bestScore = s
            bestTurn = turn
          }
        }
        return {best, bestScore}
      }
      let choice = pick((v) => this.visibleWork(v, usable, known))
      let what = "chisels and marks to do"
      if (!choice.best) {
        choice = pick((v) => usable.filter((u) => this.readableFrom(u.line, v)).reduce((s, u) => s + u.d.goes.length + u.d.stays.length, 0))
        what = "cubes its clues settle"
      }
      const best = choice.best
      if (!best) throw new Error(`stuck: ${usable.length} usable clues, ${pending.length} known-gone cubes, none reachable from any face`)
      log(`SOLVE DEMO turning to the ${best.name}: ${choice.bestScore} ${what} there`)
      turns++
      await this.turnToView(best)
    }

    let unknown = 0
    for (let k = 0; k < known.length; k++) if (known[k] === UNKNOWN) unknown++
    log(`SOLVE DEMO worked out every cube from ${clueSteps} clues and ${turns} turns`)
    expect(unknown).toBe(0)
    expect(this.pendingGoes(known).length).toBe(0)

    // ---- Back to the front, back where it was, for a last look before Check.
    if (this.view !== VIEWS[0] || tr.getWorldPosition().distance(this.c0) > 2) {
      await this.ensureMode("move")
      await this.turnTo(this.r0, this.c0.sub(tr.getWorldPosition()))
      this.view = VIEWS[0]
      log(`SOLVE DEMO back to the front: ${angleDeg(tr.getWorldRotation(), this.r0).toFixed(1)} deg, ${tr.getWorldPosition().distance(this.c0).toFixed(1)} cm from the start`)
    }
    await this.wait(1200)

    // ---- Check: solved, the figure rises in colour and waits; a flick sends it home.
    const phases = recordSolvePhases(main)
    await pressButton(this.ix, "check")
    await waitUntil(() => main.isBusy(), 3000, () => "solve did not start after Check")
    expect(main.getState().solved[i]).toBe(true)
    expect(main.getState().wrongCount).toBe(0)
    log("SOLVE DEMO Check: no wrong cubes, solved")
    await waitUntil(() => main.solveAnimator.isWaiting(), 10000, () => `solved figure never waited; phases=${JSON.stringify(phases)}`)
    await this.wait(2500) // let the coloured figure be seen (the flick tip comes at 6 s)
    await flickAway(this.ix, main)
    await waitUntil(() => !main.isBusy() && main.getState().statueSolved[i] === true, 15000, () => `solve did not finish; phases=${JSON.stringify(phases)}`)
    const s = main.getState()
    log(`SOLVE DEMO end: phases=${JSON.stringify(phases)} statueSolved=${s.statueSolved[i]}`)
    expect(JSON.stringify(phases)).toBe(JSON.stringify(["rise", "numbers_hidden", "upright", "merged", "arrived"]))
    expect(s.statueSolved[i]).toBe(true)
    expect(s.blockVisible).toBe(false)
    await this.wait(1500)
  }

  // ------------------------------------------------------------------ one clue

  /** Reads `line`'s clue on the face in view, then chisels what it frees (face inward) and marks the front cube that stays. */
  private async useClue(line: Line, d: {goes: number[]; stays: number[]}, known: Int8Array): Promise<void> {
    const v = this.view
    log(`SOLVE DEMO ${v.name}: clue ${line.count}${STYLE[line.style]} on ${line.label} -> ${d.goes.length} go, ${d.stays.length} stay`)
    const acts = this.visibleWork(v, [{line, d}], known, false) > 0
    for (const k of d.goes) known[k] = GOES
    for (const k of d.stays) known[k] = STAYS
    await this.wait(acts ? 600 : 250) // reading the clue (a glance when it changes nothing in view)

    // Face inward: the order the cubes are met coming in from this face.
    const inward = v.n[line.axis] > 0 ? line.cells.slice().reverse() : line.cells.slice()
    // This clue's cubes, plus any on the line already known to go (they may stand in front of them).
    const goes = inward.filter((k) => known[k] === GOES && this.cubes()[k] === CUBE_PRESENT)
    let chiselled = 0
    for (const k of goes) {
      if (!this.lineClear(k, v)) break // a cube in front still stands: this one waits for another view
      await this.ensureMode("chisel")
      await this.act(k, v, CUBE_CHISELLED)
      chiselled++
    }
    // The cube nearest this face that the clue says stays, if nothing stands in front of it.
    const front = inward.find((k) => d.stays.indexOf(k) >= 0 && this.cubes()[k] === CUBE_PRESENT && this.lineClear(k, v))
    if (front !== undefined) {
      await this.ensureMode("mark")
      await this.act(front, v, CUBE_MARKED)
    }
    if (chiselled < goes.length) log(`SOLVE DEMO ${goes.length - chiselled} of them are hidden behind a cube for now`)
    await this.wait(250)
  }

  /** Chisels known-gone cubes that a straight line from the face in view now reaches, face inward. Returns how many. */
  private async chiselPendingInView(known: Int8Array): Promise<number> {
    let count = 0
    for (;;) {
      const v = this.view
      const k = this.pendingGoes(known)
        .filter((c) => this.lineClear(c, v))
        .sort((a, b) => this.depth(a, v) - this.depth(b, v))[0]
      if (k === undefined) return count
      if (count === 0) log(`SOLVE DEMO ${v.name}: a cube already known to go is in reach now`)
      await this.ensureMode("chisel")
      await this.act(k, v, CUBE_CHISELLED)
      count++
    }
  }

  /** Real pinch on cube k, its ray running straight down the line from face v; checks the cube changed to `want`. */
  private async act(k: number, v: View, want: number): Promise<void> {
    const c = indexToXYZ(k, this.n)
    const target = this.main.getCubeWorldPos(c.x, c.y, c.z)
    const from = this.rayFrom(k, v)
    const hit = this.pick(from, target)
    if (!hit || hit.index !== k) throw new Error(`ray from the ${v.name} to (${c.x},${c.y},${c.z}) hits ${hit ? `(${hit.x},${hit.y},${hit.z})` : "nothing"}`)
    const before = this.main.getState()
    await this.ix.pinchAt(blockInteractable(), target, from)
    await sleep(150)
    expect(this.cubes()[k]).toBe(want)
    if (want === CUBE_CHISELLED) expect(this.main.getState().chiselledCount).toBe(before.chiselledCount + 1)
    else expect(this.main.getState().markedCount).toBe(before.markedCount + 1)
    log(`SOLVE DEMO ${want === CUBE_CHISELLED ? "chiselled" : "marked"} (${c.x},${c.y},${c.z})`)
    await this.wait(want === CUBE_CHISELLED ? 420 : 350)
  }

  // ------------------------------------------------------------------ turning

  /** Move mode, turn the block so face v looks at the user. */
  private async turnToView(v: View): Promise<void> {
    await this.ensureMode("move")
    // The first turn also brings the block a little closer and up, as a person lifts what they study.
    const fwd = camForward(this.main)
    const lift = this.pulledCloser ? vec3.zero() : fwd.uniformScale(-4).add(vec3.up().uniformScale(1.5))
    this.pulledCloser = true
    await this.turnTo(this.viewRot(v), lift)
    this.view = v
  }

  private viewRot(v: View): quat {
    return quat.angleAxis(v.deg * RAD, this.ax0[v.axis]).multiply(this.r0)
  }

  /** Turns the block to world rotation `target` in wrist-sized grabs (60 deg at most), moving it by `move` overall. */
  private async turnTo(target: quat, move: vec3): Promise<void> {
    const tr = this.main.blockController.getTransform()
    const grabs = Math.max(1, Math.ceil(angleDeg(tr.getWorldRotation(), target) / 60))
    for (let g = 0; g < grabs; g++) {
      const delta = target.multiply(tr.getWorldRotation().invert())
      const turn = quat.slerp(quat.quatIdentity(), delta, 1 / (grabs - g))
      const keys: HandKey[] = [
        {sec: (0.2 * this.pace)},
        {sec: 0.95 * this.pace, turn: turn, move: move.uniformScale(1 / grabs)},
        {sec: 0.45 * this.pace},
      ]
      await this.ix.grabPath(blockInteractable(), keys, {pivot: tr.getWorldPosition(), seed: 11 + g})
      await sleep(100)
      if (g < grabs - 1) await this.wait(380) // the hand opens and grips again
    }
    const off = angleDeg(tr.getWorldRotation(), target)
    log(`SOLVE DEMO turned in ${grabs} grab${grabs > 1 ? "s" : ""}, ${off.toFixed(1)} deg from the goal`)
    expect(off).toBeLessThan(10)
    await this.wait(400)
  }

  // ------------------------------------------------------------------ seeing

  private cubes(): Uint8Array {
    return (this.main as any).state.activeCubes() as Uint8Array
  }

  /** Known-gone cubes still standing. */
  private pendingGoes(known: Int8Array): number[] {
    const cubes = this.cubes()
    const out: number[] = []
    for (let k = 0; k < known.length; k++) if (known[k] === GOES && cubes[k] === CUBE_PRESENT) out.push(k)
    return out
  }

  /** A line's clue is printed on its end faces: readable from v if v is one of them and a cube still stands on the line. */
  private readableFrom(line: Line, v: View): boolean {
    if (v.n[line.axis] === 0) return false
    const cubes = this.cubes()
    return line.cells.some((k) => cubes[k] === CUBE_PRESENT || cubes[k] === CUBE_MARKED)
  }

  /**
   * How many chisels and marks would visibly happen from face v: cubes the `usable` clues readable there free
   * (reachable once the cubes in front that also go are gone), the front cube each marks, and (if `pending`)
   * known-gone cubes still standing that face v reaches.
   */
  private visibleWork(v: View, usable: {line: Line; d: {goes: number[]; stays: number[]}}[], known: Int8Array, pending: boolean = true): number {
    const cubes = this.cubes()
    let work = 0
    const goneSoon = new Set<number>()
    for (let k = 0; k < known.length; k++) if (known[k] === GOES) goneSoon.add(k)
    for (const u of usable) {
      if (!this.readableFrom(u.line, v)) continue
      const also = new Set<number>(goneSoon)
      for (const k of u.d.goes) also.add(k)
      for (const k of u.d.goes) if (cubes[k] === CUBE_PRESENT && this.lineClear(k, v, also)) work++
      // The cube nearest the face once this line's gone cubes are out: marked if the clue says it stays.
      const inward = v.n[u.line.axis] > 0 ? u.line.cells.slice().reverse() : u.line.cells
      const front = inward.find((k) => cubes[k] !== CUBE_CHISELLED && cubes[k] !== CUBE_VOID && !also.has(k))
      if (front !== undefined && u.d.stays.indexOf(front) >= 0 && cubes[front] === CUBE_PRESENT) work++
    }
    if (pending) for (const k of this.pendingGoes(known)) if (this.lineClear(k, v, goneSoon)) work++
    return work
  }

  /** Nothing stands between cube k and face v along the grid line (cubes in `goingToo` count as already gone). */
  private lineClear(k: number, v: View, goingToo: Set<number> | null = null): boolean {
    const n = this.n
    const cubes = this.cubes()
    const c = indexToXYZ(k, n)
    let x = c.x + v.n[0]
    let y = c.y + v.n[1]
    let z = c.z + v.n[2]
    while (x >= 0 && y >= 0 && z >= 0 && x < n && y < n && z < n) {
      const j = cubeIndex(x, y, z, n)
      const s = cubes[j]
      if (s !== CUBE_CHISELLED && s !== CUBE_VOID && !(goingToo && goingToo.has(j))) return false
      x += v.n[0]
      y += v.n[1]
      z += v.n[2]
    }
    return true
  }

  /** How deep cube k sits seen from face v (0 = on that face). */
  private depth(k: number, v: View): number {
    const c = [k % this.n, Math.floor(k / this.n) % this.n, Math.floor(k / (this.n * this.n))]
    const a = v.n[0] !== 0 ? 0 : v.n[1] !== 0 ? 1 : 2
    return v.n[a] > 0 ? this.n - 1 - c[a] : c[a]
  }

  /** A ray origin out from face v on cube k's line, as far from the cube as the eye is. */
  private rayFrom(k: number, v: View): vec3 {
    const c = indexToXYZ(k, this.n)
    const p = this.main.getCubeWorldPos(c.x, c.y, c.z)
    const ex = this.main.getCubeWorldPos(1, 0, 0).sub(this.main.getCubeWorldPos(0, 0, 0)).normalize()
    const ey = this.main.getCubeWorldPos(0, 1, 0).sub(this.main.getCubeWorldPos(0, 0, 0)).normalize()
    const ez = this.main.getCubeWorldPos(0, 0, 1).sub(this.main.getCubeWorldPos(0, 0, 0)).normalize()
    const out = ex.uniformScale(v.n[0]).add(ey.uniformScale(v.n[1])).add(ez.uniformScale(v.n[2]))
    return p.add(out.uniformScale(p.distance(camPos())))
  }

  /** The game's voxel picker on a world ray. */
  private pick(from: vec3, to: vec3) {
    const main = this.main
    const o = main.getCubeWorldPos(0, 0, 0)
    const ex = main.getCubeWorldPos(1, 0, 0).sub(o)
    const ey = main.getCubeWorldPos(0, 1, 0).sub(o)
    const ez = main.getCubeWorldPos(0, 0, 1).sub(o)
    const toGrid = (w: vec3) => new vec3(w.dot(ex) / ex.lengthSquared, w.dot(ey) / ey.lengthSquared, w.dot(ez) / ez.lengthSquared)
    const cubes = this.cubes()
    return pickVoxel(toGrid(from.sub(o)).add(new vec3(0.5, 0.5, 0.5)), toGrid(to.sub(from)), this.n, (k) => cubes[k] !== CUBE_CHISELLED && cubes[k] !== CUBE_VOID)
  }

  private async ensureMode(m: "chisel" | "mark" | "move"): Promise<void> {
    if (this.main.getState().mode === m) return
    await pressButton(this.ix, m)
    expect(this.main.getState().mode).toBe(m)
    await this.wait(m === "move" ? 400 : 300)
  }

  private wait(ms: number): Promise<void> {
    return sleep(ms * this.pace)
  }
}

// ------------------------------------------------------------------ line logic (clues only)

/** Every line whose clue is printed on the block. */
function cluedLines(def: (typeof PUZZLES)[number]): Line[] {
  const n = def.size
  const clues = getClues(def)
  const out: Line[] = []
  const add = (axis: number, tile: number, cells: number[], label: string) => {
    if (tile === TILE_BLANK) return
    out.push({axis, cells, count: tile % ATLAS_COLS, style: Math.floor(tile / ATLAS_COLS), label})
  }
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const r = Array.from({length: n}, (_, k) => k)
      add(0, clues.tileX[a + b * n], r.map((x) => cubeIndex(x, a, b, n)), `the ${AXIS[0]} line y=${a} z=${b}`)
      add(1, clues.tileY[a + b * n], r.map((y) => cubeIndex(a, y, b, n)), `the ${AXIS[1]} line x=${a} z=${b}`)
      add(2, clues.tileZ[a + b * n], r.map((z) => cubeIndex(a, b, z, n)), `the ${AXIS[2]} line x=${a} y=${b}`)
    }
  }
  return out
}

/** Cubes on `line` that every arrangement fitting its clue and what is known agrees on, and that are not known yet. */
function deduce(line: Line, known: Int8Array): {goes: number[]; stays: number[]} {
  const n = line.cells.length
  let always1 = (1 << n) - 1
  let always0 = (1 << n) - 1
  let fits = 0
  for (let p = 0; p < 1 << n; p++) {
    let count = 0
    let groups = 0
    let ok = true
    for (let k = 0; k < n && ok; k++) {
      const bit = (p >> k) & 1
      const kn = known[line.cells[k]]
      if (kn !== UNKNOWN && kn !== bit) ok = false
      if (bit) {
        count++
        if (k === 0 || ((p >> (k - 1)) & 1) === 0) groups++
      }
    }
    if (!ok || count !== line.count) continue
    if (line.style === 0 ? groups > 1 : line.style === 1 ? groups !== 2 : groups < 3) continue
    fits++
    always1 &= p
    always0 &= ~p
  }
  if (fits === 0) throw new Error(`no arrangement fits ${line.label} (clue ${line.count}${STYLE[line.style]})`)
  const goes: number[] = []
  const stays: number[] = []
  for (let k = 0; k < n; k++) {
    if (known[line.cells[k]] !== UNKNOWN) continue
    if ((always1 >> k) & 1) stays.push(line.cells[k])
    else if ((always0 >> k) & 1) goes.push(line.cells[k])
  }
  return {goes, stays}
}

/** How far a line sits from the middle of its face (in cubes). */
function centreDist(line: Line, n: number): number {
  const c = indexToXYZ(line.cells[0], n)
  const coords = [c.x, c.y, c.z].filter((_, a) => a !== line.axis)
  const m = (n - 1) / 2
  return Math.abs(coords[0] - m) + Math.abs(coords[1] - m)
}
