import { beforeEach, vi } from 'vitest';

// The app's requests (node-fetch) as the global `fetch`, which the tests stub. The tests with a real server unmock it.
vi.mock('../../lib/httpFetch.js', async importActual => ({
  ...await importActual<typeof import('../../lib/httpFetch.js')>(),
  httpFetch: (url: string, init: any) => fetch(url, init),
}));

// The Insights limiter is app-wide (module state): a busy Homey in one test mustn't pause the next one's reads.
// Imported here, not at the top: a static import would load `homey-api` before a test file's `vi.mock` of it.
beforeEach(async () => {
  (await import('../../lib/insightsLog.js')).resetInsightsLimit();
});
