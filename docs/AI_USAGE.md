# AI Usage Note

**Tools used:** Cursor, with local Node/npm and Jest.

**What was delegated:** First-pass scaffolding, seed data, tests, and draft wording for the spec and design note.

**Material decision I made:** Request body includes `revision` and each menu version also owns an immutable revision. I require them to match and reject mismatches with `422 REVISION_MISMATCH`, rather than trusting the client alone or ignoring the request field (assumption Q1 in `docs/SPEC.md`).

**How I verified the result:** `npx tsc --noEmit`, `npm run build`, `npm run seed`, `npm test` (33 passed), and the README publish / retry / read examples against the running server.
