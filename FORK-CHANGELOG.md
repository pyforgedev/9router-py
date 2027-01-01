# 9Router.py — fork changelog

Changes that exist only in this fork. Upstream release notes live at the bottom of the Change Log
dialog and are read from the origin repository's `CHANGELOG.md` (`decolua/9router`).

## v0.6.13-py.1 (2027-01-01)

### Upstream base

Synced to upstream `decolua/9router` **v0.6.13** (`42a5751f`) with a merge commit, keeping fork ancestry; fork base version is now `0.6.13` and the fork suffix resets to `-py.1`.

### Upstream v0.6.13

- **CLI Tools:** added Mistral Vibe, Aider, Goose, Cursor Agent CLI and Zed setup/restore; DeepSeek Harness Web/Headless configuration; Antigravity Desktop reversible setup; selected key/model restore and Codex subagent model fixes.
- **Providers:** Upstage Solar chat, Voyage 4 embeddings, Deepgram Flux batch TTS, Kimi K3.2 Flash, Qwen4 vision, NVIDIA prefix routing, Ollama OpenAI JSON/SSE handling, OpenCode 2.7 lanes and Muse Ember fixes.
- **Dashboard/core:** security and OIDC/session hardening, model picker disabled-provider/custom-model handling, quota card narrow-width fix, usage stale-period guard, video create no-retry, STT probe validation, Headroom proxy/package controls.
- **Removed:** GitLab Duo, Devin CLI and retired Stability AI image endpoints.

### Fork behavior preserved

- Fork README, changelog, compact dashboard palette and MaterialIcon UI conventions.
- Provider detail bulk Enable/Disable/Clear/Remove, model disable/restore actions and collapsed disabled-model grid.
- Quota tracker status badges, Clear action, compact one-row mobile toolbar and Token Harbor queue/free-tier cooldown handling.
- Fork-specific provider metadata, custom model declared context windows and immediate custom-caps refresh.

Verification before release: unit suite **515 files passed, 4 skipped; 5071 tests passed, 23 skipped, 1 todo**; `npm run build && npm run postbuild` passed. CI on sync PR #77 green after clearing 4 CodeQL findings with linear URL normalization and scrypt integrity digests.

## v0.6.5-py.4 (2026-12-28)

- **Mobile shell:** lock `html` / `body` scrolling and overscroll, contain overscroll inside the dashboard scroll region, and reset outer / visual-viewport scroll on navigation and focus loss so the header cannot be dragged offscreen.
- **Provider detail:** add bulk **Disable** beside Enable, Clear and Remove; it sets only `isActive: false` and preserves router demotion/auto-disable/health flags.
- **Token Harbor limits:** treat free-route `max 5/min` throttles (`free_tier_limit_reached`) and temporary free-allowance unavailability as model-level cooldowns instead of demote/auto-disable; honour retry hints from the error body and parse `Retry-After` headers on allowance endpoint 429s.
- **Dependencies:** `node-forge` bumped to 1.5.0 in the root and CLI packages.

Verification before release: unit suite **498 files passed, 4 skipped; 4912 tests passed, 23 skipped, 1 todo**; `npm run build && npm run postbuild` passed. CI on PRs #72-#74 green.

## v0.6.5-py.3 (2026-12-28)

- **Quota tracker:** show `disabled`, `demoted`, and auto-disabled reason badges on connection cards. Add a per-card **Clear** action that resets router auto-disable/demotion/error flags without changing the owner's enabled/paused switch.
- **Quota tracker mobile:** keep action buttons compact in a single row down to 320px, use short account filter labels (`All` / `Active` / `Disabled`) below 640px, and stack card headers on mobile.
- **Zed:** set `gpt-5.6-luna` and `gpt-6-luna` to 272k input / 128k output in the registry seed, capability table (`zed`/`zd`), and live catalog mapper.
- **Provider detail:** add bulk Enable/Clear connection actions, make model disable/restore actions optimistic, include custom models in the active count, collapse the disabled-model list by default, and keep it on a full-width grid row so it cannot stretch adjacent cards.

