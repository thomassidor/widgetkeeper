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

import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_URL = 'https://github.com/thomassidor/widgetkeeper';

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

/**
 * Where the widget pages are linked: the branch it's built from (a release branch has pages
 * `main` doesn't have yet), `main` when that can't be read, or `WK_WEBSITE_REF`.
 */
export function pagesRef() {
  const branch = process.env.WK_WEBSITE_REF || git('rev-parse', '--abbrev-ref', 'HEAD');
  return /^[\w.\/-]+$/.test(branch) && branch !== 'HEAD' ? branch : 'main';
}

/** The latest released version (the highest `x.y.z` tag), and whether a widget was in it. */
export function released() {
  const tags = git('tag', '--list').split('\n').filter(t => /^\d+\.\d+\.\d+$/.test(t));
  const num = t => t.split('.').map(Number);
  const cmp = (a, b) => num(a).reduce((d, x, i) => d || x - num(b)[i], 0);
  const version = tags.sort(cmp).at(-1) || null;
  return {
    version,
    has: id => !version || git('cat-file', '-t', `${version}:widgets/${id}/widget.compose.json`) === 'blob',
  };
}

/** The page's address, ending in a slash. */
const withSlash = url => (url.endsWith('/') ? url : `${url}/`);

const read = file => readFile(join(repoRoot, file), 'utf8');

const escape = text =>
  String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Served path → [file in the repo, width to scale to, or null to copy as it is, and a height to
 * crop to]. The served name's extension says the format: WebP, or JPEG for link previews.
 */
export const siteImages = {
  'images/home.webp': ['docs/showcase/home.webp', 1600],
  'images/energy.webp': ['docs/showcase/energy.webp', 1200],
  'images/security.webp': ['docs/showcase/security.webp', 1200],
  'images/climate.webp': ['docs/showcase/climate.webp', 1200],
  'images/livingroom.webp': ['docs/showcase/livingroom.webp', 1200],
  'images/garden.webp': ['docs/showcase/garden.webp', 1200],
  'images/kitchen.webp': ['docs/showcase/kitchen.webp', 1200],
  'images/web-dashboard.webp': ['docs/web/dashboard.webp', 1600],
  'images/web-editor.webp': ['docs/web/editor.webp', 1200],
  'images/web-front.webp': ['docs/web/front.webp', 1200],
  'images/web-popup.webp': ['docs/web/popup.webp', 1200],
  'images/web-builder.webp': ['docs/web/builder.webp', 1600],
  'images/web-kiosk.webp': ['docs/web/kiosk.webp', 1600],
  'images/web-contexts.webp': ['docs/web/contexts.webp', 1600],
  // Link previews' size; the App Store picture, cropped to it.
  'images/social.jpg': ['assets/images/xlarge.png', 1200, 630],
  // Works well with: the other projects' own pictures, copied from their repos.
  'images/related/panelkeeper.webp': ['docs/related/panelkeeper.jpg', 760],
  'images/related/lightkeeper.webp': ['docs/related/lightkeeper.jpg', 760],
  'images/related/affalddk.webp': ['docs/related/affalddk.png', 760],
};

/** Files copied as they are. */
export const siteFiles = {
  'site.css': 'website/site.css',
  'mark.svg': 'website/mark.svg',
  'images/related/panelkeeper.svg': 'website/related/panelkeeper.svg',
  'images/related/lightkeeper.svg': 'website/related/lightkeeper.svg',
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

function widgetCard(w, ref) {
  const page = `${REPO_URL}/blob/${ref}/docs/widgets/${w.id}.md`;
  const note = [w.note, w.isNew].filter(Boolean).map(n => ` <span class="tag${n === w.isNew ? ' new' : ''}">${escape(n)}</span>`).join('');
  return `<li class="widget">
            <a href="${page}">
              <picture>
                <source media="(prefers-color-scheme: dark)" srcset="images/previews/${w.id}-dark.webp">
                <img src="images/previews/${w.id}-light.webp" width="360" height="324" alt="Preview of the ${escape(w.name)} widget" loading="lazy" decoding="async">
              </picture>
              <h4>${escape(w.name)}${note}</h4>
              <p>${escape(w.about)}</p>
            </a>
          </li>`;
}

/** The widget grid, a section per group, in the groups' order and the README's within them. */
export function widgetSections(widgets, groups, ref = 'main') {
  const byId = new Map(widgets.map(w => [w.id, w]));
  return groups
    .map(g => {
      const list = widgets.filter(w => g.ids.includes(w.id) && byId.has(w.id));
      if (!list.length) return '';
      return `<div class="group" id="widgets-${g.key.replace(/^group/, '').toLowerCase()}">
          <h3>${escape(g.label)} <span class="count">${list.length}</span></h3>
          <ul class="widgets">
          ${list.map(w => widgetCard(w, ref)).join('\n          ')}
          </ul>
        </div>`;
    })
    .join('\n        ');
}

/**
 * What search engines read as the app: a schema.org SoftwareApplication. A data block, which the
 * browser doesn't run, so the strict CSP (`script-src 'none'`) still holds.
 */
export function structuredData(base, version, description) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Widgetkeeper',
    description,
    applicationCategory: 'HomeApplication',
    operatingSystem: 'Homey Pro',
    url: base,
    downloadUrl: 'https://homey.app/a/com.thomassidor.widgetkeeper/',
    softwareVersion: version,
    image: `${base}images/social.jpg`,
    license: 'https://opensource.org/licenses/MIT',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    author: { '@type': 'Person', name: 'Thomas René Sidor', url: 'https://thomassidor.com/' },
  };
  // `<` escaped, so no text in it can end the block.
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
}

