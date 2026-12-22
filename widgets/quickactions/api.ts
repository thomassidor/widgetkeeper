import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { logged, requireId } from '../../lib/widgetApi.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

type Homey = App['homey'];

export default {
  ...tileNameRoutes,

  ...tileStateRoute('Quick actions', (app, ids) => app.quickActions.getState(ids)),

  async trigger({ homey, body }: {
    homey: Homey,
    body: { deviceId?: string, value?: unknown, capabilityId?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, () => `Quick action failed, body: ${JSON.stringify(body)}`,
      async () => app.quickActions.trigger(requireId(body?.deviceId, 'deviceId'), body.value, body.capabilityId));
  },
};
