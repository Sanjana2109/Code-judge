import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createDb, loadConfig } from '@codejudge/shared';
import { runner } from 'node-pg-migrate';

/** Creates a new database with every migration applied, so tests never touch development data. */
export async function createTestDb() {
  const url = new URL(loadConfig().DATABASE_URL);
  const admin = createDb(url.href, console.error);
  const name = `codejudge_test_${randomBytes(6).toString('hex')}`;
  await admin.query(`CREATE DATABASE ${name}`);
  url.pathname = `/${name}`;
  const db = createDb(url.href, console.error);

  async function drop() {
    await db.end();
    await admin.query(`DROP DATABASE ${name}`);
    await admin.end();
  }
  try {
    await runner({
      databaseUrl: url.href,
      dir: fileURLToPath(new URL('../../../migrations', import.meta.url)),
      migrationsTable: 'pgmigrations',
      direction: 'up',
      log: () => {},
    });
  } catch (err) {
    await drop();
    throw err;
  }
  return { db, drop };
}
