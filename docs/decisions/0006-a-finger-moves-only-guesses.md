# 6. A finger moves only guesses

**Problem.** On a phone people expect to drag walls and the edges of a window. But a finger is off by several centimetres, and a touch by accident must not destroy a number that somebody measured.

**Options**

- Dragging changes everything, with undo. Simple, but a lost measurement may be noticed only in the workshop.
- Dragging works only in a special mode. Safe, but one more thing to learn.
- Dragging changes guesses only. A measured number stays, and the app says which number holds the wall.

**Choice.** The third. The message has a button that opens the number. There it can be typed again or marked as a guess.

A wall moves in parallel: its neighbours get longer or shorter, corners keep their angles. A corner moves its two walls. Steps are 10 mm. The rules are in `src/core/drag.ts`.

**Cost.** Once most walls are measured, little can be dragged. That is intended: then the tape decides, not the finger. A browser can still take a touch away for scrolling, so the whole drawing has `touch-action: none` and cannot be used to scroll or zoom the page.
