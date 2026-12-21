import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from './config.ts';

const valid = { DATABASE_URL: 'postgres://u:p@localhost/db', REDIS_URL: 'redis://localhost:6379' };

test('applies defaults and converts the port to a number', () => {
  assert.equal(loadConfig(valid).API_PORT, 3000);
  assert.equal(loadConfig({ ...valid, API_PORT: '4000' }).API_PORT, 4000);
});

test('names the variable that is wrong', () => {
  assert.throws(() => loadConfig({ REDIS_URL: valid.REDIS_URL }), /DATABASE_URL/);
  assert.throws(() => loadConfig({ ...valid, API_PORT: 'abc' }), /API_PORT/);
});
