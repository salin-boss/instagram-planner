import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import { draftDir, isImage } from "@/lib/paths";

export async function GET(req: NextRequest) {
  const draft = req.nextUrl.searchParams.get("draft") ?? "default";
  try {
    const dir = draftDir(draft);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const images = entries
      .filter((e) => e.isFile() && !e.name.startsWith(".") && isImage(e.name))
      .map((e) => e.name)
      .sort();
    return NextResponse.json({ draft, images });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
