# Progress

Every commit that changes the project adds an entry here, newest first. The pre-commit hook enforces this.

**Entry format:** what changed, what I learned, how it was checked.

## Phases

- [x] 0. Setup
- [ ] 1. Core API: login, problems, submissions. See the [brief](phases/1-core-api.md).
- [ ] 2. Sandbox: run Python with strict limits
- [ ] 3. Queue and workers
- [ ] 4. Product: editor, live results, C++
- [ ] 5. Scaling and metrics
- [ ] 6. AI: verified counterexamples
- [ ] 7. Deployment

## Log

### 2026-12-21: Project skeleton

**Changed**
- API, worker, web and shared packages in one repository.
- Postgres and Redis defined in `compose.yaml`.
- Liveness (`/api/health`) and readiness (`/api/ready`) endpoints.
- Migration tooling, startup config validation, and a pre-commit hook for this file.
- A brief for phase 1.

**Concepts**
- Liveness and readiness answer different questions.
- A connection pool avoids opening a database connection for each request.
- Graceful shutdown finishes current work before closing connections.

**Checked**
- Type checks, 5 unit tests and the web build pass.
- With real Postgres and Redis: stopping Redis turned readiness to 503 while liveness stayed 200, and it recovered by itself when Redis returned.
- `npm run dev` with Docker: both database containers are healthy, and readiness reports Postgres and Redis up.
