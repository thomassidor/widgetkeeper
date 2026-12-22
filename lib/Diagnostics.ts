import { inspect } from 'node:util';
import type Homey from 'homey';
import { DEVICE_NAMES_SETTING, nameRule } from './deviceNames.js';
import { tileShadowOf } from './tileShadow.js';
import { timeFormatOf } from './timeFormat.js';
import { homeyTemperatureScale, temperatureUnitOf } from './temperatureUnit.js';
import { heatmapCaps } from './HeatmapService.js';
import { healthCaps } from './RoomHealthService.js';
import { alarmCaps } from './SensorAlarmService.js';
import { isThermostat } from './ThermostatService.js';
import { getAppApi } from './appApi.js';
import { describeAppLogs } from './appLogs.js';
import { memoryReport } from './memoryReport.js';

const MAX_LINES = 500;

/** App setting that turns on routine (debug) logging. */
export const DEBUG_LOG_SETTING = 'debugLog';

type AppHomey = Homey.App['homey'];

/** A video's options (`dataChannel` …): switches and numbers as they are, of anything else only its type, as a text may be an address. */
const videoOptions = (options: any) => Object.fromEntries(Object.entries(options ?? {})
  .map(([k, v]) => [k, typeof v === 'boolean' || typeof v === 'number' ? v : `(${typeof v})`]));

/**
 * In-memory log plus device introspection, so the app can be debugged without `homey app run`.
 * Shown on the app settings page (Homey app → Apps → Widgetkeeper → Configure).
 */
export default class Diagnostics {

  private lines: string[] = [];
  private startedAt = Date.now();

  constructor(private homey: AppHomey) {}

  add(level: 'info' | 'error', args: unknown[]) {
    const text = args.map(a => (typeof a === 'string' ? a
      : a instanceof Error ? (a.stack || a.message)
        : inspect(a, { depth: 4, breakLength: 160 }))).join(' ');
    this.lines.push(`${new Date().toISOString()} ${level === 'error' ? 'ERROR ' : ''}${text}`);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
  }

