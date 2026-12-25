# Design decisions

Why each choice was made, what it costs, and how to defend it in an interview.
Add a decision when it is made. If one is replaced, mark it "Replaced by #N" instead of deleting it: the change of mind is worth discussing too.

**Status:** *Built* means it is in the code. *Planned* means it is not, so don't claim it yet.

| # | Decision | Status |
|---|---|---|
| 1 | TypeScript on Node.js | Built |
| 2 | API and worker as separate processes in one repository | Built |
| 3 | Fastify | Built |
| 4 | PostgreSQL | Built |
| 5 | SQL migrations, no ORM | Built |
| 6 | Redis Streams for the queue | Planned, phase 3 |
| 7 | Separate liveness and readiness checks | Built |
| 8 | Docker Compose for databases only | Built |
| 9 | Constraints in the database as well as validation in the API | Built |
| 10 | UUIDv7 for IDs | Built |
| 11 | Separate `status` and `verdict` columns | Built |
| 12 | Cascade or restrict, chosen per relationship | Built |
| 13 | Sessions in Postgres, not JWTs | Built |
| 14 | Argon2id for passwords | Built |
| 15 | 404 for other users' submissions | Built |
| 16 | Programs use stdin and stdout | Built (test format only) |
| 17 | Tests run against real Postgres | Built |
| 18 | Docker containers for the sandbox, gVisor later | Docker built, gVisor planned |
| 19 | One container per submission | Built |
| 20 | A trusted runner inside the container, judging outside | Built |
| 21 | CPU time for the limit, wall time as a backstop | Built |
| 22 | Comparing output after trimming trailing whitespace | Built |

## 1. TypeScript on Node.js

**Why:** An API and a queue worker mostly wait on the network, databases and child processes, which suits Node's event loop. The frontend uses the same language. Node runs TypeScript files directly, so the backend needs no build step.

**Alternatives:** Go has cheaper concurrency and suits infrastructure work, but it would be another language to learn alongside the system concepts. Java with Spring is mature but heavier.

**Cost:** CPU-heavy JavaScript blocks the event loop. Node also only strips types without checking them, so `npm run typecheck` is a separate step.

> **Q: Isn't Node bad for a CPU-heavy judge?**
> Node doesn't run the submitted code. It starts a sandbox as a separate process and waits, so the CPU work happens outside the event loop.

## 2. API and worker as separate processes in one repository

**Why:** They have different needs. The API must answer quickly, while the worker runs slow, untrusted code. Separate processes can be scaled, restarted and secured independently. One repository lets them share code and change together.

**Alternatives:** Running code inside the API process is simpler, but a burst of submissions would slow every request. Many microservices would add network calls and deployments with no benefit at this size.

**Cost:** They share a database, so schema changes must work for both.

> **Q: Is this microservices?**
> No. It is one application with two process types. I split it where the scaling and security needs differ, and nowhere else.

## 3. Fastify

**Why:** It has built-in schema validation, structured logging, and `inject()`, which tests routes without opening a port.

**Alternatives:** Express is better known, but validation and logging must be added. NestJS provides more structure, but its abstractions would hide things this project is meant to teach.

**Cost:** Fewer tutorials than Express, and we must choose our own structure.

> **Q: Did you pick it for speed?**
> No. The database and code execution will take far longer than the framework. I picked it for validation, logging and testing.

## 4. PostgreSQL

**Why:** Users, problems, test cases and submissions are related data. Foreign keys and transactions keep them consistent, and `jsonb` is available for irregular data.

**Alternatives:** MongoDB suits self-contained documents, but here we would have to enforce the relationships ourselves. MySQL would also work.

**Cost:** Schema changes need migrations, and one primary server limits write throughput.

> **Q: What if the submissions table becomes huge?**
> First, index for the real queries, such as a user's latest submissions to a problem. Then consider partitioning by date and archiving old rows. I would measure before doing either.