Verification before release: unit suite **497 files passed, 4 skipped; 4905 tests passed, 23 skipped, 1 todo**; `npm run build && npm run postbuild` passed. Built preview verified at 320/360/390px (single-row 32px toolbar, zero overflow) and Zed live models returned 272000/128000 for both Luna IDs.

## v0.6.5-py.2 (2026-12-25)

- **Token Harbor quota:** prioritize active accounts and manual refreshes over disabled background checks in the refresh queue; cache disabled-account allowance results for one day while manual `force=1` refresh bypasses the cache. Quota page auto-refresh orders active connections first and Refresh all forwards the force flag.

Verification before release: unit suite **495 files passed, 4 skipped; 4891 tests passed, 23 skipped, 1 todo**; `npm run build && npm run postbuild` passed.

## v0.6.5-py.1 (2026-12-22)

Synced to upstream `e6214d74` (v0.6.5) with a merge commit, preserving fork ancestry for future syncs. The merge measured 14 conflicted files / 36 hunks across 30 overlapping files.

### Upstream v0.6.5 sync

- **Model catalog:** refresh provider catalogs every six hours using one available account per provider, with saved catalogs shared by `/v1/models` and the dashboard pickers.
- **Models and thinking:** Claude Opus/Sonnet 5.6, Gemini Helium/Carbon/Neon, GPT-6.3 Astra, Persistent effort for Codex, encrypted Claude/Codex replay data in SQLite, Gemini tool-signature recovery, and provider-specific replay policies.
- **Providers and search:** Jina Search, OpenRouter quotas, Antigravity PKCE/eligibility, Google AI Ultra manual callback, CodeBuddy live metadata, Muse Ember, DeepSeek V4.1, and NVIDIA catalog updates.
- **Usage and dashboard:** per-API-key usage attribution with `keyId` filters, connected providers sorted first, console log colors, and updated pricing/reasoning metadata.

### Fork behavior preserved

- Zed static starter models and explicit **Get Models** persistence; compatible-provider model discovery still honors configured `modelsPath`.
- Compact model cards, flexible tooltips, Codex context/output metadata, ChatGPT Responses thinking format, combo trace refresh, Token Harbor quota tracker, and dashboard scroll/control fixes.
- Provider page keeps fork UI features (pinned providers, hidden-provider handling, Ready/no-status semantics) while adopting upstream connected-first ordering and generic catalog refresh.
- Combo per-attempt deadlines and usage attribution remain wired alongside upstream nested-combo defer handling.
- **TTS ElevenLabs:** voice-list upstream 4xx errors now return JSON with the upstream permission message, and the dashboard guards against non-JSON responses.
- **Security:** documented CodeQL false-positive suppressions for non-secret cache/identity fingerprints derived from API keys.

Verification before release: unit suite **495 files passed, 4 skipped; 4885 tests passed, 23 skipped, 1 todo**; `npm run build && npm run postbuild` passed. Preview production build verified on `:20127`: health 200, build `0.6.5`, dashboard/providers/Codex/Zed/combos/usage/endpoint render, Codex caps and Zed static catalog intact, ElevenLabs voice list returned JSON 200.

## v0.6.3-py.3 (2026-12-19)

- **ChatGPT plan:** declare the Responses thinking format on the provider transport so reasoning effort is sent as nested `reasoning: { effort, summary }`. Requests to `cgt/gpt-*` no longer fail with `Unsupported parameter: reasoning_effort`; Codex keeps its top-level format.
- **Combos:** refresh combo traces after a per-combo test, so the `last` model label updates without reloading the page.

Verification before release: unit suite 477 files / 4725 tests passed; production build and postbuild passed. A live ChatGPT plan completion was not verified because the preview has no ChatGPT connection.

