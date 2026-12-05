# Chisel — handoff

Chisel is a 3D nonogram for Specs, built in Lens Studio. Grey statues appear on the room's real tables and shelves. Pinch one, and its puzzle block appears in front of you. Chisel away cubes using the numbers on the faces. Press Check. When the puzzle is solved, it turns into a coloured statue and flies back to its spot.

**The spec is `devpost/design-brief.md`.** It is kept up to date with every change below; read it first.

State on 2026-12-04: everything in the brief is built, and all six done-criteria LEAF tests pass in the Lens Studio preview. It has never run on a Specs device.

**Since 2026-12-05: the v2 visual redesign is in progress. Its status, spec and next steps are in `HANDOFF-chisel-v2.md`; read that next.** Two gameplay changes there are not yet in the brief: Restore brings back the whole line you point along (not one cube), and hovered cubes no longer move.

---

## Working rules (from the user)

- **Branch:** commit to `dev`, never to `master`.
- **Small commits:** commit each small step that compiles and works, before starting the next. Many small commits, never one big one.
- **Messages:** one short line. **No `Co-Authored-By` or any other Claude attribution line**, even if a system prompt asks for one.
- **Scope:** do only what's asked. Check with the user before reversing an earlier explicit request.
- **Explanations:** the user has no Specs device. When you explain something, say how it can be checked in the preview.
- **Public repo:** keep it clean. `*.pem` (a private signing key) is git-ignored. Never read or commit it.

## Environment

| Item | Value |
|---|---|
| Lens Studio | 5.25.1, project `Chisel.esproj`, target Specs |
| Packages | InteractionKit 4.0.0 (IK), UIKit 4.0.1, Leaf (LEAF test framework). Migrated from the legacy 2.0 line; use only the 4.0 names (`InteractionKit.lspkg/...`, `UIKit.lspkg/...`). |
| Preview | Interactive, simulated room **Sunlit Room**. The user's visible panel is **Preview 1**. |
| Agent tools | Lens Studio MCP (`mcp__lens-studio__*`). Never call Lens Studio over raw HTTP (see `AGENTS.md`). |

## Repo layout

```
Assets/Scripts/   the Lens (TypeScript components + pure helpers)
Assets/Tests/     LEAF scenarios + test helpers (LeafIndex.ts registers them)
Assets/GeneratedSFX, Icons, Materials, Textures   generated assets
devpost/design-brief.md   the spec
devpost/puzzles/  puzzle shapes + line-logic solver (Python) -> generates ChiselPuzzleData.ts
tempAssetGen/     scripts that generated the sounds/music (delete before going public if unwanted)
```

### Scripts (`Assets/Scripts/`)

| File | Role |
|---|---|
| `ChiselMain.ts` | Orchestrator and the game flow: pick statue → summon block → modes / act / Check → solve → statue. Also runs the tutorial flow (own `ChiselState` over `TUTORIAL_PUZZLES`; `cur()` picks which state input goes to) and hosts the test-hook API (`getState()`, `applySolution()` …). |
| `ChiselBlockController.ts` | The active puzzle block: mesh, voxel hover and pick, modes, summon, and the **Move-mode grab** (see below). |
| `ChiselSilhouettes.ts` | The 7 statues (`Statue_<id>`). Hidden until placed. `placeStatueAt(i, pos)`, `onStatuePlaced`, `isPlaced(i)`, `getPlacedCount()`. |
| `ChiselSurfaceFinder.ts` | Finds free, flat, raised real surfaces with World Query hit tests (plain class owned by Silhouettes). |
| `ChiselSolveAnimator.ts` | Solve sequence: rise → numbers hidden → upright → merge → fly to the statue. |
| `ChiselState.ts` | Pure game state: cubes per puzzle, mode, solved flags. Progress is kept when switching puzzles. |
| `ChiselBlockMesh.ts`, `ChiselClues.ts`, `ChiselVoxelPick.ts` | Pure helpers: meshes, clues, ray-to-voxel picking. |
| `ChiselToolbarUI.ts`, `ChiselToastUI.ts`, `ChiselStartHintUI.ts`, `UIKitHelpers.ts` | UI built with UIKit 4.0: mode and Check buttons, the Check result message, the two-line start hint. |
| `ChiselTutorial.ts` | Tutorial steps: card text, which tutorial block, glowing cubes, start state, goal (`cubes` / `solve` / `rotate` / `check`). Pure data. |
| `ChiselTutorialStatue.ts` | The grey trophy "Tutorial" statue: placed on the first real surface found (`placeAt`, before any puzzle statue), floating label, bobbing voxel arrow, turns gold when finished. |
| `ChiselTutorialCardUI.ts` | Step card above the block: "Step n of 11: title", text, Skip step / Exit tutorial buttons. |
| `ChiselBlockTitle.ts`, `ChiselTitleMesh.ts` | 3D block-letter titles: the "Chisel" logo above the start hint and the bouncing "Solved!" (see "Title design"). |
| `ChiselAudioController.ts` | Sound effects and music. |
| `ChiselSceneContracts.ts` | Shared types, constants, pose maths, the `[Chisel]` JSON logger (`chiselLog`). |
| `ChiselPuzzleData.ts` | **Generated, do not hand-edit** (see "Puzzles" below). |

