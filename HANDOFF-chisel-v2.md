# Handoff: Chisel v2 visual redesign → Lens Studio build

_Written 2026-12-05 · updated 2026-12-05 after step 1_

Read `HANDOFF.md` too: it holds the project's working rules (commit style, branch), environment and repo layout. This file covers the v2 redesign only.

## Goal

Build the approved-for-review v2 visual design of **Chisel** (a 3D nonogram for Snap Specs, Lens Studio, UIKit 4.0 + InteractionKit 4.0) into the existing Lens Studio project. The game already works end to end; only the look changes. Hackathon deadline: **Dec 7, 2026** (Learn AR with SPECS, Devpost).

## Current state

- **Git:** branch `dev`, everything committed. Lens Studio rewrites a script's `.meta` file when it compiles; commit a changed `.meta` together with its script.
- Design is finished on a Claude design canvas (link below).
- **Step 1 is built** (commits on `dev`): v2 assets are in the project, cubes use the new shader and atlas, and the C1–C6 looks are in. Steps 2–6 are not started.
- **Restore now brings back a whole line** (gameplay change after the design): pinching a ghost restores every popped cube on the line you point along. The tutorial's Restore step teaches it.
- LEAF scenarios c2, c3, c4, c5, t1 and t2 pass after these changes.
- The user has not yet reviewed the design; expect small revisions.
- Not available to the design session, so unverified: `devpost/puzzles/puzzles.json` (statue palettes), `devpost/puzzles/renders.png`, and the sounds in `Assets/GeneratedSFX`.

