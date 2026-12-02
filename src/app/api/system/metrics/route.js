import { NextResponse } from "next/server";
import { collectSystemMetrics } from "@/shared/services/systemMetrics";

export const dynamic = "force-dynamic";

// GET /api/system/metrics
//
// Host CPU / memory / disk for the home dashboard. Protected by the dashboard guard like every
// other /api route (this path is not in PUBLIC_API_PATHS).
export async function GET() {
  try {
    const dataDir = process.env.DATA_DIR;
    const diskPaths = dataDir && dataDir !== "/" ? ["/", dataDir] : ["/"];
    const metrics = await collectSystemMetrics({ diskPaths });
    return NextResponse.json(metrics, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to read system metrics" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}