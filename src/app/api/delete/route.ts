import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import { draftFilePath } from "@/lib/paths";

export async function POST(req: NextRequest) {
  try {
    const { draft, name } = await req.json();
    if (!name) return NextResponse.json({ error: "Missing name" }, { status: 400 });
    const abs = draftFilePath(draft || "default", name);
    await fs.unlink(abs);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
