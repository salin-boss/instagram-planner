import { NextRequest, NextResponse } from "next/server";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";

const execAsync = promisify(exec);

export async function POST(req: NextRequest) {
  try {
    const { folder, openInstagram, selectFiles } = await req.json();
    if (typeof folder !== "string") {
      return NextResponse.json({ error: "Missing folder" }, { status: 400 });
    }
    const downloads = path.join(os.homedir(), "Downloads");
    if (!folder.startsWith(downloads + path.sep)) {
      return NextResponse.json({ error: "Path not allowed" }, { status: 400 });
    }
    await fs.access(folder);

    if (selectFiles) {
      const entries = (await fs.readdir(folder)).filter((n) =>
        /\.(jpe?g|png|heic|webp)$/i.test(n),
      );
      if (entries.length > 0) {
        const aliases = entries
          .map((n) => `POSIX file "${path.join(folder, n)}"`)
          .join(", ");
        const script = `tell application "Finder"
  activate
  reveal {${aliases}}
end tell`;
        await execAsync(`osascript -e ${JSON.stringify(script)}`);
      } else {
        await execAsync(`open ${JSON.stringify(folder)}`);
      }
    } else {
      await execAsync(`open ${JSON.stringify(folder)}`);
    }

    if (openInstagram) {
      await execAsync(`open "https://www.instagram.com/create/style/"`);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
