import type { App } from 'homey';
import { timeFormatRoutes } from '../../lib/timeFormat.js';
import type WidgetkeeperApp from '../../app.js';
import { logged, logPerf } from '../../lib/widgetApi.js';

type Homey = App['homey'];

export default {
  ...timeFormatRoutes,
  async getForecast({ homey, query }: {
    homey: Homey,
    query: Record<string, string>,
  }) {
    const app = homey.app as WidgetkeeperApp;
    logPerf(app, 'Weather', query);
    const ahead = Number(query.hours); // only a time span past the default 36 hours asks
    return logged(app, 'Weather forecast failed:', () => (ahead > 0 ? app.weather.getForecast(ahead) : app.weather.getForecast()));
  },
};
