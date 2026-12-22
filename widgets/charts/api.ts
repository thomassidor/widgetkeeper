import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: comma-separated chart requests (`parseChartRequests()` in lib/chartState.ts), one per series: its value
   * over the window it draws. `{charts, language}`: one entry per series, in order.
   */
  ...chartStateRoute('History'),
};
