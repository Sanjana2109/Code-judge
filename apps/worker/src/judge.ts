import { runInSandbox, type SandboxEvent, type SandboxJob } from './sandbox.ts';

export type Verdict =
  | 'ACCEPTED' | 'WRONG_ANSWER' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED'
  | 'OUTPUT_LIMIT_EXCEEDED' | 'RUNTIME_ERROR' | 'COMPILE_ERROR' | 'INTERNAL_ERROR';

export type JudgeJob = {
  code: string;
  tests: { input: string; expectedOutput: string }[];
  timeLimitMs: number;
  memoryLimitMb: number;
};

export type JudgeResult = {
  verdict: Verdict;
  /** The slowest test's CPU time and the largest memory use. Null if the code never ran. */
  runtimeMs: number | null;
  memoryKb: number | null;
  /** 0-based position of the first test that failed. */
  failedTest: number | null;
  /** Shown to the user for compile and runtime errors. */
  message: string | null;
  /** Never shown to the user. */
  internalError?: string;
};

/** Ignores Windows line endings, spaces at the end of lines, and blank lines at the end. */
export function normalizeOutput(text: string): string {
  return text.replace(/\r\n/g, '\n').split('\n').map((line) => line.trimEnd()).join('\n').trimEnd();
}

type Run = (job: SandboxJob) => AsyncIterable<SandboxEvent>;

export async function judge(job: JudgeJob, run: Run = runInSandbox): Promise<JudgeResult> {
  const result: JudgeResult = { verdict: 'ACCEPTED', runtimeMs: null, memoryKb: null, failedTest: null, message: null };
  let next = 0;
  try {
    const events = run({
      code: job.code,
      inputs: job.tests.map((t) => t.input),
      timeLimitMs: job.timeLimitMs,
      memoryLimitMb: job.memoryLimitMb,
    });
    for await (const event of events) {
      if (event.type === 'compile_error') {
        return { ...result, verdict: 'COMPILE_ERROR', message: event.message };
      }
      if (event.index !== next) throw new Error(`Expected result ${next}, got ${event.index}`);
      result.runtimeMs = Math.max(result.runtimeMs ?? 0, event.cpuMs);
      result.memoryKb = Math.max(result.memoryKb ?? 0, event.memoryKb);

      if (event.status !== 'OK') {
        // Breaking out of the loop stops the container.
        return {
          ...result,
          verdict: event.status,
          failedTest: next,
          message: event.status === 'RUNTIME_ERROR' ? event.stderr : null,
        };
      }
      if (normalizeOutput(event.stdout) !== normalizeOutput(job.tests[next]!.expectedOutput)) {
        return { ...result, verdict: 'WRONG_ANSWER', failedTest: next };
      }
      next += 1;
    }
    if (next !== job.tests.length) throw new Error(`The sandbox stopped after ${next} of ${job.tests.length} tests`);
    return result;
  } catch (err) {
    return { ...result, verdict: 'INTERNAL_ERROR', internalError: String(err) };
  }
}
