# 9Router.py

Fork of [9Router](https://github.com/decolua/9router) — an OpenAI-compatible gateway that fronts many AI providers behind one endpoint, with automatic fallback, model translation and a web dashboard.

Maintained for my own deployments (ARM64 VPS). Everything upstream ships is here; on top of it this repo carries a small, tested set of local patches.

> 9Router © 2024-2026 decolua and contributors, MIT. Full license text in [LICENSE](LICENSE). The same license covers all code in this repository, including the fork changes.

---

## Why this fork exists

| | Upstream | This repo |
|---|---|---|
| Image | `decolua/9router` | `ghcr.io/pyforgedev/9router-py` (`linux/arm64`) |
| Build | upstream releases | GitHub Actions on native `ubuntu-24.04-arm` runners |
| Local patches | — | committed in source, locked by unit tests (`tests/unit/fork-patches.test.js`) |
| Update notice | npm `9router` | two channels: fork build and upstream release |
| Dashboard | 9Router | `9Router.py` label, per-lane provider switches, branding, redesigned provider cards |

Local changes never touch internal identifiers: provider IDs, cookie names, environment prefixes and the provider-facing User-Agent stay `9router`. Only the display name differs.

---

## Install

### Requirements

- A container runtime (`docker` + `docker compose`) on **ARM64** (`linux/arm64`). The published image is arm64-only because it is built on native ARM runners; on x86_64 hosts use `platform:` emulation or build from source.
- A writable directory for the SQLite database, uploaded brand assets and the JWT secret.

### Docker Compose (recommended)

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
      # Kiro/IdC reject an X25519-only handshake; the image widens the curve list
      # by default, so this override is only needed for a different set.
      NINEROUTER_TLS_ECDH_CURVE: X25519:prime256v1:secp384r1
```

`.env` next to it:

```bash
ROUTER_VERSION=0.5.123-py.5
```

Start it:

```bash
docker compose pull
docker compose up -d
docker compose logs -f --tail 20
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:20128/api/health   # expect 200
```

The image is public, so `docker pull` needs no credentials.

### npm (CLI)

No container needed, and unlike the image this works on x86_64 as well as arm64:

```bash
npm i -g 9router-py
9router-py                      # dashboard on http://localhost:20128
9router-py -p 20129 --host 127.0.0.1 --no-browser
```

- Data lives in `~/.9router` (`%APPDATA%\9router` on Windows); SQLite runtime is fetched into
  `~/.9router/runtime` on first run.
- Flags: `-p/--port`, `-H/--host`, `-n/--no-browser`, `-l/--log`, `-t/--tray`, `--skip-update`.
- Releases are staged on npm: a version only becomes installable after it is approved with 2FA, so the
  newest installation may lag the newest git tag by minutes.

### From source

Requires Node.js 22+.

```bash
git clone git@github.com:pyforgedev/9router-py.git
cd 9router-py
npm ci
cp .env.example .env        # then edit the values described below
npm run build               # next build --webpack, then postbuild copies static assets
npm start                   # node custom-server.js --port 20127
```

`npm run build` writes `.next/standalone`, and the `postbuild` step copies `static/`, `public/` and `custom-server.js` into it. Do not assemble that tree by hand — a stale copy serves chunk names that no longer exist and the dashboard answers "This page couldn't load".

### First login

1. Open the dashboard (`http://127.0.0.1:20128/`).
2. Log in with `INITIAL_PASSWORD`; the first login stores a hash in the database and the env value is no longer used for authentication.
3. Create an API key under **Endpoint & Key** — with `REQUIRE_API_KEY=true` the `/v1/*` routes reject requests without one.
4. Add providers under **Providers** (OAuth or API key), then call the gateway:

```bash
curl http://127.0.0.1:20128/v1/chat/completions \
  -H "Authorization: Bearer $NINEROUTER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"oc-flagship","messages":[{"role":"user","content":"ping"}]}'
```

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATA_DIR` | `/app/data` | SQLite database, `jwt-secret`, `brand/` uploads, model catalog |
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

Provider credentials live in the database, not in the environment — back up `DATA_DIR` instead of copying env files.

---

## Update

Deploys are manual on purpose: no push restarts production.

### Fork build (this repo)

1. Check what the running instance has:

   ```bash
   curl -s http://127.0.0.1:20128/api/version
   ```

   `/api/version` reports whether a newer fork build exists, and the sidebar shows the exact deploy command.

2. Pin and pull:

   ```bash
   cd /path/to/compose
   cp .env .env.bak
   sed -i 's/^ROUTER_VERSION=.*/ROUTER_VERSION=0.5.123-py.5/' .env
   docker compose pull
   docker compose up -d
   ```

3. Verify:

   ```bash
   docker ps --filter name=9router --format '{{.Image}} {{.Status}}'
   curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:20128/api/health
   docker logs --tail 30 <container>
   ```

### Rollback

Pin the previous tag and recreate:

```bash
sed -i 's/^ROUTER_VERSION=.*/ROUTER_VERSION=0.5.123-py.4/' .env
docker compose pull && docker compose up -d
```

Migrations in this project are additive, so stepping back one build is safe. Keep the `.env.bak` you made above.

### Upstream release

A new upstream release shows up as a separate row in the sidebar and is **not** applied automatically. Follow the merge flow below, then cut a new `-py.N` tag so the image is rebuilt.

---

## Branches and syncing upstream

| Branch | Content |
|---|---|
| `master` | what the image is built from (default) |
| `upstream-master` | mirror of `decolua/9router`, fast-forward only |

`master` is protected: direct pushes are rejected, and every change — including an upstream sync — lands
through a pull request that has to pass `unit` and `analyze (javascript-typescript)`.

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

Merge, never rebase: every local patch has a locking test, so a merge that breaks one turns the suite red
instead of shipping silently. Resolve conflicts in favour of the upstream structure and re-apply the fork
behaviour on top.

---

## Making changes

`master` is protected by a ruleset:

| Rule | Effect |
|---|---|
| Require a pull request | no direct pushes, no self-merge before checks finish |
| Required status checks | `unit` copes with the code, `analyze (javascript-typescript)` with the patterns |
| Block force pushes / restrict deletions | history and branch cannot be rewritten or dropped |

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

## Develop

```bash
npm run dev          # next dev on :20127 (webpack variant: npm run dev:webpack)
npm run build        # production build into .next/standalone
npm start            # serve the production build
npx vitest run tests/unit                        # unit suites, no network required
npx vitest run tests/unit/fork-patches.test.js   # only the fork's own locks
```

CI runs on every pull request and on `master` pushes that touch `open-sse/`, `src/`, `tests/` or the workflows: `test.yml` executes the unit suite, `codeql.yml` analyses the source. Datacenter IPs get blocked by several providers, so live provider calls are not part of CI.

If you need to reproduce chunk/asset behaviour locally, run the production build instead of `next dev`, and restart the server after every rebuild — an old process keeps serving hashed chunk names that no longer exist.

---

## Release

```bash
git tag -a v0.5.123-py.6 -m "short summary"
git push origin v0.5.123-py.6
```

- Tag pattern: `v<package.json version>-py.<N>`.
- Pushing the tag runs `.github/workflows/build.yml`: arm64 image build, push to `ghcr.io/pyforgedev/9router-py:<version-without-v>` plus `:latest`, then a smoke job that starts the image and hits the health endpoint.
- Publish the release notes once the `image` and `smoke` jobs are green.
- The pipeline publishes the npm package **staged**: the version lands in the npm queue and goes live only
  after approving it with 2FA at <https://www.npmjs.com/package/9router-py> → *Staged publishes*. The trusted
  publisher is intentionally not granted `npm publish`, so a compromised workflow cannot release directly.
- Take the next `N` from the container registry, not from `git tag` — remote tags are not always present even when the image is:

  ```bash
  gh api "/users/pyforgedev/packages/container/9router-py/versions?per_page=10" \
    -q '.[] | {tags: .metadata.container.tags, created: .created_at}'
  ```

---

## Repository layout

```
open-sse/    routing core, format translators, provider adapters
src/app/     Next.js app: dashboard pages and API routes (/v1/*, /api/*)
src/sse/     request handlers and service layer
tests/       vitest suites; unit tests run without network
skills/      agent skills shipped with the dashboard
.github/     build.yml (image + smoke), test.yml (unit), codeql.yml, dependabot.yml
```

---

## Security

Report vulnerabilities privately through GitHub Security Advisories rather than a public issue. Never commit credentials: provider keys and the dashboard password belong in the database, TLS/proxy secrets in the untracked `.env`.

The repository enforces this from three directions:

- **Secret scanning push protection** blocks pushes that contain a supported credential pattern, before the
  commit reaches the server.
- **Dependabot** opens grouped patch/minor PRs weekly and security updates as soon as an advisory lands;
  `master` only takes them once the required checks are green.
- **CodeQL** analyses `javascript-typescript` on every PR, on `master` pushes and weekly, and stores the results
  under *Security → Code scanning*.

---

## License

MIT — see [LICENSE](LICENSE). Upstream documentation (`i18n/`, `gitbook/`, `README.zh-CN.md`) is intentionally left untouched so merges from upstream stay clean; those files describe the original project, not this fork.