## 5. SQL migrations, no ORM

**Why:** Writing SQL teaches indexes, joins and transactions directly. Numbered migrations make every environment reach the same schema in the same order.

**Alternatives:** Prisma or Drizzle give typed queries and faster development, but hide some of the SQL.

**Cost:** Query results are not typed automatically, and more code is written by hand.

> **Q: How do you prevent SQL injection without an ORM?**
> Parameterised queries (`WHERE id = $1`). The value travels separately from the SQL, so it is never parsed as SQL.

## 6. Redis Streams for the queue (planned)

**Why:** Consumer groups give each job to one worker. A job stays pending until it is acknowledged, so another worker can claim it after a crash. Redis is also useful for caching and rate limits.

**Alternatives:**
- **BullMQ** is what I would consider at work, but it hides the retry and recovery logic I want to learn.
- **A Postgres table with `SKIP LOCKED`** needs no extra service and can save the submission and job in one transaction. It is a strong option at this scale.
- **RabbitMQ** is a full message broker, but another system to run.
- **Kafka** is built for high-volume event logs and replay, which we don't need.

**Cost:** We write retries and dead-lettering ourselves. Delivery is at-least-once, so a job can run twice and processing must be idempotent. Redis's append-only file syncs about once per second by default, so a crash can lose the last moments of jobs.

> **Q: What if the submission is saved but adding it to Redis fails?**
> This is the dual-write problem. Postgres is the source of truth, so a periodic task can find old `QUEUED` rows and add them again. A transactional outbox is the more formal solution. We choose in phase 3.

## 7. Separate liveness and readiness checks

**Why:** Liveness asks whether the process is running, and readiness asks whether it can serve traffic. If liveness checked the database, a database outage could make the platform restart every healthy API process, which fixes nothing.

**Alternatives:** One combined endpoint is simpler but causes that restart problem.

**Cost:** Two endpoints to configure correctly when deploying.

> **Q: How does readiness avoid hanging?**
> Checks run in parallel, and each one counts as down after 2 seconds. The Redis client also rejects commands while disconnected instead of holding them in memory.

## 8. Docker Compose for databases only

**Why:** Everyone gets the same major versions of Postgres and Redis with one command. The apps run directly on the machine for quick restarts and easy debugging. Ports are bound to `127.0.0.1`, so other machines can't connect.

**Alternatives:** Installing databases directly varies between machines. Putting the apps in containers too is closer to production, but slows development.

**Cost:** Local development differs from production until the apps get images in phase 7.

> **Q: Is a Docker container a security boundary?**
> Only a partial one, because containers share the host's kernel. That is why running untrusted code needs strict limits in phase 2, and later a stronger layer such as gVisor.

## 9. Constraints in the database as well as validation in the API

**Why:** API validation gives users clear messages. Database constraints are the guarantee, because they hold for every writer: the API, workers, scripts and manual fixes.

**Alternatives:** Validating only in the API is less work, but one bug or race can store bad data.

**Cost:** Some rules exist in two places and must be changed together, such as the list of languages.

> **Q: Why not check whether the email exists before inserting?**
> Two requests can both check, both see nothing, and both insert. I insert directly and turn the unique violation into a 409. A test sends two sign-ups at the same time to check this.

## 10. UUIDv7 for IDs

**Why:** Sequential IDs let people guess other IDs and estimate traffic. UUIDv7 begins with a timestamp, so new rows go near the end of the index, unlike random UUIDv4. Postgres 18 generates them itself.

**Alternatives:** `bigint` is smaller (8 bytes, not 16) and easier to read. UUIDv4 reveals nothing, but inserts land all over the index.

**Cost:** Larger keys, and the ID reveals when the row was created.

> **Q: Does an unguessable ID make a submission private?**
> No. IDs leak through links and logs. The query also checks the owner.

## 11. Separate `status` and `verdict` columns