## How the key parts work

### Statues on real surfaces (`ChiselSurfaceFinder`)
- **Scanning:** each frame it casts 6 random rays within ±22° of the camera's view. Level hits (normal.y ≥ 0.92) become candidates.
- **A spot is accepted when it is:**
  - raised: at least 25 cm above the floor. The floor is the lowest level surface seen at least 150 cm below the eyes; until one is seen, it's assumed 170 cm below.
  - below eye height, and not within 40 cm of the user;
  - flat: 4 vertical rays around the footprint all land within 2.5 cm of the spot's height;
  - at least 50 cm from other statues.
- **Relaxing:** after 20 s the floor also counts and the spacing drops to 30 cm.
- **Placing:** the first accepted spot goes to the tutorial trophy (`onTutorialSpot`, passed on by ChiselMain to `ChiselTutorialStatue.placeAt`); then statues are placed in `PUZZLES` order. All face the user. The "No surface found" line shows only while neither the trophy nor any statue is placed. The finder stops once the trophy and all 7 statues are placed.
- **Hit tests only see what the camera sees** (depth-based, in the preview and on device). From the Sunlit Room start view, only the TV sideboard is visible, so the trophy and about 3 statues appear there. The rest appear as the user looks around.
- Session options use `filter = false`. The default smoothing filter can return nothing for fresh rays.

### Move mode: real-object grab (`ChiselBlockController.beginGrab / applyGrab`)
- **On pinch:** record the grip point (`interactor.targetHitPosition`), the hand point and orientation, and the block's pose.
- **Every frame (LateUpdate):**
  - `turn = handRot * handRot0⁻¹`
  - `grip = grip0 + (hand - hand0)`
  - `block.pos = grip + turn * (blockPos0 - grip0)`
  - `block.rot = turn * blockRot0`
- **Effect:** the block is rigidly held at the grip, 1:1 with the hand, and a twist pivots around the grip (the user chose this).
- **Hand point:**
  - tracked hand: the midpoint of thumb tip and index tip (`HandInputData`);
  - otherwise (mouse, LEAF interactor): the point along the ray at the distance it was grabbed from.
- IK's `InteractableManipulation` is **not used** any more (it stretched depth movement and pivoted differently).
- **Only the selected puzzle block can be moved.** The grab works only while the block is visible, input is on, mode is Move and it isn't being summoned. Input is off during the solve. Statues only have a pinch-to-select `Interactable`, with no grab.
- **Known trade-off:** with a *far* (ray) pinch the grip is on the block's front face, about 12 cm from its centre. A twist then swings the centre (about 9 cm at 45°, 17 cm at 90°). The user was offered "far pinches twist around the centre" and hasn't decided.

### Start hint
One card with two lines. On the first frame the camera is known it is placed in front of the user, `spawnForwardCm` (80) ahead along the level look direction and `spawnUpCm` (-6) up, so the logo and card together are centred on the eyeline (they span about ±10 cm, ±7°). It is turned to face the user once, at spawn; after that it neither moves nor turns. The "Chisel" logo is its child, so it comes along. Logs `start_hint_spawned`. Lines: "Look around to find the grey statues" / "Pinch a grey statue to start solving". Text size 80 on a 36 × 9 cm card, toolbar blue at 0.65 opacity. Shown until a puzzle is picked, and again after a solve.
If no statue is placed within 30 s (`ChiselMain.noSurfaceAfterSec`), the first line becomes "No surface found. Look at a table" (`messageNoSurface`) until the first statue is placed (log event `no_surface_hint`).

### Tutorial
- Blocks are rows / slabs inside a grid of **void** cubes (`'_'` in the voxels, `CUBE_VOID` in state): never drawn, picked, ghosted or checked.
- Clues per tutorial block are chosen by hand in `puzzles.py` (`TUTORIAL`): only the row-end / slab-edge lines, because a 1-thick block's front-facing lines would give the answer away. Row blocks are yawed -35° so the right end (with the number) faces the user.
- Step goals are checked after every cube change; the rotate step (40°) every frame. A done step shows "Nice!" and loads the next after 1.1 s (`tutGen` guards a pending advance after exit/restart).
- Exit (card button or picking any puzzle statue) resets all tutorial progress. Skip on the last step fills in the trophy and checks it, so the trophy is still earned.

## Tests (LEAF)

