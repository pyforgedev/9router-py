import { NextResponse } from "next/server";
import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "@/lib/dataDir";

export const dynamic = "force-dynamic";

const TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
};

export async function GET(_request, { params }) {
  const { name } = await params;
  // Nama file berasal dari URL: tolak apa pun yang mencoba keluar dari folder.
  if (!/^(logo|favicon)-[0-9]+\.(png|jpg|webp|svg|ico)$/.test(name)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const ext = name.split(".").pop();
  try {
    const bytes = await readFile(path.join(DATA_DIR, "brand", name));
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": TYPES[ext] || "application/octet-stream",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}

// Dipakai tombol Hapus: buang file dari disk supaya folder brand tidak menumpuk.
export async function DELETE(_request, { params }) {
  const { name } = await params;
  if (!/^(logo|favicon)-[0-9]+\.(png|jpg|webp|svg|ico)$/.test(name)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await unlink(path.join(DATA_DIR, "brand", name));
    return NextResponse.json({ ok: true, deleted: name });
  } catch {
    // Sudah hilang dianggap sukses: tujuannya memang tidak ada file lagi.
    return NextResponse.json({ ok: true, deleted: null });
  }
}
