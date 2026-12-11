import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';
import { logged, requireId } from '../../lib/widgetApi.js';

type Homey = App['homey'];

export default {
  ...tileNameRoutes,

  /** `deviceIds`: comma-separated (the widget sends its one device). Its buttons, lists, state line and alarms. */
  ...tileStateRoute('Device panel', (app, ids) => app.devicePanel.getState(ids)),

  /** `{deviceId, capabilityId, value}`: presses one of the panel's buttons, switches its on/off or picks from a list. */
  async set({ homey, body }: { homey: Homey, body: { deviceId?: string, capabilityId?: string, value?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, () => `Device panel change failed, body: ${JSON.stringify(body)}`, async () => {
      await app.devicePanel.set(requireId(body?.deviceId, 'deviceId'), requireId(body?.capabilityId, 'capabilityId'), body.value);
      return { ok: true };
    });
  },
};
