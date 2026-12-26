# 9. One row of tabs

**Problem.** The drawing had tabs (plan, wall, 3D) and the numbers had their own (measure, check, on walls, files). To work on a wall, a person had to choose "wall" twice.

**Options**

- Keep both rows and switch one when the other changes. Then a tab moves without being touched.
- One row. Each tab shows a drawing together with its numbers.

**Choice.** One row: Plan, Walls, 3D, Check, Files. Check and Files show the plan, because their results are found there. On a phone the numbers are a drawer over the drawing. It is closed at first, except for Check and Files, which are nothing without it.

The properties of one thing open in a window after a double click or double touch, or with Enter on a selected thing. The browser event `dblclick` is not used: the first touch selects the thing, its handles appear, and the second touch would land on one of them.

**Cost.** Some combinations are gone, for example 3D beside the check list.
