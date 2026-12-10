import { NextResponse } from "next/server";
import { getProviderConnections } from "@/lib/localDb";

// Keep in sync with the adapter in open-sse/handlers/ttsProviders/genericFormats.js.
const CARTESIA_VERSION = "2026-08-14";
const PAGE_SIZE = 100;
// The public library is ~1000 voices over ~10 pages; the cap only guards a runaway loop.
const MAX_PAGES = 15;
const CACHE_TTL_MS = 10 * 60 * 1000;

const langNames = new Intl.DisplayNames(["en"], { type: "language" });

// The modal re-opens often and a full listing costs ~4 s of upstream calls.
const cache = new Map(); // apiKey -> { at, payload }

function langLabel(code) {
  try {
    return langNames.of(code) || code;
  } catch {
    return code;
  }
}

async function listVoices(apiKey) {
  const voices = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("https://api.cartesia.ai/voices");
    url.searchParams.set("limit", String(PAGE_SIZE));
    if (cursor) url.searchParams.set("starting_after", cursor);

    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        "Cartesia-Version": CARTESIA_VERSION,
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Cartesia ${res.status}${body ? `: ${body.slice(0, 120)}` : ""}`);
    }
    const data = await res.json();
    const pageVoices = data.data || [];
    voices.push(...pageVoices);
    if (!data.has_more || pageVoices.length === 0) break;
    cursor = pageVoices[pageVoices.length - 1]?.id || "";
    if (!cursor) break;
  }
  return voices;
}

function groupByLanguage(voices) {
  const byLang = {};
  for (const v of voices) {
    const code = String(v.language || "unknown").toLowerCase();
    if (!byLang[code]) byLang[code] = { code, name: langLabel(code), voices: [] };
    byLang[code].voices.push({
      id: v.id,
      name: v.name || v.id,
      gender: v.gender || "",
      lang: code,
    });
  }
  const languages = Object.values(byLang).sort((a, b) => a.name.localeCompare(b.name));
  return { languages, byLang };
}

/**
 * GET /api/media-providers/tts/cartesia/voices
 * Returns { languages, byLang } grouped by language — the shape the TTS example
 * card's browse modal expects (same as edge-tts / elevenlabs).
 */
export async function GET() {
  try {
    const connections = await getProviderConnections({ provider: "cartesia", isActive: true });
    const apiKey = connections[0]?.apiKey;
    if (!apiKey) {
      return NextResponse.json({ error: "No Cartesia connection found" }, { status: 400 });
    }

    const cached = cache.get(apiKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return NextResponse.json(cached.payload);
    }

    const payload = groupByLanguage(await listVoices(apiKey));
    cache.set(apiKey, { at: Date.now(), payload });
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json({ error: error.message || "Failed to load Cartesia voices" }, { status: 502 });
  }
}