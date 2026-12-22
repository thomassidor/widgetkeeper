import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: the value over today and over the last days (`parseChartRequests()` in lib/chartState.ts).
   * `{charts, language}`: `[today, past]`.
   */
  ...chartStateRoute('Daily Profile'),
};
