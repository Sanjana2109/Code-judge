import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Db } from '@codejudge/shared';
import { buildApp } from './app.ts';
import { problems } from './seed/problems.ts';
import { seed } from './seed/seed.ts';
import { createTestDb } from './test-db.ts';

let db: Db;
let drop: () => Promise<void>;
let app: ReturnType<typeof buildApp>;

before(async () => {
  ({ db, drop } = await createTestDb());
  await seed(db, problems);
  app = buildApp({ db, checks: {} });
});
after(async () => {
  await app?.close();
  await drop?.();
});

const PASSWORD = 'correct horse battery';
const post = (url: string, payload: object, session?: string) =>
  app.inject({ method: 'POST', url, payload, cookies: session ? { session } : {} });
const get = (url: string, session?: string) => app.inject({ url, cookies: session ? { session } : {} });

async function signUp(email: string) {
  const res = await post('/api/auth/signup', { email, password: PASSWORD });
  assert.equal(res.statusCode, 201, res.body);
  return { id: res.json().id as string, session: res.cookies[0]!.value };
}
const code = { problemSlug: 'two-sum', language: 'python', sourceCode: 'print("0 1")' };

test('sign-up sets a protected cookie and never returns the password hash', async () => {
  const res = await post('/api/auth/signup', { email: ' New@X.com ', password: PASSWORD });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(Object.keys(res.json()).sort(), ['email', 'id']);
  assert.equal(res.json().email, 'new@x.com');
  const cookie = res.cookies[0]!;
  assert.deepEqual([cookie.httpOnly, cookie.secure, cookie.sameSite], [true, true, 'Lax']);
  assert.equal((await get('/api/auth/me', cookie.value)).json().email, 'new@x.com');
});

test('two simultaneous sign-ups with one email create one account', async () => {
  const results = await Promise.all(['race@x.com', 'RACE@x.com'].map(
    (email) => post('/api/auth/signup', { email, password: PASSWORD }),
  ));
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
});

test('the database stores neither the password nor the session token', async () => {
  const { id, session } = await signUp('stored@x.com');
  const user = await db.query('SELECT password_hash FROM users WHERE id = $1', [id]);
  assert.match(user.rows[0].password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  const stored = await db.query('SELECT token_hash FROM sessions WHERE user_id = $1', [id]);
  assert.notEqual(stored.rows[0].token_hash.toString('base64url'), session);
  assert.equal(stored.rows[0].token_hash.length, 32);
});

test('login gives the same answer for a wrong password and an unknown email', async () => {
  await signUp('login@x.com');
  const ok = await post('/api/auth/login', { email: 'LOGIN@x.com', password: PASSWORD });
  assert.equal(ok.statusCode, 200);
  const wrong = await post('/api/auth/login', { email: 'login@x.com', password: 'wrong password' });
  const unknown = await post('/api/auth/login', { email: 'nobody@x.com', password: PASSWORD });
  assert.deepEqual([wrong.statusCode, unknown.statusCode], [401, 401]);
  assert.equal(wrong.body, unknown.body);
});

test('a session stops working after logout and after it expires', async () => {
  const { id, session } = await signUp('sessions@x.com');
  assert.equal((await post('/api/auth/logout', {}, session)).statusCode, 204);
  assert.equal((await get('/api/auth/me', session)).statusCode, 401);

  const login = await post('/api/auth/login', { email: 'sessions@x.com', password: PASSWORD });
  const second = login.cookies[0]!.value;
  assert.equal((await get('/api/auth/me', second)).statusCode, 200);
  await db.query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [id]);
  assert.equal((await get('/api/auth/me', second)).statusCode, 401);
});

test('problems show samples in order and never hidden test cases', async () => {
  assert.deepEqual((await get('/api/problems')).json().map((p: { slug: string }) => p.slug).sort(),
    ['maximum-subarray', 'two-sum', 'valid-parentheses']);
  for (const p of problems) {
    const res = await get(`/api/problems/${p.slug}`);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json().samples,
      p.tests.filter((t) => t.sample).map((t) => ({ input: t.input, expectedOutput: t.output })));
  }
  assert.equal((await get('/api/problems/missing')).statusCode, 404);
});

