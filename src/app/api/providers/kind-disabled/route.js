import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/localDb";

export const dynamic = "force-dynamic";

// Provider yang dimatikan untuk satu lane media saja (mis. openrouter untuk tts),
// tanpa mematikan akunnya untuk lane lain. Disimpan di settings blob.
const SETTING_KEY = "kindDisabledProviders";
const KINDS = new Set([
  "embedding",
  "image",
  "imageToText",
  "tts",
  "stt",
  "webSearch",
  "webFetch",
  "video",
  "music",
  "systemone",
]);

async function readMap() {
  const settings = await getSettings();
  const raw = settings?.[SETTING_KEY];
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

export async function GET(request) {
  try {
    const map = await readMap();
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind) return NextResponse.json({ kind, ids: map[kind] || [] });
    return NextResponse.json({ disabled: map });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Failed to read" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const kind = String(body.kind || "");
    const providerId = String(body.providerId || "");
    if (!KINDS.has(kind)) {
      return NextResponse.json({ error: "unknown kind" }, { status: 400 });
    }
    if (!providerId) {
      return NextResponse.json({ error: "providerId required" }, { status: 400 });
    }

    const map = await readMap();
    const current = new Set(map[kind] || []);
    if (body.disabled === false) current.delete(providerId);
    else current.add(providerId);

    const next = { ...map, [kind]: [...current] };
    if (next[kind].length === 0) delete next[kind];
    await updateSettings({ [SETTING_KEY]: next });

    return NextResponse.json({ kind, ids: next[kind] || [] });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Failed to save" }, { status: 500 });
  }
}