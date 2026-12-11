import type Homey from 'homey';
import { getAppApi } from './appApi.js';
import DeviceTracker, { type TrackedEntry, offlineFlag } from './DeviceTracker.js';
import { fetchSvgIcon } from './deviceIcon.js';
import { deviceNamer } from './deviceNames.js';
import { isActionable, quickActionId } from './QuickActionService.js';
import Timings from './Timings.js';

export const PANEL_STATE_EVENT = 'devicepanel:state';

/** The standard capabilities the state line reads, in its order (a vacuum's state, the charging state, the battery). */
export const STATUS_CAPS = ['vacuumcleaner_state', 'battery_charging_state', 'measure_battery'];

type Choice = { id: string, title: string };

/** A button: a settable boolean the device's sheet shows. `toggle` (`onoff`) is lit while on; any other only flashes. */
export type PanelAction = { id: string, title: string, icon: string | null, value: unknown, toggle: boolean };
/** A picker: a settable list (enum) the device's sheet shows, with at least two choices. */
export type PanelPicker = { id: string, title: string, icon: string | null, value: unknown, values: Choice[] };
/** A value of the state line (`STATUS_CAPS`); `values` for a list's titles. */
export type PanelStatus = { id: string, value: unknown, units: string | null, values?: Choice[] };
/** An alarm (`alarm_*`), sent whether on or not, so a realtime change can turn it on. */
export type PanelAlarm = { id: string, title: string, value: unknown };

export type PanelDevice =
  | {
    id: string, name: string, icon: string | null, quickAction: string | null,
    actions: PanelAction[], pickers: PanelPicker[], status: PanelStatus[], alarms: PanelAlarm[], offline?: true,
  }
  | { id: string, missing: true };

type Parts = Omit<Extract<PanelDevice, { actions: unknown }>, 'id' | 'name' | 'icon' | 'offline'>;
type Tracked = TrackedEntry & Parts;

const base = (id: string) => id.split('.')[0];
const titleOf = (cap: any, id: string) => (typeof cap?.title === 'string' && cap.title.trim() ? cap.title.trim() : id);
const choicesOf = (cap: any): Choice[] => (Array.isArray(cap?.values) ? cap.values : [])
  .filter((v: any) => v && v.id != null)
  .map((v: any) => ({ id: String(v.id), title: typeof v.title === 'string' && v.title.trim() ? v.title.trim() : String(v.id) }));

/**
 * The capabilities of the device's sheet in its order: those of `ui.components` (Homey's own list for the sheet), else
 * (an older Homey, a driver without it) every capability. A maintenance button (`maintenanceAction`) is never on it.
 */
function sheetCaps(device: any): string[] {
  const caps = device?.capabilitiesObj || {};
  const components = device?.ui?.components;
  const ids: string[] = Array.isArray(components) && components.length
    ? components.flatMap((c: any) => (Array.isArray(c?.capabilities) ? c.capabilities : []))
    : (device?.capabilities || Object.keys(caps));
  return [...new Set(ids)].filter(id => caps[id] && !caps[id].maintenanceAction);
}

/** The device's buttons (the quick action first, then the sheet's order) and pickers, without icons. */
export function panelParts(device: any) {
  const caps = device?.capabilitiesObj || {};
  const sheet = sheetCaps(device);
  const quick = quickActionId(device);
  // An alarm is never a button, even where a driver left it settable.
  const actionIds = sheet.filter(id => isActionable(caps[id]) && !base(id).startsWith('alarm_'));
  if (quick && actionIds.includes(quick)) actionIds.splice(actionIds.indexOf(quick), 1), actionIds.unshift(quick);
  const pickerIds = sheet.filter(id => caps[id].type === 'enum' && caps[id].setable !== false && choicesOf(caps[id]).length >= 2);
  const ids: string[] = device?.capabilities || Object.keys(caps);
  const statusIds = STATUS_CAPS.map(s => ids.find(id => base(id) === s && caps[id] && caps[id].getable !== false)).filter((id): id is string => !!id);
  const alarmIds = ids.filter(id => base(id).startsWith('alarm_') && caps[id]?.type === 'boolean' && caps[id].getable !== false);
  return { quick: quick && actionIds.includes(quick) ? quick : null, actionIds, pickerIds, statusIds, alarmIds };
}

function read(device: any, t: Parts) {
  const caps = device?.capabilitiesObj || {};
  const value = (id: string) => caps[id]?.value ?? null;
  for (const a of t.actions) { a.value = value(a.id); a.title = titleOf(caps[a.id], a.id); }
  for (const p of t.pickers) { p.value = value(p.id); p.title = titleOf(caps[p.id], p.id); p.values = choicesOf(caps[p.id]); }
  for (const s of t.status) s.value = value(s.id);
  for (const a of t.alarms) { a.value = value(a.id); a.title = titleOf(caps[a.id], a.id); }
}

/**
 * Device Panel: one device as its sheet in Homey's app has it: a button for each settable on/off or button capability,
 * its lists (pickers), a state line (a vacuum's state, the battery) and its alarms. Kept live per device.
 */
