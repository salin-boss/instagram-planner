import { NextRequest, NextResponse } from "next/server";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { draftDir, isImage } from "@/lib/paths";

const execAsync = promisify(exec, { maxBuffer: 50 * 1024 * 1024 });

const UUID_RE = /^([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})/i;

async function findOsxphotos(): Promise<string | null> {
  const candidates = [
    process.env.OSXPHOTOS_PATH,
    path.join(os.homedir(), ".local/bin/osxphotos"),
    "/opt/homebrew/bin/osxphotos",
    "/usr/local/bin/osxphotos",
  ].filter((p): p is string => !!p);

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }

  try {
    const { stdout } = await execAsync("which osxphotos");
    const found = stdout.trim();
    if (found) return found;
  } catch {}

  return null;
}

type RefetchReport = {
  total: number;
  refetched: { proxy: string; original: string; sizeBefore: number; sizeAfter: number }[];
  skippedNoUuid: string[];
  failed: { proxy: string; reason: string }[];
};

export async function POST(req: NextRequest) {
  try {
    const { draft } = await req.json();
    if (!draft) return NextResponse.json({ error: "Missing draft" }, { status: 400 });

    const dir = draftDir(draft);
    const entries = await fs.readdir(dir);
    const proxies = entries.filter((n) => isImage(n));

    const report: RefetchReport = {
      total: proxies.length,
      refetched: [],
      skippedNoUuid: [],
      failed: [],
    };

    const proxyByUuid = new Map<string, string>();
    for (const p of proxies) {
      const m = p.match(UUID_RE);
      if (!m) {
        report.skippedNoUuid.push(p);
        continue;
      }
      proxyByUuid.set(m[1].toUpperCase(), p);
    }

    if (proxyByUuid.size === 0) {
      return NextResponse.json(report);
    }

    const osxphotos = await findOsxphotos();
    if (!osxphotos) {
      return NextResponse.json(
        {
          error:
            "osxphotos not found. Install it with: brew install pipx && pipx install osxphotos && pipx ensurepath. Then restart the dev server.",
        },
        { status: 500 },
      );
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ig-refetch-"));
    try {
      const uuidArgs = Array.from(proxyByUuid.keys())
        .map((u) => `--uuid ${u}`)
        .join(" ");

      const cmd = [
        osxphotos,
        "export",
        JSON.stringify(tmpDir),
        uuidArgs,
        "--download-missing",
        "--use-photokit",
        "--convert-to-jpeg",
        "--jpeg-quality",
        "1.0",
        "--skip-live",
        "--skip-raw",
        "--skip-edited",
        "--filename",
        "{uuid}",
        "--overwrite",
        "--retry",
        "3",
      ].join(" ");

      const { stdout, stderr } = await execAsync(cmd);

      const exported = (await fs.readdir(tmpDir)).filter((n) =>
        /\.jpe?g$/i.test(n),
      );

      for (const expName of exported) {
        const uuidMatch = expName.match(UUID_RE);
        if (!uuidMatch) continue;
        const uuid = uuidMatch[1].toUpperCase();
        const proxyName = proxyByUuid.get(uuid);
        if (!proxyName) continue;

        const proxyPath = path.join(dir, proxyName);
        const exportPath = path.join(tmpDir, expName);

        const sizeBefore = (await fs.stat(proxyPath)).size;
        const sizeAfter = (await fs.stat(exportPath)).size;

        const ext = path.extname(proxyName);
        const newName =
          ext.toLowerCase() === ".jpeg" || ext.toLowerCase() === ".jpg"
            ? proxyName
            : path.basename(proxyName, ext) + ".jpeg";
        const newPath = path.join(dir, newName);

        await fs.copyFile(exportPath, newPath);
        if (newPath !== proxyPath) {
          await fs.unlink(proxyPath);
        }

        report.refetched.push({
          proxy: proxyName,
          original: newName,
          sizeBefore,
          sizeAfter,
        });
        proxyByUuid.delete(uuid);
      }

      for (const [uuid, proxy] of proxyByUuid.entries()) {
        report.failed.push({
          proxy,
          reason: `osxphotos didn't export UUID ${uuid} (not in library, in trash, or download failed)`,
        });
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }

    return NextResponse.json(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
