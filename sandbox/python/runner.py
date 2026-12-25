"""Runs inside the sandbox container as process 1.

Reads one JSON job from stdin: {code, inputs, timeLimitMs, memoryLimitMb, outputLimitBytes}.
Runs the code once per input, in a fresh process, and prints one JSON line per result.
It stops after the first run that does not finish normally; the worker stops it on a wrong answer.

Process 1 can't be killed from inside its container, so the code can't stop the runner.
"""

import json
import os
import select
import shutil
import signal
import sys
import time
import traceback

TMP = "/tmp"
CHILD_ENV = {
    "PATH": "/usr/local/bin:/usr/bin:/bin",
    "HOME": TMP,
    "LANG": "C.UTF-8",
    "PYTHONDONTWRITEBYTECODE": "1",
}
STDERR_KEEP = 8192


def emit(event):
    sys.stdout.write(json.dumps(event) + "\n")
    sys.stdout.flush()


def oom_kills():
    """The kernel counts processes it killed for exceeding this container's memory limit."""
    with open("/sys/fs/cgroup/memory.events") as f:
        for line in f:
            key, value = line.split()
            if key == "oom_kill":
                return int(value)
    return 0


def kill_everything_else():
    """Kills every process except this one, including any that detached, then reaps them."""
    while True:
        others = [int(p) for p in os.listdir("/proc") if p.isdigit() and int(p) != os.getpid()]
        for pid in others:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        try:
            while os.waitpid(-1, os.WNOHANG)[0] > 0:
                pass
        except ChildProcessError:
            pass
        if not others:
            return
        time.sleep(0.005)


def reset_tmp(code, input_text):
    for name in os.listdir(TMP):
        path = os.path.join(TMP, name)
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path, ignore_errors=True)
        else:
            os.unlink(path)
    with open(f"{TMP}/main.py", "w") as f:
        f.write(code)
    with open(f"{TMP}/input", "w") as f:
        f.write(input_text)


def start_child(cpu_seconds, output_limit):
    pid = os.fork()
    if pid:
        return pid
    try:
        import resource

        os.setsid()
        os.dup2(os.open(f"{TMP}/input", os.O_RDONLY), 0)
        os.dup2(os.open(f"{TMP}/stdout", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 1)
        os.dup2(os.open(f"{TMP}/stderr", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 2)
        os.closerange(3, 1024)
        # A backstop: the runner normally kills it first, using the precise limit.
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
        # Writing more than this fails, which is how we detect too much output.
        resource.setrlimit(resource.RLIMIT_FSIZE, (output_limit + 1, output_limit + 1))
        os.execve("/usr/local/bin/python3", ["python3", "-I", f"{TMP}/main.py"], CHILD_ENV)
    finally:
        os._exit(127)


def read_limited(path, limit, keep_end=False):
    with open(path, "rb") as f:
        if keep_end:
            f.seek(max(0, os.path.getsize(path) - limit))
        return f.read(limit).decode("utf-8", errors="replace")


def run_one(code, input_text, time_limit_ms, memory_limit_kb, output_limit):
    reset_tmp(code, input_text)
    oom_before = oom_kills()
    start = time.monotonic()
    pid = start_child(time_limit_ms // 1000 + 2, output_limit)

    # Wall-clock limit, so that sleeping or waiting for input also ends.
    wall_limit = 2 * time_limit_ms / 1000 + 0.5
    pidfd = os.pidfd_open(pid)
    finished, _, _ = select.select([pidfd], [], [], wall_limit)
    os.close(pidfd)
    if not finished:
        os.kill(pid, signal.SIGKILL)
    _, status, usage = os.wait4(pid, 0)
    wall_ms = round((time.monotonic() - start) * 1000)
    kill_everything_else()

    cpu_ms = round((usage.ru_utime + usage.ru_stime) * 1000)
    memory_kb = usage.ru_maxrss
    stdout_size = os.path.getsize(f"{TMP}/stdout")

    if oom_kills() > oom_before or memory_kb > memory_limit_kb:
        verdict = "MEMORY_LIMIT_EXCEEDED"
    elif not finished or cpu_ms > time_limit_ms or os.WIFSIGNALED(status) and os.WTERMSIG(status) == signal.SIGXCPU:
        verdict = "TIME_LIMIT_EXCEEDED"
    elif stdout_size > output_limit:
        verdict = "OUTPUT_LIMIT_EXCEEDED"
    elif not os.WIFEXITED(status) or os.WEXITSTATUS(status) != 0:
        verdict = "RUNTIME_ERROR"
    else:
        verdict = "OK"

    return {
        "status": verdict,
        "stdout": read_limited(f"{TMP}/stdout", output_limit),
        "stderr": read_limited(f"{TMP}/stderr", STDERR_KEEP, keep_end=True),
        "cpuMs": cpu_ms,
        "wallMs": wall_ms,
        "memoryKb": memory_kb,
    }


def main():
    job = json.loads(sys.stdin.read())
    code = job["code"]
    try:
        compile(code, "main.py", "exec")
    except Exception:
        emit({"type": "compile_error", "message": traceback.format_exc(limit=0)[-STDERR_KEEP:]})
        return
    for index, input_text in enumerate(job["inputs"]):
        result = run_one(code, input_text, job["timeLimitMs"], job["memoryLimitMb"] * 1024, job["outputLimitBytes"])
        emit({"type": "result", "index": index, **result})
        if result["status"] != "OK":
            return


main()
