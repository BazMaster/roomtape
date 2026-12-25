# 1. The room is calculated from numbers, not drawn by hand

**Problem.** A plan can be stored as corner positions or as the numbers that were measured. Positions are easy to draw, but they lose the most important thing: what was measured and what was guessed.

**Options.**

1. Store corner positions. Changing a wall moves a corner. Nobody can tell later which numbers are real.
2. Store lengths and angles and walk along the walls. Honest, but all mistakes end up in the last wall, and diagonals have no place.
3. Store all numbers with their status and find the outline that fits them best.

**Choice.** Option 3. Every number acts like a spring: measured ones are very stiff, assumed corners are soft, assumed lengths are the softest. The outline is where the springs come to rest (weighted least squares, Gauss-Newton with Levenberg damping, `src/core/solver.ts`).

**Cost.** About 250 lines of mathematics that must be understood by whoever changes them. The outline is recalculated after every change. Typed numbers can differ from drawn ones, so the interface must show that.
