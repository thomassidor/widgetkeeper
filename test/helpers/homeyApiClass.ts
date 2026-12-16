// What `lib/homeyApi.ts` imports, in the tests (vitest.config.ts' alias): the index's class, so a test file's
// `vi.mock('homey-api', …)` still replaces it.
import { HomeyAPI } from 'homey-api';

export default HomeyAPI;
