# RoomTape

Check the measurements of a room while you are still in it.

People who make fitted kitchens and furniture measure the room at the customer's home. One misread number is often noticed only when the furniture does not fit. RoomTape is a browser tool for that visit: type what the tape or laser shows, see the room, and be told when two numbers cannot both be true.

![A plan of an invented kitchen. Wall F is red. The panel says: Wall F looks wrong. You typed 3,905 mm, the others give 3,805 mm.](docs/media/check.png)

| 3D, near walls hidden | On a phone |
|---|---|
| ![The same kitchen in 3D](docs/media/space.png) | <img src="docs/media/phone-check.png" alt="The check panel on a phone" width="260"> |

The kitchen in the pictures is invented.

## What it does

- **Every number has a status.** Measured, assumed, or following from the measured ones. The drawings, the DXF file and the printed sheet show the difference.
- **Checks.** Add diagonals, corner angles or second readings of a wall. RoomTape compares them with the drawing, in millimetres, with a tolerance you set.
- **Names a wrong number only with proof.** If the data is not enough, it lists the candidates and asks for one more reading. A typed number is never changed.
- **Things on walls.** Doors, windows, sockets, water, gas, vents and boxed pipes, measured from the left or right corner, with warnings when they overlap or do not fit.
- **Three views.** Plan, every wall from the front, and 3D.
- **Files.** JSON to open again, DXF for CAD, OBJ for 3D programs, and a survey sheet to print with a list of what is still not measured.
- **Works offline.** No server, no account, no tracking. English, Romanian and Russian.

## Run it

You need [Node](https://nodejs.org) 24.

```sh
npm ci
npm run dev
```

Open http://localhost:8170 and choose **Open the example**. Offline mode works only in the built version: `npm run build`, then `npm run preview`.

## How it works

Every number acts like a spring. A measured number is a very stiff spring, an assumed one is soft. The outline of the room is where all springs come to rest, so guesses give way and measured numbers do not. This is a weighted least squares fit, about 250 lines in [`solver.ts`](src/core/solver.ts), without a mathematics library.

When measured numbers disagree, RoomTape leaves out one number at a time and calculates again. If the room has one mistake, leaving out the wrong number always makes the others agree. So when only one number has this effect, it is the wrong one. When several have it, nobody can know yet, and the app says so.

The calculations live in `src/core` and know nothing about Vue, Three.js or the browser. More in [docs/PLAN.md](docs/PLAN.md) and [docs/decisions](docs/decisions).

## Tests

```sh
npm test                 # calculations, files, storage, languages
npx playwright install   # once
npm run test:e2e         # Chromium, Firefox and WebKit
```

Rooms with random shapes check the rules that matter: the outline is found again from its measurements, and an innocent number is never called wrong. DXF and OBJ files are read back by small readers written only for the tests.

## Limitations

- One room, straight walls, one ceiling height, up to 16 walls.
- The proof about a wrong number assumes one mistake. With two mistakes the app usually says that it cannot decide, but it can be misled.
- A four-wall room needs more than its two diagonals before a single number can be named: measure some corners or read the walls twice.
- DXF and OBJ were checked only by the tests. They were **not** opened in AutoCAD, LibreCAD, SketchUp, Blender or any other program.
- Tested in desktop browser engines, also at phone size, but not on real phones.
- Rooms stay in one browser on one device. Clearing the browser data deletes them, so save the JSON file.
- It does not replace a professional survey. Gas and electricity need a specialist.

## License

[MIT](LICENSE)
