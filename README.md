# Chisel

A 3D nonogram puzzle for Snap SPECS, built in Lens Studio.

## Inspiration

I wanted to make a logic puzzle that was calm, satisfying in AR, and easy to pick up. I love 2D nonograms myself, and I imagine many people like me would enjoy a 3D version.

## What it does

Chisel places grey statues on nearby surfaces as a level-select layout. Each grey statue is made of rough cubes. Select a statue to start solving its 3D nonogram. The tools are:

- Chisel: pop away a cube.
- Mark: tag a cube you want to keep.
- Restore: bring back a line of cubes that were chiseled away.
- Move / Rotate: grab the puzzle to inspect its other faces.
- Check: see if the puzzle is solved.

The numbers on each cube show how many cubes in that line should be kept. A plain number means those cubes form a single group, with no chiseled cubes between them. A circle around the number means they are split into two groups, and a square means three groups.

When you've finished your moves, press Check. If the solution is correct, the cubes merge into a low-poly, colored model and become a finished statue. The finished statue replaces the grey cubic one and stays on display on your surface. There are 7 puzzles, plus a tutorial that teaches the mechanics and the controls.

## How I built it

Built in Lens Studio 5.25, using Claude through the Lens Studio MCP.

1. The `plan-lens` skill from Devpost Learn interviewed me about my idea and wrote a design brief.
2. CLAD worked from that brief and built the app from the ground up.
3. Through the Lens Studio MCP, the agent could control the editor and work in it directly.
4. I checked each change in the preview and gave feedback on what to change.

From there, the agent and I went back and forth to iterate on the design.

## Challenges I ran into

- Designing without the glasses was harder than I expected. I couldn't experience the Lens firsthand or get a feel for it.
- Design guidance for SPECS was also hard to find. There is nothing like Material Design, where every do and don't is laid out in detail. Since I don't use AR glasses, it was hard to guess how things would feel without trying them on, so I relied solely on Lens Studio.

## Who it's for

People who enjoy puzzles like sudoku, and especially 2D nonograms. Anyone who has never done a logic puzzle can learn easily through the tutorial. On the glasses, the puzzles and finished statues can be inspected like real objects: grab them and turn them around in your hand.

## What I learned

- There are already many experiences made for SPECS. While looking at existing Lenses and previous hackathon entries, I found that every idea that came to mind had already been done. Ideation was the longest step of this project.
- LEAF scenarios were incredibly helpful for testing, saving me from going through every test by hand.

## Built with

- Lens Studio 5.25, for SPECS
- Interaction Kit and UI Kit
- LEAF for automated tests
- TypeScript
- Fonts: [Rubik](https://github.com/googlefonts/rubik) and [Mogra](https://github.com/lipiraval/mogra), both under the SIL Open Font License 1.1 (license files in `Assets/Fonts/`)

The game spec is in [`devpost/design-brief.md`](devpost/design-brief.md), and the puzzle solver is in [`devpost/puzzles/`](devpost/puzzles/).

Made for the [Learn AR with SPECS](https://learn-specs.devpost.com/) hackathon.
