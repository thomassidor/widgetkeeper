// Renders the web dashboards showcase (docs/web/<view>.webp) from dev/web-showcase.html with headless Edge: the web
// dashboards page with the made-up home's widgets, in a drawn browser window, at 2x on a transparent background.
// Usage: `npm run web-showcase [-- dashboard front editor settings preview light wide popup popuplarge sync nightly copy kiosk rotate addwidget nav brand background blend builder ribbon contexts sections]` (default: all twenty-three).
// The page fetches /app.json and /locales/en.json, which a file:// page can't, so the repo root is served over HTTP
// on 127.0.0.1 while it renders (headless.mjs's withServer()).
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { downloadIcons, edge, withServer } from './headless.mjs';
import { progress } from './progress.mjs';
import { saveWebp, screenshotWebp } from './webp.mjs';

const VIEWS = ['dashboard', 'front', 'editor', 'settings', 'preview', 'light', 'wide', 'popup', 'popuplarge', 'sync', 'nightly', 'copy', 'kiosk', 'rotate', 'addwidget', 'nav', 'brand', 'background', 'blend', 'builder', 'ribbon', 'contexts', 'sections'];
const SCALE = 2;
const only = process.argv.slice(2);
const bad = only.filter(v => !VIEWS.includes(v));
if (bad.length) throw new Error(`Unknown view: ${bad.join(', ')} (${VIEWS.join(', ')})`);

await downloadIcons();
mkdirSync('docs/web', { recursive: true });

await withServer(async (origin) => {
  const views = only.length ? only : VIEWS;
  const wrote = progress(views.length);
  for (const view of views) {
    const url = `${origin}/dev/web-showcase.html?v=${view}`;
    // First pass: the page reports its size.
    const dom = edge(['--window-size=1600,1100', '--dump-dom', url]);
    const width = Number(/data-width="(\d+)"/.exec(dom)?.[1]);
    const height = Number(/data-height="(\d+)"/.exec(dom)?.[1]);
    if (!width || !height) throw new Error(`No size for ${view}`);
    const out = `docs/web/${view}.webp`;
    // The dialog views also come cropped close to their dialog, rounded (docs/web/<view>-dialog.webp, the 1.2.0 and 1.3.0 teasers').
    const crop = /data-crop="([^"]*)"/.exec(dom)?.[1];
    await screenshotWebp([`--window-size=${width},${height}`, `--force-device-scale-factor=${SCALE}`, '--default-background-color=00000000', url], out, async (png) => {
      if (!crop) return;
      const [left, top, w, h] = crop.split(',').map(n => Number(n) * SCALE);
      const r = 16 * SCALE;
      const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}"/></svg>`);
      await saveWebp(sharp(png).extract({ left, top, width: w, height: h })
        .composite([{ input: mask, blend: 'dest-in' }]), `docs/web/${view}-dialog.webp`);
    });
    wrote(out, `(${width}×${height} @${SCALE}x${crop ? '; and its dialog' : ''})`);
  }
});