## v0.6.3-py.2 (2026-12-16)

- **Zed:** seed two Luna models locally, import models explicitly with Get Models, and use saved provider metadata for request routing. Account connectivity can be tested without model discovery.
- **Available Models:** compact model cards show context and output limits, with viewport-aware hover tooltips and capability icons.
- **Codex:** correct provider-scoped context metadata for Astra, Sol, Terra, Luna and extended-context variants, including the dashboard alias lookup.
- **Dashboard:** restore scroll position on navigation and remove a forced control height that clipped input and select text.
- Includes the upstream v0.6.3 sync and the fork changes through PR #58. Imported Zed models are shared across connections; availability remains account-dependent.

Verification before release: unit suite 476 files / 4722 tests passed; production build and postbuild passed. Zed live completion and imported-model persistence across restart were not verified.

## v0.6.2-py.2 (2026-12-14)

Fixes the `Model Status` panel on the providers page, which reported 67 accounts as broken where 43 of
them were serving traffic normally, and closes the write path that created those flags.

### Model Status panel

- **The panel lists what the router acts on.** `GET /api/models/availability` walks one priority ladder
  per connection — a live model lock (`cooldown`) → auto-disabled → demoted → the owner's own switch
  (`off`) — instead of republishing `testStatus: "unavailable"` raw. Nothing in the request path filters
  on `testStatus`, and the provider list on the same page already normalises it against cooldown expiry,
  so the panel contradicted the rows underneath it.
- **The account-level sentinel `__all` no longer reaches the UI.** Account rows carry `model: null` with
  `scope: "account"`; model rows carry the model id. Every row also carries the connection id and name,
  which is the React key — six Ollama accounts used to render six identical rows that shared one key.
- **The count and the label are honest:** `N accounts with issues`, counting rows that need attention and
  excluding the owner's own `off` switch, with `accounts` and `providers` returned alongside so the UI
  never derives a number it cannot know.
- **`Clear` works, and only where it can.** `POST /api/models/availability` clears by `connectionId`;
  `{ provider, model: "__all" }` now answers 400 instead of `{ok: true}` after matching the zero
  connections that carry a `modelLock___all` field. An auto-disabled row shows its reason and remaining
  time rather than a button that would always refuse.
- Provider headings use the registry display name; a compatible node keeps its own id verbatim.

### Account health (write path)

- **A model-scoped failure no longer repaints the whole account.** `markAccountUnavailable()` wrote
  `testStatus: "unavailable"` for every classified error, including a `404` for one model or a `403` tier
  for one model. The only ways back are a later success or a usage read that proves capacity — which an
  account whose model is gone never produces — so the flag stuck for weeks: 43 stale flags on the preview
  database, the oldest 38 days, 9 of them from a single missing embedding model.
- The flag now follows the scope of the failure: an explicit account-wide lock, a demotion/auto-disable,
  or a backoff rule (rate-limit / quota / capacity wording, including an exact reset window). A plain
  per-model cooldown and the transient 5xx default no longer repaint the account; the model lock and
  `lastError` still record what happened. The boundary comes from the existing error classification, so
  `codebuddy-intl`'s `request illegal` backoff rule keeps its account-level behaviour.

Tests: `tests/unit/model-availability-route.test.js` (new, 11 cases) and two cases in
`tests/unit/account-health.test.js`. Full suite 471 files / 4676 tests passing, `npm run build` clean.

## v0.6.2-py.1 (2026-12-14)

Synced to upstream `467e8ed7` (v0.6.2) — 18 upstream commits, 84 files, 16 new files, no deletions.
The merge itself is now cheap: every earlier sync landed as a squash merge, so `master` shared no
ancestry with upstream's tags past `v0.5.123` and a plain `git merge v0.6.2` replayed 109 commits and
produced **112 conflicted files / 377 hunks**. This sync starts with an empty `git merge -s ours v0.6.1`
commit that records v0.6.1 as merged — the tree already carried its content, which is what PR #48
synced — and the same merge then measured **22 files / 37 hunks**. Sync PRs are merged with a merge
commit from now on so the connection stays intact.

