# Design decisions

Why each choice was made, what it costs, and how to defend it in an interview.
Add a decision when it is made. If one is replaced, mark it "Replaced by #N" instead of deleting it: the change of mind is worth discussing too.

**Status:** *Built* means it is in the code. *Planned* means it is not, so don't claim it yet.

| # | Decision | Status |
|---|---|---|
| 1 | TypeScript on Node.js | Built |
| 2 | API and worker as separate processes in one repository | Built |
| 3 | Fastify | Built |
| 4 | PostgreSQL | Built (no tables yet) |
| 5 | SQL migrations, no ORM | Built (tooling only) |
| 6 | Redis Streams for the queue | Planned, phase 3 |
| 7 | Separate liveness and readiness checks | Built |
| 8 | Docker Compose for databases only | Built |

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
