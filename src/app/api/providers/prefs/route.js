import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/localDb";

// Per-provider UI preferences (pinned / hidden cards on the providers page).
// Stored in the settings blob so no schema migration is needed and the values
// survive refreshes, restarts and the data-dir backup.
export const dynamic = "force-dynamic";
export const revalidate = 0;

const SETTINGS_KEY = "providerUi";
const MAX_ENTRIES = 500;
const HEADERS = { "Cache-Control": "no-store" };

function normalize(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || id.length > 120) continue;
    seen.add(id);
    if (seen.size >= MAX_ENTRIES) break;
  }
  return [...seen];
}

function readPrefs(settings) {
  const raw = settings?.[SETTINGS_KEY];
  return {
    pinned: normalize(raw?.pinned),
    hidden: normalize(raw?.hidden),
  };
}

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json(readPrefs(settings), { headers: HEADERS });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500, headers: HEADERS });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const next = {
      pinned: normalize(body.pinned),
      hidden: normalize(body.hidden),
    };
    // A provider cannot be both pinned and hidden; hidden wins.
    next.pinned = next.pinned.filter((id) => !next.hidden.includes(id));
    await updateSettings({ [SETTINGS_KEY]: next });
    return NextResponse.json(next, { headers: HEADERS });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500, headers: HEADERS });
  }
}
