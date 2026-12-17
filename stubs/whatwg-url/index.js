'use strict';

// node-fetch 2 (homey-api's) requires whatwg-url, and with it tr46's 1.5 MB mapping table, but takes Node's own URL
// when there is one (`Url.URL || whatwgUrl.URL`): always, on the Homey. package.json's `overrides` puts this in its
// place, so the table isn't loaded (measured under Docker, 2026-12-17).
module.exports = { URL: globalThis.URL, URLSearchParams: globalThis.URLSearchParams };
