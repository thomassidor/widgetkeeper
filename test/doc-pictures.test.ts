import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const MAIN = 'https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/';
const files = (dir: string, ext: string) => readdirSync(dir).filter(f => f.endsWith(ext)).map(f => join(dir, f));

/** The pictures a page shows: `<img src>`, `srcset` and Markdown's `![…](…)`, as paths in the repo. */
function pictures(page: string): string[] {
  const text = readFileSync(page, 'utf8');
  return [...text.matchAll(/(?:<img\b[^>]*?\ssrc="|srcset="|!\[[^\]]*\]\()([^"\s)]+\.(?:png|jpe?g|webp|svg))/g)]
    .map(([, src]) => (src.startsWith(MAIN) ? src.slice(MAIN.length) : src))
    .filter(src => !/^(?:https?:|data:|\/)/.test(src))
    .map(src => (src.startsWith('docs/') ? src : join(dirname(page), src)));
}

describe('pictures in the docs', () => {
  const pages = ['README.md', ...files('docs', '.md'), ...files('docs/widgets', '.md'),
    ...files('dev', '.html').filter(f => /whats-(?:new|next)/.test(f))];

  it('are all there', () => {
    const missing = pages.flatMap(page => pictures(page).filter(src => !existsSync(src)).map(src => `${page}: ${src}`));
    expect(pictures('README.md').length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  it('are WebP where every re-render commits a new copy: the posters, showcase and web views', () => {
    const png = [...files('docs', '.png'), ...files('docs/showcase', '.png'), ...files('docs/web', '.png')];
    expect(png).toEqual([]);
  });
});
