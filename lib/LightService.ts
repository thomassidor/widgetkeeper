import type Homey from 'homey';
import { getAppApi } from './appApi.js';
import { capValuesText, copyCaps, presentCaps, readCaps, type CapState } from './capabilities.js';
import DeviceTracker, { readZones, zoneRef, type TrackedEntry, offlineFlag } from './DeviceTracker.js';
import { byName, filterItems, hintRow, withNone, type AutocompleteItem } from './autocomplete.js';
import { fetchZoneIcon } from './deviceIcon.js';
import { roomNamer, shownName } from './deviceNames.js';
import PersonalApiKey from './PersonalApiKey.js';
import { sharedCache } from './sharedCache.js';
import Timings from './Timings.js';

export const LIGHTS_STATE_EVENT = 'lights:state';

/** The capabilities a light tile reads; it needs `dim` or `onoff` (a plug or a switch set to be a light). */
const LIGHT_CAPS = ['onoff', 'dim', 'light_temperature', 'light_hue', 'light_saturation', 'light_mode'] as const;

type LightCap = CapState;

/** A light in a Homey group device (`groupLights`), for the group's tile to show its lights' colours. */
export type LightMember = { id: string, caps: Record<string, LightCap> };

export type LightDevice =
  | { id: string, name: string, icon: string | null, zone: { id: string, name: string } | null, caps: Record<string, LightCap>, groupLights?: LightMember[], offline?: true }
  | { id: string, missing: true };

/** Homey's own group devices (Devices → New group): one light over others, listed in `settings.deviceIds`. */
export const GROUP_DRIVER = 'homey:virtualdrivergroup:driver';

/** A Homey group device's lights, or null for any other device. */
function groupMembers(device: any): string[] | null {
  if (device?.driverId !== GROUP_DRIVER) return null;
  const ids = device.settings?.deviceIds;
  return Array.isArray(ids) ? ids.filter((id: unknown): id is string => typeof id === 'string' && id !== device.id) : [];
}

/** A colour a Mood gives one of its lights: a hue and saturation (0–1), or a colour temperature (0 = cool). */
type MoodColor = { hue: number, saturation: number } | { temperature: number };

/** A Homey Mood of a room, for the Light Controls palette (`palette: moods`). */
export type LightMood = { id: string, name: string, zone: string, colors: MoodColor[] };

/** A room's Moods, for the Moods widget: the room as the widgets name it, its Moods by name. */
export type MoodRoom = { zone: { id: string, name: string }, moods: { id: string, name: string, colors: MoodColor[] }[] };

/**
 * How long a group member that isn't a light (no `dim` or `onoff`) or is a group itself is left out before it's read
 * again: it would otherwise be read (and throw, or be tracked for nothing) on every `/state`.
 */
const MEMBER_SKIP_MS = 10 * 60e3;

/** How long the Moods read is shared: the widgets ask after every `/state`. */
const MOODS_CACHE_MS = 60e3;
/** And let go this long after it came in (the widgets ask again within their 5-min refresh, or not at all). */
const MOODS_KEEP_MS = 2 * 60e3;
/** At most this many colours per Mood (the pill's dot). */
const MOOD_COLORS = 4;

export type LightChange = { dim?: unknown, onoff?: unknown, temperature?: unknown, hue?: unknown, saturation?: unknown };

type Tracked = TrackedEntry & {
  icon: string | null,
  /** A Homey group device's lights (`groupMembers()`), or null. */
  members: string[] | null,
  caps: Record<string, LightCap>,
  /** The last brightness above 0, to turn a light without `onoff` back on. */
  lastDim: number,
};

const unit = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/**
 * The colours a Mood gives its lights (each device's stored `state`, keyed by capability), for the pill's dot:
 * a light it turns off has none, and a light in colour mode (or without a temperature) gives its hue.
 */
function moodColors(mood: any): MoodColor[] {
  const out: MoodColor[] = [];
  for (const { state } of Object.values<any>(mood?.devices ?? {})) {
    if (!state || state.onoff === false || out.length >= MOOD_COLORS) continue;
    const colourMode = state.light_mode === 'color' || (state.light_mode == null && !unit(state.light_temperature));
    if (colourMode && unit(state.light_hue)) {
      out.push({ hue: state.light_hue, saturation: unit(state.light_saturation) ? state.light_saturation : 1 });
    } else if (unit(state.light_temperature)) {
      out.push({ temperature: state.light_temperature });
    }
  }
  return out;
}

/** The light capabilities the device has, in `LIGHT_CAPS` order. */
function lightCaps(device: any): string[] {
  return presentCaps(device, LIGHT_CAPS);
}

/** A device without `dim` or `onoff`: thrown by the tracker's `create()`, so a group member can be told from a failed read. */
class NotALight extends Error {}

