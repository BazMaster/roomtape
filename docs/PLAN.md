# Plan

## Goal

A person who measures a room for fitted furniture learns about a wrong number while still standing in the room, not in the workshop.

## Scope of v0.1.0

One closed room with straight walls and one ceiling height, things on walls, control measurements, three views, files to take away, offline use on a phone.

Not in scope: several rooms joined together, curved walls, sloped ceilings, furniture, accounts, sync.

## Architecture

| Part | What it does | May use |
|---|---|---|
| `src/core` | Room model, outline, checks, edits, 3D parts, file formats | Nothing else |
| `src/app` | Storage, undo and saving, languages, settings, updates | `core`, Vue reactivity, browser |
| `src/ui` | Components and the Three.js scene | Everything |
| `tools` | Build step for offline use | Node |

The way of a number: a field sends it to `editor.change`, which makes a new room and saves it. `analyse(room)` calculates the outline and the findings. All views draw that one result.

- `model.ts` is what the person entered. `outline.ts` turns it into springs, `solver.ts` finds where they rest.
- `analysis.ts` compares, looks for a suspect and lists what is not measured.
- `objects.ts` places things on walls, `drag.ts` says what a finger may change and what sticks together, `guide.ts` what to measure next, `numbers.ts` reads and writes one number by its place.
- `mesh.ts` makes the 3D parts once, for both the 3D view and the OBJ file.

## Acceptance criteria

- [x] A typed number is never changed by the app
- [x] In random rooms with one mistake and reading errors of 2 mm, an innocent number is named in at most 2% of the rooms
- [x] JSON reads back exactly; bad files are refused with the place of the problem
- [x] DXF and OBJ are read back by independent readers
- [x] A reload, a lost network and an app update keep the room
- [x] The main scenario works with the keyboard and at 360 pixels width
- [x] The app says clearly when storage or WebGL is missing
- [ ] Tried on real phones and in real rooms
- [ ] DXF and OBJ opened in common CAD and 3D programs

## Later, if it proves useful

Ceiling height at several corners, photos on walls, sharing a room by a link, a hint which measurement would help most.
