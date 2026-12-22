import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { tileShadowOf } from '../../lib/tileShadow.js';
import { idList, logged, logPerf, requireId } from '../../lib/widgetApi.js';

type Homey = App['homey'];

/** The tile counts the `count` setting offers; anything else is the default, 6. */
const COUNTS = [3, 6, 9];

/** Adaptive Shortcuts: the devices whose quick action is likely wanted now, with Device Quick Actions' state and trigger. */
export default {
  /**
   * `{state, ranked, enough, tileShadow}`: the pinned devices (`deviceIds`) and the ranked and shown (`shown`) ones as
   * Quick Actions reads them, the best `count` minus the pinned in order with why, and the app's Tile shadows, which
   * ride along (`lib/tileShadow.ts`).
   */
  async getState({ homey, query }: {
    homey: Homey,
    query: Record<string, string>,
  }) {
    const app = homey.app as WidgetkeeperApp;
    logPerf(app, 'Adaptive shortcuts', query);
    const count = COUNTS.includes(Number(query.count)) ? Number(query.count) : 6;
    const res = await logged(app, 'Adaptive shortcuts state failed:', () => app.adaptive.getState(idList(query.deviceIds), count, idList(query.shown)));
    return { ...res, tileShadow: tileShadowOf(homey) };
  },

  /** One device's quick action, as Device Quick Actions sets it. */
  async trigger({ homey, body }: {
    homey: Homey,
    body: { deviceId?: string, value?: unknown, capabilityId?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, () => `Adaptive shortcut failed, body: ${JSON.stringify(body)}`,
      async () => app.quickActions.trigger(requireId(body?.deviceId, 'deviceId'), body.value, body.capabilityId));
  },
};
