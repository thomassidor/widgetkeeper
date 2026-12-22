import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: the value's window (`parseChartRequests()` in lib/chartState.ts).
   * `{charts, language}`: one entry.
   */
  ...chartStateRoute('Gauge'),
};