/** robots.txt, and with the page's address the sitemap it points to. */
export function crawlerFiles(baseUrl) {
  if (!baseUrl) return { 'robots.txt': 'User-agent: *\nAllow: /\n' };
  const base = withSlash(baseUrl);
  return {
    'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${base}sitemap.xml\n`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escape(base)}</loc>
  </url>
</urlset>
`,
  };
}

/**
 * The page as published. Link previews and search engines want absolute addresses, which only the
 * deployment knows, so with a base URL the social picture's address is made absolute and the
 * canonical link, og:url and the structured data are added.
 */
export async function renderIndex(baseUrl) {
  const [widgets, groups, manifest] = await Promise.all([
    readWidgets(),
    readGroups(),
    read('.homeycompose/app.json').then(JSON.parse),
  ]);
  // Widgets the latest release doesn't have yet are marked, as the App Store gives that release.
  const release = released();
  const upcoming = release.version && release.version !== manifest.version ? manifest.version : null;
  for (const w of widgets) if (upcoming && !release.has(w.id)) w.isNew = `New in ${upcoming}`;
  const newCount = widgets.filter(w => w.isNew).length;
  const testNote = newCount
    ? ` The ones marked <i>New in ${escape(upcoming)}</i> come with the next update.`
    : '';
  let html = await read('website/index.html');
  html = html
    .replaceAll('{{count}}', String(widgets.length))
    .replaceAll('{{version}}', escape(release.version || manifest.version))
    .replaceAll('{{forum}}', `https://community.homey.app/t/${manifest.homeyCommunityTopicId}`)
    .replace('<!-- test-note -->', testNote)
    .replace('<!-- widgets -->', widgetSections(widgets, groups, pagesRef()));
  if (baseUrl) {
    const base = withSlash(baseUrl);
    const description = html.match(/<meta name="description" content="([^"]*)">/)?.[1] ?? '';
    html = html
      .replace('content="images/social.jpg"', `content="${base}images/social.jpg"`)
      .replace('<meta property="og:type"', `<meta property="og:url" content="${base}">\n    <meta property="og:type"`)
      .replace(
        '<link rel="icon"',
        `<link rel="canonical" href="${base}">\n    ${structuredData(base, release.version || manifest.version, description)}\n    <link rel="icon"`,
      );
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

/**
 * A picture `width` wide (never wider than it is), or cropped to `width` × `height`, as WebP or
 * JPEG by the target's name; copied when `width` is null.
 */
async function image(source, target, width, height) {
  await mkdir(dirname(target), { recursive: true });
  if (width === null) return copyFile(source, target);
  const { default: sharp } = await import('sharp');
  const picture = sharp(source).resize(height ? { width, height, fit: 'cover' } : { width, withoutEnlargement: true });
  if (extname(target) === '.jpg') await picture.flatten({ background: '#2A1958' }).jpeg({ quality: 80, mozjpeg: true }).toFile(target);
  else await picture.webp({ quality: 82, effort: 5 }).toFile(target);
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
  for (const [served, [source, width, height]] of Object.entries(images)) {
    const target = join(outDir, served);
    keep.add(served);
    if (!(await newer(target, join(repoRoot, source)))) await image(join(repoRoot, source), target, width, height);
  }
  for (const [served, source] of Object.entries(siteFiles)) {
    await mkdir(dirname(join(outDir, served)), { recursive: true });
    await copyFile(join(repoRoot, source), join(outDir, served));
  }
  await writeFile(join(outDir, 'index.html'), await renderIndex(baseUrl));
  const crawler = crawlerFiles(baseUrl);
  await rm(join(outDir, 'sitemap.xml'), { force: true });
  for (const [served, text] of Object.entries(crawler)) await writeFile(join(outDir, served), text);
  return { widgets: widgets.length, files: keep.size + Object.keys(siteFiles).length + 1 + Object.keys(crawler).length };
}

export async function cleanSite(outDir) {
  await rm(outDir, { recursive: true, force: true });
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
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
