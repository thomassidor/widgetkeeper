import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: the value across and the value up over the same window (`parseChartRequests()` in lib/chartState.ts).
   * `{charts, language}`: `[x, y]`.
   */
  ...chartStateRoute('Scatter (XY)'),
};
