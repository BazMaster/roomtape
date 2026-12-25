# Contributing

Bug reports with a room file are the most useful contribution: open **Files**, save the RoomTape file and paste it into the issue. Remove real names and addresses first.

## Set up

You need Node 24.

```sh
npm ci
npm run dev
```

## Before a pull request

```sh
npm run lint
npm run typecheck
npm test
npx playwright install
npm run test:e2e
```

- Keep `src/core` free of Vue, Three.js and browser features.
- Add a test that fails without your change.
- Add new texts in all three languages: `src/app/i18n/en.ts`, `ro.ts`, `ru.ts`.
- Use invented rooms only.

The most important rule of the project: a typed number is never changed, and a number is called wrong only when it stands out clearly from ordinary reading errors. See [docs/decisions](docs/decisions).
