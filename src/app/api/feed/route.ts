import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { feedDir, feedFilePath } from "@/lib/paths";
import { sliceFeedScreenshot } from "@/lib/feedSlicer";

export async function GET(req: NextRequest) {
  const draft = req.nextUrl.searchParams.get("draft") || "default";
  try {
    const dir = feedDir(draft);
    const entries = await fs.readdir(dir);
    const tiles = entries.filter((n) => n.startsWith("tile-")).sort();
    return NextResponse.json({ draft, tiles });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const draft = (form.get("draft") as string) || "default";
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });

    const dir = feedDir(draft);
    const tmpPath = path.join(dir, "_source.jpg");
    const buf = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(tmpPath, buf);

    const result = await sliceFeedScreenshot(tmpPath, dir);
    return NextResponse.json({ draft, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const draft = req.nextUrl.searchParams.get("draft") || "default";
  try {
    const dir = feedDir(draft);
    for (const f of await fs.readdir(dir)) {
      await fs.unlink(path.join(dir, f));
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
