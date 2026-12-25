import type { Db } from '@codejudge/shared';
import type { SeedProblem } from './problems.ts';

/** Safe to run repeatedly: it updates existing problems and replaces their test cases. */
export async function seed(db: Db, problems: SeedProblem[]): Promise<void> {
  // A transaction belongs to one connection, so we need a client and not the pool.
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const p of problems) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO problems (slug, title, statement, difficulty) VALUES ($1, $2, $3, $4)
         ON CONFLICT (slug) DO UPDATE
           SET title = excluded.title, statement = excluded.statement, difficulty = excluded.difficulty
         RETURNING id`,
        [p.slug, p.title, p.statement, p.difficulty],
      );
      const id = rows[0]!.id;
      await client.query('DELETE FROM test_cases WHERE problem_id = $1', [id]);
      for (const [i, t] of p.tests.entries()) {
        await client.query(
          `INSERT INTO test_cases (problem_id, position, input, expected_output, is_sample)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, i + 1, t.input, t.output, t.sample ?? false],
        );
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
