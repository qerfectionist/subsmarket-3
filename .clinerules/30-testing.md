# 30-testing.md: Testing & Verification Strategy

1. **Targeted Module Testing**:
   - After editing a specific module, run ONLY relevant tests:
     `npx --prefix frontend playwright test tests/tma-smoke.spec.ts -g "<Filter>"`
     or `node scripts/run-python.mjs -m pytest backend/tests/test_xxx.py`.

2. **Full Regression Cadence**:
   - Run full regression (`npm run check` — includes Playwright `test:ui` and `check:diff`, whereas `scripts/verify.ps1 -Full` covers lint/compile/labels/build/pytest/scheduler) strictly once every 10 changes.
   - Do NOT run heavy full regressions on minor incremental edits.

3. **Mandatory Visual Inspection**:
   - For major layout edits or explicit UI review requests, take a screenshot via Playwright (`node scripts/snap.mjs`). For minor CSS/copy tweaks checked live on `localhost:5180`, `npm run verify:agent` suffices (per `AGENTS.md`).
