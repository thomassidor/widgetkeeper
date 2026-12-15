import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crawlerFiles, readGroups, readWidgets, renderIndex, repoRoot, siteFiles, siteImages } from '../website/build.mjs';

type Widget = { id: string; name: string; about: string };
type Group = { key: string; label: string; ids: string[] };

describe('website', () => {
  it('lists every widget, each in one of Add widget’s groups', async () => {
    const widgets: Widget[] = await readWidgets();
    const groups: Group[] = await readGroups();
    const folders = readdirSync(join(repoRoot, 'widgets')).filter(id => existsSync(join(repoRoot, 'widgets', id, 'widget.compose.json')));
    expect(widgets.map(w => w.id).sort()).toEqual(folders.sort());
    for (const w of widgets) {
      expect(w.about, w.id).not.toBe('');
      expect(groups.filter(g => g.ids.includes(w.id)), w.id).toHaveLength(1);
    }
    for (const g of groups) expect(g.label, g.key).not.toBe(g.key);
  });

  it('has every picture and file it publishes', async () => {
    const widgets: Widget[] = await readWidgets();
    const sources = [
      ...Object.values(siteImages as Record<string, unknown[]>).map(([source]) => String(source)),
      ...Object.values(siteFiles as Record<string, string>),
      ...widgets.flatMap(w => [`docs/previews/${w.id}-light.png`, `docs/previews/${w.id}-dark.png`]),
    ];
    for (const source of sources) expect(existsSync(join(repoRoot, source)), source).toBe(true);
  });

  it('uses only files it publishes, and loads nothing from other sites', async () => {
    const html: string = await renderIndex();
    const served = new Set([
      ...Object.keys(siteImages),
      ...Object.keys(siteFiles),
      ...(await readWidgets()).flatMap((w: Widget) => [`images/previews/${w.id}-light.webp`, `images/previews/${w.id}-dark.webp`]),
    ]);
    for (const [, path] of html.matchAll(/(?:src|srcset|href)="([^"#]+)"/g)) {
      if (/^https:\/\//.test(path)) continue;
      expect(served.has(path), path).toBe(true);
    }
    expect(html).not.toMatch(/<script|style="|\son\w+=/);
    // With its address, the one script element is the structured data, which browsers don't run.
    const published: string = await renderIndex('https://example.com/');
    expect(published.replace(/<script type="application\/ld\+json">[^<]*<\/script>/, '')).not.toMatch(/<script|style="|\son\w+=/);
    expect(html).not.toMatch(/\{\{|<!-- widgets -->/);
    for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) expect(html, id).toContain(`id="${id}"`);
    // An id twice (a widget group's and a section's) sends a link to the first one.
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('links each widget to its page on GitHub', async () => {
    const html: string = await renderIndex();
    for (const w of (await readWidgets()) as Widget[]) {
      expect(existsSync(join(repoRoot, `docs/widgets/${w.id}.md`)), w.id).toBe(true);
      expect(html).toMatch(new RegExp(`/blob/[\\w./-]+/docs/widgets/${w.id}\\.md"`));
    }
  });

  it('gives every picture of a widget a description', async () => {
    const html: string = await renderIndex();
    const previews = [...html.matchAll(/<img src="images\/previews\/[^"]+"[^>]*>/g)].map(([tag]) => tag);
    expect(previews).toHaveLength((await readWidgets()).length);
    for (const tag of previews) expect(tag).toMatch(/alt="Preview of the [^"]+ widget"/);
  });

  it('keeps the description short enough for search results', async () => {
    const description = (await renderIndex()).match(/<meta name="description" content="([^"]*)">/)?.[1] ?? '';
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(155);
  });

  it('makes the social picture absolute for its address, with the structured data', async () => {
    const html: string = await renderIndex('https://example.com');
    expect(html).toContain('content="https://example.com/images/social.jpg"');
    expect(html).toContain('<link rel="canonical" href="https://example.com/">');
    const json = html.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)?.[1];
    const data = JSON.parse(json ?? 'null');
    expect(data).toMatchObject({
      '@type': 'SoftwareApplication',
      name: 'Widgetkeeper',
      applicationCategory: 'HomeApplication',
      operatingSystem: 'Homey Pro',
      url: 'https://example.com/',
      offers: { price: '0' },
      author: { '@type': 'Person', url: 'https://thomassidor.com/' },
    });
    expect(data.softwareVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(data.description).toBe(html.match(/<meta name="description" content="([^"]*)">/)?.[1]);
    expect(readFileSync(join(repoRoot, '.homeyignore'), 'utf8').split('\n')).toContain('website');
  });

  it('points crawlers at the sitemap of its address', () => {
    const files = crawlerFiles('https://example.com');
    expect(files['robots.txt']).toContain('Sitemap: https://example.com/sitemap.xml');
    expect(files['sitemap.xml']).toContain('<loc>https://example.com/</loc>');
    expect(Object.keys(crawlerFiles())).toEqual(['robots.txt']);
  });
});
