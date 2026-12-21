import { checkDependencies } from '@codejudge/shared';
import Fastify from 'fastify';

export type AppOptions = {
  logLevel?: string;
  checks: Record<string, () => Promise<unknown>>;
};

/** Builds the app without opening a port, so tests can call it directly. */
export function buildApp({ logLevel = 'silent', checks }: AppOptions) {
  const app = Fastify({ logger: { level: logLevel } });

  // Liveness: is this process running? It ignores dependencies on purpose, because
  // restarting the API would not fix a database outage.
  app.get('/api/health', async () => ({ status: 'ok' }));

  // Readiness: can this process serve traffic right now?
  app.get('/api/ready', async (_req, reply) => {
    const result = await checkDependencies(checks);
    return reply.code(result.ok ? 200 : 503).send(result);
  });

  return app;
}
