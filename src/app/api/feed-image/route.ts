import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { feedFilePath } from "@/lib/paths";

export async function GET(req: NextRequest) {
  const draft = req.nextUrl.searchParams.get("draft") || "default";
  const name = req.nextUrl.searchParams.get("name");
  const w = req.nextUrl.searchParams.get("w");
  if (!name) return new NextResponse("Missing name", { status: 400 });

  try {
    const abs = feedFilePath(draft, name);
    const stat = await fs.stat(abs);
    if (!stat.isFile()) return new NextResponse("Not a file", { status: 400 });

    if (!w) {
      const buf = await fs.readFile(abs);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const width = Math.min(2400, Math.max(64, parseInt(w, 10)));
    const out = await sharp(abs)
      .resize({ width, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return new NextResponse(new Uint8Array(out), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new NextResponse(message, { status: 400 });
  }
}
