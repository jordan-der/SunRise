# AGENTS.md

Lean root rules for **SunRise**. Run `npm run check` before declaring any change done.

For runtime UI verification and User-POV journeys, load `.agents/skills/verify-sunrise/SKILL.md`.

## Rule-to-Enforcer Table

| Rule | Enforced By |
| --- | --- |
| Client bundle builds cleanly with esbuild | `scripts/check.mjs` |
| `firestore.rules` passes `@firebase/eslint-plugin-security-rules` | `eslint.config.js` |
| Real Express server boots, serves `/api/health` and SPA shell, and returns 404 on unknown `/api/*` | `test/server-smoke.test.mjs` |
| Same check gate runs automatically in CI on every PR and push | `.github/workflows/ci.yml` |
| Pause before deploying to Cloud Run or releasing Firestore rules to production | `judgment (irreducible)` |
