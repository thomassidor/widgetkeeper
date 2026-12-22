import type Homey from 'homey';
import { getAppApi } from './appApi.js';
import DeviceTracker, { readZones, zoneRef, type TrackedEntry, offlineFlag } from './DeviceTracker.js';
import { fetchSvgIcon } from './deviceIcon.js';
import { deviceNamer, roomNamer } from './deviceNames.js';
import Timings from './Timings.js';

export const QA_STATE_EVENT = 'quickactions:state';

type QuickAction = {
  capabilityId: string,
  value: unknown,
  /** A settable boolean: the widget can trigger it. */
  actionable: boolean,
  /** `button` capabilities have no lasting state; triggering always sends `true`. */
  momentary: boolean,
  /** The capability's own icon as an SVG data URL. Homey's standard capabilities have none. */
  icon: string | null,
};

export type QuickActionDevice =
  | { id: string, name: string, icon: string | null, quickAction: QuickAction | null, offline?: true, zone?: { id: string, name: string } | null }
  | { id: string, missing: true };

type Tracked = TrackedEntry & {
  icon: string | null,
  quickAction: QuickAction | null,
};

/**
 * The device's quick action as the Homey app shows it: the user's override (`.none` turns it off),
 * else the driver's default.
 */
export function quickActionId(device: any): string | null {
  const override = device?.ui?.quickActionOverride;
  const id = override === '.none' ? null : (override || device?.ui?.quickAction || null);
  return id && device.capabilitiesObj?.[id] ? id : null;
}

export function isMomentary(capabilityId: string) {
  return capabilityId.split('.')[0] === 'button';
}

export function isActionable(cap: any) {
  return cap?.type === 'boolean' && cap?.setable !== false;
}

/** A tap's answer: `changed` when the device's quick action is no longer the one the tile showed. */
export type TriggerResult = { ok: true } | { ok: false, reason: 'changed' };

export default class QuickActionService {

  private tracker: DeviceTracker<Tracked>;

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void, // errors and warnings: always kept
    private debug: (...args: any[]) => void = () => {}, // routine detail: only with the `debugLog` setting on
  ) {
    // An open widget keeps its entries alive indefinitely, so each request re-reads the device: a rename, a new
    // quick action or a deleted device would otherwise never show.
    this.tracker = new DeviceTracker<Tracked>({
      homey,
      debug,
      what: 'Quick action',
      signature: device => quickActionId(device) ?? '',
      create: async (device, api, tm) => {
        const id = quickActionId(device);
        const cap = id ? device.capabilitiesObj[id] : null;
        const capIcon = id ? await tm.time('capability icon', () => fetchSvgIcon(api, cap.iconObj, `${device.name} ${id}`, this.log)) : null;
        return {
          quickAction: id ? {
            capabilityId: id,
            value: cap.value ?? null,
            actionable: isActionable(cap),
            momentary: isMomentary(id),
            icon: capIcon,
          } : null,
        };
      },
      listen: (t, device) => {
        const id = t.quickAction?.capabilityId;
        this.debug(`Tracking quick action of ${device.name} (${t.key}): ${id ?? 'none'}=${JSON.stringify(t.quickAction?.value)}`);
        return id ? [device.makeCapabilityInstance(id, (value: unknown) => {
          if (t.quickAction) t.quickAction.value = value;
          this.homey.api.realtime(QA_STATE_EVENT, { deviceId: t.key, capabilityId: id, value });
        })] : [];
      },
      refresh: (t, device) => {
        if (t.quickAction) {
          const cap = device.capabilitiesObj[t.quickAction.capabilityId];
          t.quickAction.value = cap.value ?? null;
          t.quickAction.actionable = isActionable(cap);
        }
      },
      label: t => t.name,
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
   * One entry per device, in the order asked for. A deleted device doesn't fail the others. With `zones` (Group Quick
   * Action, which names its tile after a room all its devices share), each device's room too.
   */
  async getState(deviceIds: string[], { zones = false }: { zones?: boolean } = {}): Promise<QuickActionDevice[]> {
    const tm = new Timings();
    const zonesP = zones ? readZones(this.homey, tm, this.log, 'Quick actions') : null;
    const show = await deviceNamer(this.homey, tm, this.log, 'Quick actions');
    const room = roomNamer(this.homey);
    const out = await this.tracker.each(deviceIds, tm, this.log, 'Quick action device', async (t, id): Promise<QuickActionDevice> => {
      const zone = zonesP ? zoneRef(await zonesP, t.zone, room) : undefined;
      return {
        id, name: show(t.name, t.zone), icon: t.icon, quickAction: t.quickAction && { ...t.quickAction }, ...offlineFlag(t),
        ...(zonesP ? { zone } : {}),
      };
    });
    this.debug(`Quick actions state for ${deviceIds.length} devices: ${tm.summary()}`);
    return out;
  }

  /**
   * Sets the device's quick-action capability, and nothing else. `shown` is the capability the tile showed: when Homey's
   * quick action has been changed since, nothing is sent and the answer says so (a tap on a lock would otherwise switch
   * something else). Without it (a page opened before 1.6.1) the current one is set.
   */
  async trigger(deviceId: string, value: unknown, shown?: unknown): Promise<TriggerResult> {
    const api = await getAppApi(this.homey);
    const device = await api.devices.getDevice({ id: deviceId, $cache: false });
    const id = quickActionId(device);
    if (typeof shown === 'string' && shown !== id) {
      this.debug(`Quick action ${device.name}: not sent, it's ${id ?? 'none'} now, not ${shown}`);
      return { ok: false, reason: 'changed' };
    }
    if (!id) throw new Error(`${device.name} has no quick action`);
    if (!isActionable(device.capabilitiesObj[id])) throw new Error(`${device.name}'s quick action ${id} can't be set`);
    const v = isMomentary(id) ? true : value;
    if (typeof v !== 'boolean') throw new Error(`Invalid value ${JSON.stringify(value)}`);
    await device.setCapabilityValue({ capabilityId: id, value: v });
    this.debug(`Quick action ${device.name}: ${id}=${v}`);
    return { ok: true };
  }

}
