import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

export default {
  ...tileNameRoutes,

  ...tileStateRoute('Sensor alarms', (app, ids) => app.sensorAlarms.getState(ids)),
};
