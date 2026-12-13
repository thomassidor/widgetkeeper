// Builds the website into one folder, or serves it while you edit it.
//
//   node website/build.mjs                        # website/_site
//   node website/build.mjs --out <dir> --base-url https://example.com/
//   node website/build.mjs --serve [port]         # builds, then http://127.0.0.1:8490
//
// The words and pictures come from where the repo already keeps them, so the site has nothing of
// its own to keep up to date: each widget's name and line from the README's overview, the groups
// from the web dashboards' Add widget (`WIDGET_GROUPS`) and their names from locales/en.json, the
// pictures from docs/ (made smaller as WebP here). Only the page around them is in website/.

import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_URL = 'https://github.com/thomassidor/widgetkeeper';

const read = file => readFile(join(repoRoot, file), 'utf8');

const escape = text =>
  String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Served path → [file in the repo, width to scale to (WebP), or null to copy as it is]. */
export const siteImages = {
  'images/home.webp': ['docs/showcase/home.png', 1600],
  'images/energy.webp': ['docs/showcase/energy.png', 1200],
  'images/security.webp': ['docs/showcase/security.png', 1200],
  'images/climate.webp': ['docs/showcase/climate.png', 1200],
  'images/livingroom.webp': ['docs/showcase/livingroom.png', 1200],
  'images/garden.webp': ['docs/showcase/garden.png', 1200],
  'images/kitchen.webp': ['docs/showcase/kitchen.png', 1200],
  'images/web-dashboard.webp': ['docs/web/dashboard.png', 1600],
  'images/web-editor.webp': ['docs/web/editor.png', 1200],
  'images/web-front.webp': ['docs/web/front.png', 1200],
  'images/web-popup.webp': ['docs/web/popup.png', 1200],
  'images/web-builder.webp': ['docs/web/builder.png', 1600],
  'images/social.png': ['assets/images/xlarge.png', null],
};

/** Files copied as they are. */
export const siteFiles = {
  'site.css': 'website/site.css',
  'mark.svg': 'website/mark.svg',
};

/** The README's widget overview: `{id, name, about, note}` in its (alphabetical) order. */
export async function readWidgets() {
  const readme = await read('README.md');
  const overview = readme.slice(readme.indexOf('## Widgets'), readme.indexOf('## Web dashboards'));
  const entry = /<a href="docs\/widgets\/(\w+)\.md"><b>([^<]+)<\/b><\/a>([^<]*)<br>\n([^<]+)<br clear="left">/g;
  return [...overview.matchAll(entry)].map(([, id, name, note, about]) => ({
    id,
    name: name.trim(),
    note: note.trim().replace(/^\((.*)\)$/, '$1'),
    about: about.trim(),
  }));
}

/** Add widget's groups: `{key, label, ids}`, from settings/dashboard-settings.js and en.json. */
export async function readGroups() {
  const source = await read('settings/dashboard-settings.js');
  const block = source.slice(source.indexOf('WIDGET_GROUPS = ['), source.indexOf('];', source.indexOf('WIDGET_GROUPS = [')));
  const labels = JSON.parse(await read('locales/en.json')).web;
  return [...block.matchAll(/\['(group\w+)', \[([^\]]*)\]\]/g)].map(([, key, ids]) => ({
    key,
    label: labels[key] || key,
    ids: [...ids.matchAll(/'(\w+)'/g)].map(m => m[1]),
  }));
}

function widgetCard(w) {
  const page = `${REPO_URL}/blob/main/docs/widgets/${w.id}.md`;
  const note = w.note ? ` <span class="tag">${escape(w.note)}</span>` : '';
  return `<li class="widget">
            <a href="${page}">
              <picture>
                <source media="(prefers-color-scheme: dark)" srcset="images/previews/${w.id}-dark.webp">
                <img src="images/previews/${w.id}-light.webp" width="360" height="324" alt="" loading="lazy" decoding="async">
              </picture>
              <h4>${escape(w.name)}${note}</h4>
              <p>${escape(w.about)}</p>
            </a>
          </li>`;
}

