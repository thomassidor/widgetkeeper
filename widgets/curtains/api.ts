import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { logged, requireId } from '../../lib/widgetApi.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

type Homey = App['homey'];

export default {
  ...tileNameRoutes,

  ...tileStateRoute('Curtains', (app, ids) => app.curtains.getState(ids)),

  async set({ homey, body }: {
    homey: Homey,
    body: { deviceId?: string, action?: unknown, position?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, () => `Curtain change failed, body: ${JSON.stringify(body)}`, async () => {
      await app.curtains.set(requireId(body?.deviceId, 'deviceId'), { action: body.action, position: body.position });
      return { ok: true };
    });
  },
};
