import { createDb, createRedis, loadConfig } from '@codejudge/shared';
import { buildApp } from './app.ts';

const config = loadConfig();
const onError = (err: Error) => app.log.error({ err }, 'dependency connection error');
const db = createDb(config.DATABASE_URL, onError);
const redis = createRedis(config.REDIS_URL, onError);

const app = buildApp({
  db,
  cookieSecure: config.COOKIE_SECURE,
  logLevel: config.LOG_LEVEL,
  checks: { postgres: () => db.query('SELECT 1'), redis: () => redis.ping() },
});

// Stop accepting requests, finish the ones in progress, then close connections.
async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await db.end();
  redis.destroy();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

await redis.connect();
await app.listen({ port: config.API_PORT, host: '127.0.0.1' });
