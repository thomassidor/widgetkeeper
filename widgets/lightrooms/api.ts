import { lightRoutes } from '../../lib/lightRoutes.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

/** Lights by Room: Light Controls' service (`app.lights`), with each room's zone icon. */
export default {
  ...tileNameRoutes,

  ...tileStateRoute('Light rooms', async (app, ids) => {
    const lights = await app.lights.getState(ids);
    const zones = [...new Set(lights.flatMap(d => ('missing' in d || !d.zone ? [] : [d.zone.id])))];
    return { lights, zoneIcons: await app.lights.zoneIcons(zones) };
  }),

  ...lightRoutes('Light rooms'),
};
