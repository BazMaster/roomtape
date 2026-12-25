# Progress

## Done and verified on 2026-12-25

- Calculation core, checks, edits, JSON, DXF, OBJ
- Plan, wall and 3D views, panels, survey sheet
- Storage with conflict check between tabs, undo, memory fallback
- Offline mode and an update that waits for the person
- English, Romanian, Russian; light and dark theme
- Unit tests, end-to-end tests in Chromium, Firefox and WebKit

Random rooms with reading errors of 2 mm and 3 mm: results in the README, reasons in decision 2.

Checked that the tests notice broken rules: naming a suspect when there are several candidates, and stopping automatic saving too early, both make tests fail.

## Known gaps

- Not tried on a real phone or in a real room
- DXF and OBJ not opened in real CAD and 3D programs
- The Romanian and Russian texts were not checked by a second reader
- A large contradiction in a room with 16 walls and 30 diagonals takes about a second to analyse on a desktop computer, and longer on a phone
- Corners cannot be dragged on the plan; only things on walls can

## Next step

Measure a real room with a phone and write down everything that gets in the way.
