---
name: verify-sunrise
description: >-
  Project-local verification skill for SunRise (Express + esbuild + Firebase web app).
  Use to launch, doctor, drive user-facing flows, capture surviving evidence, and tear
  down cleanly before reporting any SunRise change done.
---

# Verify SunRise

## Launch

1. Build bundle and start on an isolated ephemeral port:
   `npm run build && PORT=18080 node server.js`
2. Ready signal: `GET http://127.0.0.1:18080/api/health` returns `200 {"status":"ok","app":"SunRise"}`.

## Doctor

Read-only check confirming the instance is healthy before driving UI:
`curl -fsS http://127.0.0.1:18080/api/health`

## Drive

- **Automated baseline gate:** `npm run check` (runs esbuild, Firestore ESLint rules, and real-server smoke test).
- **Interactive UI:** open `http://127.0.0.1:18080/` in the browser harness, follow recipes under [features/README.md](./features/README.md), and inspect browser console for zero uncaught errors.

## Evidence

Save screenshots, console logs, or command output under `.audit/proofs/` (outside scratch dirs). If Firebase Auth credentials or emulator state are unavailable for an authenticated flow, report `BLOCKED` rather than faking a pass.

## Cleanup

Stop only the PID started in Launch (`kill <PID>`). Confirm saved files in `.audit/proofs/` remain intact after teardown.
