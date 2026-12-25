// Usage: npm run judge -- <problem-slug> <file.py>
import { readFile } from 'node:fs/promises';
import { createDb, loadConfig } from '@codejudge/shared';
import { judge } from './judge.ts';

const [slug, file] = process.argv.slice(2);
if (!slug || !file) {
  console.error('Usage: npm run judge -- <problem-slug> <file.py>');
  process.exit(2);
}

const db = createDb(loadConfig().DATABASE_URL, console.error);
try {
  const problem = await db.query(
    'SELECT id, time_limit_ms AS "timeLimitMs", memory_limit_mb AS "memoryLimitMb" FROM problems WHERE slug = $1',
    [slug],
  );
  if (!problem.rows[0]) throw new Error(`No problem named ${slug}. Did you run npm run seed?`);
  const tests = await db.query(
    'SELECT input, expected_output AS "expectedOutput" FROM test_cases WHERE problem_id = $1 ORDER BY position',
    [problem.rows[0].id],
  );
  const started = performance.now();
  const result = await judge({ ...problem.rows[0], code: await readFile(file, 'utf8'), tests: tests.rows });
  console.log({ ...result, totalMs: Math.round(performance.now() - started) });
} finally {
  await db.end();
}