  /**
   * App status and log; with `device` (id or part of a name), that device's full capability details; with `gc`, the
   * memory again after a full garbage collection.
   */
  async report(device: string | undefined, { gc = false, memoryOnly = false } = {}): Promise<Record<string, any>> {
    // First, before the report's own reads add to it.
    const memory = await memoryReport(this.homey, { gc });
    // Only that (`npm run diagnostics -- --memory`): the full report reads every device, which itself takes memory.
    if (memoryOnly) return { app: this.homey.manifest.id, version: this.homey.manifest.version, uptimeMinutes: Math.round((Date.now() - this.startedAt) / 60e3), memory };
    const out: Record<string, unknown> = {
      app: this.homey.manifest.id,
      version: this.homey.manifest.version,
      homeyVersion: this.homey.version,
      // The Node.js the Homey runs the app on: CI's node-version should match it.
      node: process.version,
      uptimeMinutes: Math.round((Date.now() - this.startedAt) / 60e3),
      memory,
      debugLog: this.homey.settings.get(DEBUG_LOG_SETTING) === true,
      // How the widgets show device names (the report's own names are always the full ones).
      deviceNames: nameRule(this.homey.settings.get(DEVICE_NAMES_SETTING)),
      timeFormat: timeFormatOf(this.homey),
      // The widgets' temperature unit (`auto`, `c`, `f`) and the Homey's own, which Automatic follows.
      temperatureUnit: { setting: temperatureUnitOf(this.homey), homey: homeyTemperatureScale(this.homey) },
      tileShadow: tileShadowOf(this.homey),
      electricity: await (this.homey.app as any)?.electricity?.describe?.().catch((err: unknown) => String(err)) ?? null,
      weather: (this.homey.app as any)?.weather?.describe?.() ?? null,
      calendar: (this.homey.app as any)?.calendar?.describe?.() ?? null,
      pollen: (this.homey.app as any)?.pollen?.describe?.() ?? null,
      heatmap: (this.homey.app as any)?.heatmap?.describe?.() ?? null,
      adaptive: (this.homey.app as any)?.adaptive?.describe?.() ?? null,
      devicePanel: (this.homey.app as any)?.devicePanel?.describe?.() ?? null,
      sparklines: (this.homey.app as any)?.sparklines?.describe?.() ?? null,
      combined: (this.homey.app as any)?.combined?.describe?.() ?? null,
      variables: (this.homey.app as any)?.variables?.describe?.() ?? null,
      flows: (this.homey.app as any)?.flows?.describe?.() ?? null,
      keypad: (this.homey.app as any)?.keypad?.describe?.() ?? null,
      moods: await (this.homey.app as any)?.lights?.describeMoods?.().catch((err: unknown) => String(err)) ?? null,
      timers: (this.homey.app as any)?.timers?.describe?.() ?? null,
      textLines: (this.homey.app as any)?.textLines?.describe?.() ?? null,
      flowTiles: (this.homey.app as any)?.flowTiles?.describe?.() ?? null,
      custom: (this.homey.app as any)?.custom?.describe?.() ?? null,
      jsonFeeds: (this.homey.app as any)?.feeds?.describe?.() ?? null,
      daysSince: (this.homey.app as any)?.daysSince?.describe?.() ?? null,
      thermostatPresets: (this.homey.app as any)?.thermostatPresets?.describe?.() ?? null,
      tileNames: (this.homey.app as any)?.tileNames?.describe?.() ?? null,
      media: (this.homey.app as any)?.media?.describe?.() ?? null,
      stack: await (this.homey.app as any)?.stack?.describe?.().catch((err: unknown) => String(err)) ?? null,
      web: (this.homey.app as any)?.web?.describe?.() ?? null,
      webSync: (this.homey.app as any)?.webSync?.describe?.() ?? null,
      webPassword: (this.homey.app as any)?.webPassword?.describe?.() ?? null,
      webScreens: (this.homey.app as any)?.webScreens?.describe?.() ?? null,
      webDim: (this.homey.app as any)?.webDim?.describe?.() ?? null,
      popups: (this.homey.app as any)?.popups?.describe?.() ?? null,
    };
    try {
      const api = await getAppApi(this.homey);
      // What the app's owner token may do (e.g. Logic variables: `homey.logic.readonly` but not `homey.logic`).
      out.apiScopes = await (api as any).sessions.getSessionMe().then((s: any) => s?.scopes ?? null, (err: unknown) => String(err));
      const devices = Object.values(await api.devices.getDevices()) as any[];
      out.thermostats = devices
        .filter(isThermostat)
        .map(d => ({ id: d.id, name: d.name, capabilities: d.capabilities }));
      out.devices = devices
        .map(d => {
          const qa = d.ui?.quickAction ?? null;
          const cap = qa ? d.capabilitiesObj?.[qa] : null;
          return {
            id: d.id, name: d.name as string, class: d.class, virtualClass: d.virtualClass ?? null,
            quickAction: qa, quickActionOverride: d.ui?.quickActionOverride ?? null,
            qaType: cap?.type ?? null, qaSetable: cap?.setable ?? null, qaIconObj: cap?.iconObj ?? null,
            booleanCaps: (d.capabilities as string[] || []).filter(id => d.capabilitiesObj?.[id]?.type === 'boolean'),
            alarms: alarmCaps(d).map(a => `${a.capabilityId}=${a.value}`),
            logged: heatmapCaps(d).map(c => c.id),
            health: healthCaps(d).map(c => c.capabilityId),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      out.cameras = this.probeCameras(devices);
      // Insights logs other apps keep (Better Logic's variables): what a chart could read besides capabilities.
      out.appLogs = await describeAppLogs(this.homey).catch((err: unknown) => String(err));
      if (device) {
        const q = device.toLowerCase();
        const d = devices.find(x => x.id === device) || devices.find(x => String(x.name).toLowerCase().includes(q));
        out.device = d ? this.describeDevice(d) : `No device matching "${device}"`;
      }
    } catch (err) {
      out.apiError = err instanceof Error ? (err.stack || err.message) : String(err);
    }
    out.log = this.lines.slice();
    return out;
  }

  /** Devices with camera images or videos. Never includes `getVideoUrl`: it returns the RTSP URL with the camera's password. */
  private probeCameras(devices: any[]) {
    return devices
      .filter(d => d.images?.some((i: any) => i.type === 'camera') || d.videos?.length || d.class === 'camera')
      .map(d => ({
        id: d.id, name: d.name, class: d.class,
        images: (d.images || []).map((i: any) => ({ id: i.id, type: i.type, title: i.title, imageId: i.imageObj?.id, lastUpdated: i.imageObj?.lastUpdated })),
        videos: (d.videos || []).map((v: any) => ({ id: v.id, type: v.type, title: v.title, videoId: v.videoObj?.id, videoType: v.videoObj?.type, options: videoOptions(v.videoObj?.options) })),
      }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  private describeDevice(d: any) {
    return {
      id: d.id,
      name: d.name,
      class: d.class,
      driverId: d.driverId,
      available: d.available,
      unavailableMessage: d.unavailableMessage,
      iconObj: d.iconObj,
      iconOverride: d.iconOverride,
      ui: d.ui,
      capabilities: Object.fromEntries((d.capabilities as string[] || []).map(id => {
        const c = d.capabilitiesObj?.[id] || {};
        return [id, {
          type: c.type, title: c.title, value: c.value, setable: c.setable, getable: c.getable,
          units: c.units, min: c.min, max: c.max, step: c.step, values: c.values, lastUpdated: c.lastUpdated,
          iconObj: c.iconObj,
        }];
      })),
    };
  }

}
