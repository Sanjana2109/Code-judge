// Runs real code in real containers. `npm test` builds the image first.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { problems, solutionPath } from '@codejudge/problems';
import { judge, type JudgeResult } from './judge.ts';
import { SANDBOX_LABEL } from './sandbox.ts';

const TIME_LIMIT_MS = 1000;
const run = (code: string, input = '', expectedOutput = '') =>
  judge({ code, tests: [{ input, expectedOutput }], timeLimitMs: TIME_LIMIT_MS, memoryLimitMb: 128 });
const timed = async (code: string) => {
  const start = performance.now();
  const result = await run(code);
  return { ...result, totalMs: performance.now() - start };
};
const expectVerdict = (result: JudgeResult, verdict: string) =>
  assert.equal(result.verdict, verdict, JSON.stringify(result));

describe('correct and incorrect code', () => {
  for (const p of problems) {
    test(`the reference solution to ${p.slug} passes every test`, async () => {
      const result = await judge({
        code: readFileSync(solutionPath(p.slug), 'utf8'),
        tests: p.tests.map((t) => ({ input: t.input, expectedOutput: t.output })),
        timeLimitMs: 2000,
        memoryLimitMb: 256,
      });
      expectVerdict(result, 'ACCEPTED');
    });
  }

  test('reads stdin and writes stdout', async () => {
    expectVerdict(await run('print(sum(map(int, input().split())))', '2 3\n', '5\n'), 'ACCEPTED');
  });

  test('a wrong answer', async () => {
    expectVerdict(await run('print(4)', '', '5\n'), 'WRONG_ANSWER');
  });

  test('a syntax error is caught before running', async () => {
    const result = await run('print(');
    expectVerdict(result, 'COMPILE_ERROR');
    assert.match(result.message!, /SyntaxError/);
  });

  test('an exception is a runtime error, with the traceback for the user', async () => {
    const result = await run('1 / 0');
    expectVerdict(result, 'RUNTIME_ERROR');
    assert.match(result.message!, /ZeroDivisionError/);
  });
});

describe('attacks', () => {
  test('an infinite loop is stopped near the time limit', async () => {
    const result = await timed('while True: pass');
    expectVerdict(result, 'TIME_LIMIT_EXCEEDED');
    assert.ok(result.totalMs < 2 * TIME_LIMIT_MS + 3000, `took ${result.totalMs} ms`);
  });

  test('sleeping forever is stopped by the wall-clock limit', async () => {
    const result = await timed('import time\ntime.sleep(1000)');
    expectVerdict(result, 'TIME_LIMIT_EXCEEDED');
    assert.ok(result.totalMs < 2 * TIME_LIMIT_MS + 3000, `took ${result.totalMs} ms`);
  });

  test('waiting for input that never comes ends too', async () => {
    expectVerdict(await run('import sys\nsys.stdin.read()\nimport time\ntime.sleep(1000)'), 'TIME_LIMIT_EXCEEDED');
  });

  test('allocating too much memory at once', async () => {
    expectVerdict(await run('x = bytearray(1024 * 1024 * 1024)'), 'MEMORY_LIMIT_EXCEEDED');
  });

  test('growing memory until the kernel kills it', async () => {
    expectVerdict(await run('a = []\nwhile True: a.append(bytearray(1024 * 1024))'), 'MEMORY_LIMIT_EXCEEDED');
  });

  test('using a little more than the limit', async () => {
    expectVerdict(await run('x = bytearray(150 * 1024 * 1024)\nx[::4096] = b"1" * len(x[::4096])'), 'MEMORY_LIMIT_EXCEEDED');
  });

  test('a fork bomb is contained and cleaned up', async () => {
    const result = await timed('import os\nwhile True:\n    try: os.fork()\n    except OSError: pass');
    assert.notEqual(result.verdict, 'ACCEPTED');
    assert.notEqual(result.verdict, 'INTERNAL_ERROR', JSON.stringify(result));
    assert.ok(result.totalMs < 2 * TIME_LIMIT_MS + 5000, `took ${result.totalMs} ms`);
  });

  test('there is no network', async () => {
    const result = await run('import socket\nsocket.create_connection(("1.1.1.1", 53), timeout=2)');
    expectVerdict(result, 'RUNTIME_ERROR');
    assert.match(result.message!, /Network is unreachable|Errno/);
  });

  test('the filesystem is read-only outside /tmp', async () => {
    for (const path of ['/etc/passwd', '/opt/runner/runner.py', '/usr/local/bin/python3']) {
      expectVerdict(await run(`open(${JSON.stringify(path)}, "w")`), 'RUNTIME_ERROR');
    }
  });

  test('/tmp cannot run programs, and its size is limited', async () => {
    const result = await run('import os, shutil\nshutil.copy("/bin/true", "/tmp/t")\nos.chmod("/tmp/t", 0o755)\nos.execv("/tmp/t", ["t"])');
    expectVerdict(result, 'RUNTIME_ERROR');
    assert.match(result.message!, /Permission denied/);
    expectVerdict(await run('open("/tmp/big", "wb").write(b"x" * 64 * 1024 * 1024)'), 'RUNTIME_ERROR');
  });

  test('it runs as an unprivileged user and cannot become root', async () => {
    expectVerdict(await run('import os\nprint(os.getuid(), os.getgid())', '', '65534 65534'), 'ACCEPTED');
    expectVerdict(await run('import os\nos.setuid(0)'), 'RUNTIME_ERROR');
  });

  test('it cannot kill the runner', async () => {
    expectVerdict(await run('import os, signal\nos.kill(1, signal.SIGKILL)\nprint("still judged")', '', 'still judged'), 'ACCEPTED');
  });

  test('endless output is cut off', async () => {
    expectVerdict(await run('while True: print("x" * 1000)'), 'OUTPUT_LIMIT_EXCEEDED');
  });

  test('a detached background process does not survive the test', async () => {
    const code = 'import os, time\nif os.fork() == 0:\n    os.setsid()\n    time.sleep(1000)\nprint("done")';
    expectVerdict(await run(code, '', 'done'), 'ACCEPTED');
  });

  test('later tests start clean: no leftover files or processes', async () => {
    const code = [
      'import os, sys, time',
      'n = sys.stdin.read().strip()',
      'leftovers = sorted(f for f in os.listdir("/tmp") if f not in ("main.py", "input", "stdout", "stderr"))',
      'procs = [p for p in os.listdir("/proc") if p.isdigit()]',
      'open(f"/tmp/mark{n}", "w").write("x")',
      'if os.fork() == 0:',
      '    time.sleep(1000)',
      'print(leftovers, len(procs))',
    ].join('\n');
    // Process 1 is the runner, and the other is this program.
    const expected = '[] 2\n';
    const result = await judge({
      code,
      tests: [1, 2, 3].map((n) => ({ input: String(n), expectedOutput: expected })),
      timeLimitMs: TIME_LIMIT_MS,
      memoryLimitMb: 128,
    });
    expectVerdict(result, 'ACCEPTED');
  });

  test('no sandbox containers are left running', () => {
    const left = execFileSync('docker', ['ps', '-aq', '--filter', `label=${SANDBOX_LABEL}`], { encoding: 'utf8' });
    assert.equal(left.trim(), '');
  });
});
