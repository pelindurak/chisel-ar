# Chisel

A 3D nonogram puzzle for Snap SPECS, built in Lens Studio.

## What it does

The Lens, "Chisel", places grey statues on surfaces as a level-selection layout. Each grey statue is made up of rough cubes. The user can select a statue to start solving its 3D nonogram puzzle. The main tools are:

- Chisel: pop away a cube.
- Mark: tag a cube you want to keep.
- Restore: bring back a line of cubes that were chiseled away.
- Move / Rotate: grab the puzzle to inspect its other faces.
- Check: see if the puzzle is solved.

The numbers on each cube show how many cubes in that line should be kept. A plain number means those cubes form a single group (no chiseled cubes between them). A circle around the number means they are split into two groups, and a square means three groups.

When the user has finished their moves, they press the Check button. If the solution is correct, the cubes merge into a low-poly, colored model, becoming a finished statue. The finished statue replaces the old grey, cubic one and is displayed on a surface. There are 7 puzzles, plus a tutorial that teaches the mechanics and the controls.

## Who it's for

People who enjoy puzzles like sudoku, and especially 2D nonograms. Someone who has never done a logic puzzle can also learn easily by going through the tutorial. On the glasses, the puzzles and the finished statues can be inspected like real objects: grab them and turn them around in your hand.

## What I learned

- There are already many experiences made for SPECS glasses. While looking at existing SPECS Lenses and previous hackathon entries, I saw that anything that immediately came to mind had already been done. Ideation was the longest step of this project.
- LEAF scenarios were incredibly helpful for testing, instead of going through the test motions myself.
- The design was also hard to come up with. I could not find extensive guidelines for designing for SPECS; there was nothing like Material Design, where every design do and don't is laid out in detail. As someone who does not use AR glasses, it was hard to guess how things would feel without trying them on, so I relied solely on Lens Studio.

## Built with

- Lens Studio 5.25, for SPECS
- Interaction Kit and UI Kit
- LEAF for automated tests
- TypeScript
- Fonts: [Rubik](https://github.com/googlefonts/rubik) and [Mogra](https://github.com/lipiraval/mogra), both under the SIL Open Font License 1.1 (license files in `Assets/Fonts/`)

The game spec is in [`devpost/design-brief.md`](devpost/design-brief.md), and the puzzle solver is in [`devpost/puzzles/`](devpost/puzzles/).

Made for the [Learn AR with SPECS](https://learn-specs.devpost.com/) hackathon.