/** The widget grid, a section per group, in the groups' order and the README's within them. */
export function widgetSections(widgets, groups) {
  const byId = new Map(widgets.map(w => [w.id, w]));
  return groups
    .map(g => {
      const list = widgets.filter(w => g.ids.includes(w.id) && byId.has(w.id));
      if (!list.length) return '';
      return `<div class="group" id="${g.key.replace(/^group/, '').toLowerCase()}">
          <h3>${escape(g.label)} <span class="count">${list.length}</span></h3>
          <ul class="widgets">
          ${list.map(widgetCard).join('\n          ')}
          </ul>
        </div>`;
    })
    .join('\n        ');
}

/**
 * The page as published. Link previews want an absolute picture address, which only the
 * deployment knows, so with a base URL the social picture's address is made absolute.
 */
export async function renderIndex(baseUrl) {
  const [widgets, groups, manifest] = await Promise.all([
    readWidgets(),
    readGroups(),
    read('.homeycompose/app.json').then(JSON.parse),
  ]);
  let html = await read('website/index.html');
  html = html
    .replaceAll('{{count}}', String(widgets.length))
    .replaceAll('{{version}}', escape(manifest.version))
    .replaceAll('{{forum}}', `https://community.homey.app/t/${manifest.homeyCommunityTopicId}`)
    .replace('<!-- widgets -->', widgetSections(widgets, groups));
  if (baseUrl) {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    html = html
      .replace('content="images/social.png"', `content="${base}images/social.png"`)
      .replace('<meta property="og:type"', `<meta property="og:url" content="${base}">\n    <meta property="og:type"`)
      .replace('<link rel="icon"', `<link rel="canonical" href="${base}">\n    <link rel="icon"`);
  }
  return html;
}

async function newer(target, source) {
  try {
    return (await stat(target)).mtimeMs >= (await stat(source)).mtimeMs;
  } catch {
    return false;
  }
}

/** A picture as WebP `width` wide (never wider than it is), or copied when `width` is null. */
async function image(source, target, width) {
  await mkdir(dirname(target), { recursive: true });
  if (width === null) return copyFile(source, target);
  const { default: sharp } = await import('sharp');
  await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toFile(target);
}

export async function buildSite(outDir, baseUrl) {
  const widgets = await readWidgets();
  // The pictures take a while, so a rebuild into the same folder keeps those still newer than
  // their source; everything else is written fresh.
  const keep = new Set();
  const images = { ...siteImages };
  for (const w of widgets) {
    for (const mode of ['light', 'dark']) images[`images/previews/${w.id}-${mode}.webp`] = [`docs/previews/${w.id}-${mode}.png`, 360];
  }
  await mkdir(outDir, { recursive: true });
  for (const [served, [source, width]] of Object.entries(images)) {
    const target = join(outDir, served);
    keep.add(served);
    if (!(await newer(target, join(repoRoot, source)))) await image(join(repoRoot, source), target, width);
  }
  for (const [served, source] of Object.entries(siteFiles)) {
    await mkdir(dirname(join(outDir, served)), { recursive: true });
    await copyFile(join(repoRoot, source), join(outDir, served));
  }
  await writeFile(join(outDir, 'index.html'), await renderIndex(baseUrl));
  return { widgets: widgets.length, files: keep.size + Object.keys(siteFiles).length + 1 };
}

export async function cleanSite(outDir) {
  await rm(outDir, { recursive: true, force: true });
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function serve(dir, port) {
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).slice(1) || 'index.html';
    if (path.includes('..')) return res.writeHead(400).end();
    readFile(join(dir, path)).then(
      data => res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(data),
      () => res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'),
    );
  }).listen(port, '127.0.0.1', () => console.log(`The website is at http://127.0.0.1:${port}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = flag => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const out = resolve(value('--out') ?? join(repoRoot, 'website/_site'));
  const { widgets, files } = await buildSite(out, value('--base-url'));
  console.log(`Built the website in ${out}: ${widgets} widgets, ${files} files`);
  if (args.includes('--serve')) {
    const port = Number(value('--serve'));
    serve(out, Number.isInteger(port) && port > 0 ? port : 8490);
  }
}
