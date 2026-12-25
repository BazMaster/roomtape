# Security

RoomTape has no server and no accounts. Rooms stay in the browser, in IndexedDB. The app sends nothing anywhere, and a Content Security Policy in `index.html` blocks connections to other sites.

What could still go wrong:

- A room file from somebody else is untrusted input. It is read strictly (`src/core/roomFile.ts`), and its texts are never used as HTML.
- Other sites on the same origin can read the same browser storage. On GitHub Pages all projects of one account share an origin.
- Anybody who can use the device and the browser profile can open the rooms. They are not encrypted.

Please report a security problem privately with the "Report a vulnerability" button on the Security tab of the repository, not in a public issue.

Only the latest version gets fixes.
