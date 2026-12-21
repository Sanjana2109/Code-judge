import { checkDependencies, createDb, createRedis, loadConfig } from '@codejudge/shared';
import { pino } from 'pino';

const config = loadConfig();
const log = pino({ name: 'worker', level: config.LOG_LEVEL });
const onError = (err: Error) => log.error({ err }, 'dependency connection error');
const db = createDb(config.DATABASE_URL, onError);
const redis = createRedis(config.REDIS_URL, onError);

async function shutdown(signal: string) {
  log.info({ signal }, 'shutting down');
  await db.end();
  redis.destroy();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

await redis.connect();
const status = await checkDependencies({
  postgres: () => db.query('SELECT 1'),
  redis: () => redis.ping(),
});
log.info(status, 'worker started; it has no jobs to process until phase 3');
