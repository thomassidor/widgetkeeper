import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readGroups, readWidgets, renderIndex, repoRoot, siteFiles, siteImages } from '../website/build.mjs';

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
    expect(html).not.toMatch(/\{\{|<!-- widgets -->/);
    for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) expect(html, id).toContain(`id="${id}"`);
  });

  it('links each widget to its page on GitHub', async () => {
    const html: string = await renderIndex();
    for (const w of (await readWidgets()) as Widget[]) {
      expect(existsSync(join(repoRoot, `docs/widgets/${w.id}.md`)), w.id).toBe(true);
      expect(html).toMatch(new RegExp(`/blob/[\\w./-]+/docs/widgets/${w.id}\\.md"`));
    }
  });

  it('makes the social picture absolute for its address', async () => {
    const html: string = await renderIndex('https://example.com');
    expect(html).toContain('content="https://example.com/images/social.png"');
    expect(html).toContain('<link rel="canonical" href="https://example.com/">');
    expect(readFileSync(join(repoRoot, '.homeyignore'), 'utf8').split('\n')).toContain('website');
  });
});
