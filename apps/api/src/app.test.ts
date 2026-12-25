import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDb } from '@codejudge/shared';
import { buildApp } from './app.ts';

// These routes never query it, and a pool only connects when first used.
const db = createDb('postgres://unused', () => {});
const up = async () => 'ok';
const broken = async () => { throw new Error('connection refused'); };

test('ready returns 200 when every dependency is up', async () => {
  const res = await buildApp({ db, checks: { postgres: up, redis: up } }).inject('/api/ready');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true, checks: { postgres: 'up', redis: 'up' } });
});

test('ready returns 503 and names the broken dependency', async () => {
  const res = await buildApp({ db, checks: { postgres: up, redis: broken } }).inject('/api/ready');
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.json().checks, { postgres: 'up', redis: 'down' });
});

test('health stays 200 while a dependency is down', async () => {
  const res = await buildApp({ db, checks: { postgres: broken } }).inject('/api/health');
  assert.equal(res.statusCode, 200);
});
