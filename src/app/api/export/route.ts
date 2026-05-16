import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { draftFilePath } from "@/lib/paths";

export async function POST(req: NextRequest) {
  try {
    const { draft, posts } = (await req.json()) as {
      draft: string;
      posts: string[][];
    };
    if (!draft || !Array.isArray(posts) || posts.length === 0) {
      return NextResponse.json({ error: "Missing draft or posts" }, { status: 400 });
    }

    const date = new Date().toISOString().slice(0, 10);
    const safeDraft = draft.replace(/[^a-zA-Z0-9._ -]/g, "_");
    let folderName = `Instagram-${safeDraft}-${date}`;
    const downloads = path.join(os.homedir(), "Downloads");
    let target = path.join(downloads, folderName);

    let suffix = 1;
    while (await exists(target)) {
      target = path.join(downloads, `${folderName} (${suffix})`);
      suffix++;
    }
    await fs.mkdir(target, { recursive: true });

    let totalFiles = 0;
    for (let p = 0; p < posts.length; p++) {
      const postDir = path.join(target, `Post-${p + 1}`);
      await fs.mkdir(postDir, { recursive: true });
      const post = posts[p];
      for (let i = 0; i < post.length; i++) {
        const sourceName = post[i];
        const sourcePath = draftFilePath(draft, sourceName);
        const ext = path.extname(sourceName);
        const newName = `${String(i + 1).padStart(2, "0")}${ext}`;
        const destPath = path.join(postDir, newName);
        await fs.copyFile(sourcePath, destPath);
        totalFiles++;
      }
    }

    const readme = [
      `Instagram Planner export — draft: ${draft}`,
      `Created: ${new Date().toISOString()}`,
      ``,
      `${posts.length} post${posts.length === 1 ? "" : "s"}, ${totalFiles} file${totalFiles === 1 ? "" : "s"} total.`,
      ``,
      `Files are byte-for-byte copies of your originals — no resizing, no crop, no re-encode.`,
      `Order is preserved in the filenames (01, 02, 03 ...).`,
      ``,
      `To upload:`,
      ` 1. AirDrop the entire folder (or one Post-N folder) from Finder to your iPhone.`,
      ` 2. Photos.app receives the images. They appear in your Recents in upload order.`,
      ` 3. Open Instagram → new post → select Post-N's photos in order → crop on phone → publish.`,
      ``,
      `Posts:`,
      ...posts.map((p, i) => `  Post-${i + 1}: ${p.length} ${p.length === 1 ? "image" : "slides"}`),
    ].join("\n");
    await fs.writeFile(path.join(target, "_README.txt"), readme);

    return NextResponse.json({
      folder: target,
      postCount: posts.length,
      fileCount: totalFiles,
    });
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
