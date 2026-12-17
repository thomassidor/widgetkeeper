import { afterEach, describe, expect, it } from 'vitest';
import { heapSample, packageOf, startHeapSampling, stopHeapSampling, summarize } from '../lib/heapSampling.js';

const node = (functionName: string, url: string, selfSize: number, children: any[] = []) => ({ callFrame: { functionName, url, lineNumber: 9 }, selfSize, children });

describe('heap sampling', () => {
  afterEach(() => stopHeapSampling());

  it('names a script\'s package', () => {
    expect(packageOf('')).toBe('(native)');
    expect(packageOf('node:internal/deps/undici/undici')).toBe('node');
    expect(packageOf('file:///app/lib/ValueService.js')).toBe('app');
    expect(packageOf('file:///app/node_modules/homey-api/lib/Util.js')).toBe('homey-api');
    expect(packageOf('/node_modules/homey/node_modules/@scope/pkg/index.js')).toBe('@scope/pkg');
  });

  it('counts live bytes by package, by the allocating function and by the app\'s nearest function on the stack', () => {
    const head = node('(root)', '', 0, [
      node('getState', 'file:///app/lib/ValueService.js', 1e6, [
        node('call', 'file:///app/node_modules/homey-api/lib/HomeyAPI/HomeyAPIV3/Manager.js', 2e6, [node('parse', '', 3e6)]),
      ]),
      node('onMessage', '/node_modules/homey/lib/Client.js', 4e6),
    ]);
    const s = summarize(head);
    expect(s.totalMb).toBe(10);
    expect(s.byPackage).toEqual({ homey: 4, '(native)': 3, 'homey-api': 2, app: 1 });
    expect(s.byAppFunction).toEqual({ 'getState lib/ValueService.js:10': 6, '(none of the app\'s on the stack)': 4 });
    expect(s.byAppFile['lib/ValueService.js']).toBe(6);
    expect(s.bySite['parse :10']).toBe(3);
    expect(Object.keys(s.bySite)[0]).toBe('onMessage homey/lib/Client.js:10');
  });

  it('says it\'s off until started, then gives a profile', async () => {
    expect(await heapSample()).toMatch(/^off/);
    expect(startHeapSampling()).toBe(true);
    const kept = Array.from({ length: 20000 }, (_, i) => ({ i, text: `kept ${i}` }));
    const sample = await heapSample() as Record<string, any>;
    expect(sample.totalMb).toBeGreaterThan(0);
    expect(sample.byPackage).toBeTypeOf('object');
    expect(kept).toHaveLength(20000);
  });
});
