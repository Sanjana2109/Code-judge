import type { Db } from '@codejudge/shared';
import { hash, verify } from '@node-rs/argon2';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  createSession, currentUser, deleteSession, requireUser, SESSION_COOKIE, SESSION_SECONDS, type User,
} from './sessions.ts';
import type { ZodTypeProvider } from './validation.ts';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
// The maximum stops someone from making us hash megabytes of text.
const signupBody = z.object({ email, password: z.string().min(10).max(128) });
const loginBody = z.object({ email, password: z.string().max(128) });

// 19 MiB of memory and 2 passes: the OWASP minimum for Argon2id, which is this library's default type.
const HASH_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

const UNIQUE_VIOLATION = '23505';

export function authRoutes(db: Db, cookieSecure: boolean): FastifyPluginAsync {
  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax', secure: cookieSecure } as const;

  async function startSession(reply: FastifyReply, userId: string) {
    const token = await createSession(db, userId);
    reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_SECONDS });
  }

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();
    // Compared against when the email is unknown, so that both cases take similar time.
    const dummyHash = await hash('no user has this password', HASH_OPTIONS);

    app.post('/signup', { schema: { body: signupBody } }, async (req, reply) => {
      const passwordHash = await hash(req.body.password, HASH_OPTIONS);
      let user: User;
      try {
        const { rows } = await db.query<User>(
          'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
          [req.body.email, passwordHash],
        );
        user = rows[0]!;
      } catch (err) {
        // Insert and handle the conflict. Checking first would let two simultaneous sign-ups both pass.
        if ((err as { code?: string }).code === UNIQUE_VIOLATION) {
          return reply.code(409).send({ error: 'That email is already registered' });
        }
        throw err;
      }
      await startSession(reply, user.id);
      return reply.code(201).send(user);
    });

    app.post('/login', { schema: { body: loginBody } }, async (req, reply) => {
      const { rows } = await db.query<User & { passwordHash: string }>(
        'SELECT id, email, password_hash AS "passwordHash" FROM users WHERE email = $1',
        [req.body.email],
      );
      const found = rows[0];
      const passwordOk = await verify(found?.passwordHash ?? dummyHash, req.body.password);
      if (!found || !passwordOk) {
        return reply.code(401).send({ error: 'Wrong email or password' });
      }
      await startSession(reply, found.id);
      return { id: found.id, email: found.email };
    });

    app.post('/logout', async (req, reply) => {
      const token = req.cookies[SESSION_COOKIE];
      if (token) await deleteSession(db, token);
      return reply.clearCookie(SESSION_COOKIE, cookieOptions).code(204).send();
    });

    app.get('/me', { onRequest: requireUser(db) }, async (req) => currentUser(req));
  };
}
