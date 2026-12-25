# 4. A small service worker of our own

**Problem.** The app must open without a network, and an update must never interrupt a survey.

**Options.** A PWA plugin with Workbox, or a small script.

**Choice.** A small script. `tools/serviceWorker.js` stores all built files and answers from that store. `tools/offline.ts` writes the file list and a version made from the file contents. A new version waits until the person presses "Save and update"; the app stores the room first and refuses to update if that fails.

The list has fewer than ten files and there are no server requests to cache, so the extra features of Workbox would not be used.

**Cost.** We test the update ourselves (`e2e/device.spec.ts`). Every new version downloads all files again, about 800 kB before compression.
