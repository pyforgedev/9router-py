# Security policy

This repository is a fork of [decolua/9router](https://github.com/decolua/9router). Vulnerabilities in the
upstream code base are best reported upstream as well; issues specific to the fork's changes
(dashboard patches, branding, per-lane provider switches, the release pipeline) belong here.

## Reporting a vulnerability

Use **GitHub Security Advisories** — *Security* → *Advisories* → *Report a vulnerability*.
Do not open a public issue for anything that could expose credentials, allow unauthorised access
to the gateway, or let a request escape the data directory.

Please include:

- affected image tag or commit,
- what an attacker gains and what access they need (dashboard session, API key, network position),
- reproduction steps, and whether the issue also exists upstream.

## Supported versions

Only the newest published tag (`v<version>-py.<N>`) receives fixes. Older tags stay available in
the registry for rollback but are not patched.

## Handling of secrets

Provider credentials and the dashboard password live in the SQLite database under `DATA_DIR`,
never in the repository. Environment files and `data/` are git-ignored; every released image is
built from a commit that secret scanning has seen. If you find a credential that looks real in a
commit or a log, report it privately instead of opening an issue — it will be rotated.

## Out of scope

- Findings that require a compromised host, rooted container or already-leaked API key.
- Rate limits or account bans from third-party providers.
- Denial of service through intentional resource exhaustion on a self-hosted instance.
- Vulnerabilities that exist only in upstream code with no fork involvement (report upstream).