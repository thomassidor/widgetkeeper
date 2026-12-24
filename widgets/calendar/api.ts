import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { logged } from '../../lib/widgetApi.js';

type Homey = App['homey'];

export default {
  ...timeFormatRoutes,

  /**
   * `{feeds, from, to, timeZone}`: the events of the widget's feeds (their addresses, at most 10) from `from` through `to`
   * (`YYYY-MM-DD`, days in `timeZone`, the zone the widget draws its days in; the Homey's without one). A POST, so a calendar's secret address is never in a request's address. A feed that can't be read
   * says why in `feeds`; the failure log never holds the addresses.
   */
  async getEvents({ homey, body }: { homey: Homey, body: { feeds?: unknown, from?: unknown, to?: unknown, timeZone?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, `Calendar events failed (${body?.from}–${body?.to}):`, () => app.calendar.getEvents(body?.feeds, body?.from, body?.to, body?.timeZone));
  },
};
