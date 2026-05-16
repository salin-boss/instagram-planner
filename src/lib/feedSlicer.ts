import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";

const PIXEL_DARK = 30;

async function rowDensity(
  data: Buffer,
  width: number,
  channels: number,
  y: number,
): Promise<number> {
  let n = 0;
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    if (data[i] > PIXEL_DARK || data[i + 1] > PIXEL_DARK || data[i + 2] > PIXEL_DARK) n++;
  }
  return n;
}

function avgBright(
  data: Buffer,
  width: number,
  channels: number,
  x: number,
  y: number,
): number {
  const i = (y * width + x) * channels;
  return (data[i] + data[i + 1] + data[i + 2]) / 3;
}

export type SliceResult = {
  tileWidth: number;
  tileHeight: number;
  rows: number;
  cols: 3;
  filenames: string[];
};

export async function sliceFeedScreenshot(
  inputPath: string,
  outDir: string,
): Promise<SliceResult> {
  await fs.mkdir(outDir, { recursive: true });
  for (const f of await fs.readdir(outDir)) {
    if (f.startsWith("tile-")) await fs.unlink(path.join(outDir, f));
  }

  const meta = await sharp(inputPath).metadata();
  const rotated = sharp(inputPath).rotate();
  const { data, info } = await rotated.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const c = info.channels;

  let topGrid = 0;
  for (let y = Math.floor(h * 0.05); y < Math.floor(h * 0.25); y++) {
    if ((await rowDensity(data, w, c, y)) > w * 0.5) {
      topGrid = y;
      break;
    }
  }
  let bottomGrid = h;
  for (let y = h - 1; y > h - Math.floor(h * 0.2); y--) {
    if ((await rowDensity(data, w, c, y)) > w * 0.5) {
      bottomGrid = y + 1;
      break;
    }
  }

  const cols = 3;
  const colGap = 3;
  const tileWidth = Math.floor((w - colGap * (cols - 1)) / cols);

  const colSampleXs = [
    Math.floor(tileWidth * 0.25),
    Math.floor(tileWidth * 0.5),
    Math.floor(tileWidth * 0.75),
    Math.floor(tileWidth + colGap + tileWidth * 0.5),
    Math.floor(2 * (tileWidth + colGap) + tileWidth * 0.5),
    w - Math.floor(tileWidth * 0.25),
  ];

  const rowBoundaries: number[] = [topGrid];
  let inGap = false;
  let gapStart = 0;
  for (let y = topGrid; y < bottomGrid; y++) {
    const allDark = colSampleXs.every(
      (x) => avgBright(data, w, c, x, y) < PIXEL_DARK,
    );
    if (allDark && !inGap) {
      inGap = true;
      gapStart = y;
    } else if (!allDark && inGap) {
      const gapMid = Math.floor((gapStart + y - 1) / 2);
      rowBoundaries.push(gapMid);
      inGap = false;
    }
  }
  rowBoundaries.push(bottomGrid);

  const tileRanges: Array<{ y: number; h: number }> = [];
  for (let i = 0; i < rowBoundaries.length - 1; i++) {
    const yStart = rowBoundaries[i] + (i === 0 ? 0 : 2);
    const yEnd = rowBoundaries[i + 1] - (i === rowBoundaries.length - 2 ? 0 : 2);
    const height = yEnd - yStart;
    if (height < 50) continue;
    tileRanges.push({ y: yStart, h: height });
  }

  const colXs = [0, tileWidth + colGap, 2 * (tileWidth + colGap)];

  const filenames: string[] = [];
  let tileIdx = 0;
  for (let r = 0; r < tileRanges.length; r++) {
    const range = tileRanges[r];
    for (let col = 0; col < cols; col++) {
      const filename = `tile-${String(tileIdx).padStart(3, "0")}.jpg`;
      const outPath = path.join(outDir, filename);
      await sharp(inputPath)
        .rotate()
        .extract({
          left: colXs[col],
          top: range.y,
          width: tileWidth,
          height: range.h,
        })
        .jpeg({ quality: 85 })
        .toFile(outPath);
      filenames.push(filename);
      tileIdx++;
    }
  }

  const firstRange = tileRanges[0];
  return {
    tileWidth,
    tileHeight: firstRange ? firstRange.h : 0,
    rows: tileRanges.length,
    cols: 3,
    filenames,
  };
}