export default class DevicePanelService {

  private tracker: DeviceTracker<Tracked>;

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void, // errors and warnings: always kept
    private debug: (...args: any[]) => void = () => {}, // routine detail: only with the `debugLog` setting on
  ) {
    this.tracker = new DeviceTracker<Tracked>({
      homey,
      debug,
      what: 'Device panel',
      // Another set of buttons, pickers, state or alarms tracks the device again.
      signature: (device) => {
        const p = panelParts(device);
        return [p.quick, p.actionIds, p.pickerIds, p.statusIds, p.alarmIds].map(x => [].concat(x as any).join(',')).join('|');
      },
      create: async (device, api, tm) => {
        const caps = device.capabilitiesObj || {};
        const p = panelParts(device);
        const icon = (id: string) => tm.time('capability icons', () => fetchSvgIcon(api, caps[id]?.iconObj, `${device.name} ${id}`, this.log));
        const [actionIcons, pickerIcons] = await Promise.all([Promise.all(p.actionIds.map(icon)), Promise.all(p.pickerIds.map(icon))]);
        const parts: Parts = {
          quickAction: p.quick,
          actions: p.actionIds.map((id, i) => ({ id, title: id, icon: actionIcons[i], value: null, toggle: base(id) === 'onoff' })),
          pickers: p.pickerIds.map((id, i) => ({ id, title: id, icon: pickerIcons[i], value: null, values: [] })),
          status: p.statusIds.map(id => ({ id, value: null, units: typeof caps[id]?.units === 'string' ? caps[id].units : null, ...(caps[id]?.type === 'enum' ? { values: choicesOf(caps[id]) } : {}) })),
          alarms: p.alarmIds.map(id => ({ id, title: id, value: null })),
        };
        read(device, parts);
        return parts;
      },
      listen: (t, device) => {
        const all = [...t.actions, ...t.pickers, ...t.status, ...t.alarms];
        this.debug(`Tracking device panel of ${device.name} (${t.key}): ${all.map(x => x.id).join(', ') || 'nothing'}`);
        return all.map(x => device.makeCapabilityInstance(x.id, (value: unknown) => {
          x.value = value;
          this.homey.api.realtime(PANEL_STATE_EVENT, { deviceId: t.key, capabilityId: x.id, value });
        }));
      },
      refresh: (t, device) => { read(device, t); },
      label: t => `device panel of ${t.name}`,
      iconLog: log,
    });
  }

  start() {
    this.tracker.start();
  }

  async stop() {
    this.tracker.stop();
  }

  /** One entry per device, in the order asked for (the widget asks for one). A deleted device doesn't fail the others. */
  async getState(deviceIds: string[]): Promise<PanelDevice[]> {
    const tm = new Timings();
    const show = await deviceNamer(this.homey, tm, this.log, 'Device panel');
    const copy = <T extends object>(list: T[]) => list.map(x => ({ ...x }));
    const out = await this.tracker.each(deviceIds, tm, this.log, 'Device panel device', async (t, id): Promise<PanelDevice> => ({
      id, name: show(t.name, t.zone), icon: t.icon ?? null, quickAction: t.quickAction,
      actions: copy(t.actions), pickers: copy(t.pickers), status: copy(t.status), alarms: copy(t.alarms), ...offlineFlag(t),
    }));
    this.debug(`Device panel state for ${deviceIds.length} devices: ${tm.summary()}`);
    return out;
  }

  /**
   * Sets one of the panel's capabilities, and nothing else: a button (`true`; `onoff` takes the value sent) or a picker
   * (one of its choices).
   */
  async set(deviceId: string, capabilityId: string, value: unknown) {
    const api = await getAppApi(this.homey);
    const device = await api.devices.getDevice({ id: deviceId, $cache: false });
    const p = panelParts(device);
    let v: unknown;
    if (p.actionIds.includes(capabilityId)) {
      v = base(capabilityId) === 'onoff' ? value : true;
      if (typeof v !== 'boolean') throw new Error(`Invalid value ${JSON.stringify(value)}`);
    } else if (p.pickerIds.includes(capabilityId)) {
      const choice = choicesOf(device.capabilitiesObj[capabilityId]).find(c => c.id === String(value));
      if (!choice) throw new Error(`Invalid value ${JSON.stringify(value)} for ${capabilityId}`);
      // The choice's id as the device has it (a number stays a number).
      v = device.capabilitiesObj[capabilityId].values.find((c: any) => String(c.id) === choice.id).id;
    } else {
      throw new Error(`${device.name} has no button or list ${capabilityId}`);
    }
    await device.setCapabilityValue({ capabilityId, value: v });
    this.debug(`Device panel ${device.name}: ${capabilityId}=${JSON.stringify(v)}`);
  }

  /** For Diagnostics: what each tracked device's panel has. */
  describe() {
    return [...this.tracker.values()].map(t => ({
      device: t.key, quickAction: t.quickAction, actions: t.actions.map(a => a.id), pickers: t.pickers.map(p => p.id),
      status: t.status.map(s => s.id), alarms: t.alarms.map(a => a.id),
    }));
  }

}
