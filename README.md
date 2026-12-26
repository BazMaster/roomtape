# RoomTape

Check the measurements of a room while you are still in it.

People who make fitted kitchens and furniture measure the room at the customer's home. One misread number is often noticed only when the furniture does not fit. RoomTape is a browser tool for that visit: type what the tape or laser shows, see the room, and be told when two numbers cannot both be true.

**Try it: https://bazmaster.github.io/roomtape/**

![A plan of an invented kitchen. Wall F is red. The panel says: Wall F looks wrong. You typed 3,905 mm, the others give 3,805 mm.](docs/media/check.png)

| 3D, near walls hidden | On a phone: a window with edges to drag | On a phone: the check |
|---|---|---|
| ![The same kitchen in 3D](docs/media/space.png) | <img src="docs/media/phone-window.png" alt="The front view of a wall on a phone. The selected window has a handle on every edge." width="260"> | <img src="docs/media/phone-check.png" alt="The check panel on a phone" width="260"> |

The kitchen in the pictures is invented.

## What it does

- **Every number has a status.** Measured, assumed, or following from the measured ones. The drawings, the DXF file and the printed sheet show the difference.
- **Checks.** Add diagonals, corner angles or second readings of a wall. RoomTape compares them with the drawing, in millimetres, with a tolerance you set.
- **Points at the wrong number when one stands out clearly.** If several could be wrong, it lists them and asks for one more reading. A typed number is never changed.
- **Things on walls.** Doors, windows, sockets, water, gas, vents, boxed pipes and own objects with any name and size, measured from the left or right corner. They stick to each other while you drag them, and the app warns when they overlap or do not fit.
- **Made for a phone.** The app asks for one number at a time and says what to measure next. Walls, corners and the edges of windows can be dragged while they are guesses; a finger never changes a measured number. A double touch opens all properties of a thing.
- **Three views.** Plan, every wall from the front, and 3D.
- **Files.** JSON to open again, DXF for CAD, OBJ for 3D programs, and a survey sheet to print with a list of what is still not measured.
- **Works offline.** No server, no account, no tracking. English, Romanian and Russian.

## Run it

You need [Node](https://nodejs.org) 24.

```sh
git clone https://github.com/BazMaster/roomtape.git
cd roomtape
npm ci
npm run dev
```

Open http://localhost:8170 and choose **Open the example**. Offline mode works only in the built version: `npm run build`, then `npm run preview`.

## How it works

Every number acts like a spring. A measured number is a very stiff spring, an assumed one is soft. The outline of the room is where all springs come to rest, so guesses give way and measured numbers do not. This is a weighted least squares fit, about 250 lines in [`solver.ts`](src/core/solver.ts), without a mathematics library.

No reading is exact, so small differences are normal. The **tolerance** (5 mm at first) says how far off one careful reading may be. Several small errors can add up to more than that, so the app warns a little later than at the tolerance itself.

When the difference is too big for that, RoomTape leaves out one number at a time and calculates again. Leaving out the wrong number helps most. A number is named only when leaving it out makes the rest agree and helps clearly more than leaving out any other. Otherwise the app lists the numbers that explain the difference about equally well. The reasons are in [decision 2](docs/decisions/0002-when-to-accuse-a-number.md).

The calculations live in `src/core` and know nothing about Vue, Three.js or the browser. More in [docs/PLAN.md](docs/PLAN.md) and [docs/decisions](docs/decisions).

## Tests

```sh
npm test                 # calculations, files, storage, languages
npx playwright install   # once
npm run test:e2e         # Chromium, Firefox and WebKit
```

Random rooms are measured with ordinary reading errors: normally distributed, with a standard deviation of 2 mm for lengths and 0.2° for corners. One wall gets a mistake, and the tests count how often the app is right. Results for 1000 rooms with 5 or more walls and a tolerance of 5 mm:

| Controls | Mistake | Right wall named | Innocent number named | List of candidates | No warning |
|---|---|---|---|---|---|
| all diagonals | none | - | 0.2% | 1.6% | 98.2% |
| all diagonals | 100 mm | 98.0% | 0% | 2.0% | 0% |
| few diagonals | none | - | 0% | 0.7% | 99.3% |
| few diagonals | 30 mm | 7.8% | 0.1% | 66.7% | 25.4% |
| few diagonals | 100 mm | 16.2% | 0% | 72.7% | 11.1% |

"Few" is one diagonal less than walls. Make the table yourself in a POSIX shell: `ROOMS=1000 npm test -- noise --disable-console-intercept`.

DXF and OBJ files are read back by small readers written for the tests, and OBJ also by the loader of Three.js.

## Limitations

- One room, straight walls, one ceiling height, up to 16 walls.
- A named number is a strong hint, not a proof. Read it again before you change it. With two mistakes in one room the app can be misled.
- The tolerance must fit your readings. With errors of 3 mm (standard deviation) and the tolerance still at 5 mm, 31% of 1000 rooms without any mistake got a warning, and in 5% an innocent number was named. If you get warnings and new readings do not change the numbers, set a larger tolerance.
- A mistake can stay unseen when few numbers check it, or when it is not much bigger than the tolerance.
- A four-wall room needs more than its two diagonals before a single number can be named: measure some corners or read the walls twice.
- DXF and OBJ were read by other libraries (dxf-parser once by hand, the Three.js loader in the tests). They were **not** opened in AutoCAD, LibreCAD, SketchUp, Blender or any other program.
- Tested in desktop browser engines, also at phone size, but not on real phones.
- Rooms stay in one browser on one device. Clearing the browser data deletes them, so save the JSON file.
- It does not replace a professional survey. Gas and electricity need a specialist.

## License

[MIT](LICENSE)
