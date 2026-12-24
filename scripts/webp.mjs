// The showcase, web and poster renders as WebP: about a third of the PNG's size, and every re-render commits a full
// new copy of its picture. Quality 90 with `smartSubsample` (sharper colour edges) keeps small text as sharp as the PNG's.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { edge } from './headless.mjs';

const WEBP = { quality: 90, smartSubsample: true, effort: 6 };

/** Writes a picture (a file, a buffer or a sharp pipeline) to `out` as WebP. */
export function saveWebp(image, out) {
  return (typeof image === 'string' || Buffer.isBuffer(image) ? sharp(image) : image).webp(WEBP).toFile(out);
}

/**
 * Takes a screenshot with headless Edge (`args`: its size, scale and page) and writes it to `out` as WebP. `also(png)`
 * gets the PNG it was made from, for cutting something out of it before it's gone.
 */
export async function screenshotWebp(args, out, also) {
  const temp = mkdtempSync(join(tmpdir(), 'wk-webp-'));
  try {
    const png = join(temp, 'shot.png');
    edge([`--screenshot=${png}`, ...args]);
    await saveWebp(png, out);
    await also?.(png);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
