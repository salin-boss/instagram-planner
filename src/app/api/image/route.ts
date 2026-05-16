import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { draftFilePath } from "@/lib/paths";

export async function GET(req: NextRequest) {
  const draft = req.nextUrl.searchParams.get("draft") ?? "default";
  const name = req.nextUrl.searchParams.get("name");
  const w = req.nextUrl.searchParams.get("w");
  const cropParam = req.nextUrl.searchParams.get("crop");
  if (!name) return new NextResponse("Missing name", { status: 400 });

  let crop: { x: number; y: number; w: number; h: number } | null = null;
  if (cropParam) {
    const parts = cropParam.split(",").map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      const [x, y, cw, ch] = parts;
      if (x >= 0 && y >= 0 && cw > 0 && ch > 0 && x + cw <= 1 && y + ch <= 1) {
        crop = { x, y, w: cw, h: ch };
      }
    }
  }

  try {
    const abs = draftFilePath(draft, name);
    const stat = await fs.stat(abs);
    if (!stat.isFile()) return new NextResponse("Not a file", { status: 400 });

    const ext = path.extname(abs).toLowerCase();
    const needsConvert =
      ext === ".heic" || ext === ".heif" || w !== null || crop !== null;

    if (!needsConvert) {
      const buf = await fs.readFile(abs);
      const mime =
        ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : ext === ".gif"
              ? "image/gif"
              : "image/jpeg";
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": mime,
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const width = w ? Math.min(2400, Math.max(64, parseInt(w, 10))) : undefined;
    let pipeline = sharp(abs, { failOn: "none" }).rotate();

    if (crop) {
      const meta = await pipeline.metadata();
      if (meta.width && meta.height) {
        const left = Math.max(0, Math.floor(crop.x * meta.width));
        const top = Math.max(0, Math.floor(crop.y * meta.height));
        const cw = Math.max(
          1,
          Math.min(meta.width - left, Math.floor(crop.w * meta.width)),
        );
        const ch = Math.max(
          1,
          Math.min(meta.height - top, Math.floor(crop.h * meta.height)),
        );
        pipeline = sharp(abs, { failOn: "none" })
          .rotate()
          .extract({ left, top, width: cw, height: ch });
      }
    }

    if (width) pipeline = pipeline.resize({ width, withoutEnlargement: true });
    const out = await pipeline.jpeg({ quality: 82 }).toBuffer();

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

export async function HEAD(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name");
  const draft = req.nextUrl.searchParams.get("draft") ?? "default";
  if (!name) return new NextResponse(null, { status: 400 });
  try {
    const abs = draftFilePath(draft, name);
    await fs.stat(abs);
    return new NextResponse(null, { status: 200 });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { draft, name } = await req.json();
    if (!name) return NextResponse.json({ error: "Missing name" }, { status: 400 });
    const abs = draftFilePath(draft || "default", name);
    const meta = await sharp(abs, { failOn: "none" }).rotate().metadata();
    return NextResponse.json({
      width: meta.width ?? 0,
      height: meta.height ?? 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
