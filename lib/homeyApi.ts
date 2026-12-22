// homey-api's `HomeyAPI` class by its own file, not the package's index: the index also loads Athom's nineteen cloud
// APIs, the cloud and Homey Pro 2016–2019 (V2) classes and `jsonwebtoken`, about 1.2 MB of heap the app never uses
// (measured 2026-12-16; `HomeyAPI.js` loads the class for this Homey's platform when an API is made, V2 too).
import HomeyAPI from 'homey-api/lib/HomeyAPI/HomeyAPI.js';

// Its socket.io client (engine.io-client) looks for a global `WebSocket` when it's loaded, with the first API made, and
// just looking makes Node load undici: ~3 MB (`lib/httpFetch.ts`). Without one it uses `ws`, its own dependency, as it
// did before Node had one. Deleted, as even reading its descriptor to put it back loads it; the app has no other use of it.
Reflect.deleteProperty(globalThis, 'WebSocket');

export { HomeyAPI };