### What the sync brings

- **Cursor** — AgentService streams through the configured HTTP proxy, IDE session import on macOS,
  eligible sessions refreshed automatically, and the Grok 4.7/4.6/4.5/4/3 plus Composer 2.5/2 models.
- **Codex** — GPT 6.3 Astra (`gpt-6.3-astra`, `[1m]` extended context) with the client identity at
  `0.177.1`; queued requests stay failover-eligible for four minutes and queue heartbeats no longer
  count against the bootstrap frame limit, which is what used to surface a late overload as an empty
  HTTP 200.
- **ChatGPT plan** (`chatgpt`) as its own provider with browser sign-in, next to Codex and ChatGPT Web.
- **OpenDesign Go** — device-code sign-in alongside API keys, with the Control Key and Workspace ID
  editable on the quota card.
- **Google AI Plan** — the shared monthly allowance (remaining quota, reset times) in Usage; sign-in
  callbacks handled server-side, repeated consent prompts gone, and an unsupported per-user quota check
  no longer marks a valid connection as failed.
- **MiniMax (China)** — `MiniMax-M3.1-Flash`; **Kimi** routes Moonshot platform keys through
  `api.moonshot.ai`; **Kiro** translates OpenAI reasoning effort into a thinking budget; **Ollama**
  keeps accented text, CJK and emoji when a UTF-8 character spans two stream chunks; **Antigravity**
  requests a Cloud Code project when an account has none, so first-use 403s stop.
- **Pricing** — rates for GPT 6.3 Astra and the >272K input tier, with zero-cost corrections for
  GPT 6.2 Astra and Sol.
- WorkBuddy is added and dropped inside this range, so no WorkBuddy provider reaches the fork.

### Dashboard — glass restyle (fork side)

The fork's own UI pass that landed as PR #49 rides along in this release:

- The dashboard sits on upstream's wallpaper stage (`lg-stage lg-app-shell` plus the `lg-ambient`
  blob layer) instead of a flat `bg-bg`, and the sidebar is the floating `lg-glass-strong lg-pane
  rounded-[28px]` pane with `lg-nav-item` / `lg-nav-active` rows; the header drops its border and
  background and its controls use `lg-inset`.
- **Two faults the v0.6.1 sync left behind are fixed.** The `--lg-*` custom properties and six
  `@theme` colour aliases the merged components read were never merged, so `border: 1px solid
  var(--lg-border)` resolved to `currentColor` (a hard line on every pane and card) and
  `background-color: var(--lg-tint)` to unset. And 22 of upstream's guarded glass fallbacks had a
  second copy with its `@media` wrapper lost at top level, so `.lg-glass/.lg-surface/.lg-menu
  { background-color: Canvas; border: 1px solid CanvasText }` painted every pane opaque with a white
  outline in dark mode. Both are gone; `Canvas`/`CanvasText` now appear only inside
  `@media (forced-colors: active)`.

### Resolution notes

- 13 cli-tools cards (27 hunks) take upstream's tidy — the empty fourth grid column is gone — while
  the fork's label emphasis, `MaterialIcon` arrows and the glass value pill stay.
- `Sidebar.js` keeps the fork's structure; upstream's 9Remote/9English promo links stay out, as they
  have since the v0.6.1 absorption.
- `providers/[id]/page.js` takes only the new `opendesign-go` OAuth label; the fork's removal of the
  opencode-go/zen label stands. `UsageTable.js` keeps the fork's cost cell; `ProviderLimits/index.js`
  takes upstream's "hide pagination on a single page" condition with the fork's control classes.
