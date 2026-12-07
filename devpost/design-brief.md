---
status: approved
---

# Design brief: Chisel (3D nonogram)

## The one spatial moment
A basketball-sized puzzle block of numbered cubes hovers in front of me and is the centre of my attention. I grab it to look at it from all angles, or walk around it, and chisel away the cubes that don't belong until a hidden object or animal made of cubes is revealed.

## Why it belongs on glasses
- Uses: draws in the world, leaves your body free
- Why it's better than the phone or laptop version: the puzzle is a real-sized 3D object in my room. I read its sides by turning it in my hand, walking around it, or bringing it closer to my face, instead of fiddling with a rotate camera on a flat screen. Solved puzzles end up as coloured models on shelves and tables around the room.

## Product or overlay
- Type: product (the puzzle is the experience)
- What the real version senses: the room's real level surfaces (tables, shelves, sideboards), found with surface hit tests as the user looks around. The puzzle itself needs nothing.
- In the preview: the same surface detection runs against the simulated room (Sunlit Room). The Lens adds no furniture of its own.

## How the puzzle works
- Each puzzle is a block of cubes. Hidden inside is a shape (an object, animal or thing) made of cubes.
- Each number on a cube tells how many cubes in that same line belong to the final shape. Each cube face shows the clue for the line running straight through that face, but only on the key lines: lines whose clue isn't needed to solve the puzzle by logic show a blank face, so the block isn't crowded with numbers.
- Group markers: if the cubes that belong in a line are split into separate groups, the number shows it. A plain number means one unbroken group, a circle around the number means two groups, and a square around it means three or more.
- The player chisels away cubes that don't belong and marks cubes they want to keep.
- A wrong chisel removes the cube and says nothing.
- Puzzle sizes vary with difficulty: 3×3×3, 4×4×4 and 5×5×5. No puzzle is bigger than 5×5×5.
- Several puzzles of varied difficulty, each a different recognisable shape. Original shapes and look, not copied from any existing game.

## The puzzles
Theme: someone carving decorations for their living room. Each solved puzzle is a little statue: a small model of a house, an animal, a fruit and so on.

Every shape must actually look like the thing it represents, in that thing's colours, so the player reads it easily (a duck has a duck's shape and duck colours). Each cube of the solution has its own colour, shown when solved. Avoid very dark colours; they turn see-through on glasses.

Starting set, easiest to hardest (default: drafted to fit the theme):
1. Little house, 3×3×3: cream walls, red pitched roof.
2. Apple, 4×4×4: red body, brown stem, green leaf.
3. Mushroom, 4×4×4: red cap with white spots, cream stalk.
4. Duck, 5×5×5: yellow body, orange beak.
5. Potted cactus, 5×5×5: green cactus, terracotta pot.
6. Sitting cat, 5×5×5: orange with white chest and paws, pink nose.
7. Elephant, 5×5×5: soft grey, white tusks.

