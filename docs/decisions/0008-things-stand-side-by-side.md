# 8. Things stand side by side, and overlap only on purpose

**Problem.** Own objects such as boards are placed next to each other, and a finger cannot hit an edge exactly. Two solid things in one place are nearly always a mistake. But a board in front of a socket is normal.

**Options**

- Only warn about an overlap. Simple, but every drag has to be corrected.
- Never allow an overlap. Then a covered socket cannot be drawn, and a typed number would have to be refused or changed.
- Dragging and adding avoid other things, typing does not. A thing can be marked "may overlap".

**Choice.** The third. An edge within 8 pixels, at most 100 mm, jumps to the next edge, corner, floor or ceiling. A thing that is pushed against another one waits beside it and appears behind it when the finger is far enough. A new thing takes the free place nearest to the middle of the wall. A typed number is never changed, so typing can still cause an overlap, and the check reports it.

The mark belongs to one thing and holds for every neighbour. A mark for each pair would be more exact, but nobody wants to manage pairs.

**Cost.** Near an edge a finger cannot set a small gap; it has to be typed. The file format got the fields `name` and `overlaps`, so it is version 2 now. Version 1 is still read, but an older app cannot open new files.