- `package.json` / `cli/package.json` / `CHANGELOG.md` carry upstream's 0.6.2 version; fork identity,
  names, descriptions and README stay. The golden URL/header snapshot takes upstream's chatgpt
  entries and the spec passes unchanged.

`npx vitest run --config vitest.ci.config.js unit`: 470 files, 4,663 tests. Build and postbuild clean;
preview on the merged tree reports `0.6.2`, every dashboard route answers 200 with a session, the model
catalog rebuilds at 6,827 models / 328 providers, and the glass tokens resolve to
`rgba(255,255,255,0.086)` + `blur(24px)` in dark and `rgba(15,23,42,0.08)` + `blur(22px)` in light.

## v0.5.131-py.1 (2026-12-10)

Synced to upstream `4dc4d3d2` (v0.5.131) — 21 upstream commits, 21 conflicted files resolved by hand.
The fork keeps its own release notes here; upstream's `CHANGELOG.md` is now taken verbatim on every
sync, so a release no longer conflicts on that file.

### What the sync brings

- Claude Code TLS wire and xAI Grok speech + file transcription (upstream registers its own TTS
  adapter, which the fork's config-driven dispatcher now runs alongside Cartesia).
- Desearch web search, HuggingFace fal JSON fixes, Kiro `TokenType` handling, mistral/muse/codex
  fixes, proxy keep-alive.
- GLM-5.4 capabilities now declare vision, video and PDF input — without them
  `stripUnsupportedModalities` silently dropped images.
- Typed pickers show user-declared custom models, and fallback quota wording is clearer.

### Fork behaviour preserved through the merge

- **Lane filters survive.** `kind: "tts"` / `kind: "stt"` credential selection stays; xAI additionally
  requires `authType: "apikey"`, since its speech endpoint rejects OAuth connections.
- **Cartesia keeps working.** `synthesizeViaConfig()` still falls back to `ttsConfig.models` when the
  shared model table has no TTS rows (that empty table was what turned a model id into a voice id),
  still applies `cfg.defaultVoice`, and now also forwards `body.voice` like every other provider.
- **Custom caps consolidated.** Upstream's `customCapsOverride.js` (`setCustomCapsSource` /
  `getDeclaredCaps`, 5 s TTL) replaces the fork's `src/lib/customCaps*.js` modules; the custom-model
  write path calls `reloadCustomCaps()` so an edit is still visible immediately instead of after the TTL.
- **Error severity model intact.** Upstream's four new quota wordings (`rate_limit_exceeded`, tokens per
  minute, requests per minute, "exceeded your current quota") were added as `severity: "demote"` rules
  on top of the fork's demote/disable table.
- **Media provider UI** (header carries the config, connection states split from available models) is
  unchanged by the sync.

### Fix on the way through

