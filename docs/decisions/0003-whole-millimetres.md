# 3. Whole millimetres and tenths of a degree

**Problem.** Computer fractions do not store 0.1 exactly, and people do not read a tape better than a millimetre.

**Options.** Fractions of a millimetre everywhere, metres, or whole millimetres.

**Choice.** Typed lengths are whole millimetres, typed angles are whole tenths of a degree (`900` is 90°). They are stored as integers, so a saved file reads back exactly. Corner positions are results, not data: they are ordinary fractions, are never stored, and are rounded only for the screen and for export (0.1 mm in DXF and OBJ).

A comma is accepted only as a thousands mark. `3,6` could mean metres, so it is refused instead of guessed.

**Cost.** A laser that shows half millimetres has to be rounded by the person.
