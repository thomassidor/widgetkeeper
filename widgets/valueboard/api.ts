import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  /** `deviceIds`: comma-separated; `values`: `all`, else the readings only. */
  ...tileStateRoute('Value board', (app, ids, query) => app.valueBoard.getState(ids, query.values === 'all' ? 'all' : 'readings')),
};
