import { lightRoutes } from '../../lib/lightRoutes.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  ...tileStateRoute('Lights', (app, ids) => app.lights.getState(ids)),

  ...lightRoutes('Light'),
};
