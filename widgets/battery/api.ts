import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  /** `deviceIds`: comma-separated. Each picked device's battery level or low alarm. */
  ...tileStateRoute('Batteries', (app, ids) => app.battery.getState(ids)),
};
