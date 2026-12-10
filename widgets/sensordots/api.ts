import { timeFormatRoutes } from '../../lib/timeFormat.js';
import { STATE_ALARMS, type SensorAlarm } from '../../lib/SensorAlarmService.js';
import { tileNameRoutes, tileStateRoute } from '../../lib/TileNameService.js';

/**
 * The alarms a dot shows: Sensor Alarms' states (motion, presence, contact and camera detections) and vibration
 * (wk-049: the Aqara lumi.vibration.aq1). Not `state`, since Sensor Alarms counts vibration as an alarm.
 */
export const ACTIVITY_CAPS = [...STATE_ALARMS, 'alarm_vibration'];

/** A device's alarms that are activity, sub-capabilities (`alarm_vibration.x`) included. */
export function activityAlarms(alarms: SensorAlarm[]): SensorAlarm[] {
  return alarms.filter(a => ACTIVITY_CAPS.includes(a.capabilityId.split('.')[0]));
}

export default {
  ...timeFormatRoutes,
  ...tileNameRoutes,
  /** Sensor Alarms' state, with only the motion, presence, contact, vibration and camera detections of each device. */
  ...tileStateRoute('Sensor dots', async (app, ids, query, homey) => {
    const devices = await app.sensorAlarms.getState(ids);
    return {
      devices: devices.map(d => ('missing' in d ? d : { ...d, alarms: activityAlarms(d.alarms) })),
      language: homey.i18n.getLanguage(),
    };
  }),
};
