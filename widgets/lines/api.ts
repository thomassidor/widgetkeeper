import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: each value over the same window (`parseChartRequests()` in lib/chartState.ts). `{charts, language}`: one
   * entry per value.
   */
  ...chartStateRoute('Lines'),
};
