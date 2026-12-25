# Phase 2: Sandbox

**Goal:** run untrusted Python against a problem's tests and return a verdict, with every escape route closed. Nothing connects it to submissions yet: that is phase 3.

**Status:** done. Try it with `npm run judge -- two-sum packages/problems/solutions/two-sum.py`.

## How a submission is judged

```
worker (judge.ts)
  │ starts one container per submission, sends {code, inputs, limits} on stdin
  ▼
container: runner.py as process 1 (trusted)
  │ for each input: fresh /tmp, start the code as a child process, enforce limits,
  │ print one JSON result line, kill anything left over
  ▼
worker compares each stdout with the expected output, which never enters the container
  └─ first failure: stop the container and return the verdict
```

## What each defence stops

Every row is checked by a test in `apps/worker/src/sandbox.test.ts`.

| Attack | Defence | Where |
|---|---|---|
| Infinite loop | CPU time limit, plus a hard CPU limit in the kernel as a backstop | runner, `RLIMIT_CPU` |
| Sleeping or waiting for input | Wall-clock limit: twice the time limit plus 0.5 s | runner |
| Memory hog | The container's memory limit; the kernel kills the process | `--memory`, `--memory-swap` |
| Fork bomb | At most 64 processes | `--pids-limit` |
| Network access | No network interface except loopback | `--network none` |
| Changing the system | Read-only filesystem | `--read-only` |
| Filling the disk, or running a downloaded binary | `/tmp` limited to 32 MB, and nothing in it can run | `--tmpfs ...noexec,size=32m` |
| Endless output | Files over 1 MB can't be written | `RLIMIT_FSIZE` |
| Becoming root | Runs as user 65534, with no capabilities and no way to gain any | `--user`, `--cap-drop ALL`, `no-new-privileges` |
| Background processes outliving the test | The runner kills every other process after each test | runner |
| Killing the runner | Process 1 ignores signals sent from inside its container | kernel |
| Reading the answers | Expected outputs stay in the worker | judge |
| Filling the host's disk with logs | Container logs are off | `--log-driver none` |
| A hung runner | The worker kills the container after a total time budget | `sandbox.ts` |

## Measured on this laptop

| | Time |
|---|---|
| Starting and removing an empty container | 270 to 306 ms (5 runs) |
| Judging Two Sum's 5 tests, from start to finish | 621 to 682 ms (5 runs) |
| Reported runtime for the Two Sum solution | 32 to 33 ms, mostly Python starting up |

One container per submission, not per test, avoids paying the start-up cost for every test.

## Known weaknesses

- **Containers share the host's kernel.** A kernel bug could let code escape. gVisor gives each container its own kernel in user space and is planned before deployment.
- **The worker can control Docker**, which is equivalent to root on its machine. That is why workers will run on their own machine in production.
- **The code runs as the same user as the runner**, so it could write fake result lines. It can't gain anything by it: a fake line is no different from printing that output, and lines out of order become `INTERNAL_ERROR`. Running the runner as a different user would close this.
- **Reported runtime includes Python's start-up**, about 30 ms, and varies with machine load.