function fraction(v: unknown, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new Error(`Invalid ${what} ${JSON.stringify(v)}`);
  return v;
}

/** The Light Controls widget: brightness, on/off, colour and colour temperature of several lights. */
export default class LightService {

  private tracker: DeviceTracker<Tracked>;
  /** Per light, the end of the change being sent. */
  private setting = new Map<string, Promise<void>>();
  /** Every Mood on the Homey, read with the app's token (`homey.mood.readonly`). */
  private moods = sharedCache(async () => {
    const api = await getAppApi(this.homey);
    return Object.values<any>(await (api as any).moods.getMoods() ?? {});
  }, { keepFor: MOODS_KEEP_MS });
  private moodsStarted = 0;
  private lastMoodError: string | null = null;
  /** Group members left out until this time (`MEMBER_SKIP_MS`): not lights, or groups themselves. */
  private memberSkips = new Map<string, number>();
  /** Group members whose last read failed, so a deleted one is logged once, not on every `/state`. */
  private memberErrors = new Set<string>();

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void, // errors and warnings: always kept
    private debug: (...args: any[]) => void = () => {}, // routine detail: only with the `debugLog` setting on
    private key = PersonalApiKey.for(homey, log),
  ) {
    this.tracker = new DeviceTracker<Tracked>({
      homey,
      debug,
      what: 'Light capabilities',
      signature: device => `${lightCaps(device).join()}|${(groupMembers(device) ?? []).join()}`,
      create: async (device, api, tm) => {
        if (!device.capabilitiesObj?.dim && !device.capabilitiesObj?.onoff) throw new NotALight(`${device.name} has no dim or onoff capability`);
        return { members: groupMembers(device), caps: readCaps(device, LIGHT_CAPS), lastDim: 1 };
      },
      listen: (t, device) => {
        noteDim(t);
        const instances = Object.keys(t.caps).map(id => device.makeCapabilityInstance(id, (value: unknown) => {
          if (t.caps[id]) t.caps[id].value = value;
          noteDim(t);
          this.homey.api.realtime(LIGHTS_STATE_EVENT, { deviceId: t.key, capabilityId: id, value });
        }));
        this.debug(`Tracking light ${device.name} (${t.key}): ${capValuesText(t.caps)}`);
        return instances;
      },
      refresh: (t, device) => {
        t.members = groupMembers(device);
        t.caps = readCaps(device, LIGHT_CAPS);
        noteDim(t);
      },
      label: t => `light ${t.name}`,
      iconLog: log,
    });
  }

  start() {
    this.tracker.start();
  }

  async stop() {
    this.tracker.stop();
  }

  /**
   * One entry per device, in the order asked for. A deleted device doesn't fail the others. A Homey group device
   * also gets its lights (`groupLights`, tracked too, so their changes go out as realtime events): its own colour is
   * only the last one set on the group, while a Mood or a Flow may have given its lights several.
   */
  async getState(deviceIds: string[]): Promise<LightDevice[]> {
    const tm = new Timings();
    const zonesP = readZones(this.homey, tm, this.log, 'Light');
    const room = roomNamer(this.homey);
    // Each device is read once per request, also when it's both a tile and in a group (or in two groups).
    const reads = new Map<string, Promise<Tracked>>();
    const read = (id: string) => {
      let p = reads.get(id);
      if (!p) reads.set(id, p = this.tracker.current(id, tm));
      return p;
    };
    const out = await Promise.all(deviceIds.map(async (id): Promise<LightDevice> => {
      let t: Tracked;
      try {
        t = await read(id);
      } catch (err) {
        this.log(`Light ${id} unavailable:`, err);
        return { id, missing: true };
      }
      const zones = await zonesP;
      const zone = zoneRef(zones, t.zone, room);
      // Leave out the room takes the room's own name, not the one shown.
      const entry: LightDevice = { id, name: shownName(this.homey, t.name, t.zone ? zones[t.zone]?.name : null), icon: t.icon, zone, caps: copyCaps(t.caps), ...offlineFlag(t) };
      if (t.members) entry.groupLights = await this.groupLights(t.members, read);
      return entry;
    }));
    this.debug(`Lights state for ${deviceIds.length} devices: ${tm.summary()}`);
    return out;
  }

  /**
   * Each zone's icon as an SVG data URL, for Lights by Room's room cards: Homey's own (its library's, by the zone's
   * `icon` id, `fetchZoneIcon()`). A zone that's unknown or whose icon didn't load is left out; a failed zones read
   * gives the last zones read (`readZones()`).
   */
  async zoneIcons(zoneIds: string[]): Promise<Record<string, string>> {
    const zones = await readZones(this.homey, new Timings(), this.log, 'Light');
    const known = zoneIds.filter(id => Object.prototype.hasOwnProperty.call(zones, id));
    const icons = await Promise.all(known.map(id => fetchZoneIcon(zones[id]?.icon, this.log)));
    const out: Record<string, string> = {};
    known.forEach((id, i) => { if (icons[i]) out[id] = icons[i]; });
    return out;
  }

  /**
   * A group's lights, one level: a group in a group, a device that isn't a light and a member gone missing are left
   * out. The first two aren't read again for `MEMBER_SKIP_MS`, and a failed read is logged once until it reads again.
   */
  private async groupLights(ids: string[], read: (id: string) => Promise<Tracked>): Promise<LightMember[]> {
    const skip = (id: string, why: string) => {
      if (!this.memberSkips.has(id)) this.debug(`Light group member ${id} left out: ${why}`);
      this.memberSkips.set(id, Date.now() + MEMBER_SKIP_MS);
    };
    const lights = await Promise.all(ids.map(async (id): Promise<LightMember | null> => {
      if ((this.memberSkips.get(id) ?? 0) > Date.now()) return null;
      try {
        const m = await read(id);
        this.memberErrors.delete(id);
        if (m.members) {
          skip(id, 'a group');
          return null;
        }
        this.memberSkips.delete(id);
        return { id: m.key, caps: copyCaps(m.caps) };
      } catch (err) {
        if (err instanceof NotALight) skip(id, err.message);
        else if (this.memberErrors.has(id)) this.debug(`Light group member ${id} still unavailable:`, err);
        else {
          this.memberErrors.add(id);
          this.log(`Light group member ${id} unavailable:`, err);
        }
        return null;
      }
    }));
    return lights.filter((m): m is LightMember => !!m);
  }

  /**
   * One change from a tile. Brightness 0 means off: it turns `onoff` off (keeping the brightness), and
   * brightness above 0 turns the light on. A light without `onoff` is turned off and on through `dim`,
   * and one without `dim` takes a brightness as on (above 0) or off. A colour or white turns an off light
   * on first: a Hue bridge ignores colour changes while the light is off, so it came on in its old colour.
   *
   * One light's changes run one after the other, so the last one wins: on a slow light, off tapped while a brightness
   * was on its way was followed by that brightness's own `onoff=true`.
   */
  async set(deviceId: string, change: LightChange) {
    const before = this.setting.get(deviceId);
    const run = before ? before.then(() => this.setNow(deviceId, change)) : this.setNow(deviceId, change);
    const done = run.then(() => {}, () => {});
    this.setting.set(deviceId, done);
    try {
      await run;
    } finally {
      if (this.setting.get(deviceId) === done) this.setting.delete(deviceId);
    }
  }

  private async setNow(deviceId: string, change: LightChange) {
    const api = await getAppApi(this.homey);
    const device = await api.devices.getDevice({ id: deviceId, $cache: false });
    const caps = device.capabilitiesObj || {};
    if (!caps.dim && !caps.onoff) throw new Error(`${device.name} has no dim or onoff capability`);
    const send = async (capabilityId: string, value: unknown) => {
      if (!caps[capabilityId]) throw new Error(`${device.name} has no ${capabilityId}`);
      await device.setCapabilityValue({ capabilityId, value });
      this.debug(`Light ${device.name}: ${capabilityId}=${JSON.stringify(value)}`);
    };
    const turnOn = async () => {
      if (caps.onoff && caps.onoff.value !== true) await send('onoff', true);
    };

    if (change.dim !== undefined) {
      const dim = fraction(change.dim, 'brightness');
      if (dim === 0) await send(caps.onoff ? 'onoff' : 'dim', caps.onoff ? false : 0);
      else if (!caps.dim) await turnOn();
      else {
        await send('dim', dim);
        await turnOn();
      }
    } else if (change.onoff !== undefined) {
      if (typeof change.onoff !== 'boolean') throw new Error(`Invalid on/off ${JSON.stringify(change.onoff)}`);
      if (caps.onoff) await send('onoff', change.onoff);
      else await send('dim', change.onoff ? this.lastDim(deviceId, caps.dim.value) : 0);
    } else if (change.hue !== undefined) {
      const hue = fraction(change.hue, 'hue');
      const saturation = change.saturation === undefined ? undefined : fraction(change.saturation, 'saturation');
      if (!caps.light_hue) throw new Error(`${device.name} has no colour`);
      await turnOn();
      if (caps.light_mode && caps.light_mode.value !== 'color') await send('light_mode', 'color');
      await send('light_hue', hue);
      if (saturation !== undefined && caps.light_saturation) await send('light_saturation', saturation);
    } else if (change.temperature !== undefined) {
      const temperature = fraction(change.temperature, 'temperature');
      if (!caps.light_temperature) throw new Error(`${device.name} has no colour temperature`);
      await turnOn();
      if (caps.light_mode && caps.light_mode.value !== 'temperature') await send('light_mode', 'temperature');
      await send('light_temperature', temperature);
    } else {
      throw new Error('Nothing to set');
    }
  }

  /** The Moods of these zones (rooms), sorted by name. */
  async getMoods(zoneIds: string[]): Promise<LightMood[]> {
    const zones = new Set(zoneIds);
    if (!zones.size) return [];
    const all = await this.moods.get(MOODS_CACHE_MS);
    return all
      .filter(m => m && typeof m.id === 'string' && zones.has(m.zone))
      .map(m => ({ id: m.id, name: String(m.name ?? ''), zone: m.zone, colors: moodColors(m) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Starts a Mood. The app's token may only read them (no `homey.mood.set`), so it goes through the user's
   * personal API key (a KeyError says why it can't).
   */
  async setMood(id: string) {
    if (typeof id !== 'string' || !id) throw new Error(`Invalid mood id ${JSON.stringify(id)}`);
    try {
      await this.key.run(api => (api as any).moods.setMood({ id }));
    } catch (err) {
      this.lastMoodError = String((err as any)?.message ?? err);
      throw err;
    }
    this.lastMoodError = null;
    this.moodsStarted++;
    this.debug(`Started mood ${id}`);
  }

  /**
   * The Moods widget's rooms: those picked (zone ids, in that order; a room without Moods, or one the zones read doesn't
   * have, is left out), or with none picked every room with Moods, by name. Each room's Moods by name.
   */
  async moodRooms(zoneIds: string[]): Promise<MoodRoom[]> {
    const tm = new Timings();
    const [all, zones] = await Promise.all([this.moods.get(MOODS_CACHE_MS), readZones(this.homey, tm, this.log, 'Moods')]);
    const byZone = new Map<string, MoodRoom['moods']>();
    for (const m of all) {
      if (!m || typeof m.id !== 'string' || typeof m.zone !== 'string') continue;
      let list = byZone.get(m.zone);
      if (!list) byZone.set(m.zone, list = []);
      list.push({ id: m.id, name: String(m.name ?? ''), colors: moodColors(m) });
    }
    const room = roomNamer(this.homey);
    const order = byName(this.homey);
    const picked = [...new Set(zoneIds)];
    const rooms: MoodRoom[] = [];
    for (const id of picked.length ? picked : [...byZone.keys()]) {
      const moods = byZone.get(id);
      if (!moods?.length) continue;
      // A room the zones don't have (gone, or not read yet) has no name to show.
      const zone = zoneRef(zones, id, room);
      if (!zone) continue;
      rooms.push({ zone, moods: [...moods].sort(order) });
    }
    if (!picked.length) rooms.sort((a, b) => order(a.zone, b.zone));
    this.debug(`Moods widget: ${rooms.length} rooms, ${tm.summary()}`);
    return rooms;
  }

  /** The Moods widget's room settings: None, then each room with Moods by name, described by how many. */
  async listMoodRooms(query: string): Promise<AutocompleteItem[]> {
    const [all, zones] = await Promise.all([this.moods.get(MOODS_CACHE_MS), readZones(this.homey, new Timings(), this.log, 'Moods')]);
    const counts = new Map<string, number>();
    for (const m of all) if (m && typeof m.zone === 'string') counts.set(m.zone, (counts.get(m.zone) ?? 0) + 1);
    if (!counts.size) return [hintRow(this.homey.__('moods.noMoods') || 'No Moods on this Homey')];
    const items = [...counts].filter(([id]) => zones[id]).map(([id, n]) => ({
      id, name: String(zones[id].name), description: (n === 1 ? this.homey.__('moods.countOne') || '1 Mood' : this.homey.__('moods.count', { count: n }) || `${n} Moods`),
    })).sort(byName(this.homey));
    return withNone(this.homey.__('values.none') || 'None', query, filterItems(query, items));
  }

  /** For the diagnostics report: counts, never names. */
  async describeMoods() {
    let perZone: Record<string, number> | string;
    try {
      perZone = {};
      for (const m of await this.moods.get(MOODS_CACHE_MS)) perZone[m.zone] = (perZone[m.zone] ?? 0) + 1;
    } catch (err) {
      perZone = String((err as any)?.message ?? err);
    }
    return { perZone, started: this.moodsStarted, lastError: this.lastMoodError };
  }

  private lastDim(deviceId: string, current: unknown) {
    if (typeof current === 'number' && current > 0) return current;
    return this.tracker.get(deviceId)?.lastDim ?? 1;
  }

}

function noteDim(t: Tracked) {
  const dim = t.caps.dim?.value;
  if (typeof dim === 'number' && dim > 0) t.lastDim = dim;
}
