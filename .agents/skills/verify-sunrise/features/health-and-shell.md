# Feature: App Shell & Health API

## Sub-features

- Health check endpoint returns `200` JSON without `x-powered-by` header
- Unknown `/api/*` routes return `404` JSON instead of HTML fallback
- Root route `/` serves built client bundle (`public/app.bundle.js`) cleanly

## How to get to it (user POV)

Open `http://127.0.0.1:<PORT>/` in a browser or query `GET /api/health` after launching `node server.js`.

## Driving it with `node:test` / Browser

1. Run `npm run check` to build `public/app.bundle.js`, lint `firestore.rules`, and execute `test/server-smoke.test.mjs` against a live isolated Express process.
2. For visual checks, start `PORT=18080 node server.js`, navigate to `http://127.0.0.1:18080/`, capture screenshot to `.audit/proofs/shell.png`, and check console errors.

## Gotchas

- Authenticated Firestore persistence flows require Google Sign-In or a local Firebase emulator; report `BLOCKED` if neither is configured instead of stubbing auth state.
