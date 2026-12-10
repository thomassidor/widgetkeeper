import { idList } from '../../lib/widgetApi.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  /** `deviceIds` and `capabilityIds` (the columns, in order): comma-separated. */
  ...tileStateRoute('Value matrix', (app, ids, query) => app.valueMatrix.getState(ids, idList(query.capabilityIds))),
};
