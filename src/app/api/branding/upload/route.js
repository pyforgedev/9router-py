import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "@/lib/dataDir";

export const dynamic = "force-dynamic";

// 512 KB cukup untuk logo/favicon; gambar 1-2 MB hanya memperlambat setiap
// pemuatan dashboard karena file ini disajikan pada tiap boot halaman.
const MAX_BYTES = 512 * 1024;

const ALLOWED = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/svg+xml", "svg"],
  ["image/x-icon", "ico"],
  ["image/vnd.microsoft.icon", "ico"],
]);

const BRAND_DIR = path.join(DATA_DIR, "brand");

export async function POST(request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    const target = String(form.get("target") || "").toLowerCase();
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "file is required" }, { status: 400 });
    }
    if (target !== "logo" && target !== "favicon") {
      return NextResponse.json({ error: "target must be logo or favicon" }, { status: 400 });
    }
    const ext = ALLOWED.get(file.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Unsupported type. Use PNG, JPEG, WebP, SVG or ICO." },
        { status: 415 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `File too large (${Math.round(file.size / 1024)} KB). Max 512 KB.` },
        { status: 413 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    await mkdir(BRAND_DIR, { recursive: true });
    const name = `${target}-${Date.now()}.${ext}`;
    await writeFile(path.join(BRAND_DIR, name), bytes);

    return NextResponse.json({ url: `/api/branding/file/${name}`, size: bytes.length });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Upload failed" }, { status: 500 });
  }
}