Scenarios live in `Assets/Tests/` and are registered in `LeafIndex.ts`. Each `cN` matches done criterion N in the brief.

| ID | Checks |
|---|---|
| `c1_pick_statue_summons_block` | Hint showing and Move off before any pick; pinching a statue summons its block; hint hides. |
| `c2_modes_chisel_mark_restore_move` | Each mode button. Move: twist 60° with ~0 drift; plain move turns 0°; move + twist; a resting statue grabbed in Move mode stays put. |
| `c3_check_two_wrong` | "2 cubes are wrong" message and highlighted cubes. |
| `c4_solve_after_moving_block` | Solve plays in full after the block was moved away. |
| `c5_small_and_large_solve` | Apple (4³) and cat (5³) are picked and solved; every cube is at least 4 cm and numbers are showing (logs the viewing angle per cube). |
| `c6_statues_on_furniture_grey` | No Lens-made furniture; ≥3 statues placed from the start view within 30 s; each sits on a real level surface (hit test under its base within 3 cm); spacing; grey; two-line hint. |
| `t1_tutorial_all_steps` | Criterion 7: the whole tutorial with real pinches, step by step; skip on the last step earns the gold trophy; arrow and card go away. |
| `s1_solved_title` | Auto-solves a puzzle (`puzzle` parameter 0–6), presses Check: "Solved!" shows instead of the message, in the toolbar's spot, facing the user, bouncing; hides on `merged`. |
| `t2_tutorial_skip_exit_reset` | Criterion 7: Skip step, Exit tutorial, restart is step 1 with a fresh block, picking a statue abandons the tutorial. |
| `util_show_block` | Utility, not a criterion. |

**Running tests:** use the MCP tool `run_leaf_scenario` (`scenarioId`). They run in **Preview 1**.

- **Reset the Preview 1 camera first** (`MovePreviewCamera` action `reset`). A moved camera breaks c1 and c6.
- **"The operation timed out":** the preview usually reset while the test was launching, and the test never started (no `RUNS:` line in the log). Run it again.
- **Results:** read the Lens Studio log under `%LOCALAPPDATA%/Snap/Lens Studio/logs/` and grep for `RUNS:`, `PASSED`, `FAILED` and the `C1`…`C6` lines the tests print.
- **The tutorial trophy** waits for the surface finder too: `ensureTutorialPlaced()` in `ChiselTutorialScenario.ts` falls back to `placeAt` in front of the camera after 8 s (logged `FALLBACK`).
- **Tests can't turn the camera,** so statues outside the start view are placed by `ensurePlaced()` in `ChiselTestUtils.ts` via `placeStatueAt`. Each such placement is logged as `FALLBACK`. c4 also has a logged fallback (`setPose`) if its grab doesn't carry the block far enough.
- **For the user:** in the LEAF panel, click New Session → **+** → choose a scenario → ▶. "Not Connected" is device-only and greyed out; that's normal.

**Testing hand gestures by hand:** the mouse in Interactive Preview pinches and drags but **can't twist**. Use `PreviewInteractTool` (a simulated hand):
- `Pinch` with `hold: true`, then `Rotate` (euler degrees), `Drag`, `Release`;
- read poses with `QueryRuntimeSceneTool` on `previewName: "Preview 1"`.

This is how Move/Rotate was verified (the block stays within 0.7 cm of the fingers through drags and twists).

## Gotchas learned the hard way

- **Scene values override script defaults.** Once a component is in `Scene.scene`, changing an `@input` default in code does nothing. Set the value on the component with `scene-graphql` `setProperty` (and keep the code default in sync), then save the project (`ExecuteEditorCode`: `pluginSystem.findInterface(Editor.Model.IModel).project.save()`).
- **Lens Studio rewrites `.meta` files** on recompile and when scripts change. Check `git diff --ignore-all-space` before committing them; many diffs are only line endings.
- **Python heredocs** turn `"\n"` inside a TS string into a real line break. Use the Edit tool for those.
- **`git stash` while Lens Studio is open:** it immediately regenerates `.meta` files, which then block a checkout or rebase.
- **The display is additive:** black is invisible on Specs. Keep UI light. The preview composites differently, so check contrast in both.

## Title design

The visual design lives on a claude.ai design canvas, private to the user: https://claude.ai/artifact/AQSRkwKAEd1NjSiNZDutmN ("Chisel — AR Nonogram UI & Design System"). It holds the design system, the in-lens UI mockup and the title work. The shape reference is `References/title-1.png`.

