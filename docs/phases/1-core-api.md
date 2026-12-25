# Phase 1: Core API

**Goal:** a logged-in user can read a problem and submit code, which is saved as `QUEUED`. Nothing runs the code yet.

**Status:** done. The answers to the design questions are decisions 9 to 14 in [DECISIONS.md](../DECISIONS.md).

## Steps

1. **Schema** (start here)
2. Seed two or three problems
3. Sign-up, login and logout
4. `GET /api/problems` and `GET /api/problems/:slug`
5. `POST /api/submissions` and `GET /api/submissions/:id`

## Step 1: design the schema

### The idea

The database should reject bad data even when the application has a bug. Validation in the API gives users friendly errors. Constraints in the database are the actual guarantee.

| Tool | What it guarantees |
|---|---|
| `NOT NULL` | The value exists |
| `UNIQUE` | No duplicates, even when two requests arrive at the same moment |
| `CHECK` | The value is allowed, such as a known status |
| `REFERENCES` | The related row exists |
| Index | Nothing about correctness: it makes a query faster, and writes slightly slower |

### Requirements

Four tables: `users`, `problems`, `test_cases`, `submissions`.

- Users log in with an email and password. `A@x.com` and `a@x.com` are the same person.
- A problem has a readable URL such as `/problems/two-sum`, a statement, a difficulty, and its own time and memory limits.
- A problem has many test cases in a fixed order. Some are visible samples and the rest are hidden.
- A submission belongs to one user and one problem. It stores the language, the code, its status, and when it was created.
- Once judged, a submission also has a verdict, a run time and memory used.

The main queries to support:

- A. Find a problem by its URL name.
- B. Get a problem's test cases in order.
- C. Get one user's latest submissions to one problem, newest first.

### Decide these yourself

Write a one-line reason for each. There isn't always a single right answer.

1. Should IDs be increasing numbers or UUIDs? What can a stranger learn from `/submissions/1042`?
2. Are `status` (`QUEUED`, `RUNNING`, `DONE`) and `verdict` (`ACCEPTED`, `WRONG_ANSWER`, ...) one column or two?
3. Which columns can be `NULL`, and what does `NULL` mean in each?
4. When a problem is deleted, what should happen to its test cases? And to its submissions?
5. Which index does query C need, and in what column order? Which queries already have an index because of a constraint?
6. What exactly do you store for the password?

### Do it

```bash
npm run migrate:new -- create-core-tables
```

Write the tables below `-- Up Migration`, and the statements that undo them below `-- Down Migration`. Then:

```bash
npm run migrate up
npm run migrate down      # undoes the latest migration
npm run migrate up        # proves it can be undone and reapplied
docker compose exec postgres psql -U codejudge -c '\d submissions'
```

`migrate down` deletes the tables and everything in them. That is fine now, while they are empty.

### Try to break it

Every one of these should be refused by the database:

- Two users whose emails differ only in capital letters
- A submission for a problem that doesn't exist
- A submission with the status `BANANA`
- A problem with a time limit of `-5`

## Done when

- [x] The migration runs up, down and up again
- [x] The database refuses all four bad inserts
- [x] A logged-out request can't create a submission
- [x] A user can't read another user's submission
- [x] No API response contains a hidden test case or a password hash
- [x] A valid submission is saved as `QUEUED`
