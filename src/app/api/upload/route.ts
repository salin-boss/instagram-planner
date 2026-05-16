import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { draftFilePath, isImage } from "@/lib/paths";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const draft = (form.get("draft") as string) || "default";
    const files = form.getAll("files") as File[];
    if (files.length === 0) {
      return NextResponse.json({ error: "No files" }, { status: 400 });
    }

    const saved: string[] = [];
    for (const file of files) {
      if (!file || typeof file === "string") continue;
      const origName = file.name || `image-${Date.now()}.jpg`;
      if (!isImage(origName)) continue;

      let target = draftFilePath(draft, origName);
      let suffix = 1;
      while (await exists(target)) {
        const ext = path.extname(origName);
        const base = path.basename(origName, ext);
        target = draftFilePath(draft, `${base} (${suffix})${ext}`);
        suffix++;
      }

      const buf = Buffer.from(await file.arrayBuffer());
      await fs.writeFile(target, buf);
      saved.push(path.basename(target));
    }

    return NextResponse.json({ saved });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
