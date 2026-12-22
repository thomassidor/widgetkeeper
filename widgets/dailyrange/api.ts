import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { chartStateRoute } from '../../lib/chartState.js';

export default {
  ...timeFormatRoutes,
  /**
   * `charts`: the value over the span, up to 400 points (`~fine`; `parseChartRequests()` in lib/chartState.ts).
   * `{charts, language}`: `[value]`.
   */
  ...chartStateRoute('Min/Max'),
};
