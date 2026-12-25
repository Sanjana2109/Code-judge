import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '@codejudge/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const SESSION_COOKIE = 'session';
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export type User = { id: string; email: string };

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

// A fast hash is fine here, unlike for passwords: 256 random bits can't be guessed.
const hashToken = (token: string) => createHash('sha256').update(token).digest();

export async function createSession(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [userId]);
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hashToken(token), userId, SESSION_SECONDS],
  );
  return token;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

/** Route hook: rejects the request with 401 unless it carries a valid session cookie. */
export function requireUser(db: Db) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) {
      const { rows } = await db.query<User>(
        `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      );
      req.user = rows[0] ?? null;
    }
    if (!req.user) return reply.code(401).send({ error: 'Please log in' });
  };
}

/** For handlers behind requireUser, where a missing user would be a bug. */
export function currentUser(req: FastifyRequest): User {
  if (!req.user) throw new Error('currentUser() used on a route without requireUser');
  return req.user;
}
