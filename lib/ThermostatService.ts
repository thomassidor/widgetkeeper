import type Homey from 'homey';
import { getAppApi } from './appApi.js';
import { hintRow, listDevicesWhere, matches, type AutocompleteItem } from './autocomplete.js';
import { capabilityValues, describeCapability } from './capabilities.js';
import DeviceTracker, { isTransientError, type TrackedEntry, offlineFlag } from './DeviceTracker.js';
import { temperatureShower } from './temperatureUnit.js';
import Timings from './Timings.js';

const CONFIRM_TIMEOUT = 4000; // wait for a value to be reported before sending the next
const CONFIRM_POLL = 300;
const BASE_CAPS = ['onoff', 'target_temperature', 'thermostat_mode', 'measure_temperature'];

export const STATE_EVENT = 'thermostat:state';

type CapInfo = {
  title: string,
  units: string | null,
  values: { id: string, title: string }[] | null, // enum capabilities only
  setable: boolean, // the controls panel offers only these
  min: number | null, // a number's range and step (the panel's target temperature)
  max: number | null,
  step: number | null,
};

type ThermostatState = {
  name: string,
  /** The device's zone id, for the Device names setting's *Leave out the room* (not sent on to the widget). */
  zone: string | null,
  icon: string | null, // the device's icon as an SVG data URL (the widget uses it as a mask)
  values: Record<string, unknown>,
  caps: Record<string, CapInfo>,
  offline?: true,
};

export type CapValue = { capabilityId: string, value: unknown };

/** A preset option: a value to set (`capabilityId`, `value`), or none (`Don't change`). */
type PresetOption = { name: string, capabilityId?: string, value?: unknown };

type Tracked = TrackedEntry & {
  icon: string | null,
  values: Record<string, unknown>,
  caps: Record<string, CapInfo>,
};

/** Capabilities a shortcut can set: the thermostat basics plus every settable enum (mode, fan, swing…). */
function relevantCaps(device: any): string[] {
  const obj = device.capabilitiesObj || {};
  return (device.capabilities as string[] || []).filter(id => BASE_CAPS.includes(id)
    || (obj[id]?.type === 'enum' && obj[id]?.setable !== false));
}

/** A device the thermostat widget can use (the same ones its device setting lists). */
export function isThermostat(device: any): boolean {
  return !!(device?.capabilities?.includes('target_temperature') || device?.capabilities?.includes('thermostat_mode'));
}

function capInfo(cap: any, id: string): CapInfo {
  const { title, units, min, max } = describeCapability(cap, id);
  const step = typeof cap?.step === 'number' && cap.step > 0 ? cap.step : null;
  // Any values list, not only an enum's: describeCapability() keeps them for `type: 'enum'` alone.
  return { title, units, values: capabilityValues(cap), setable: cap?.setable !== false, min, max, step };
}

/** The capabilities and values of the ones a shortcut can set, read into the entry. */
function readState(t: Tracked, device: any) {
  for (const id of relevantCaps(device)) {
    const cap = device.capabilitiesObj[id];
    t.caps[id] = capInfo(cap, id);
    t.values[id] = cap?.value ?? null;
  }
}

/** A tracked device that can no longer be read. */
class MissingError extends Error {
  constructor(readonly reason: unknown) { super('Device unavailable'); }
}

/** Whether a newer apply takes over all of this one, or (with an id) at least that value. */
type Superseded = (capabilityId?: string) => boolean;

export default class ThermostatService {

