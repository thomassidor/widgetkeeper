import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { tileShadowOf } from '../../lib/tileShadow.js';
import { idList, keyResult, logged, logPerf, requireId } from '../../lib/widgetApi.js';

type Homey = App['homey'];

export default {
  /**
   * `zones`: the picked rooms (zone ids, comma-separated; none: every room with Moods). `{state, tileShadow}`: each
   * room with its Moods (`LightService.moodRooms()`), and the app's Tile shadows, which ride along (`lib/tileShadow.ts`).
   */
  async getState({ homey, query }: {
    homey: Homey,
    query: Record<string, string>,
  }) {
    const app = homey.app as WidgetkeeperApp;
    logPerf(app, 'Moods', query);
    const state = await logged(app, 'Moods state failed:', () => app.lights.moodRooms(idList(query.zones)));
    return { state, tileShadow: tileShadowOf(homey) };
  },

  /** `{id}`: starts the Mood through the personal API key: `{ok: false, reason}` without a usable one. */
  async setMood({ homey, body }: {
    homey: Homey,
    body: { id?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    const id = requireId(body?.id, 'id');
    return keyResult(app, 'Could not start the mood', () => app.lights.setMood(id));
  },
};
