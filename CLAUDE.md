# CodeJudge

A learning and interview-preparation project. The owner is here to understand the backend, not only to finish it.

- Work one phase at a time (see `docs/PROGRESS.md`). Explain the concept before the code.
- Every commit that changes the project adds an entry to `docs/PROGRESS.md`. Tick a phase only when it has been checked end to end.
- Every stack or strategy choice goes in `docs/DECISIONS.md`: why, alternatives, cost, and a likely interview question with its answer. Keep its Built/Planned status accurate.
- Never record a result or number that was not measured.
- Write plain SQL migrations, and use parameterised queries.
- Backend TypeScript runs directly in Node: use `.ts` import extensions, and no enums or parameter properties.
- Before committing, run `npm run typecheck` and `npm test`. Tests need Docker and the database containers running.
- Any change to the sandbox needs a test that attacks it. See `docs/phases/2-sandbox.md`.
