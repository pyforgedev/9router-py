import { NextResponse } from "next/server";
import { getApiKeys, getComboByName } from "@/lib/localDb";
import { UPDATER_CONFIG } from "@/shared/constants/config";
import { getConsistentMachineId } from "@/shared/utils/machineId";

export const dynamic = "force-dynamic";

const CLI_TOKEN_SALT = "9r-cli-auth";
const TEST_TIMEOUT_MS = 30000;

// Same loopback auth the dashboard's model ping uses: a real API key plus the
// CLI machine token, so the request takes the public /v1 path instead of
// reaching into provider internals.
async function internalHeaders() {
  let apiKey = null;
  try {
    const keys = await getApiKeys();
    const activeKeys = keys.filter((k) => k.isActive !== false);
    apiKey = (activeKeys.find((k) => !k.access?.restricted) || activeKeys[0])?.key || null;
  } catch {}

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  headers["x-9r-cli-token"] = await getConsistentMachineId(CLI_TOKEN_SALT);
  return headers;
}

// POST /api/combos/test  { name }
//
// Times one real completion addressed to the combo alias, so what gets measured
// is the combo's own routing (fallback, round robin, judge) rather than a single
// provider model behind it. A combo whose first model is down reports the
// failure the way a real request would, after paying the fallback cost.
export async function POST(request) {
  try {
    const { name } = await request.json();
    if (!name) {
      return NextResponse.json({ error: "Combo name required" }, { status: 400 });
    }

    const combo = await getComboByName(name);
    if (!combo) {
      return NextResponse.json({ error: "Combo not found" }, { status: 404 });
    }
    if (!Array.isArray(combo.models) || combo.models.length === 0) {
      return NextResponse.json({ ok: false, error: "Combo has no models" }, { status: 400 });
    }

    const baseUrl = `http://127.0.0.1:${process.env.PORT || UPDATER_CONFIG.appPort}`;
    const headers = await internalHeaders();
    const startedAt = Date.now();

    const res = await fetch(`${baseUrl}/api/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: name,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        stream: false,
      }),
      signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
    });

    const latencyMs = Date.now() - startedAt;
    const raw = await res.text().catch(() => "");

    if (!res.ok) {
      let detail = raw;
      try {
        const parsed = raw ? JSON.parse(raw) : null;
        detail = parsed?.error?.message || parsed?.error || parsed?.message || raw;
      } catch {}
      return NextResponse.json({
        ok: false,
        latencyMs,
        status: res.status,
        error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`,
      });
    }

    return NextResponse.json({ ok: true, latencyMs, status: res.status, error: null });
  } catch (err) {
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        error: timedOut ? `No answer within ${TEST_TIMEOUT_MS / 1000}s` : err?.message || "Test failed",
      },
      { status: timedOut ? 504 : 500 },
    );
  }
}