## Key decisions
- **Additive display rule**: black/dark = see-through. So no dark panels, outlines or shadows. Panels are faint tinted glass + a bright cream rim; text is cream.
- **Numbers are carved**: clue numbers are deep ink (#2E2550) on light cubes, so on the glasses they read as cut-outs. This is the one intended dark colour; it measured best in both rooms.
- **Keep the logo and Solved! title unchanged** (already approved). On the glasses, use the Logo with its outline off + a cream glow.
- **Toolbar stays under the block**, tilted 20° toward the player. A palm menu was rejected (arm fatigue).
- **Mode colour = what the mode does to cubes**: Mark aqua = marked cube; Restore grape = ghost cube.
- **Hovered cubes don't move.** The spec's +0.4 cm lift toward the hand was removed; hover only whitens the cube and gives it a white ring.
- **Restore works on lines.** Pinching a ghost restores every popped cube on the line running into the block from the face you pinch through, which is the line that face's number counts. Chosen over "left-right row only" and "all three lines" so it behaves the same from any side.
- **Cubes must stay cheap**: one bevelled cube mesh, vertex colours for face shade and bevel ring, one number atlas, one unlit material. No heavy shaders.
- **Grey statues become crisp**, unsmoothed voxels in pale stone on a plinth (blur read as a glitch).

## Tried and ruled out
- A bright marble/paper slab panel (carving theme): covers the room, tiring, and loses contrast on bright walls.
- The original dark ink backplate system on the canvas's first board ("Chisel design system"): invisible on Specs. Ignore that board's colours.
- Grape #B49CFF and Bubble #FF8FC7 were too dim on glass; replaced (values below).
- Keeping `uber_unlit` for cubes: it multiplies texture × vertex colour, which can't give mix(colour, ink, alpha) with a white-on-transparent atlas. Hence the custom `ChiselCube` shader.
- Open gaps between cubes (only exposed faces drawn): each gap became a slot through the block, and at an angle you saw white bevel slivers inside it. Fixed with black plugs.
- Setting shader params by assigning them in `ExecuteEditorCode` (e.g. `pass.inkColor = ...`): values came out wrong or didn't bind. Use `asset-graphql setProperty` on `passInfos.0.<param>` (VEC4 / REFERENCE) instead.
- After adding a parameter to `ChiselCube.graphShader`, the existing materials don't see it until the pass is re-applied (`PassInfo.setPassConfiguration` with the same pass, keeping blend/depth settings), then set the value via asset-graphql.
- Relying on `ScriptInputsDefault: true` for changed colour defaults: `Scene.scene` still stored the old values, so the new ones were written explicitly with `scene-graphql setProperty` on the `ChiselBlockController` component.

## Build spec (the numbers to implement)

**Panel (U1–U5, one style):** fill #8E9CF5 at 32% · rim #FFF4E0 at 90%, 0.35 cm · outer glow rim colour at 22%, 0.8 cm · radius 2.2 cm (pills: half height) · padding 2.7 × 1.7 cm · flat, no shadow · billboard on Y only. Build as a UIKit Frame with a 9-slice texture (rim + glow + fill), tinted by material colour.
Tints by message: info periwinkle (above) · wrong #FF7A63 at 38%, rim #FFD0C6 · success #5EE0A0 at 36%, rim #C8FFE4 · tutorial rim #FFD36B.

**Text:** primary #FFFAF0 · secondary #D9E0FF · tutorial title gold #FFD36B. Fonts: Lilita One (titles), Nunito 700–900 (all else). Cap heights: title 2.2 cm · step title 1.5 · body 1.1 · secondary 0.95 · button label 0.8 · toast 1.1. Font size ≈ cap ÷ 0.7.

**Elements:**
- U1 hint card 36 × 12 cm, 80 cm ahead, 4° below eye level; logo 3 cm above (was 12–22 cm). Fallback copy: "No surface found. Look at a table" / "Statues appear on tables and shelves" + gold surface icon.
- U2 toolbar 46 × 8.4 cm pill, glass 24% / rim 75%, 12 cm below block, tilted 20°.
- U3 toast 5.4 cm tall pill, 6 cm above block, count in a round badge. "2 cubes are wrong" / "1 cube is wrong" / "All cubes are right". Hide after 2.4 s.
- U4 tutorial card 22 × 18 cm, 8 cm above block, gold rim; success turns it mint with "Nice!" for 1.1 s.
- U5 label: gold glass pill "Tutorial". U6 arrow: 1.5 cm gold voxel cubes, bobs 2 cm, 1.2 s loop.

**Buttons:** modes 5 × 5 cm (icon 2.4 cm), Check 9 × 5 cm pill after a divider, B6/B7 8 × 4 cm outline pills.
Mode colours: Chisel #FFC93C · Mark #5FD3F3 · Restore #C9B8FF · Move #FFA8D4 · Check #5EE0A0.
States: idle = glass 22%, rim 55%, coloured icon · hover = +0.8 cm toward hand, scale 1.08, full rim + glow · pressed = scale 0.9, mode colour 60% · selected = solid mode colour, white 0.35 cm rim, icon/label in ink #2E2550 · disabled = glass 10%, dashed rim, content 35%.

**Cubes (4 cm, bevel 0.3 cm, 0.25 cm gaps):** face shade via vertex colour: top 100%, front 86%, side 74%; bevel ring has its own vertex colour.
C1 marble #FFEFD2, ring white · C2 hover 35% whiter, ring glow, no movement (cube stays in place) · C3 marked #5FD3F3, double ring white + #BDF0FF · C4 wrong #FF7A63, ring #FFD0C6, one wobble ±6° · C5 ghost #C9B8FF at 26% (60% hover), numbers cream at 55% · C6 tutorial gold #FFD36B ring pulsing 1.2 s · C7 pop: sun flash 60 ms, squash 85%, 5 marble chips + 8 dust sprites, gone by 450–600 ms.
Material: colour = mix(vertexColour, numberInk, atlasAlpha).
**As built:** shader `Assets/Materials/ChiselCube.graphShader`: `mix(vertexColour, inkColor, atlasAlpha) * tint` (params `numberAtlas`, `inkColor`, `tint`). It drives the existing `ChiselAtlasUnlit` (block, statues, title; ink #2E2550), `ChiselGhost` (ink cream #FFFAF0 at 55%) and `ChiselSilhouette` materials. Mesh is built in `ChiselBlockMesh.ts`: each exposed face = inner quad with the clue tile + a 4-trapezoid bevel ring with inner/outer vertex colours; gap and bevel scale with cube size; solve merge (flat tile) drops bevels and gaps. Additions not in the spec: black two-sided plugs fill the gaps between present cubes (black is see-through on Specs, but without them you saw bevel edges through the gaps at an angle); the C6 pulse is an overlay mesh of the lit rings on a runtime clone of the material whose `tint` is animated, so the block isn't rebuilt per frame. Colours are `@input`s on `ChiselBlockController`. Statues still use flat faces (bevel or not is for step 4).

**Number atlas:** `chisel-numbers-atlas.png`, 1536 × 1024, white on transparent, 6 cols × 4 rows of 256 px. Row 1 plain 0–5, row 2 circled 0–5, row 3 squared 0–5, row 4 tile 1 = blank. 0–5 covers every clue (largest puzzle is 5³). In code: tile = style row × 6 + clue; `TILE_BLANK` 18, `TILE_FLAT` 19 (`ChiselSceneContracts.ts`).

**Tutorial Restore step (as built):** block `t_groove`, a 3×3 plate one cube thick at mid-height, with its middle front-to-back line popped. Card: "Popped cubes by mistake? Pinch Restore, then pinch the see-through ghost at the front. Every popped cube in the line you point along comes back." One pinch on the front ghost brings back all three. Not yet looked at in the preview.

**Statues:** grey = stone #D6DCEA at 85%, white rings, slow breathing glow · hover lifts 1.5 cm, plinth ring lights #FFC93C · solved = smoothed, palette from puzzles.json with any colour below L* 60 lifted to 60 · trophy grey on gold-rimmed plinth, turns gold #FFD36B · plinth 1.2 cm marble slab, 1.5 cm wider than the statue.

**Motion and sound:** see the Motion board for millisecond timelines (M1–M7). Sound changes: replace CheckWrong buzz with soft wooden knocks; trim RestoreWhoosh < 250 ms and PuzzleSummon to ~700 ms; duck music 6 dB under SolveFanfare; vary ChiselPop pitch ±3 semitones.

## Files and locations
- Design canvas: https://claude.ai/artifact/AQSRkwKAEd1NjSiNZDutmN — the v2 boards are in the row titled "Redesign v2 — light on glass" (files `project/R2-*.dc.html`). Boards: System, Panels, Buttons, Cubes, Start, Solve, Tutorial, Motion. Mockups have toggles for sunlit/dim room and glasses/Lens Studio view.
- Brief (Claude Doc): https://claude.ai/artifact/8xWrjQhTa5pnpaNQziTWm6
- v2 assets (white, 512 px icons, tint in Lens Studio): PNGs in `Assets/Icons/v2/chisel-icon-{chisel,mark,restore,move,check}.png` and `Assets/Textures/chisel-numbers-atlas.png`; SVG sources in `design/v2-svg/`. The old `Assets/Textures/ChiselNumbers.png` is unused and can be deleted.
- Tutorial blocks are generated: edit `devpost/puzzles/puzzles.py` (`TUTORIAL` list), run it, then `to_ts.py Assets/Scripts/ChiselPuzzleData.ts`. Steps and card copy are in `Assets/Scripts/ChiselTutorial.ts`.
- LEAF gotcha: right after a TypeScript recompile, `run_leaf_scenario` can time out and leave a run stuck ("A run is already in progress"). Refreshing the visible preview (Preview 1) clears it; then run again. Long scenarios (t1 ≈ 45 s) can also time out at the tool level, so check the log for `PASSED`/`FAILED`.

## User preferences
- Plain, quickly readable copy; sentence case; no clever or AI-sounding phrasing.
- Sans-serif fonts. Never use filled-bar skill-level visuals.
- No Specs device: testing is in the Lens Studio preview, so judge contrast in both preview and (simulated) glasses view. The user's visible panel is **Preview 1**.
- Commit each small working step to `dev`, one-line message, no `Co-Authored-By` line (full rules in `HANDOFF.md`).
- When a request is ambiguous in a way that changes the build (e.g. which "row" Restore uses), ask with concrete options rather than guess.

## Open questions
- User review of the v2 design is still pending.
- `devpost/design-brief.md` is out of date: lines 68, 78 and 95 still say Restore brings back one cube. `HANDOFF.md` says the brief is kept current, so it needs updating (not yet asked for).
- Real statue palettes in puzzles.json need the L* 60 lift checked.
- Confirm the sound notes by ear (they were judged by name only).

## Next steps
1. ~~Unzip the assets into Assets; set up the cube material and apply C1–C6.~~ Done. First, eyeball in Preview 1 what tests pass but no one has looked at: C2 hover, C3 marked, C5 ghosts (cream numbers), C6 gold ring pulse, and the tutorial Restore plate (step 3). `util_show_block` (LEAF) leaves a block summoned for screenshots. Ask the user whether to update `devpost/design-brief.md` for line Restore.
2. Build the shared panel 9-slice + tint material; restyle U1–U5 with it; move the logo to 3 cm above the hint card, outline off.
3. Restyle the toolbar and B1–B7 states with the new icons and mode colours.
4. Statue materials (grey/hover/solved), plinth mesh, trophy grey/gold.
5. Motion: C7 chip pop, check-wrong wobble, then the M6 solve sequence; apply sound changes.
6. Compare each screen with the Start/Solve/Tutorial mockups.
