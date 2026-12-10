import type { App } from 'homey';
import { timeFormatRoutes } from '../../lib/timeFormat.js';
import type WidgetkeeperApp from '../../app.js';
import { logged, requireId } from '../../lib/widgetApi.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

type Homey = App['homey'];

export default {
  ...timeFormatRoutes,
  ...tileNameRoutes,

  /**
   * `deviceIds`: comma-separated. One entry per device, in order (`{id, missing: true}` for a deleted one). `open`: the
   * widget's Open capability, if any.
   */
  ...tileStateRoute('Locks', async (app, ids, query, homey) => ({ devices: await app.locks.getState(ids, query.open || null), language: homey.i18n.getLanguage() })),

  /** `{deviceId, capabilityId: 'locked' | 'garagedoor_closed', value}`. */
  async set({ homey, body }: {
    homey: Homey,
    body: { deviceId?: unknown, capabilityId?: unknown, value?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, 'Lock change failed:', async () => {
      await app.locks.set(requireId(body?.deviceId, 'deviceId'), body.capabilityId, body.value);
      return { ok: true };
    });
  },

  /** `{deviceId, capabilityId}`: opens (unlatches) a lock with the widget's Open capability. */
  async open({ homey, body }: {
    homey: Homey,
    body: { deviceId?: unknown, capabilityId?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, 'Lock open failed:', async () => {
      await app.locks.open(requireId(body?.deviceId, 'deviceId'), body.capabilityId);
      return { ok: true };
    });
  },
};
