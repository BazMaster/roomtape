# 7. One number at a time on a phone

**Problem.** A new room showed nine fields at once and gave the drawing a third of the screen. A person who measures one room in their life does not know where to start.

**Options**

- Shorter lists and better labels.
- A wizard that must be finished.
- The drawing fills the screen, with one line below it that names the next number. All fields stay one touch away.

**Choice.** The third. The order is walls, ceiling, a diagonal, a second diagonal as a check, things on walls (`src/core/guide.ts`). Angles are never asked for, because a tape cannot measure them: diagonals decide them. Only diagonals inside the room are asked for.

Touching a number opens only this number. The sheet stands at the top, because the keyboard covers the bottom. A guess is shown behind the empty field and never filled in. The line "= 425 cm" helps to notice a missing zero.

**Cost.** Two ways to enter the same number. Both use the same reader and the same limits.
