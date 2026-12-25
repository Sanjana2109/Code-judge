-- Up Migration
CREATE TABLE sessions (
  -- SHA-256 of the cookie's token. A leaked copy of this table can't be used to log in.
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id ON sessions (user_id);

-- Down Migration
DROP TABLE sessions;
