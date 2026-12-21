# CodeJudge

An online judge, in the style of LeetCode, built to explore safe code execution, job queues and worker scaling.
**Status:** phase 0 (project setup). See [progress](docs/PROGRESS.md) and [design decisions](docs/DECISIONS.md).

## One-time setup (Ubuntu)

```bash
sudo apt update && sudo apt install -y git curl docker.io docker-compose-v2
sudo usermod -aG docker "$USER"     # then log out and back in
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.42.0/install.sh | bash
```

Membership of the `docker` group is equivalent to root access on this machine.

In a new terminal, from this folder:

```bash
git init -b main                    # only if this is not a repository yet
nvm install                         # reads .nvmrc
npm ci                              # also turns on the commit hook
cp -n .env.example .env
```

## Run

```bash
npm run dev          # databases, migrations, API, worker and web app
```

Open http://127.0.0.1:5173. Press Ctrl+C to stop the apps, and use `npm run infra:down` to stop the databases (data is kept).

| Command | Purpose |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | Type checks |
| `npm run migrate:new -- <name>` | Create a SQL migration |
| `npm run migrate up` | Apply migrations |

## Layout

| Folder | Contents |
|---|---|
| `apps/api` | HTTP API (Fastify) |
| `apps/worker` | Will run submitted code |
| `apps/web` | React frontend |
| `packages/shared` | Config, database and Redis connections, health checks |
| `migrations` | SQL schema changes |
