# Progress

Every commit that changes the project adds an entry here, newest first. The pre-commit hook enforces this.

**Entry format:** what changed, what I learned, how it was checked.

## Phases

- [x] 0. Setup
- [x] 1. Core API: login, problems, submissions. See the [brief](phases/1-core-api.md).
- [x] 2. Sandbox: run Python with strict limits. See the [brief](phases/2-sandbox.md).
- [ ] 3. Queue and workers
- [ ] 4. Product: editor, live results, C++
- [ ] 5. Scaling and metrics
- [ ] 6. AI: verified counterexamples
- [ ] 7. Deployment

## Log

### 2026-12-25: Sandbox

**Changed**
- A locked-down Python container, a trusted runner inside it, and a judge that gives verdicts.
- Problems and their reference solutions moved to `packages/problems`, shared by the API and the worker.
- `npm run judge -- <problem> <file.py>` judges a file against a problem's tests.
- `npm test` builds the sandbox image first and needs Docker.

**Concepts**
- Namespaces isolate what a process can see, and cgroups limit what it can use.
- Process 1 in a container can't be killed from inside it.
- CPU time and wall-clock time measure different things.
- Containers share the host's kernel, unlike virtual machines.

**Checked**
- Type checks and all 45 tests pass, including 16 attacks on real containers.
- The memory test's out-of-memory kill stayed inside the sandbox container's own cgroup, according to the kernel log.
- No sandbox containers are left after the tests.
- Measured: 270 to 306 ms to start a container, and 621 to 682 ms to judge Two Sum.

**Known gaps**
- No gVisor yet, so a kernel bug could allow an escape.
- Submissions are not judged automatically until phase 3.

### 2026-12-21: Core API

**Changed**
- Tables: users, problems, test cases, submissions and sessions.
- Sign-up, login, logout and "who am I".
- Reading problems, and creating and reading submissions.
- Three seeded problems (`npm run seed`).
- `npm test` now includes tests against a temporary Postgres database, so the containers must be running.

**Concepts**
- A constraint stops a race that "check, then insert" can't.
- Column order in an index follows the query: equality columns first, then the sort.
- Being logged in and being allowed to see an object are separate checks.
- Passwords need a slow hash. Random tokens don't.

**Checked**
- Type checks and all 17 tests pass.
- Migrations ran up, down and up again on the development database.
- The full flow worked over HTTP, from sign-up to a saved `QUEUED` submission.
- Seeded answers match brute-force solutions.

**Known gaps**
- No rate limit on login and sign-up until phase 4. Do not deploy before then.
- Submissions stay `QUEUED`: nothing runs them until phases 2 and 3.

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