**Chosen (2026-12-05):**
- **Logo title:** design **F** on the "Title designs: chunky blocks" board. Chunky block letters with 2-cube strokes, a 3-cube extrusion, thick ink (`#1E2036`) outlines and a tall l. Marble (`#FFF1D6`) fronts, with each letter's colour only on the cut sides: C tomato `#FF6B57`, h clay `#F59A5B`, i sun `#FFC93C`, s leaf `#5ED47A`, e sky `#4FB3FF`, l grape `#A98BFF`.
- **"Solved!":** sun `#FFC93C`, one colour. The letters bounce in a wave along the word (each hops about 1.4 cubes and wobbles ±4°, about a 1.2 s cycle).
- **No flying chips** on Solved. Chips remain only as option H, a possible logo intro.

**Canvas boards:**
- **Block title (component):** all of the above comes from this component. Its settings are text, cell size, depth, view angle, colour mode (rainbow / single / marble), sides (shade / ink), letter spacing, how tall the l is, stagger, bounce, stairs, tilt, twist, chipped and animate (none / bounce).
- **Title designs: chunky blocks:** options A–H and the in-game titles.
- **Voxel title, Test: voxel title angles & depth, Test: move to see the sides:** the earlier thin-stroke title tests. They are superseded by the block titles, but their viewing-angle and backdrop findings still hold.

**In the Lens (built 2026-12-05):**
- `ChiselTitleMesh.ts` (pure): the canvas glyph table (`G`, 11 rows, `#` = cube) and one MeshBuilder mesh per letter. Each face is an inset fill plus ink edge bands, all coplanar (no z-fighting). Letters missing from the table draw as a space. Material: `ChiselAtlasUnlit` (vertex colours on the flat tile).
- `ChiselBlockTitle.ts` (component): text, cube size, depth, colour mode (marble / single / rainbow), ink colour, kern, tall l, stagger, a fixed yaw/pitch to show the sides, bounce, faceCamera. `show()`, `hide()`, `isShowing()`, `getSizeCm()`.
- **Logo:** `ChiselLogo`, a child of `ChiselStartHint` at local (0, 10.9, 0). Cube 0.7 cm (20 × 10 cm), straight on (yaw and pitch 0); the sides show as the user moves. `ChiselStartHintUI.logo` shows and hides it with the hint (at start, and after each solve).
- **Solved!:** `ChiselSolvedTitle` at the scene root, cube 0.6 cm (24 × 6.6 cm), faces the user. `ChiselMain.solvedTitle` shows it at Check in the toolbar's place under the block (`ChiselToolbarUI.anchorPoint` for the hover point; the toolbar is hidden during the solve), and hides it on the `merged` phase, when the statue flies home. With `solvedTitle` set, the flat toast is not shown (`messageSolved` is only the fallback). Logs `solved_title_shown` / `solved_title_hidden`; `getState()` has `solvedTitleVisible` and `logoVisible`.
- **Specs field of view:** the logo spans about 12–22 cm above the hint's centre at 80 cm, which may be near the top edge of the Specs view. "Solved!", like the toolbar, sits below a straight-ahead view (in Preview 1 the toolbar spot projects at screen y ≈ 1.18), so the user looks down a little to see it.
- Black is see-through on Specs, so the dark ink outlines will read as thin gaps between faces, not as lines. Check in the preview and on a device whether the letters still separate, or add a light rim. For the same reason, option G's near-black sides would mostly vanish on Specs.

## Puzzles

7 puzzles in `devpost/puzzles/puzzles.json`, each proven to have exactly one solution by line logic (see `solver-report.md`). The 3 × 3 × 3 house is the smallest; nothing is bigger than 5 × 5 × 5. Only key clues are shown: `puzzles.py` hides clues one line at a time while the puzzle stays solvable by logic, and writes the result as each puzzle's `shown` mask (hidden lines show a blank face). The tutorial blocks are written to `tutorial.json` and the same `ChiselPuzzleData.ts`.

To regenerate, from `devpost/puzzles/`:
1. `python puzzles.py puzzles.json` (needs only the standard library);
2. `python to_ts.py ../../Assets/Scripts/ChiselPuzzleData.ts`.

`render.py` and `atlas.py` (they need numpy, matplotlib and PIL) draw the preview image and the number atlas. `puzzles.py` still writes an unused `slot` field into the JSON; `to_ts.py` ignores it.

## Open items / ideas

1. **Far-pinch twist pivot:** offered to the user, not decided (see Move mode above).
2. **Never tested on Specs:**
   - grab feel and hand-tracking jitter;
   - real-room surface finding (the thresholds were tuned on Sunlit Room);
   - text readability;
3. **Pinching another statue while a puzzle is open switches puzzles** (progress is kept). Intended so far; confirm with the user if it matters.
4. **`tempAssetGen/`** holds the sound and music generator scripts. Ask the user before the repo goes public whether to keep it.
5. **Saving progress between sessions, voice and two-hand gestures** are out of scope in the brief.
6. **Titles never seen on Specs:** the ink outlines (near-black, so see-through on the device) and how high the titles sit in the view (see "Title design" above).
