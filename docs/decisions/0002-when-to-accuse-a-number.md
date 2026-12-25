# 2. When a number is called wrong

**Problem.** The best fit spreads one mistake over several walls, so the wall with the biggest difference is often innocent. Also, no reading is exact: small errors must not look like a mistake.

**First version.** Leave out one number at a time, and name the only one whose removal brings all others within the tolerance. It worked with exact numbers and failed with ordinary errors of 2 mm: in 48 of 198 rooms without a mistake it blamed a number.

There were two reasons. The app divides what is left after the fit by how strongly the other numbers check it. With a weak check this also makes small errors big. And in a room with 30 numbers, one is usually unlucky.

**Choice.**

1. *Is there a contradiction?* Divide by the square root of the check. Then an ordinary error has the same size for every number. Surveyors know this as Baarda's data snooping. The limit is 1.2 tolerances (plus half a millimetre for rounding), because many numbers are tested at once.
2. *Which number?* Leave out each number and see how much disagreement remains. Those close to the best result are candidates, except walls read twice with the same result.
3. *Name it?* Only if there is one candidate, it leads by about one tolerance, and without it the rest agrees.

The limits 1.2 and 1 were chosen by trying several values on random rooms. `tests/core/noise.test.ts` uses other random rooms and protects the result.

**Cost.** The app is more careful: with exact numbers and few diagonals it names a wrong wall less often than before (17 instead of 30 of 198 rooms for a mistake of 30 mm). It cannot know that the numbers are exact. A smaller tolerance tells it. The example room needed one measured corner before wall F could be named. Two mistakes in one room can still mislead the app.