**Why:** They answer different questions. Status is where the job is (`QUEUED`, `RUNNING`, `DONE`), and verdict is how the code did. A constraint requires a verdict exactly when the status is `DONE`.

**Alternatives:** One column needs no such rule, but every "is it finished?" check must list all the verdicts.

**Cost:** Two columns that must agree, which is why the constraint exists.

> **Q: What does NULL mean in `runtime_ms`?**
> Not measured: the submission is waiting, or the code never ran. Zero would wrongly mean it ran instantly.

## 12. Cascade or restrict, chosen per relationship

**Why:** Test cases are part of a problem, so deleting the problem deletes them. Submissions are users' history, so a problem that has any can't be deleted. Deleting a user removes their sessions and submissions.

**Alternatives:** Soft deletion (`deleted_at`) keeps everything, but every query must remember to filter it.

**Cost:** Retiring a used problem will need an "archived" flag.

> **Q: How did you choose the submissions index?**
> From the query: one user's submissions to one problem, newest first. The index is `(user_id, problem_id, created_at DESC)`: the equality columns first, then the sort column. Postgres reads the rows already in order. I confirmed with `EXPLAIN` on 60,000 rows that it uses this index without a sort.

## 13. Sessions in Postgres, not JWTs

**Why:** Logging out must really end the session, which only means deleting a row. The browser holds a random token in an `HttpOnly`, `SameSite=Lax` cookie. The database holds only its SHA-256 hash, so a leaked table can't be used to log in.

**Alternatives:** A JWT needs no database lookup, but it stays valid until it expires unless you keep a blocklist, which is a lookup again. Redis sessions are faster, but are lost if Redis loses data.

**Cost:** One indexed query for each logged-in request.

> **Q: Doesn't this stop the API from scaling?**
> No. The API processes keep no session state, so any of them can serve any request. If the lookup became a bottleneck, I would cache it in Redis.

> **Q: Why hash tokens with SHA-256 but passwords with Argon2?**
> People choose guessable passwords, so guessing must be slow. A 256-bit random token can't be guessed, so a fast hash is enough.

## 14. Argon2id for passwords

**Why:** It is deliberately slow and uses a lot of memory, which makes large-scale guessing on GPUs expensive. The settings follow the OWASP minimum: 19 MiB and 2 passes. Each hash contains its own random salt.

**Alternatives:** bcrypt is proven but uses little memory and ignores input past 72 bytes. scrypt is built into Node and is also a reasonable choice.

**Cost:** Every login uses real CPU and memory, so login needs a rate limit. **That is planned for phase 4 and must exist before deployment.**

> **Q: Can an attacker find out who has an account?**
> Login gives the same message either way, and checks a dummy hash for unknown emails so the timing is similar. Sign-up does reveal it, by saying the email is taken. Fixing that needs email verification, which I left out.

## 15. 404 for other users' submissions

**Why:** A 403 would confirm that the submission exists. The owner check is part of the SQL (`WHERE id = $1 AND user_id = $2`), so there is no separate step to forget.

**Alternatives:** 403 is more descriptive and fine when existence isn't sensitive.

**Cost:** Slightly harder to debug.

> **Q: What is this kind of bug called?**
> Broken object-level authorization, or IDOR: the server checks that you are logged in, but not that the object is yours.

## 16. Programs use stdin and stdout

**Why:** Every language can read input and print output, so one judge works for all of them. Adding a language means adding a way to run it, not a new test format.

**Alternatives:** LeetCode asks for a function. That is nicer for users, but needs generated wrapper code for each problem and language.

**Cost:** Users write their own input parsing.

> **Q: How will you compare outputs?**
> We decide in phase 2. The likely rule is to ignore trailing whitespace. Problems with several valid answers would need a custom checker, so the current problems each have exactly one.

## 17. Tests run against real Postgres

