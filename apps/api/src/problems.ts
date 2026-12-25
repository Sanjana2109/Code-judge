import type { Db } from '@codejudge/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { ZodTypeProvider } from './validation.ts';

export const slug = z.string().max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Invalid problem name');

export function problemRoutes(db: Db): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();

    app.get('/', async () => {
      const { rows } = await db.query('SELECT slug, title, difficulty FROM problems ORDER BY created_at, id');
      return rows;
    });

    app.get('/:slug', { schema: { params: z.object({ slug }) } }, async (req, reply) => {
      const { rows } = await db.query(
        `SELECT id, slug, title, statement, difficulty,
                time_limit_ms AS "timeLimitMs", memory_limit_mb AS "memoryLimitMb"
         FROM problems WHERE slug = $1`,
        [req.params.slug],
      );
      if (!rows[0]) return reply.code(404).send({ error: 'Problem not found' });
      const { id, ...problem } = rows[0];
      // Hidden cases are filtered out in SQL, so they never even reach this process.
      const samples = await db.query(
        `SELECT input, expected_output AS "expectedOutput"
         FROM test_cases WHERE problem_id = $1 AND is_sample ORDER BY position`,
        [id],
      );
      return { ...problem, samples: samples.rows };
    });
  };
}
