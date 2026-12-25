import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge, normalizeOutput } from './judge.ts';
import type { SandboxEvent, TestRun } from './sandbox.ts';

const tests = [
  { input: '1', expectedOutput: 'a\n' },
  { input: '2', expectedOutput: 'b\n' },
];
const job = { code: 'x', tests, timeLimitMs: 1000, memoryLimitMb: 64 };
const ok = (index: number, stdout: string, extra: Partial<TestRun> = {}): SandboxEvent => ({
  type: 'result', index, status: 'OK', stdout, stderr: '', cpuMs: 10 * (index + 1), wallMs: 0, memoryKb: 1000, ...extra,
});
const fake = (...events: SandboxEvent[]) => async function* () { yield* events; };

test('output comparison ignores trailing whitespace and line endings, but not other spaces', () => {
  assert.equal(normalizeOutput('1 2  \r\n3\n\n\n'), normalizeOutput('1 2\n3'));
  assert.notEqual(normalizeOutput('1  2'), normalizeOutput('1 2'));
  assert.notEqual(normalizeOutput('\n1'), normalizeOutput('1'));
});

test('accepted reports the slowest test and the most memory', async () => {
  const result = await judge(job, fake(ok(0, 'a'), ok(1, 'b', { memoryKb: 5000 })));
  assert.deepEqual(result, { verdict: 'ACCEPTED', runtimeMs: 20, memoryKb: 5000, failedTest: null, message: null });
});

test('stops at the first wrong answer and names the test', async () => {
  let stopped = true;
  const run = async function* () {
    yield ok(0, 'wrong');
    stopped = false; // Only reached if the judge keeps reading.
    yield ok(1, 'b');
  };
  const result = await judge(job, run);
  assert.deepEqual([result.verdict, result.failedTest, stopped], ['WRONG_ANSWER', 0, true]);
});

test('a runtime error shows the error output to the user', async () => {
  const result = await judge(job, fake(ok(0, 'a'), ok(1, '', { status: 'RUNTIME_ERROR', stderr: 'ZeroDivisionError' })));
  assert.deepEqual([result.verdict, result.failedTest, result.message], ['RUNTIME_ERROR', 1, 'ZeroDivisionError']);
});

test('missing, repeated or broken results are internal errors, never accepted', async () => {
  const cases: (() => AsyncGenerator<SandboxEvent>)[] = [
    fake(ok(0, 'a')),
    fake(ok(0, 'a'), ok(0, 'a')),
    async function* () { yield ok(0, 'a'); throw new Error('docker died'); },
  ];
  for (const run of cases) {
    const result = await judge(job, run);
    assert.equal(result.verdict, 'INTERNAL_ERROR');
    assert.ok(result.internalError);
  }
});
