# 2. A number is called wrong only with proof

**Problem.** When measurements contradict each other, the best fit spreads the mistake over several walls. Marking the wall with the biggest difference often blames an innocent one.

**Options.**

1. Mark the biggest difference. Simple and often wrong.
2. Only say "something is wrong". Honest but not helpful.
3. Leave out one number at a time and see whether the rest agrees.

**Choice.** Option 3. If the room has one mistake, leaving out the wrong number always makes the others agree, so the wrong number is always among the candidates. One candidate means proof, and the drawing then leaves this number out. Several candidates mean that the data is not enough: the app lists them and asks for one more reading. A wall that was read twice with the same result is not a candidate.

`tests/core/analysis.test.ts` puts a mistake into random rooms and checks that an innocent number is never named.

**Cost.** One extra calculation for each measured number, but only when there is a contradiction. With two mistakes in one room the method cannot promise to be right. A mistake smaller than the tolerance is not seen.