- **`api_key` Kiro connections no longer resolve a `profileArn`.** The lookup cost an extra
  `ListAvailableProfiles` call and upstream rejects a foreign ARN on the catalog request (#6000);
  the resolution stays for the builder-id and social logins that actually need it.

`npm test`: 482 files, 5,064 tests. Build and postbuild clean; preview sweep over nine dashboard
routes reports no uncaught error; Cartesia `/v1/audio/speech` returns 43 KB of audio in 0.9 s.

## v0.5.128-py.3 (2026-12-10)

Cartesia TTS is usable end to end, and the media provider pages lost their read-only config card in
favour of a header that carries the same information.

### TTS — Cartesia

- **The provider works again.** It shipped hidden and pointed at `sonic-2`, which Cartesia has
  sunsetted (`400 Model sunsetted`), so every request failed. Models are now `sonic-3.6`, `sonic-3.5`,
  `sonic-3` and `sonic-latest`, with `sonic-3.6` as the default, and the request uses Bearer auth with
  `Cartesia-Version: 2026-08-14`.
- **Voices are browsable.** New `GET /api/media-providers/tts/cartesia/voices` lists the live library
  (~980 voices, 49 languages, 10-minute cache) grouped by language; the picker shows ten at a time with
  *Load 10 more* / *Load all*, pins the selected voice first, searches both languages and voices, and
  explains the `F`/`M`/`N` gender letters.
- **Test connection works.** The provider switch in `testUtils.js` had no media branch, so every Test
  answered "Provider test not supported" and marked a healthy key as failed; it now probes
  `GET /voices` (no TTS credits spent).
- **Voice resolution fixed.** Media providers declare models on the provider entry, not in
  `PROVIDER_MODELS`, so the resolver's model table was empty and a bare model id leaked into `voice`.
  The resolver now falls back to the entry's own models and to a default voice.
- Indonesian voices (Galang, Intan, Anisa, Safira, Ratna, Risa, Citra, Siti) verified against the
  free tier: 20K credits/month, 1 credit per character, commercial use needs a paid plan.

### Dashboard — media providers

- The read-only `<Kind> Config` card (`ProviderInfoCard`) is gone for every media kind. Its fields now
  live in a header card that matches the LLM provider page: identity, divider, then a footer row with
  the config chips (`Mode`, `Model`, `Free tier`, `Cost/call`, `Free quota`, `Types`, `Formats`,
  `Max results`, `Max chars`), a `Pricing View pricing ↗` link, the endpoint in mono and **Copy URL**.
- The notice banner stays (it already carried *Get API Key*); the duplicated `Notice` row disappeared
  with the card.

## v0.5.128-py.2 (2026-12-07)

Patch release: four crashes that only fired inside conditional branches, a wrong status label on
free lanes, and the Kiro live model catalog coming back empty.

### Dashboard

- **Four undefined identifiers** crashed pages that the build could not catch, because each lived
  behind a condition: `onEnable` missing from a destructure (any provider page with an
  auto-disabled connection — `media-providers/tts/gemini` showed *This page couldn't load*),
  `useBrandStore` never imported (`/dashboard/profile` returned 500), `setVisibleKeys` called on
  state that never existed (deleting an API key), and `provider` read out of scope in the Qoder
  validation switch. A `no-undef` sweep of `src` now returns zero findings.

### Providers

- **OpenCode Free reads Ready instead of Not connected.** `noAuth` lanes never store a connection
  record, so the card footer called them disconnected while the status filter already treated them
  as active. The label logic moved next to the filter (`providers/utils.js`) so the two cannot drift.

### Kiro

- **The live model catalog loads again.** `ListAvailableModels` answers `400 Invalid profileArn`
  when the parameter is missing, and builder-id logins never store one, so every Kiro connection
  fell back to the static list. The ARN is now resolved stored → account-owned
  (`ListAvailableProfiles`) → the shared public profile for builder-id/social sign-ins only.
- **Expired tokens refresh.** Kiro answers `403 Invalid token` on the catalog route (not 401), which
  the refresh path ignored; it now triggers on both. On the preview data all 11 connections return
  30 models (8 upstream × thinking/agentic variants).

## v0.5.128-py.1 (2026-12-05)

First fork build on upstream **v0.5.128** (base moved from v0.5.123). Everything below ships with it,
including the py.9/py.10 fixes that were still under *Unreleased*.

### Upstream base

- **Reconnect** on an OAuth connection: reruns the login and writes the new tokens onto the same row.
- RTK: `pytest` and `go test -json` filters keep failures verbatim, ANSI/OSC and CR normalisation, and
  Read/read_file results are exempt.
- Claude: one device/account uuid per connection, native tool names, published-rate billing.
- Command Code: `zai-org/GLM-5.4` seeded with its real 200K output cap.
- Kiro: `auto` counts as vision-capable; provider aliases resolve in the capacity adapter.
- Model catalog schema **v3**, rebuilt on first boot — 325 providers, limits for custom catalog gateways.
- TLS default curve list widened to `X25519:P-256:P-384`; Azure deployment pools; Ollama NDJSON streaming.

### Providers

- Providers can be **pinned**: a pinned card moves into the **Pinned Providers** block (in pin
  order) and leaves its original section, so it never appears twice.
- Providers can be **hidden**: the card disappears from the list and can be brought back with the
  *Show hidden* button in the top right.
- Pin/hide state is stored server-side (`GET/PUT /api/providers/prefs`), so it survives a refresh and
  belongs to the installation rather than to one browser.
- The provider grid is three columns wide on large screens so names are not truncated, and the status
  row and control column now line up across cards.
- A custom provider stores the **model id** entered when it was created and prefills it as the
  *default model* when a further account/API key is added.
- *Add OpenAI Compatible* and *Add Anthropic Compatible* share one dialog, one field list and their
  own brand icons — including the test settings (test mode, models path, test model), the model id,
  and a key check that reuses a stored key on edit.
- Compatible accounts are tested on the URL their provider declares: the model list may live under a
  different path than chat (CantrustAI: `/v1/chat/completions` but `/api/v1/models`), and when a
  provider publishes no list at all the test can use a one-token chat request instead.
- A key typed while creating a compatible provider becomes its first account, named `default`, so
  the same key is never entered twice.
- *Import* on a compatible provider is **stoppable** and runs in batches (33 models in ~2.6s instead
  of one round trip per model). A model already stored under any of the provider's aliases is skipped,
  so `openai/gpt-6-luna` cannot be added twice while `codex/gpt-6-luna` stays a separate model.
- Suggested models load again for the providers that publish a plain OpenAI-shaped `/v1/models`
  (`perplexity-agent`, `venice`, `vercel-ai-gateway`, `tokenrouter`, `tokenharbor`, `dahl`, `bai`).
  The route answered `400 Unknown filter type` for them and the UI silently read that as "no
  suggestions", so those providers offered no catalogue at all.
- A custom provider shows its generic brand icon (`oai-cc`, `oai-r`, `anthropic-m`) in the model
  pickers. Its node id has no PNG of its own, so the picker used to request a file that does not
  exist and fall back to initials.
- The **Vision**/**Reasoning** ticks saved with a custom model now show on its tile. They were
  stored all along but dropped on the way to the tile, so a ticked model looked unsaved; the
  catalog remains the fallback for models that were never ticked.
- *Add Model* on a provider is one fixed **Chat / LLM** form: the model-type select and its
  *Speech to text (STT)* branch are gone, because a compatible node has no STT endpoint and the row
  it produced could never be called. STT models are added from **Media Providers → STT**, which
  writes the same record.
- The dialog follows the reference: the test result is a contained banner with a *Details* toggle
  for the raw provider error, and the capabilities are three cards (Vision, Reasoning, **Audio**)
  with an enabled count.
- **Audio** is a real capability now: a ticked model advertises `audioInput` in `/api/models` and
  the models that declare audio in models.dev show the badge too (826 entries), and the tick reaches
  the request path — the combo **Vision & Audio Adapter** can select a custom model for audio input
  instead of only drawing its badge. Ticks are additive: a saved `false` never strips a capability
  the catalog declares.

### Endpoint & Keys

- The page follows the endpoint reference: an API Endpoint card with a `Local Ready` pill, Cloudflare
  Tunnel and Tailscale as two balanced cards (icon, status pill, live URL, one action), and an API
  Keys card with an `active / total` count, a name filter, and rows carrying a key icon, the
  `Restricted`/`Paused` chips, the masked token with copy, `Created dd/mm/yyyy`, and two switches —
  restrict access and enable/pause — beside a quiet delete.
- **A key is shown once.** The reveal toggle is gone: the key appears in the *API Key Created* dialog
  and afterwards only the copy action is offered.
- A passing account test clears the error banner immediately; it used to stay until the provider was
  saved again.
- The page renders again. Its tooltip and security banner used the icon component without importing
  it, which threw while rendering and replaced the whole route with *This page couldn't load*.
- The Check button in the create/edit provider dialog sits on the field's centre line.

### Provider accounts & rotation

- A combo attempt that runs out of its deadline is no longer recorded as a provider error: it used to
  be written onto the account as `[502]: combo attempt deadline 30000ms`, so a single slow provider
  left every account in the list looking broken. The attempt now gets a 5 s cooldown and the account
  keeps its real health, and the client sees a `504` with the deadline message.
- The combo per-attempt first-byte deadline defaults to **90s** (was 30s) and a provider can declare
  its own via `transport.firstByteMs`, because the time to a first token depends on the request and on
  how long the model buffers before answering — not something one flat number can cover.
- The connections list is ordered the way the router orders accounts (demoted last), so the `demoted`
  badge and the row position finally agree; the reorder arrows are disabled where priority cannot change
  the position.
- Each row shows **`Last used · 2m ago`** for the account the router picked most recently. `lastUsedAt`
  is now written for every strategy (it was written only for round-robin), at most once per 30 s per
  account — so switching accounts always updates it, while a steady account costs one write per 30 s.
- A row's error text no longer prints its status code twice (`[502]: [502]: …`).
- The sidebar logo is rendered by the server with the rest of the page: a hard refresh used to paint the
  default logo first and swap it in after ~460 ms.

### Dashboard

- Home (`/dashboard`) shows host telemetry (CPU, RAM, disk) refreshed every three seconds, a KPI
  row, 24h/7d/all-time token usage, and a daily snapshot of the most used models and combo hits.
- The whole dashboard uses both design references' icon set drawn as inline SVG instead of a
  Material Symbols font, and the reference's Plus Jakarta Sans / JetBrains Mono pairing.
- Capability marks on a model row now come from the values saved with the model, and keep the
  vision (blue) and reasoning (amber) colours.

### Shell

- Display name is **9Router.py** (the id, cookie, env prefix and the User-Agent providers see are
  unchanged).
- The *Donate* button in the header is gone.
- The *Theme* entry in the menu is gone — the light/dark toggle in the header stays.
- The *Change Log* dialog reads this fork changelog first, then the upstream notes.
- The update banner names the command for **your** install: `docker compose pull && docker compose
  up -d` for the image, `npm i -g 9router-py@latest` for the npm CLI, `git pull && npm ci && npm run
  build` for a source checkout. Before this it told every install to pull the docker image.

### API keys

- A key is shown once, when it is created; afterwards the Endpoint & Key page only offers copy.

### Development tooling

- `scripts/dev-preview.sh` — runs a production build on a separate port with its own `DATA_DIR` and
  a cloudflared quick tunnel so the UI can be reviewed before tagging. Token refresh is disabled so a
  copy of production data cannot rotate the real tokens.

## v0.5.123-py.3 (2026-11-30)

- Embeddings: resend the vendor `NVIDIA` on the model id before the request, matching the previous
  production behaviour.
- OpenRouter TTS: register the free models (`fish-audio/s2.1-pro-free:free`,
  `heygen/heygen-voice-1-turbo:free`) and route them to `/v1/audio/speech`.

## v0.5.123-py.2 (2026-11-30)

- OpenRouter TTS: the registry carries the free models, not only the paid ones.

## v0.5.123-py.1 (2026-11-30)

First fork release:

- Local patches moved out of the minified bind-mount chunk into source, locked by unit tests: caps
  `hy4-flash*`, embeddings (`truncate`, `modality`), OpenRouter TTS.
- `package-lock.json` is tracked and the build uses `npm ci` (reproducible).
- CI: tests on `master`, images built on a `v*-py.*` tag; the 21 upstream tests that fail on a clean
  runner are quarantined in `tests/vitest.ci.config.js`.
- The update checker separates the fork channel from upstream.