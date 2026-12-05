# 9Router.py

**One OpenAI-compatible endpoint in front of every AI provider you use.** Fallback from subscription
to cheap to free models, translate between OpenAI / Claude / Gemini request shapes, and watch it all
from a dashboard.

This is a fork of [9Router](https://github.com/decolua/9router) maintained by
[@pyforgedev](https://github.com/pyforgedev). Everything upstream ships is here; on top of it this
repo carries a small, tested set of local patches — see [FORK-CHANGELOG.md](FORK-CHANGELOG.md).

[![npm](https://img.shields.io/npm/v/9router-py.svg)](https://www.npmjs.com/package/9router-py)
[![GHCR](https://img.shields.io/badge/GHCR-pyforgedev%2F9router--py-blue?logo=github)](https://github.com/pyforgedev/9router-py/pkgs/container/9router-py)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

---

## Quick start

Install the CLI and run it. No container, no clone — works on Linux, macOS and Windows, x86_64 and
arm64:

```bash
npm i -g 9router-py
9router-py
```

The dashboard opens at <http://localhost:20128>.

1. **Log in.** If you set `INITIAL_PASSWORD` before the first start, use that; otherwise the default
   is `123456`, and a login from another machine forces you to change it.
2. **Providers** → connect a subscription (OAuth) or paste an API key.
3. **Endpoint & Key** → create an API key.
4. Point any OpenAI-compatible tool at the gateway:

```
Base URL: http://localhost:20128/v1
API key:  <the key you created>
Model:    <provider-alias>/<model>, or a combo name
```

```bash
curl http://localhost:20128/v1/chat/completions \
  -H "Authorization: Bearer $NINEROUTER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"oc-flagship","messages":[{"role":"user","content":"ping"}]}'
```

Where the CLI keeps its files: `~/.9router` (`%APPDATA%\9router` on Windows). The SQLite runtime is
fetched into `~/.9router/runtime` on first run, so the global install never carries native binaries.

| Flag | Meaning |
|---|---|
| `-p, --port <port>` | Port to listen on (default `20128`) |
| `-H, --host <host>` | Bind address (default `0.0.0.0`, all interfaces) |
| `-n, --no-browser` | Do not open the browser |
| `-l, --log` | Stream the server log |
| `-t, --tray` | Tray icon (macOS / Linux) |
| `--skip-update` | Skip the update check |

Update with `npm i -g 9router-py@latest`. Releases are **staged** on npm: a new tag becomes
installable after it is approved with 2FA, so `latest` can lag the newest tag by a few minutes.

## What you get

- **Fallback that does not stop at the first failure.** Combo members are tried in the order you
  write them; provider accounts carry their own health, cooldowns and demotion.
- **Multi-account rotation** per provider — round robin, fill-first, sticky, or a per-provider
  strategy override.
- **RTK token saver** — compresses `tool_result` payloads (git diff, grep, ls …) before they reach
  the model, cutting 20-40% of tokens on agent traffic.
- **Format translation** between OpenAI, Claude and Gemini request/response shapes, including
  thinking/reasoning blocks.
- **Combos and adapters** — one alias over several models, plus a Vision & Audio adapter that
  switches to a multimodal model when the active one cannot read the input.
- **A dashboard** for providers, keys, usage, quota, combos and the model catalog, with per-lane
  provider switches for media kinds (image, TTS, STT, embedding …).
- **Host telemetry** on the Home page (CPU, RAM, disk) and a live model catalog synced daily from
  [models.dev](https://models.dev).

## Docker (optional)

The published image is **arm64-only** (it is built on native ARM runners), and the CLI covers
everything the image does on any architecture — so Docker is an alternative for ARM hosts that
prefer containers, not the recommended path.

`compose.yaml`:

```yaml
services:
  router:
    image: ghcr.io/pyforgedev/9router-py:${ROUTER_VERSION:-latest}
    container_name: 9router
    restart: unless-stopped
    ports:
      - "127.0.0.1:20128:20128"   # keep it on loopback and put a tunnel/proxy in front
    volumes:
      - ./data:/app/data
    environment:
      DATA_DIR: /app/data
      PORT: "20128"
      HOSTNAME: "0.0.0.0"
      INITIAL_PASSWORD: "change-me"       # asked once, then stored hashed in the DB
      JWT_SECRET: "change-me-long-random"
```

`.env` next to it:

```bash
ROUTER_VERSION=0.5.123-py.10
```

```bash
docker compose pull
docker compose up -d
docker compose logs -f --tail 20
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:20128/api/health   # expect 200
```

The image is public, so `docker pull` needs no credentials. On x86_64 hosts, use `platform:
linux/arm64` emulation or the npm install.

## From source

Requires Node.js >= 20.18.1.

```bash
git clone git@github.com:pyforgedev/9router-py.git
cd 9router-py
npm ci
cp .env.example .env        # then edit the values described below
npm run build               # next build --webpack, then postbuild copies static assets
npm start                   # node custom-server.js --port 20127
```

`npm run build` writes `.next/standalone`, and the `postbuild` step copies `static/`, `public/` and
`custom-server.js` into it. Do not assemble that tree by hand — a stale copy serves chunk names that
no longer exist and the dashboard answers "This page couldn't load".

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATA_DIR` | `/app/data` (image), `~/.9router` (CLI) | SQLite database, `jwt-secret`, brand uploads, model catalog |
| `PORT` / `HOSTNAME` | `20128` / `0.0.0.0` | Listen address of the standalone server |
| `INITIAL_PASSWORD` | — | Password asked on first login only |
| `JWT_SECRET` | generated into `DATA_DIR` | Signing key for dashboard sessions |
| `API_KEY_SECRET` | — | Salt for stored endpoint keys |
| `REQUIRE_API_KEY` | `false` | Reject `/v1/*` calls without a valid key |
| `ENABLE_REQUEST_LOGS` | `false` | Persist per-request details for the Usage page |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` when the dashboard is served over HTTPS |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | — | Outbound proxy for provider calls (lowercase variants also work) |
| `SEARXNG_URL` | — | SearXNG endpoint for the unauthenticated web-search provider |
| `NINEROUTER_TLS_ECDH_CURVE` | widened list | TLS curve preference for providers with strict handshakes |
| `DISABLE_BACKGROUND_TOKEN_REFRESH` | `false` | Turn off the background OAuth token refresher (preview instances) |
| `MODEL_CATALOG_SYNC` | on | Set `off` to stop the daily models.dev catalog refresh |

Provider credentials live in the database, not in the environment — back up `DATA_DIR` instead of
copying env files.

## Update and rollback

Deploys are manual on purpose: no push restarts production. `/api/version` reports the running build
and whether a newer fork build or upstream release exists; the sidebar shows the exact command for the
install source it detects.

**npm (CLI)**

```bash
npm i -g 9router-py@latest
# rollback
npm i -g 9router-py@0.5.123-py.9
```

**Docker**

```bash
cd /path/to/compose
cp .env .env.bak
sed -i 's/^ROUTER_VERSION=.*/ROUTER_VERSION=0.5.123-py.10/' .env
docker compose pull && docker compose up -d
# rollback: pin the previous tag and recreate
sed -i 's/^ROUTER_VERSION=.*/ROUTER_VERSION=0.5.123-py.9/' .env
docker compose pull && docker compose up -d
```

Migrations are additive, so stepping back one build is safe. Keep the `.env.bak`.

**Source**

```bash
git pull && npm ci && npm run build
```

## Branches and syncing upstream

| Branch | Content |
|---|---|
| `master` | what the image is built from (default) |
| `upstream-master` | mirror of `decolua/9router`, fast-forward only |

`master` is protected: direct pushes are rejected, and every change — including an upstream sync —
lands through a pull request that has to pass `unit` and `analyze (javascript-typescript)`.

```bash
git fetch upstream --tags
git checkout upstream-master && git merge --ff-only upstream/master && git push origin upstream-master

git checkout master && git pull
git checkout -b chore/upstream-$(date +%Y.%m.%d)
git merge upstream-master
git push -u origin HEAD
gh pr create --base master --title "chore: sync upstream" --fill
gh pr checks --watch
gh pr merge --squash --delete-branch
```

Merge, never rebase: every local patch has a locking test, so a merge that breaks one turns the suite
red instead of shipping silently. Resolve conflicts in favour of the upstream structure and re-apply
the fork behaviour on top.

## Making changes

```bash
git checkout -b fix/whatever
# ... commit ...
git push -u origin HEAD
gh pr create --base master --fill
gh pr checks --watch
gh pr merge --squash --delete-branch
```

Keep one concern per PR. Dependabot opens its own PRs; patch and minor updates arrive grouped, so a
green grouped PR is the normal way dependency bumps land.

## Develop and test

```bash
npm run dev          # next dev on :20127 (webpack variant: npm run dev:webpack)
npm run build        # production build into .next/standalone
npm start            # serve the production build on :20127
npm test             # unit suites with the local vitest config, no network required
```

CI runs `test.yml` (unit suite) and `codeql.yml` (javascript-typescript analysis) on every pull
request and on `master` pushes that touch `open-sse/`, `src/`, `tests/` or the workflows. Datacenter
IPs are blocked by several providers, so live provider calls are not part of CI.

For UI work, test against the production build rather than `next dev`, and restart the server after
every rebuild — an old process keeps serving hashed chunk names that no longer exist.

## Release

```bash
git tag -a v0.5.123-py.11 -m "short summary"
git push origin v0.5.123-py.11
```

- Tag pattern: `v<package.json version>-py.<N>`. Take the next `N` from the container registry, not
  from `git tag` — remote tags are not always present even when the image is:

  ```bash
  gh api "/users/pyforgedev/packages/container/9router-py/versions?per_page=10" \
    -q '.[] | {tags: .metadata.container.tags, created: .created_at}'
  ```

- Pushing the tag runs `.github/workflows/build.yml`: arm64 image build, push to
  `ghcr.io/pyforgedev/9router-py:<version-without-v>` plus `:latest`, a smoke job that starts the
  image and hits `/api/health`, then the npm job that stages `9router-py`.
- Update `FORK-CHANGELOG.md` **before** tagging: the Change Log dialog reads it from `master` at
  runtime, so a tag alone does not carry the entries.
- The npm job publishes **staged**: approve the version with 2FA at
  <https://www.npmjs.com/package/9router-py> → *Staged publishes*. The trusted publisher deliberately
  cannot `npm publish` directly, so a compromised workflow cannot release on its own.
- Announce the release once `image`, `smoke` and `npm` are all green.

## Repository layout

```
open-sse/    routing core, format translators, provider adapters, executors
src/app/     Next.js app: dashboard pages and API routes (/v1/*, /api/*)
src/sse/     request handlers and service layer
src/shared/  UI components, hooks, constants used by the dashboard
src/lib/     local database, model catalog sync, install helpers
tests/       vitest suites; unit tests run without network
cli/         the publishable npm package (9router-py)
skills/      agent skills shipped with the dashboard
.github/     build.yml (image + smoke + npm), test.yml (unit), codeql.yml, dependabot.yml
```

## For agents

A quick orientation for automated agents working in this repo.

**What this is.** A fork of `decolua/9router`, not a mirror. Internal identifiers — provider ids,
cookie names, env prefixes, the provider-facing User-Agent — stay `9router`; only the display name is
`9Router.py`. The app package is private (`9router-app`); the publishable CLI is `9router-py` under
`cli/`.

**Install paths, in order of preference.**

1. `npm i -g 9router-py` — primary, any architecture.
2. Docker — optional, arm64 image only.
3. From source — `npm ci && npm run build && npm start` (Node >= 20.18.1).

**Run and verify.**

- Dev server: `npm run dev` on `:20127`. Production build: `npm run build` then `npm start` (also
  `:20127`). Restart the server after a rebuild before trusting anything the browser shows.
- Tests: `npm test` (already points at `tests/vitest.local.config.js`). Never invoke bare
  `npx vitest run` here — it resolves no `open-sse/...` alias and collects the copy of the suite that
  `next build` leaves in `.next/standalone`.
- Version and update state: `GET /api/version`.
- UI claims are checked by measurement (`getBoundingClientRect`, `getComputedStyle`, DOM counts), not
  by looking at a screenshot.

**Where things live.**

| Path | What |
|---|---|
| `open-sse/providers/registry/*.js` | one file per provider: transport, models, service kinds, media config |
| `open-sse/providers/capabilities.js` | vision / audio / reasoning / limits resolution |
| `open-sse/services/` | combo fallback, capacity adapter, account health |
| `src/app/(dashboard)/dashboard/` | one directory per page |
| `src/app/api/` | dashboard API routes; `src/app/api/v1/` is the public gateway |
| `src/lib/db/repos/` | SQLite repositories (kv scopes, connections, nodes) |

**Constraints.**

- `master` rejects direct pushes: branch → PR → `unit` + `analyze (javascript-typescript)` green →
  squash merge.
- `FORK-CHANGELOG.md` is read at runtime from `master`; update it before cutting a tag.
- Docs under `docs/plans/` are gitignored on purpose.
- `AGENTS.md` carries the Next.js rules for this version; read it before writing app code.
- English for everything that ships (code, docs, commits); translations live only under `i18n/`.

## Security

Report vulnerabilities privately through GitHub Security Advisories rather than a public issue. Never
commit credentials: provider keys and the dashboard password belong in the database, TLS/proxy secrets
in the untracked `.env`.

The repository enforces this from three directions:

- **Secret scanning push protection** blocks pushes containing a supported credential pattern before
  the commit reaches the server.
- **Dependabot** opens grouped patch/minor PRs weekly and security updates as soon as an advisory
  lands; `master` only takes them once the required checks are green.
- **CodeQL** analyses `javascript-typescript` on every PR, on `master` pushes and weekly, and stores
  the results under *Security → Code scanning*.

## License

MIT — see [LICENSE](LICENSE). Upstream documentation (`i18n/`, `gitbook/`, `README.zh-CN.md`) is
intentionally left untouched so merges from upstream stay clean; those files describe the original
project, not this fork.
