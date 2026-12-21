import pg from 'pg';
import { createClient } from 'redis';

type OnError = (err: Error) => void;

/** A pool reuses connections: opening one per request is slow, and Postgres allows a limited number. */
export function createDb(url: string, onError: OnError) {
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 2000 });
  // Without a listener, an idle connection dropping would crash the process.
  pool.on('error', onError);
  return pool;
}

export function createRedis(url: string, onError: OnError) {
  // By default commands wait in memory while Redis is down. We want them to fail fast instead.
  const client = createClient({ url, disableOfflineQueue: true });
  client.on('error', onError);
  return client;
}

export type Db = ReturnType<typeof createDb>;
export type Redis = ReturnType<typeof createRedis>;