Testing the puzzles (CLAD's job, before building them into the Lens):
- Every puzzle must have exactly one solution that can be worked out logically from its numbers and group markers, without guessing. This is important. Check each with a solver.
- If a puzzle has more than one solution, first check whether the group markers already make it unique. Only if they don't, adjust the shape slightly while keeping it recognisable, then check again. Never change a number so it no longer matches the shape. Show only the key numbers: a number may be hidden only if the puzzle still has exactly one logical solution without it.
- Render each solved shape and confirm it clearly reads as its thing from the front.
- Report the result for each puzzle.

## Visual style
- Overall: light on glass. Light and bright throughout, since black and dark colours turn see-through on glasses. No dark panels, outlines or shadows.
- Panels (start hint, Check message, tutorial card, "Tutorial" label): faint periwinkle glass with a bright cream rim and a soft glow, cream text. The Check message turns coral when cubes are wrong and mint when all are right. The tutorial card has a gold rim.
- Fonts: Mogra for titles and button labels, Rubik for body text.
- Unsolved cubes: 4 cm marble cubes (#FFEFD2) with a bevelled white edge and small gaps between them. Each face is shaded a little differently (top brightest) so the block reads as 3D.
- Numbers: deep ink (#2E2550) on the light cubes, so on the glasses they look carved in. This is the one intended dark colour.
- Hovered cubes: 35% whiter with a glowing edge. They stay in place.
- Marked cubes: aqua (#5FD3F3) with a double light rim.
- Wrong cubes after Check: coral (#FF7A63) for about 1 second.
- Ghost cubes (Restore mode): faint grape (#C9B8FF).
- Chiselling a cube: a quick sun flash and squash, then it breaks into a few marble chips that fall and fade.
- Mode colours: Chisel sun, Mark aqua, Restore grape, Move pink, Check mint. The selected mode button is filled with its colour.
- Grey statues: crisp stone voxels (#D6DCEA) with white edges, on a cream plinth, with a slow breathing glow.
- Solved models: smooth, merged shapes in soft, vibrant colours suited to each object or animal. Colours too dark to read on glasses are lifted to a lightness of at least 60.
- Title: "Chisel" in chunky 3D block letters, after `References/title-1.png`. Strokes are 2 cubes wide with a deep extrusion, and the l stands taller than the rest. The letter fronts are uncarved marble, and each letter's cube colour shows only on its cut sides (tomato, clay, sun, leaf, sky, grape). No outlines or glow. It floats just above the start hint and shows and hides with it.
- "Solved!" in the same block letters, sun yellow, its letters bouncing in a wave, in the toolbar's place under the block (the toolbar hides during the solve). It shows from Check until the player puts the solved model away. No flying chips.

## Where things live
- Where the user is looking during the main task: at the active puzzle block in front of them.
- Active puzzle block: hovers in the centre of view, about 60 to 70 cm in front of the user and slightly below eye level (default). About 24 cm across, like a real basketball, for small puzzles.
- Cube size: each cube is at least about 4 cm so the numbers are always readable, so bigger puzzles make a bigger block (a 5×5×5 is about 21 cm across).
- Mode buttons (Chisel, Mark, Restore, Move/Rotate) and the Check button: in one glass toolbar under the puzzle, tilted 20° toward the user. Small enough to read in one go without turning the head. They follow the puzzle but stay upright and facing the user when the block is rotated.
- Check message: a pill in front of the block's upper half, so it stays in the glasses' view.
- Grey statues: crisp grey models of each puzzle's final shape on small plinths, sitting on the room's real level surfaces (tables, shelves, sideboards), spread apart (at least 50 cm) so the user walks between them. Each statue appears on a free, flat spot as the user looks around, facing the user. If not all have a spot after 20 seconds, the floor also counts and spacing drops to 30 cm. A statue lifts 1.5 cm and its plinth edge lights up when aimed at.

## Hands and input
- Pick a puzzle: pinch a grey silhouette on a real surface; the puzzle block comes in front of the user.
- Switch modes: pinch one of the big mode buttons. The current mode is clearly highlighted. One pinch on a cube then does what the mode says.
- Chisel mode: pinch a cube to pop it away.
- Mark mode: pinch a cube to mark it as one to keep (pinch again to unmark (default)). Marked cubes look clearly different (default: a colour tint).
- Restore mode: faint ghost cubes appear where cubes were chiselled. Pinch a ghost to bring back every chiselled cube on the line running into the block from the face you pinch, which is the line that face's number counts. It works the same from any side.
- Move/Rotate mode: the block is held like a real object in the pinching fingers: it follows the hand's movement and rotation 1:1, and a twist turns it around the point where it is held. Bring it closer to see it bigger. Let go and it stays hovering where it was left.
- Check button: tells the player whether the puzzle is finished, or says how many cubes are wrong, e.g. "2 cubes are wrong", and shows which cubes are wrong. Wrong cubes counted: chiselled cubes that belonged to the shape, and remaining cubes that should be gone (default).
- Put a puzzle away: pinch empty space, flick the hand quickly in any direction, and let go. An unfinished puzzle flies back to its grey statue and its progress is kept. A solved puzzle waits in front of the user until this flick, then flies home and replaces its grey statue. A slow pinch-and-move or a plain pinch in empty space does nothing.
- Pick another statue while a puzzle is open: it switches at once, and progress on both is kept.
- Inspect a solved puzzle: pinch its coloured statue. The finished model comes out in front of the user, with no numbers and no buttons. Pinch and move it to turn it and look at it. A flick puts it back.
- Targets are big and highlight when aimed at.
- Voice: none.

## Tutorial
- A grey trophy statue goes on the first real surface found, before any puzzle statue, with a floating "Tutorial" label above it and a bobbing arrow pointing down at it. Pinch it to start the tutorial.
- The tutorial is optional and can be abandoned at any point with "Exit tutorial" on the step card. Abandoning resets its progress, so the next start is step 1. Picking a puzzle statue also abandons it. "Skip step" skips one step.
- A step card above the block shows "Step n of 12", the step's title and one or two sentences. Each step moves on by itself once its goal is done: the card turns mint and says "Nice!".
- Steps: 1 Chisel (pop the glowing cubes), 2 Mark, 3 Restore (bring back a line of ghosts with one pinch), 4 a 0 (pop the whole row), 5 a full row (mark all), 6 a plain number (one group: mark the middle 3 of a 4 in 5), 7 a circled number (two groups), 8 a squared number (three or more groups), 9 Move/Rotate (turn the block to read numbers on its edges), 10 lines cross (solve a flat 3×3 using rows and columns; blank faces have no hint), 11 Check (solve a trophy and press Check), 12 Put it away (flick to send the solved trophy home).
- Tutorial blocks are single rows or flat slabs. Their numbers sit on the row ends and slab edges, since the faces pointing straight at the user would give the answer away.
- Solving step 11 plays the normal solve, and the gold trophy waits in front of the user. Step 12 teaches the flick, which sends it home. Skip step or Exit tutorial also sends it home; the trophy is earned either way. The tutorial can be replayed.
- A flick does nothing on steps 1 to 11; Exit tutorial is the way out.

## When things show
- Start hint: one card in front of the user with two lines, "Look around to find the grey statues" and "Pinch a grey statue to start solving", in large, easily readable text. It stays until the user picks a puzzle, and comes back after a solve. If no statue has been placed after 30 seconds (no surface found, not even the floor), the first line becomes "No surface found. Look at a table" until the first statue appears.
- Grey silhouettes: hidden until placed on a real surface; then stay there until solved, when they are replaced by the coloured solved model.
- Active puzzle and its buttons: show when a puzzle is picked, until it is solved or put away with a flick.
- Ghost cubes: show only in Restore mode.
- Wrong cubes: turn coral for about 1 second after pressing Check, then go back to their own colour.
- Check result message: shows in front of the puzzle for 2.4 seconds after pressing Check, then fades. Copy: "2 cubes are wrong", "1 cube is wrong", "All cubes are right", with the count in a round badge.
- On solve: input locks and the puzzle rises to hover in front of the user. The numbers on the cubes disappear. The shape turns upright to the solution's correct orientation, the gaps close and the edges flatten into one merged model, and colour sweeps up from the base with a sparkle. The solved model then waits in front of the user, with "Solved!" still bouncing below it.
- Put-away tip: 6 seconds after the solved model is fully coloured, a pill under "Solved!" says "Pinch empty space and flick / to put it away". It stays until the flick.
- After the flick: "Solved!" hides and the model flies home on a short arc, shrinking to statue size. When it lands, the plinth edge lights up and a ring of dust puffs out. An unfinished puzzle that is put away lands with the dust puff only.
- If something needs attention out of view: none.

## Done criteria
Each one can be checked in Lens Studio's preview.
1. Pinching a grey silhouette on a real surface brings that puzzle's block in front of me.
2. Pinching each mode button switches the mode and highlights it: in Chisel mode pinching a cube removes it, in Mark mode pinching a cube marks it, in Restore mode pinching a ghost cube brings it back, and in Move/Rotate mode the block follows my pinching hand's movement and rotation like a real object.
3. With 2 wrong cubes, pressing Check says "2 cubes are wrong" and shows which ones.
4. Completing a puzzle and pressing Check plays the solve, even if the block was moved away: it rises to hover in front of me, numbers disappear, it turns upright to the solution's orientation while the edges round, cubes merge into a smooth coloured model, and after a flick it flies back to its spot, where it replaces the grey silhouette.
5. Puzzles of different sizes (at least a small one like 3×3×3 or 4×4×4 and a larger one) can be picked and solved, and their numbers are readable from where I stand.
6. Grey silhouettes appear on the room's real level surfaces (no Lens-made furniture), spaced apart, each has exactly one solution from its numbers (solver check), and each solved statue clearly reads as its thing in its colours.
7. A "Tutorial" statue with a label and an arrow appears on the first real surface found in view at the start. Pinching it starts a 12-step tutorial that can be completed step by step (ending with a gold trophy statue), skipped a step at a time, or abandoned at any point, after which it starts again from step 1.

## Out of scope
- Saving progress between sessions.
- Two-hand gestures. All input is pinch, grab, buttons, and the pinch-and-flick that puts a puzzle away.
- Voice commands.

## Risks and open questions
- Readability of numbers at larger puzzle sizes and on far sides of the block: logic can be checked in the preview, feel unproven.
- Comfort of holding and turning the block for a long puzzle: feel unproven.
- Flick speed and distance thresholds are tuned in the preview only: feel unproven on real hands.
- A far pinch in Move/Rotate mode grips the block's front face, so a twist swings the block around that point rather than its centre.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Interaction Kit (IK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
