-- Up Migration
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE problems (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title           text NOT NULL,
  statement       text NOT NULL,
  difficulty      text NOT NULL CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  time_limit_ms   integer NOT NULL DEFAULT 2000 CHECK (time_limit_ms BETWEEN 100 AND 10000),
  memory_limit_mb integer NOT NULL DEFAULT 256 CHECK (memory_limit_mb BETWEEN 16 AND 1024),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE test_cases (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  -- A test case means nothing without its problem, so it is deleted with it.
  problem_id      uuid NOT NULL REFERENCES problems ON DELETE CASCADE,
  position        integer NOT NULL CHECK (position > 0),
  input           text NOT NULL,
  expected_output text NOT NULL,
  -- Hidden by default: forgetting to set this must not leak a test case.
  is_sample       boolean NOT NULL DEFAULT false,
  -- Also the index for "a problem's test cases, in order".
  UNIQUE (problem_id, position)
);

CREATE TABLE submissions (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  -- RESTRICT: deleting a problem must not silently erase users' history.
  problem_id  uuid NOT NULL REFERENCES problems ON DELETE RESTRICT,
  language    text NOT NULL CHECK (language IN ('python')),
  source_code text NOT NULL CHECK (octet_length(source_code) BETWEEN 1 AND 65536),
  -- status is where the job is; verdict is how the code did. NULL verdict = not judged yet.
  status      text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'DONE')),
  verdict     text CHECK (verdict IN (
                'ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED',
                'OUTPUT_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILE_ERROR', 'INTERNAL_ERROR')),
  -- NULL = not measured: still waiting, or the code never ran (such as a compile error).
  runtime_ms  integer CHECK (runtime_ms >= 0),
  memory_kb   integer CHECK (memory_kb >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verdict_exactly_when_done CHECK ((status = 'DONE') = (verdict IS NOT NULL))
);

-- "One user's submissions to one problem, newest first."
CREATE INDEX submissions_user_problem_newest ON submissions (user_id, problem_id, created_at DESC);

-- Down Migration
DROP TABLE submissions;
DROP TABLE test_cases;
DROP TABLE problems;
DROP TABLE users;
