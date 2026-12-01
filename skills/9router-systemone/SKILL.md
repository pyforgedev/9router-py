---
name: 9router-systemone
description: Typed yes/no, choice and score decisions in one call via 9Router /v1/systemone (TypeSafe / OpenCode-free / Cloudflare clef lanes), including image input. Use when the user wants a cheap classifier, an arbiter between options, a gate that answers with a number, or wants to ask several questions about one situation at once.
---

# 9Router — System One (decisions)

Requires `NINEROUTER_URL` (and `NINEROUTER_KEY` if auth enabled). See https://raw.githubusercontent.com/pyforgedev/9router-py/refs/heads/master/skills/9router/SKILL.md for setup.

Ask typed questions about a situation instead of spending another agent turn on it. Measured ~0.7 s and about $0.000014 per call, so consulting it on a failure path is cheap.

## Call

```bash
curl -s -X POST "$NINEROUTER_URL/v1/systemone" \
  -H "Authorization: Bearer $NINEROUTER_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "openrouter/typesafe/jev-1.13",
    "state": "Build failed: npm ci reported a missing package-lock.json.",
    "questions": {
      "needs_owner": { "type": "noul", "instructions": "Does a human need to decide this?" }
    }
  }'
```

```json
{
  "model": "typesafe/jev-1.13-20260917",
  "answers": { "needs_owner": { "type": "noul", "noul": 0.75 } },
  "usage": { "input_tokens": 321, "output_tokens": 38, "cost": 0.0000135 }
}
```

## Rules

- **`noul` is a 0–1 probability** (0.75 ≈ yes). Read `answers.<id>.noul` and compare against a threshold; ask for numbers, never for a sentence you then have to parse.
- **Ask every question in one call.** `questions` is an object, so five decisions cost the same round trip as one. Each extra call re-sends the same `state` for nothing.
- `type: "choice"` answers as `{type, choice, confidence, probabilities}` — read `choice` for the verdict and `probabilities` for the margin. `type: "score"` takes a `criteria` array.
- `model` accepts a normal alias. The answered `model` echoes the resolved build, so log it with the decision — a wrong call should be auditable, not invisible.
- The router is a passthrough: it checks that `state` exists and `questions` is a non-array object, rewrites `model`, then forwards the body verbatim. Unknown fields reach the upstream lane unchanged.

## Lanes and image input

`capabilities.vision` in `/v1/models` reads `false` even for lanes that read images fine — test with a real image, never with that flag.

| Lane | Image shape | Notes |
|---|---|---|
| TypeSafe | inside `state` as content blocks: `[{"type":"text","text":"..."},{"type":"image_url","image_url":{"url":"data:image/png;base64,..."}}]` | top-level `images` is refused by name |
| OpenCode free | same as TypeSafe | $0 — prefer it for decision calls |
| Cloudflare clef | top-level `images: ["data:image/png;base64,..."]` | max 4 images, 4 MiB each, body ≤ 13 MiB, remote URLs rejected; object forms return 422 |

**Image size window (measured, identical on TypeSafe and the OpenCode free lane): every side must be 280–1568 px.** 279×1024 fails, 280×1024 passes, 1568×1568 passes, 1569×1569 and 2048×2048 fail. Both limits are per side, not area (1536×1536 passes while 1600×900 fails). Input tokens scale with area: ~505 at 280², ~1031 at 512², ~3043 at 1024², ~6573 at 1568². Downscale an upscaled artifact before asking a decision model to judge it.

Discrimination is real, not cosmetic: red image → `noul 1.00`, blue → `0.01` on the same question.

## Benchmarking a gate

Do not build ground truth with keyword rules over the source text — `flat` also matches `flatlay` and `photoreal`. Adjudicate disagreements by looking at the images; a contact sheet of disputed cases in one vision call beats one call per image.

## Errors

| Symptom | Cause |
|---|---|
| `state is required` | `state` missing or not a string |
| `questions must be an object` | `questions` sent as an array |
| `422` on a clef lane | image sent as an object instead of a data-URL string, or over 4 images |
| `404 page not found` | model alias does not resolve — check `/v1/models` |
