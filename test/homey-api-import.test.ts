import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('homey-api', () => {
  it('is only loaded through lib/homeyApi.ts, which skips the package\'s index (1.2 MB of heap)', () => {
    const files = ['app.ts', 'api.ts', ...readdirSync('lib').filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(f => `lib/${f}`),
      ...readdirSync('widgets').map(w => `widgets/${w}/api.ts`)].filter(f => existsSync(f));
    const loads = files.filter(f => /^import (?!type\b)[^;]*from 'homey-api'/m.test(readFileSync(f, 'utf8')));
    expect(loads).toEqual([]);
    expect(readFileSync('lib/homeyApi.ts', 'utf8')).toContain("from 'homey-api/lib/HomeyAPI/HomeyAPI.js'");
  });
});
