# AGENTS.md

Instructions for every AI agent working in this repository. `CLAUDE.md` only imports this file, so edit the rules here.

## Project

RoomTape checks room measurements while the person is still in the room. Type tape or laser numbers, see the plan, the walls and 3D, and be told when two numbers cannot both be true.

**Stack:** Vue 3, TypeScript, Vite, Three.js (3D view only), Vitest, Playwright. A static site: no server, no accounts, no tracking.

**Out of scope for v0.1.0:** several rooms joined into a flat, designing furniture (own objects are plain boxes on a wall), curved walls, sloped ceilings, sync between devices, undocumented file formats.

## Start of every session

1. If `.local/PROMPT.md` exists, read it. It holds the owner's goal, permissions and limits, and it wins over this file if they conflict.
2. Read `docs/PROGRESS.md` and `docs/PLAN.md`, then check `git status` and the last commits.
3. Continue from the next unfinished step. Do not restart finished work.

## Commands

| Task | Command |
|---|---|
| Install | `npm ci` |
| Start on http://localhost:8170 | `npm run dev` |
| Unit and component tests | `npm test` |
| One test | `npm test -- -t "stays quiet"` |
| Types, lint | `npm run typecheck`, `npm run lint` |
| End-to-end tests in three browsers | `npx playwright install`, then `npm run test:e2e` |
| One browser | `npm run test:e2e -- --project=firefox` |
| Build, look at the build on http://localhost:8171 | `npm run build`, `npm run preview` |
| Pictures in `docs/media` | `npm run screenshots` |

Ports: use only 8170-8179.

## Rules specific to this project

- `src/core` is plain calculation: no Vue, no Three.js, no browser. Its own `tsconfig.json` and ESLint enforce this.
- Never change a typed number. If the drawing has to differ, say so next to the number and in the exported files.
- Never mark a number as measured unless a person typed or confirmed it. Do not prefill a control field.
- Dragging changes guesses only, never a measured number.
- Dragging and adding never put a thing on top of another one, unless one of them has `overlaps`. Typing may, and the check reports it.
- Name one number as wrong only when leaving it out makes the rest agree and helps clearly more than any other. Reading errors are normal. `tests/core/noise.test.ts` protects this rule.
- Typed lengths are whole millimetres, typed angles are tenths of a degree. Round only when showing or exporting.
- Rooms from files and from storage go through the same strict reader, `readRoomData`.
- A change of the file format needs a new `FILE_VERSION` and a reader for the old one.
- An update of the app must not start while a room is unsaved.
- Every text is in English, Romanian and Russian. Everything works with a keyboard and on a 360 pixel wide phone.
- All rooms and names are invented.

## Code

- Write simple, readable code. A person must be able to explain every part of it.
- Keep strict mode in TypeScript.
- Check library APIs in the official documentation for the installed version, not from memory.
- Add a dependency only when the project is clearly worse without it.
- Record important choices in `docs/decisions/`: problem, options, choice, cost. Keep each under 30 lines.

## Tests

- Test behaviour, not implementation details. Make sure an important test fails when the code is broken.
- Tests must not call live external services.
- Never weaken a test, a type or a lint rule only to get a green result.
- Before calling a task done, run tests, types and lint, and try the change in the running app.

## Git

- Keep commits small, with messages that explain why.
- Never rewrite history that has been pushed.
- Commit with the author already configured in this repository. Do not change it.

## This repository is public

- Never commit keys, personal data, real customer data or anything from `.local/`. Check the staged diff before every commit.
- Put a number in the README only if a command in the repository reproduces it.
- State limitations honestly. Never invent users, reviews or statistics.

## Keep these files current

| File | Purpose |
|---|---|
| `docs/PLAN.md` | Scope, architecture, acceptance criteria |
| `docs/PROGRESS.md` | Done and verified, known gaps, next step |
| `CHANGELOG.md` | Changes that users will notice |

Documentation, code and commits are in simple English.
