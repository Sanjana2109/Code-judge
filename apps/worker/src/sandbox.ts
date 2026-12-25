import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';

export const SANDBOX_IMAGE = 'codejudge-sandbox-python';
export const SANDBOX_LABEL = 'codejudge.sandbox';
export const OUTPUT_LIMIT_BYTES = 1024 * 1024;
// Room for the runner itself and the files in /tmp, on top of the problem's memory limit.
const MEMORY_OVERHEAD_MB = 96;

export type RunStatus =
  | 'OK' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'OUTPUT_LIMIT_EXCEEDED' | 'RUNTIME_ERROR';

export type TestRun = {
  index: number;
  status: RunStatus;
  stdout: string;
  stderr: string;
  cpuMs: number;
  wallMs: number;
  memoryKb: number;
};

export type SandboxEvent = { type: 'compile_error'; message: string } | ({ type: 'result' } & TestRun);

export type SandboxJob = {
  code: string;
  inputs: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
};

export class SandboxError extends Error {}

/** Every flag is a defence. See docs/phases/2-sandbox.md for what each one stops. */
export function dockerArgs(name: string, job: SandboxJob): string[] {
  const memory = `${job.memoryLimitMb + MEMORY_OVERHEAD_MB}m`;
  return [
    'run', '--rm', '--interactive',
    '--name', name,
    '--label', SANDBOX_LABEL,
    '--network', 'none',
    '--user', '65534:65534',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=32m,mode=1777',
    '--memory', memory,
    '--memory-swap', memory,
    '--pids-limit', '64',
    '--cpus', '1',
    '--ulimit', 'nofile=64:64',
    '--ulimit', 'core=0',
    '--log-driver', 'none',
    SANDBOX_IMAGE,
  ];
}

function kill(name: string): Promise<void> {
  return new Promise((resolve) => {
    spawn('docker', ['kill', name], { stdio: 'ignore' }).on('close', () => resolve()).on('error', () => resolve());
  });
}

/**
 * Runs the code against each input in one container, yielding each result as it finishes.
 * The container is killed as soon as the caller stops reading, for example on a wrong answer.
 */
export async function* runInSandbox(job: SandboxJob): AsyncGenerator<SandboxEvent> {
  const name = `codejudge-sbx-${randomUUID()}`;
  const docker = spawn('docker', dockerArgs(name, job), { stdio: ['pipe', 'pipe', 'pipe'] });
  const exited = new Promise<number | null>((resolve, reject) => {
    docker.on('error', reject);
    docker.on('close', resolve);
  });
  exited.catch(() => {});

  let dockerStderr = '';
  docker.stderr.on('data', (chunk) => {
    if (dockerStderr.length < 4096) dockerStderr += chunk;
  });
  docker.stdin.on('error', () => {}); // The container may exit before reading everything.
  docker.stdin.end(JSON.stringify({ ...job, outputLimitBytes: OUTPUT_LIMIT_BYTES }));

  // A last resort if the runner itself hangs. Normally it enforces the limits.
  const budgetMs = job.inputs.length * (2 * job.timeLimitMs + 1000) + 15_000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void kill(name);
  }, budgetMs);

  let finished = false;
  try {
    for await (const line of createInterface({ input: docker.stdout, crlfDelay: Infinity })) {
      let event: SandboxEvent;
      try {
        event = JSON.parse(line) as SandboxEvent;
      } catch {
        throw new SandboxError('The sandbox printed something that is not a result');
      }
      yield event;
    }
    const code = await exited;
    if (timedOut) throw new SandboxError(`The sandbox ran out of time (${budgetMs} ms)`);
    if (code !== 0) throw new SandboxError(`The sandbox exited with code ${code}: ${dockerStderr.trim()}`);
    finished = true;
  } finally {
    clearTimeout(timer);
    if (!finished && docker.exitCode === null) {
      await kill(name);
      await exited.catch(() => {});
    }
  }
}
