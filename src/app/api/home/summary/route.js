import { NextResponse } from "next/server";
import { getHomeSnapshot } from "@/lib/db/repos/homeSnapshotRepo";

export const dynamic = "force-dynamic";

// GET /api/home/summary?force=1
//
// Daily snapshot behind Most Used Models, combo hits and per-model latency. Recomputes at most
// once every 24 h unless `force` is set (the card's Refresh button).
export async function GET(request) {
  try {
    const force = new URL(request.url).searchParams.get("force") === "1";
    const snapshot = await getHomeSnapshot({ force });
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to build the home snapshot" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}