test('seeding twice does not duplicate anything', async () => {
  await seed(db, problems);
  const { rows } = await db.query(
    'SELECT (SELECT count(*)::int FROM problems) AS p, (SELECT count(*)::int FROM test_cases) AS t');
  assert.deepEqual(rows[0], { p: problems.length, t: problems.flatMap((p) => p.tests).length });
});

test('a submission is saved as QUEUED and only its owner can read it', async () => {
  const [owner, other] = await Promise.all([signUp('owner@x.com'), signUp('other@x.com')]);
  const created = await post('/api/submissions', code, owner.session);
  assert.equal(created.statusCode, 201, created.body);
  assert.equal(created.json().status, 'QUEUED');

  const url = `/api/submissions/${created.json().id}`;
  const mine = (await get(url, owner.session)).json();
  assert.deepEqual([mine.sourceCode, mine.status, mine.verdict], [code.sourceCode, 'QUEUED', null]);

  assert.equal((await get(url)).statusCode, 401);
  const theirs = await get(url, other.session);
  const missing = await get('/api/submissions/01a299ac-278b-70be-9a01-c568e339b23c', other.session);
  assert.deepEqual([theirs.statusCode, theirs.body], [404, missing.body]);
});

test('bad submissions get a clear 4xx and are not saved', async () => {
  const { id, session } = await signUp('bad@x.com');
  assert.equal((await post('/api/submissions', code)).statusCode, 401);
  const cases: [object, number][] = [
    [{ ...code, problemSlug: 'missing' }, 404],
    [{ ...code, language: 'cobol' }, 400],
    [{ ...code, sourceCode: '' }, 400],
    [{ ...code, sourceCode: 'a\0b' }, 400],
    [{ ...code, sourceCode: 'é'.repeat(32769) }, 400], // 65,538 bytes but only 32,769 characters
  ];
  for (const [body, status] of cases) {
    assert.equal((await post('/api/submissions', body, session)).statusCode, status);
  }
  assert.equal((await get('/api/submissions/not-a-uuid', session)).statusCode, 400);
  const { rows } = await db.query('SELECT 1 FROM submissions WHERE user_id = $1', [id]);
  assert.equal(rows.length, 0);
});

test('the database refuses bad data by itself', async () => {
  const { id } = await signUp('raw@x.com');
  const problem = (await db.query(`SELECT id FROM problems WHERE slug = 'two-sum'`)).rows[0].id;
  const submit = (problemId: string, status: string, verdict: string | null) => db.query(
    `INSERT INTO submissions (user_id, problem_id, language, source_code, status, verdict)
     VALUES ($1, $2, 'python', 'x', $3, $4)`, [id, problemId, status, verdict]);
  const refused = (promise: Promise<unknown>, constraint: string) =>
    assert.rejects(promise, (err: { constraint?: string }) => err.constraint === constraint);

  await refused(db.query(`INSERT INTO users (email, password_hash) VALUES ('RAW@x.com', 'h')`), 'users_email_check');
  await refused(submit(id, 'QUEUED', null), 'submissions_problem_id_fkey');
  await refused(submit(problem, 'BANANA', null), 'submissions_status_check');
  await refused(submit(problem, 'DONE', null), 'verdict_exactly_when_done');
  await refused(submit(problem, 'QUEUED', 'ACCEPTED'), 'verdict_exactly_when_done');
  await refused(db.query('UPDATE problems SET time_limit_ms = -5'), 'problems_time_limit_ms_check');
  await submit(problem, 'DONE', 'ACCEPTED');
  await refused(db.query('DELETE FROM problems WHERE id = $1', [problem]), 'submissions_problem_id_fkey');
});

test('unexpected errors do not reveal internal details', async () => {
  const broken = { query: async () => { throw new Error('secret table name'); } } as unknown as Db;
  const res = await buildApp({ db: broken, checks: {} }).inject('/api/problems');
  assert.deepEqual([res.statusCode, res.json()], [500, { error: 'Internal server error' }]);
});