**Why:** Much of the correctness is in constraints, races and SQL, which a mock would not test. Each run creates a temporary database, applies the real migrations, and deletes it afterwards.

**Alternatives:** Mocks are faster and need no database, but would pass even if the SQL were wrong.

**Cost:** `npm test` needs the containers running.

> **Q: How do you know tests can't damage real data?**
> They create a database with a random name and only ever drop that one.

## 18. Docker containers for the sandbox, gVisor later

**Why:** Containers combine the Linux features a judge needs: namespaces hide other processes and the network, cgroups limit memory, CPU and process count, and seccomp blocks dangerous system calls. Docker sets these up with flags, so every defence is visible in one list.

**Alternatives:**
- **nsjail or isolate**, used by real judges, are lighter and faster to start, but less familiar and harder to set up on a laptop.
- **gVisor** gives each container its own kernel in user space, so a kernel bug is not enough to escape. It runs as a Docker runtime, so adding it later is a flag (`--runtime runsc`).
- **Firecracker microVMs** give the strongest isolation, but are much more complex to run.

**Cost:** Containers share the host's kernel, and each start costs about 280 ms (measured).

> **Q: Is Docker secure enough for untrusted code?**
> Not on its own. Configured carefully, it stops the usual attacks, and each one has a test. A kernel vulnerability would still bypass it, which is why I plan gVisor and a separate machine for workers.

## 19. One container per submission

**Why:** Starting a container costs about 280 ms. Two Sum has 5 tests, so one container per test would add over a second. One container per submission judged it in 621 to 682 ms.

**Alternatives:** A container per test isolates tests from each other, but all the tests run the same user's code, so there is nothing to protect. A pool of always-running containers would be faster still, but code could leave changes behind for the next user.

**Cost:** The runner must reset the container between tests: it deletes `/tmp` and kills every leftover process. A test checks this.

> **Q: How would you make judging faster?**
> Measure first. The biggest cost is starting the container, so options include a pre-started container per submission or a lighter sandbox like nsjail. A pool shared between users would also need a full reset between them.

## 20. A trusted runner inside the container, judging outside

**Why:** Limits are measured best from inside: the runner reads the exact CPU time and peak memory from the kernel and knows whether the kernel killed the process for using too much memory. Judging happens outside, so the expected outputs never enter the container.

**Alternatives:** Measuring from the worker would include the container's start-up time. Judging inside would expose the answers.

**Cost:** The runner is code we must keep correct. The user's code runs as the same user as the runner, so it could write fake result lines, but that gains nothing.

> **Q: Can the code kill the runner?**
> No. The runner is process 1 in the container, and Linux ignores signals sent to it from inside the container unless it chooses to handle them. A test tries it.

## 21. CPU time for the limit, wall time as a backstop

**Why:** CPU time measures only the code's own work, so a busy machine doesn't cause false time-limit failures. Waiting uses no CPU, so a wall-clock limit of twice the time limit plus 0.5 s catches `sleep` and waiting for input.

**Alternatives:** Wall time alone is simpler, but varies with machine load.

**Cost:** Reported times include Python's start-up, about 30 ms. Limits must be set generously for slow languages.

> **Q: Your judge runs several submissions at once. Could they slow each other down?**
> Each container is limited to one CPU, and the limit is on CPU time, not elapsed time. Running too many at once still adds noise, so phase 5 limits how many each worker runs.

## 22. Comparing output after trimming trailing whitespace

**Why:** Users shouldn't fail for a missing final newline, Windows line endings, or spaces at the end of a line. Everything else must match exactly.

**Alternatives:** Comparing tokens would also ignore spacing within lines. A custom checker per problem would allow several valid answers.

**Cost:** A problem with several correct answers needs a checker. The current problems each have exactly one answer.

> **Q: How do you know the test data is right?**
> Each problem has a trusted reference solution, and a test runs it in the sandbox against every case. I also checked the expected outputs with brute-force solutions.
