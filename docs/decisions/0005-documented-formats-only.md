# 5. Only open or documented export formats

**Problem.** People want to take the room into other programs. Many of those have their own file formats without public documentation.

**Options.** Guess such formats from sample files, or export only formats that anybody can look up.

**Choice.** JSON (our own, versioned), DXF in the R12 text version, OBJ, and a printed sheet. The exporters are short, and `tests/support` has small independent readers that read the files back.

DXF R12 has no field for units, so a comment in the file says millimetres. Text is plain ASCII. Assumed lengths are written with `~` on a layer of their own, and a length that disagrees with the others with `?`.

**Cost.** A program that cannot open DXF or OBJ gets only the printed sheet. The Three.js loader reads our OBJ in the tests. The npm package dxf-parser read our DXF in a manual check; it is not a dependency because its last release is from 2022. None of this proves that a certain CAD program shows them well.
