import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  /** `deviceIds`: comma-separated. */
  ...tileStateRoute('Room health', (app, ids) => app.roomHealth.getState(ids)),
};
