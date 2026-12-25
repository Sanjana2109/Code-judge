import cookie from '@fastify/cookie';
import { checkDependencies, type Db } from '@codejudge/shared';
import Fastify, { type FastifyError } from 'fastify';
import { authRoutes } from './auth.ts';
import { problemRoutes } from './problems.ts';
import { submissionRoutes } from './submissions.ts';
import { zodValidator } from './validation.ts';

export type AppOptions = {
  db: Db;
  checks: Record<string, () => Promise<unknown>>;
  cookieSecure?: boolean;
  logLevel?: string;
};

/** Builds the app without opening a port, so tests can call it directly. */
export function buildApp({ db, checks, cookieSecure = true, logLevel = 'silent' }: AppOptions) {
  const app = Fastify({ logger: { level: logLevel } });
  app.setValidatorCompiler(zodValidator);

  // Every error has the same shape, and internal details stay in the logs.
  app.setErrorHandler<FastifyError>((err, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ error: err.message });
    req.log.error({ err }, 'request failed');
    return reply.code(status).send({ error: 'Internal server error' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'Not found' }));

  app.register(cookie);
  app.decorateRequest('user', null);

  // Liveness: is this process running? It ignores dependencies on purpose, because
  // restarting the API would not fix a database outage.
  app.get('/api/health', async () => ({ status: 'ok' }));

  // Readiness: can this process serve traffic right now?
  app.get('/api/ready', async (_req, reply) => {
    const result = await checkDependencies(checks);
    return reply.code(result.ok ? 200 : 503).send(result);
  });

  app.register(authRoutes(db, cookieSecure), { prefix: '/api/auth' });
  app.register(problemRoutes(db), { prefix: '/api/problems' });
  app.register(submissionRoutes(db), { prefix: '/api/submissions' });
  return app;
}
