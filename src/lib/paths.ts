import path from "node:path";
import os from "node:os";
import fs from "node:fs";

export const DRAFTS_ROOT = path.join(os.homedir(), "instagram-planner-drafts");
export const FEEDS_ROOT = path.join(os.homedir(), "instagram-planner-drafts", "_feeds");

if (!fs.existsSync(DRAFTS_ROOT)) {
  fs.mkdirSync(DRAFTS_ROOT, { recursive: true });
}
if (!fs.existsSync(FEEDS_ROOT)) {
  fs.mkdirSync(FEEDS_ROOT, { recursive: true });
}

export function feedDir(draft: string): string {
  const safe = draft.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 80) || "default";
  const abs = path.join(FEEDS_ROOT, safe);
  if (!abs.startsWith(FEEDS_ROOT + path.sep)) throw new Error("Invalid feed name");
  if (!fs.existsSync(abs)) fs.mkdirSync(abs, { recursive: true });
  return abs;
}

export function feedFilePath(draft: string, name: string): string {
  const safe = name.replace(/[^a-zA-Z0-9._ -]/g, "_");
  const dir = feedDir(draft);
  const abs = path.join(dir, safe);
  if (!abs.startsWith(dir + path.sep)) throw new Error("Invalid feed filename");
  return abs;
}

export const IMAGE_EXTS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".heic",
  ".webp",
  ".gif",
  ".bmp",
  ".tif",
  ".tiff",
]);

export function draftDir(name: string): string {
  const safe = name.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 80) || "untitled";
  const abs = path.join(DRAFTS_ROOT, safe);
  if (abs !== DRAFTS_ROOT && !abs.startsWith(DRAFTS_ROOT + path.sep)) {
    throw new Error("Invalid draft name");
  }
  if (!fs.existsSync(abs)) fs.mkdirSync(abs, { recursive: true });
  return abs;
}

export function draftFilePath(draftName: string, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._ -]/g, "_");
  const dir = draftDir(draftName);
  const abs = path.join(dir, safe);
  if (!abs.startsWith(dir + path.sep)) throw new Error("Invalid filename");
  return abs;
}

export function isImage(filename: string): boolean {
  return IMAGE_EXTS.has(path.extname(filename).toLowerCase());
}