  private tracker: DeviceTracker<Tracked>;
  /** Per device while something is applied: the last apply's number, the last preset's, each setting's last control's, and the end of the queue. */
  private applying = new Map<string, { gen: number, preset: number, controls: Record<string, number>, done: Promise<void> }>();

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void, // errors and warnings: always kept
    private debug: (...args: any[]) => void = () => {}, // routine detail: only with the `debugLog` setting on
  ) {
    // An open widget keeps its entry alive indefinitely, so each request re-reads the device: a rename, changed
    // capabilities or a deleted device would otherwise never show.
    this.tracker = new DeviceTracker<Tracked>({
      homey,
      debug,
      what: 'Thermostat capabilities',
      signature: device => (isThermostat(device) ? relevantCaps(device).join() : 'not a thermostat'),
      create: async (device) => {
        this.assertThermostat(device);
        const t = { values: {}, caps: {} };
        readState(t as Tracked, device);
        return t;
      },
      listen: (t, device) => {
        const ids = Object.keys(t.caps);
        this.debug(`Tracking thermostat ${device.name} (${t.key}):`,
          ids.map(id => `${id}=${JSON.stringify(t.values[id])}${t.caps[id].values ? ` [${t.caps[id].values!.map(v => v.id).join('|')}]` : ''}`).join(', '));
        return ids.map(id => device.makeCapabilityInstance(id, (value: unknown) => {
          t.values[id] = value;
          this.homey.api.realtime(STATE_EVENT, { deviceId: t.key, capabilityId: id, value });
        }));
      },
      refresh: (t, device) => readState(t, device),
      label: t => t.name,
      iconLog: log,
      readError: err => new MissingError(err),
    });
  }

  start() {
    this.tracker.start();
  }

  async stop() {
    this.tracker.stop();
  }
  /** The widget API may only touch thermostat-like devices (the same ones the device setting lists). */
  private assertThermostat(device: any) {
    if (!isThermostat(device)) throw new Error(`${device?.name ?? 'Device'} is not a thermostat`);
  }

  /**
   * The device's state, or `missing` when it can't be read (e.g. deleted), whether it was tracked or not yet (after a
   * restart or the idle drop). Homey busy or slow throws, so the widget keeps its buttons.
   */
  async getState(deviceId: string): Promise<ThermostatState | { missing: true }> {
    const tm = new Timings();
    let t: Tracked;
    try {
      t = await this.tracker.current(deviceId, tm);
    } catch (err) {
      if (!(err instanceof MissingError) && isTransientError(err)) throw err;
      this.log(`Thermostat ${deviceId} unavailable:`, err instanceof MissingError ? err.reason : err);
      return { missing: true };
    }
    this.debug(`Thermostat state ${t.name}: ${tm.summary()}`);
    return { name: t.name, zone: t.zone, icon: t.icon, values: { ...t.values }, caps: t.caps, ...offlineFlag(t) };
  }

  /**
   * Sets the values one at a time, in the order given (the widget sends mode before temperature
   * and fan), except that `onoff=true` goes first and `onoff=false` last. Some drivers validate a
   * value against the current mode (e.g. allowed fan speeds), so after each value it waits until
   * the device reports it before sending the next one. Values the device already has are skipped.
   *
   * Applies to one device run one at a time. A newer preset supersedes an older apply that is still
   * running: the older one stops before its next value, so two presets' values never interleave. A newer
   * `control` (one setting changed in the controls panel) only replaces an older value of the same setting.
   */
  async apply(deviceId: string, values: CapValue[], { control = false } = {}) {
    let queue = this.applying.get(deviceId);
    if (!queue) this.applying.set(deviceId, queue = { gen: 0, preset: 0, controls: {}, done: Promise.resolve() });
    const q = queue;
    const gen = ++q.gen;
    if (control) for (const v of values) q.controls[v.capabilityId] = gen;
    else q.preset = gen;
    const superseded: Superseded = id => q.preset > gen || (id !== undefined && q.controls[id] > gen);
    const run = q.done.then(() => this.applyNow(deviceId, values, superseded));
    q.done = run.then(() => {}, () => {});
    try {
      await run;
    } finally {
      if (q.gen === gen) this.applying.delete(deviceId);
    }
  }

  private async applyNow(deviceId: string, values: CapValue[], superseded: Superseded) {
    if (superseded() || (values.length && values.every(v => superseded(v.capabilityId)))) return;
    const api = await getAppApi(this.homey);
    const device = await api.devices.getDevice({ id: deviceId, $cache: false });
    this.assertThermostat(device);
    const obj = device.capabilitiesObj || {};
    const allowed = relevantCaps(device);
    this.debug(`Apply requested for ${device.name}:`, JSON.stringify(values));
    for (const v of values) {
      if (!obj[v.capabilityId]) throw new Error(`${device.name} has no ${v.capabilityId} capability (it has ${Object.keys(obj).join(', ')})`);
      if (!allowed.includes(v.capabilityId) || obj[v.capabilityId].setable === false) throw new Error(`${v.capabilityId} is not settable`);
    }
    const rank = (v: CapValue) => (v.capabilityId !== 'onoff' ? 1 : v.value ? 0 : 2);
    const ordered = [...values].sort((a, b) => rank(a) - rank(b));
    const current: Record<string, unknown> = {};
    for (const id of Object.keys(obj)) current[id] = obj[id]?.value;

    // `current` follows the device during the apply: a mode change can change other values too
    // (many aircons keep a setpoint per mode), so a value is only skipped if it's there right now.
    const sent: string[] = [];
    for (const [i, v] of ordered.entries()) {
      if (current[v.capabilityId] === v.value) continue;
      if (superseded()) {
        this.debug(`Apply to ${device.name} superseded by a newer one (after ${sent.join(', ') || 'nothing'})`);
        return;
      }
      if (superseded(v.capabilityId)) continue;
      try {
        await device.setCapabilityValue({ capabilityId: v.capabilityId, value: v.value });
      } catch (err) {
        this.log(`Setting ${v.capabilityId}=${JSON.stringify(v.value)} on ${device.name} failed (after ${sent.join(', ') || 'nothing'}):`, err);
        throw err;
      }
      sent.push(`${v.capabilityId}=${JSON.stringify(v.value)}`);
      if (i < ordered.length - 1) {
        const latest = await this.waitForValue(api, deviceId, v, superseded);
        for (const id of Object.keys(latest ?? {})) current[id] = latest![id]?.value;
      }
    }
    this.debug(`Applied to ${device.name}:`, sent.join(', ') || 'nothing to change');
  }

  /** Waits for the device to report the value. Returns the last capabilities read (null if none could be). */
  private async waitForValue(api: any, deviceId: string, v: CapValue, superseded: Superseded): Promise<Record<string, any> | null> {
    const until = Date.now() + CONFIRM_TIMEOUT;
    let latest: Record<string, any> | null = null;
    while (Date.now() < until) {
      if (superseded(v.capabilityId)) return latest;
      try {
        const d = await api.devices.getDevice({ id: deviceId, $cache: false });
        latest = d.capabilitiesObj ?? null;
        if (latest?.[v.capabilityId]?.value === v.value) return latest;
      } catch (err) { /* keep waiting */ }
      await new Promise(resolve => this.homey.setTimeout(resolve, CONFIRM_POLL));
    }
    this.log(`${v.capabilityId}=${JSON.stringify(v.value)} not confirmed within ${CONFIRM_TIMEOUT} ms, continuing`);
    return latest;
  }

  // ---------------------------------------------------------------- settings autocomplete

  listDevices(query: string): Promise<AutocompleteItem[]> {
    return listDevicesWhere(this.homey, query, isThermostat, { empty: this.homey.__('autocomplete.noThermostats') || 'No thermostats found' });
  }

  /** Every value of every settable enum capability, e.g. "Fan speed: Medium". */
  async listEnumOptions(deviceId: string | undefined, query: string): Promise<PresetOption[]> {
    const device = await this.getDeviceForSettings(deviceId);
    if ('hint' in device) return [device.hint];
    const items: PresetOption[] = [];
    for (const id of relevantCaps(device)) {
      const info = capInfo(device.capabilitiesObj[id], id);
      for (const v of info.values || []) {
        items.push({ name: `${info.title}: ${v.title}`, capabilityId: id, value: v.id });
      }
    }
    return this.withUnchanged(query, items.filter(i => matches(query, i.name)));
  }

  /** Target temperatures within the capability's range and step. */
  async listTemperatures(deviceId: string | undefined, query: string): Promise<PresetOption[]> {
    const device = await this.getDeviceForSettings(deviceId);
    if ('hint' in device) return [device.hint];
    const cap = device.capabilitiesObj?.target_temperature;
    if (!cap) return [this.unchanged()];
    const min = typeof cap.min === 'number' ? cap.min : 16;
    const max = typeof cap.max === 'number' ? cap.max : 30;
    const step = typeof cap.step === 'number' && cap.step > 0 ? cap.step : 0.5;
    const units = typeof cap.units === 'string' && cap.units ? cap.units : '°C';
    // Named in the app's temperature unit; the value stays the device's own (a preset sets and matches it).
    const temps = temperatureShower(this.homey);
    const shownUnits = temps.cap({ units }).units;
    const numberFmt = (v: number) => String(Math.round(v * 10) / 10);
    const items: PresetOption[] = [];
    // Every value (a fine step has hundreds), then the search; the list's cap (`finishList()`) comes after that, so any
    // setpoint can be found by typing it.
    for (let v = min; v <= max + 1e-9 && items.length < 5000; v += step) {
      const value = Math.round(v * 100) / 100;
      items.push({ name: `${numberFmt(temps.value(units, value))} ${shownUnits}`, capabilityId: 'target_temperature', value });
    }
    return this.withUnchanged(query, items.filter(i => matches(query, i.name)));
  }

  private unchanged(): PresetOption {
    return { name: this.homey.__('thermostat.unchanged') || "Don't change" };
  }

  /** `Don't change` first, as `None` is: left out when the query doesn't match it. */
  private withUnchanged(query: string, items: PresetOption[]): PresetOption[] {
    const unchanged = this.unchanged();
    return matches(query, unchanged.name) ? [unchanged, ...items] : items;
  }

  /** The device a button's options are read from, or the row that says why there's none. */
  private async getDeviceForSettings(deviceId: string | undefined): Promise<any> {
    const says = (text: string) => ({ hint: hintRow(this.unchanged().name, text) });
    if (!deviceId || deviceId === 'none') return says(this.homey.__('autocomplete.pickThermostat') || 'Pick a thermostat first');
    const api = await getAppApi(this.homey);
    try {
      return await api.devices.getDevice({ id: deviceId });
    } catch (err) {
      if (isTransientError(err)) throw err;
      return says(this.homey.__('autocomplete.deviceNotFound') || 'Device not found');
    }
  }

}
