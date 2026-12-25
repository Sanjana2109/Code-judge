import type { Db } from '@codejudge/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { slug } from './problems.ts';
import { currentUser, requireUser } from './sessions.ts';
import type { ZodTypeProvider } from './validation.ts';

const MAX_SOURCE_BYTES = 64 * 1024;

const createBody = z.object({
  problemSlug: slug,
  language: z.enum(['python']),
  sourceCode: z.string().min(1)
    .refine((s) => Buffer.byteLength(s) <= MAX_SOURCE_BYTES, 'Code must be at most 64 KB')
    // Postgres text can't store this character, so the insert would fail with a 500.
    .refine((s) => !s.includes('\0'), 'Code must not contain null characters'),
});

export function submissionRoutes(db: Db): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();
    // Runs before the body is read, so logged-out requests are rejected cheaply.
    app.addHook('onRequest', requireUser(db));

    app.post('/', { schema: { body: createBody } }, async (req, reply) => {
      const { problemSlug, language, sourceCode } = req.body;
      const { rows } = await db.query(
        `INSERT INTO submissions (user_id, problem_id, language, source_code)
         SELECT $1, id, $3, $4 FROM problems WHERE slug = $2
         RETURNING id, status, created_at AS "createdAt"`,
        [currentUser(req).id, problemSlug, language, sourceCode],
      );
      if (!rows[0]) return reply.code(404).send({ error: 'Problem not found' });
      // Phase 3 adds the job to the queue here.
      return reply.code(201).send(rows[0]);
    });

    app.get('/:id', { schema: { params: z.object({ id: z.uuid() }) } }, async (req, reply) => {
      // The owner check is part of the query, so there is no separate check to forget.
      const { rows } = await db.query(
        `SELECT s.id, p.slug AS "problemSlug", s.language, s.source_code AS "sourceCode",
                s.status, s.verdict, s.runtime_ms AS "runtimeMs", s.memory_kb AS "memoryKb",
                s.created_at AS "createdAt"
         FROM submissions s JOIN problems p ON p.id = s.problem_id
         WHERE s.id = $1 AND s.user_id = $2`,
        [req.params.id, currentUser(req).id],
      );
      // Same answer for "not yours" and "doesn't exist", so IDs can't be probed.
      if (!rows[0]) return reply.code(404).send({ error: 'Submission not found' });
      return rows[0];
    });
  };
}
