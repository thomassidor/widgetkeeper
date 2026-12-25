import { readFile } from 'node:fs/promises';
import type Homey from 'homey';
import { repeatKeys, type default as TileNameService } from './TileNameService.js';
import { listAppLogs, logSlot } from './appLogs.js';
import { byName, devicesAndZones, hintRow, matches, withNone, type AutocompleteItem } from './autocomplete.js';
import { describeCapability } from './capabilities.js';
import type CustomWidgetService from './CustomWidgetService.js';
import type { Design, Input } from './customDesigns.js';
import { driverIconPath, libraryIconUrl } from './deviceIcon.js';
import { FLOW_ICON_IMAGES } from './flowIconImages.js';
import { deviceApp } from './MediaService.js';
import { slotCaps, VALUE_SETTINGS } from './SparklineService.js';
import { sharedCache } from './sharedCache.js';
import { autocompleteItem, foreignWidget, plainSettings as foreignSettings } from './widgetSettings.js';
import { valueCaps } from './ValueService.js';
import type { AutocompleteListener, SettingItem } from './widgetAutocompletes.js';
import { withOldSpans } from './oldSpans.js';
import { columnPages, mergeEdits, type WebPage, type WebSyncDashboard } from './dashboardSync.js';

/** The app setting with the web dashboards (`WebDashboard[]`). */
export const WEB_DASHBOARDS_SETTING = 'webDashboards';
/** The app setting that turns the web dashboards on (`true`); off by default. Set from the app settings page. */
export const WEB_ENABLED_SETTING = 'webDashboardsEnabled';
/**
 * The app setting that lets the page work away from home (`true`), through Homey's cloud relay
 * (`https://<homeyId>.connect.athom.com`); off by default. Homey doesn't tell a route which address a request came in
 * on, so the page says it (`?away=1`, `isAway()`): the key still guards everything, this keeps the dashboards home.
 */
export const WEB_REMOTE_SETTING = 'webRemoteAccess';
/** The app setting with the front page's own choices (`WebFront`), made in its edit mode. */
export const WEB_FRONT_SETTING = 'webFront';

/** Sent (with nothing in it) when the dashboards or the front page's choices change, so open pages read them again. */
export const WEB_DASHBOARDS_EVENT = 'webdashboards:state';
/** A burst of writes (a slider, a restore) sends the event once, this long after the last. */
const CHANGED_AFTER_MS = 300;

/**
 * Tells the open pages when a dashboard changes, whatever wrote it: every save goes through these two settings, and so
 * do the scripts that write them from outside (`npm run test-dashboards`).
 */
export function watchWebDashboards(homey: Homey.App['homey']): void {
  let timer: NodeJS.Timeout | null = null;
  const changed = (key: string) => {
    if (key !== WEB_DASHBOARDS_SETTING && key !== WEB_FRONT_SETTING) return;
    if (timer) homey.clearTimeout(timer);
    timer = homey.setTimeout(() => {
      timer = null;
      Promise.resolve(homey.api.realtime(WEB_DASHBOARDS_EVENT, {})).catch(() => { /* no page open */ });
    }, CHANGED_AFTER_MS);
  };
  homey.settings.on('set', changed);
  homey.settings.on('unset', changed);
}

/** How long a read of the saved dashboards is kept (`list()`), and the page's strings after they were last read. */
const LIST_KEPT_MS = 30e3;
const STRINGS_KEPT_MS = 2 * 60e3;

const LOCALES_DIR = new URL('../locales/', import.meta.url);
const LANGUAGES = ['en', 'nl', 'de', 'fr', 'it', 'sv', 'no', 'es', 'da', 'ru', 'pl', 'ko', 'ar'];

export const MAX_DASHBOARDS = 64;
export const MAX_SECTIONS = 20;
const MAX_COLUMNS = 6; // per page
export const MAX_WIDGETS = 120; // per dashboard, its pages together (60 before it could have pages, 1.7.0)
export const MAX_PAGES = 10; // per dashboard
const MAX_DEVICES = 100; // per widget
const MAX_TEXT = 2000;
/**
 * A Devices picker only the web editor has: Cameras' left the manifest in 1.2.1, as Homey's editor won't save a widget
 * with one and nothing picked, but a web dashboard has no such rule, and its saved picks must stay. `legacy`: only kept
 * for those picks, so the editor shows it only on a widget that has some (a new one picks Camera 1 … 6, as on Homey).
 */
const WEB_DEVICES: Record<string, any> = {
  cameras: { type: 'global', singular: false, legacy: true, filter: { class: 'camera|doorbell' } },
  // The Widget Builder's device (a design for any device) left the manifest for the same reason (1.4.0); the phone has
  // its `device` autocomplete instead, which the web editor leaves out (`PHONE_ONLY_SETTINGS`).
  custom: { type: 'global', singular: true },
};
/** Settings only Homey's own editor shows: the web editor has a picker of its own for them (`WEB_DEVICES`). */
const PHONE_ONLY_SETTINGS: Record<string, string[]> = { custom: ['device'] };
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** A dashboard's Keypad code: Any code, or a code's id (`KeypadService`'s 12 hex digits). */
const CODE_ID = /^(any|[0-9a-f]{12})$/;
/**
 * Another app's widget type: its id on Homey's dashboards (`homey:app:<appId>:<widgetId>`). The app id never starts with
 * a dot: `.` or `..` would make the page's `/app/<appId>/widgets/…` frame point elsewhere on the Homey.
 */

type WebTheme = 'auto' | 'dark' | 'light';

/** A dashboard's backdrop: a tint with a light and a dark shade (the page's CSS), following its theme. */
const WEB_BACKGROUNDS = ['default', 'black', 'slate', 'ocean', 'forest', 'plum', 'berry', 'sand'] as const;
/** A backdrop of the user's own: one `#rrggbb` (stored in lower case), the same in both modes. */
const CUSTOM_BACKGROUND = /^#[0-9a-f]{6}$/;
type WebBackground = typeof WEB_BACKGROUNDS[number] | `#${string}`;

/**
 * How wide a dashboard's columns are (the page's `COLUMN_WIDTHS`): `narrow` is a phone's widget width, as on Homey's
 * dashboard; `fit` shares the window's width between them. `normal` (440 px) isn't stored.
 */
const WEB_COLUMN_WIDTHS = ['narrow', 'normal', 'wide', 'fit'] as const;
type WebColumnWidth = typeof WEB_COLUMN_WIDTHS[number];

/**
 * One widget on a web dashboard: its type (our widget id, or another app's `homey:app:<appId>:<widgetId>`), settings and
 * devices, as Homey keeps a dashboard widget's. `trusted`: another app's widget the user lets run unsandboxed; `scaled`:
 * another app's widget laid out at a phone's width and scaled to its column, as on Homey's dashboard. `span`: a wide
 * widget's columns (its own and those to its right); `at`: in each column it covers, the index of that column's widget it
 * sits before (the column's length: under them all).
 */
export type WebWidget = {
  id: string, type: string, title: string, settings: Record<string, unknown>, deviceIds: string[], trusted?: true,
  scaled?: true, span?: number, at?: number[],
};

/** The device filter the page sends for another app's widget (its `devices.filter`; `app`: only that app's devices). */
export type ForeignDeviceFilter = { class?: string, capabilities?: string, app?: boolean };

/** A heading on the front page that dashboards are grouped under (`WebDashboard.section`). */
type WebSection = { id: string, name: string };

/**
 * The front page's choices: whether it shows the widgets' carousel under the dashboards, and its sections, in order
 * (the dashboards in none come first, under Your dashboards).
 */
/** The web dashboards' own name and icon, in place of Widgetkeeper's: only what's been set. */
type WebBrand = { name?: string, icon?: string };
export type WebFront = { widgets: boolean, sections: WebSection[], brand?: WebBrand };

/** An uploaded icon as the page makes it (never an SVG, which could hold a script), and its longest length. */
const ICON_PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_ICON_PICTURE = 16000;

/** An icon as kept (a dashboard's or the web dashboards' own): one of the icon settings' ids or an uploaded picture, else null. */
function iconOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(FLOW_ICON_IMAGES, value)) return value;
  return value.length <= MAX_ICON_PICTURE && ICON_PICTURE.test(value) ? value : null;
}

/**
 * A web dashboard: columns of widgets, top to bottom; `section`: the front page's section it's under; `columnWidth`: its
 * columns' width when not `normal`; `code`: a Keypad code (one, or `any`) its editor and the way back to the front page
 * take, as the page asks it (one that was removed, or Any code while there's none, no longer does).
 *
 * `pages` (1.7.0; only with two or more): `columns` holds every page's, one page after another, and each page says how many
 * are its. So whatever reads the widgets (tile names, backups, designs, the sync, where Homey's own dashboards also swipe
 * from column to column) needn't know about pages.
 */
export type WebDashboard = {
  id: string, name: string, theme: WebTheme, background: WebBackground, surface?: number, columns: WebWidget[][], section?: string, icon?: string,
  columnWidth?: Exclude<WebColumnWidth, 'normal'>, code?: { id: string, name: string }, pages?: WebPage[],
};

/** What a web dashboards backup file is (`format`, `version`), as the web dashboards page downloads it. */
export const WEB_BACKUP_FORMAT = 'widgetkeeper-web-dashboards';
const WEB_BACKUP_VERSION = 1;

/**
 * A backup of web dashboards (every one, or those the user chose): the dashboards, the front page's choices and the tile
 * names typed on their widgets (by widget instance, `web-<dashboard>-<widget>`). Not Notes' texts or Days Since's
 * counters: Homey's own dashboards share those.
 */
export type WebBackup = {
  format: typeof WEB_BACKUP_FORMAT,
  version: typeof WEB_BACKUP_VERSION,
  app: string,
  exportedAt: string,
  dashboards: WebDashboard[],
  front: WebFront,
  tileNames: Record<string, Record<string, string>>,
  /** The Widget Builder designs the dashboards show, with their ready-mades and Flow inputs (from 1.5.1). */
  designs?: Design[],
  inputs?: Input[],
};

/** A widget setting as the editor draws it (the manifest's, in Homey's language). */
type WebSettingDef = {
  id: string,
  type: string,
  title: string,
  /** Its own label in its section: `Colour` for `  – Colour`, `Flow` for `Button 1: flow`; else the title. */
  label: string,
  hint: string | null,
  value: unknown,
  min?: number,
  max?: number,
  values?: { id: string, title: string }[],
  /** `capability`: a `<deviceId>:<capabilityId>` slot, picked with the editor's device value picker (`/web/values`). */
  picker?: 'capability',
};

/** A widget type as the editor offers it. */
export type WebWidgetType = {
  type: string,
  name: string,
  height: number | null,
  transparent: boolean,
  /** `legacy`: shown only on a widget with saved picks, never opened by itself (`WEB_DEVICES`). */
  devices: { singular: boolean, legacy?: true } | null,
  settings: WebSettingDef[],
  /** How the editor groups the settings (`settingSections()`), in the manifest's order; every setting is in one. */
  sections: WebSettingSection[],
};

/**
 * A run of settings in the editor: `plain` ones, a `group` (a head and the rows under it: `Button 1: flow`,
 * `  – Colour` …; `numbered` when its title ends in a number) or `slots` (`Tile 1` … `Tile 6`, numbered rows without
 * rows under them).
 */
export type WebSettingSection =
  | { kind: 'plain', ids: string[] }
  | { kind: 'group', title: string, numbered: boolean, ids: string[] }
  | { kind: 'slots', ids: string[] };

/** A device the editor's device picker shows: its room (with the rooms above it) and its icon. */
export type WebDevice = {
  id: string,
  name: string,
  /** Its zone; `path` is the zones above it, below the top one (`['Ground floor']`). */
  zone: { id: string, name: string, path: string[] } | null,
  /** Same-origin `/api/icon/…` (Homey serves it without a login), or the user-picked icon from Homey's library. */
  icon: string | null,
};

/** A device in the editor's device value picker: the values a slot may show, with their current readings. */
export type WebValueDevice = WebDevice & {
  caps: { id: string, title: string, type: string, units: string | null, decimals: number | null, min: number | null, max: number | null, values: { id: string, title: string }[] | null, value: unknown }[],
};

/**
 * The autocomplete settings that pick one device value (`<deviceId>:<capabilityId>`), by widget: which settings and
 * which capabilities they list (the same as their autocomplete's, `listSlots()`).
 */
const CAPABILITY_SLOTS: Record<string, { settings: string[], caps: (device: any) => string[] }> = {
  values: { settings: [1, 2, 3, 4, 5, 6].map(n => `slot${n}`), caps: valueCaps },
  // Sparklines' and the chart widgets', as their autocompletes list them (Chart · Stacked's power first, but every number).
  ...Object.fromEntries(Object.entries(VALUE_SETTINGS).map(([type, { ids, kind }]) => [type, { settings: ids, caps: slotCaps(kind) }])),
};

/** A device's icon for the page, as the widgets pick it: the user-picked library icon, else the driver's (on the Homey). */
function webIcon(device: any): string | null {
  const path = driverIconPath(device?.iconObj);
  return libraryIconUrl(device) ?? (path?.startsWith('/') ? path : null);
}

/** A device as the editor shows it: its name, room and icon. */
function webDevice(d: any, zones: Record<string, any>): WebDevice {
  return {
    id: String(d.id),
    name: String(d.name),
    zone: d.zone && zones[d.zone] ? { id: String(d.zone), name: String(zones[d.zone].name), path: zonePath(zones, d.zone) } : null,
    icon: webIcon(d),
  };
}

/** The zones above a zone, below the top one (the home), top-down. */
function zonePath(zones: Record<string, any>, zoneId: string): string[] {
  const path: string[] = [];
  const seen = new Set([zoneId]);
  let parent = zones[zoneId]?.parent;
  while (parent && zones[parent] && !seen.has(parent) && zones[parent].parent) {
    seen.add(parent);
    path.unshift(String(zones[parent].name));
    parent = zones[parent].parent;
  }
  return path;
}

/** A manifest text: the language's, else English. */
function loc(text: unknown, language: string): string {
  if (typeof text === 'string') return text;
  if (text && typeof text === 'object') {
    const t = text as Record<string, unknown>;
    if (typeof t[language] === 'string') return t[language] as string;
    if (typeof t.en === 'string') return t.en;
  }
  return '';
}

const SUB_ROW = /^\s+–\s*/; // `\u2003\u2003– Colour`: a row under the group head above it
const NUMBERED = /^(.*\S)\s+\d+$/; // `Tile 4` (with a no-break space before the number)

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * The editor's sections of a widget's settings, from the titles' convention (CLAUDE.md, *Widget settings*): a group's
 * head is `Button 1: flow` (or a title without a colon) and the rows under it start with two em spaces and a dash.
 * The structure comes from the English titles, so a translation can't split a group; the labels are the language's.
 */
export function settingSections(settings: any[], language: string): { sections: WebSettingSection[], labels: Map<string, string> } {
  const en = settings.map(s => loc(s.title, 'en') || String(s.id));
  const sub = en.map(t => SUB_ROW.test(t));
  const labels = new Map<string, string>();
  const sections: WebSettingSection[] = [];
  let plain: string[] | null = null;
  const flat = (id: string) => {
    if (!plain) sections.push({ kind: 'plain', ids: plain = [] });
    plain.push(id);
  };
  for (let i = 0; i < settings.length;) {
    const id = String(settings[i].id);
    const title = loc(settings[i].title, language) || id;
    if (sub[i]) { // a row without a head: on its own
      labels.set(id, capitalize(title.replace(SUB_ROW, '')));
      flat(id);
      i++;
      continue;
    }
    let end = i + 1;
    while (end < settings.length && sub[end]) end++;
    if (end > i + 1) {
      // A group: the head's group part names it, the part after the colon labels the head.
      const enColon = en[i].indexOf(':');
      const colon = title.indexOf(':');
      const head = enColon < 0 || colon < 0 ? title : title.slice(0, colon).trim();
      labels.set(id, enColon < 0 || colon < 0 ? title : capitalize(title.slice(colon + 1).trim()));
      for (let j = i + 1; j < end; j++) {
        const sid = String(settings[j].id);
        labels.set(sid, capitalize((loc(settings[j].title, language) || sid).replace(SUB_ROW, '')));
      }
      sections.push({ kind: 'group', title: head, numbered: NUMBERED.test(enColon < 0 ? en[i] : en[i].slice(0, enColon)), ids: settings.slice(i, end).map(s => String(s.id)) });
      plain = null;
      i = end;
      continue;
    }
    // Slots: numbered rows of one kind (`Tile 1` … `Tile 6`), none with rows under it.
    const base = NUMBERED.exec(en[i])?.[1];
    let last = i;
    if (base && !en[i].includes(':')) {
      while (last + 1 < settings.length && !sub[last + 1] && !sub[last + 2] && settings[last + 1].type === settings[i].type
        && NUMBERED.exec(en[last + 1])?.[1] === base) last++;
    }
    if (last > i) {
      for (let j = i; j <= last; j++) labels.set(String(settings[j].id), loc(settings[j].title, language) || String(settings[j].id));
      sections.push({ kind: 'slots', ids: settings.slice(i, last + 1).map(s => String(s.id)) });
      plain = null;
      i = last + 1;
      continue;
    }
    labels.set(id, title);
    flat(id);
    i++;
  }
  return { sections, labels };
}

/**
 * Whether a device passes a widget's `devices.filter` (`class` and `capabilities`, each `a|b`: any of them). A comma
 * counts as `|` too: MyNissan's widget (`eu.nissanconnect`, 0.0.16) has `car_charging,car_plugged,hvac_on_off`, which
 * matched no device while split on `|` alone (a user's report, 2026-11-03). Homey's schema doesn't say whether a comma
 * means any or all; any shows the car either way.
 */
export function passesDeviceFilter(device: any, filter: Record<string, unknown> | undefined): boolean {
  if (!filter) return true;
  const any = (list: unknown) => String(list).split(/[|,]/).map(s => s.trim()).filter(Boolean);
  if (filter.class != null) {
    const classes = any(filter.class);
    if (!classes.includes(device?.class) && !classes.includes(device?.virtualClass)) return false;
  }
  if (filter.capabilities != null) {
    const caps: string[] = Array.isArray(device?.capabilities) ? device.capabilities : [];
    if (!any(filter.capabilities).some(c => caps.includes(c))) return false;
  }
  return true;
}

/**
 * The web dashboards: our widgets in any browser on the home network, each in a frame of its own (as on a Homey
 * dashboard), laid out by the user on the page itself. This keeps the dashboards (an app setting), checks them
 * against the manifest, and gives the page what Homey would give a widget frame: the widget types and their
 * settings, the devices to pick, the settings' autocompletes and the strings.
 */
export default class WebDashboardService {

  private strings = new Map<string, ReturnType<typeof sharedCache<Record<string, unknown>>>>();
  /** The saved dashboards as last read, until they change or `LIST_KEPT_MS` are over. */
  private kept: WebDashboard[] | null = null;
  private keptTimer: NodeJS.Timeout | null = null;

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void,
    /** Every autocomplete setting's listener (`widgetAutocompletes()`), also registered with Homey by `app.ts`. */
    readonly autocompletes: Record<string, Record<string, AutocompleteListener>>,
    /** The tile names, which a duplicate, a backup and a restore take along. */
    private tileNames?: TileNameService,
    /** The Widget Builder's designs, which a backup and a restore take along. */
    private custom?: Pick<CustomWidgetService, 'backupOf' | 'restoreFrom'>,
  ) {
    // Whoever wrote them: this class, or a script through Homey's own API.
    const changed = (key: string) => { if (key === WEB_DASHBOARDS_SETTING) this.letGo(); };
    homey.settings.on('set', changed);
    homey.settings.on('unset', changed);
  }

  private letGo() {
    this.kept = null;
    if (this.keptTimer) clearTimeout(this.keptTimer);
    this.keptTimer = null;
  }

  /** A widget's Devices setting on a web dashboard: the manifest's, or `WEB_DEVICES`. */
  private deviceSetting(type: string, w: any): any {
    return w?.devices ?? (Object.prototype.hasOwnProperty.call(WEB_DEVICES, type) ? WEB_DEVICES[type] : null);
  }

  /** The manifest's widgets, by id. */
  private get manifestWidgets(): Record<string, any> {
    return (this.homey.manifest as any)?.widgets ?? {};
  }

  private get ownAppId(): string {
    return String((this.homey.manifest as any)?.id ?? '');
  }

  /** Whether the web dashboards are turned on (the app settings page). Off, every `/web/…` route but the setup refuses. */
  get enabled(): boolean {
    return this.homey.settings.get(WEB_ENABLED_SETTING) === true;
  }

  /** Whether the page may work away from home, through Homey's cloud (the app settings page's Remote access). */
  get remote(): boolean {
    return this.homey.settings.get(WEB_REMOTE_SETTING) === true;
  }

  /** Refuses while turned off, or away from home (`away`, the page's `?away=1`) without remote access. */
  assertEnabled(away = false) {
    if (!this.enabled) throw new Error('Web dashboards are turned off');
    if (away && !this.remote) throw new Error('Web dashboards are turned off away from home');
  }

  /**
   * The saved dashboards, checked. One read is shared until they change, for 30 s: `homey.settings.get()` copies the
   * whole setting through JSON, and with 45 dashboards (444 KB) each read took ~20 ms and megabytes of garbage, several
   * times for one page (each Dashboard Shortcuts widget, every keystroke in a Popups card's screen; 2026-12-22). So the
   * list is the caller's own, but **the dashboards in it are shared: replace one, never change it**.
   */
  list(): WebDashboard[] {
    if (!this.kept) {
      this.kept = this.read();
      // Only lets go of memory, so it mustn't keep the app (or a test) running.
      this.keptTimer = setTimeout(() => this.letGo(), LIST_KEPT_MS);
      this.keptTimer.unref?.();
    }
    return this.kept.slice();
  }

  private read(): WebDashboard[] {
    const saved = this.homey.settings.get(WEB_DASHBOARDS_SETTING);
    if (!Array.isArray(saved)) return [];
    const out: WebDashboard[] = [];
    for (const d of saved) {
      try {
        out.push(this.normalize(d));
      } catch (err) {
        this.log('Web dashboards: dropped a saved dashboard:', String((err as any)?.message ?? err));
      }
    }
    return out;
  }

  /**
   * The row names Variables widgets had in their own settings (`nameN`, before Rename tiles), read from the saved
   * dashboards as they are: `list()` keeps only the manifest's settings, so a widget never sees them again. Per widget
   * instance (`web-<dashboard>-<widget>`, as the page names its frames), by tile key, for `TileNameService.adopt()`.
   */
  oldVariableNames(): { instance: string, names: Record<string, string> }[] {
    const saved = this.homey.settings.get(WEB_DASHBOARDS_SETTING);
    const out: { instance: string, names: Record<string, string> }[] = [];
    for (const d of Array.isArray(saved) ? saved : []) {
      if (!d || typeof d.id !== 'string' || !ID.test(d.id) || !Array.isArray(d.columns)) continue;
      for (const w of d.columns.flat()) {
        if (!w || w.type !== 'variables' || typeof w.id !== 'string' || !ID.test(w.id) || !w.settings || typeof w.settings !== 'object') continue;
        const picked = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
          .map(n => ({ id: w.settings[`slot${n}`]?.id, name: w.settings[`name${n}`] }))
          .filter(s => typeof s.id === 'string' && s.id && s.id !== 'none');
        const keys = repeatKeys(picked.map(s => s.id as string));
        const names: Record<string, string> = {};
        picked.forEach((s, i) => { if (typeof s.name === 'string' && s.name.trim()) names[keys[i]] = s.name.trim(); });
        if (Object.keys(names).length) out.push({ instance: `web-${d.id}-${w.id}`, names });
      }
    }
    return out;
  }

  /**
   * Saves a dashboard (a new one without an id, or with an id not seen yet); answers it as saved. One with too many
   * widgets throws: cutting it would lose the last ones.
   */
  save(input: unknown): WebDashboard {
    const dashboard = this.normalize(input, true, true);
    const all = this.list();
    const i = all.findIndex(d => d.id === dashboard.id);
    if (i >= 0) all[i] = dashboard;
    else if (all.length >= MAX_DASHBOARDS) throw new Error(`At most ${MAX_DASHBOARDS} dashboards`);
    else all.push(dashboard);
    this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    return dashboard;
  }

  /**
   * A save from the page's editor: the whole dashboard, with `rev`, the revision (`revisionOf()`) its edits started from.
   * While that's the stored one, saved as it is, as is a save without a `rev` (a new dashboard, a page still open from
   * before 1.6.1). When it was changed since (another browser, a sync), the page is asked for `base`, the copy its edits
   * started from, and both sides' changes are kept. What it can't settle it leaves for the user (`{stale, dashboard?}`,
   * nothing saved): both changed the same thing (`conflict`), or the dashboard was deleted (`gone`); `force` saves this
   * side's then.
   */
  saveEdit(input: unknown): WebDashboard | StaleSave {
    const { rev, base, force, ...edited } = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    if (typeof rev !== 'string') return this.save(edited);
    const stored = this.list().find(d => d.id === edited.id);
    if (!stored) return force === true ? this.save(edited) : { stale: 'gone' };
    if (revisionOf(stored) === rev) return this.save(edited);
    if (!base || typeof base !== 'object') return { stale: 'base' };
    // The page's copies may be from before an app update: as this version keeps them, or its changes would look like edits.
    const asKept = (d: unknown, whole = false) => this.normalize({ ...(d as object), id: stored.id }, false, whole) as WebSyncDashboard;
    const { dashboard, conflicts } = mergeEdits(asKept(base), asKept(edited, true), stored as WebSyncDashboard);
    if (conflicts.length && force !== true) return { stale: 'conflict', dashboard: stored };
    return this.save(dashboard);
  }

  /** A widget's title, settings and devices as this version of the app keeps them; null for one it doesn't. */
  widgetAsKept(input: unknown): WebWidget | null {
    return this.normalizeWidget(input, new Set());
  }

  /** The front page's choices (the carousel shows unless turned off; no sections until some are added). */
  front(): WebFront {
    const saved = this.homey.settings.get(WEB_FRONT_SETTING);
    return frontOf(saved);
  }

  /**
   * The front page's edit mode: `sections` (all of them, in order; a dashboard in one left out goes to none), `placement`
   * (`{dashboardId: sectionId | null}`, only the dashboards it names), `order` (dashboard ids, first to last: those it
   * doesn't name keep their order after them), `widgets` (the carousel) and `brand` (`{name, icon}`, all of it: what's
   * left out goes back to Widgetkeeper's), each only when given. Answers the
   * dashboards and the choices as kept.
   */
  saveFront(input: unknown): { dashboards: WebDashboard[], front: WebFront } {
    const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const front = this.front();
    if (Array.isArray(body.sections)) front.sections = sectionsOf(body.sections);
    if (typeof body.widgets === 'boolean') front.widgets = body.widgets;
    if (body.brand !== undefined) {
      const brand = brandOf(body.brand);
      if (brand) front.brand = brand;
      else delete front.brand;
    }
    if (Array.isArray(body.sections) || typeof body.widgets === 'boolean' || body.brand !== undefined) this.homey.settings.set(WEB_FRONT_SETTING, front);
    const placement = body.placement && typeof body.placement === 'object' && !Array.isArray(body.placement)
      ? body.placement as Record<string, unknown> : null;
    if (placement || Array.isArray(body.sections)) {
      const known = new Set(front.sections.map(x => x.id));
      let changed = false;
      const all = this.list().map((d) => {
        const given = placement && Object.prototype.hasOwnProperty.call(placement, d.id) ? placement[d.id] : d.section;
        const section = typeof given === 'string' && known.has(given) ? given : undefined;
        if (section === d.section) return d;
        changed = true;
        const { section: _, ...rest } = d;
        return section ? { ...rest, section } : rest;
      });
      if (changed) this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    }
    if (Array.isArray(body.order)) {
      const ids: unknown[] = body.order;
      const all = this.list();
      const rank = new Map<unknown, number>();
      ids.forEach((id, i) => { if (!rank.has(id)) rank.set(id, i); });
      const sorted = all
        .map((d, i) => ({ d, key: rank.has(d.id) ? rank.get(d.id)! : ids.length + i }))
        .sort((a, b) => a.key - b.key)
        .map(x => x.d);
      if (sorted.some((d, i) => d !== all[i])) this.homey.settings.set(WEB_DASHBOARDS_SETTING, sorted);
    }
    return { dashboards: this.list(), front: this.front() };
  }

  /**
   * Copies a dashboard, named `<name> (copy)`, right after it. Its widgets keep their ids (unique per dashboard only) and
   * their tile names; running timers stay with the original.
   */
  duplicate(id: string): { dashboard: WebDashboard, dashboards: WebDashboard[] } {
    const all = this.list();
    const i = all.findIndex(d => d.id === id);
    if (i < 0) throw new Error('No such dashboard');
    if (all.length >= MAX_DASHBOARDS) throw new Error(`At most ${MAX_DASHBOARDS} dashboards`);
    const from = all[i];
    let copyId = newId();
    while (all.some(d => d.id === copyId)) copyId = newId();
    const original = from.name || this.homey.__('web.untitled') || 'Dashboard';
    const name = this.homey.__('web.copyName', { name: original }) || `${original} (copy)`;
    const dashboard = this.normalize({ ...from, id: copyId, name });
    all.splice(i + 1, 0, dashboard);
    this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    for (const w of dashboard.columns.flat()) this.tileNames?.copy(`web-${from.id}-${w.id}`, `web-${dashboard.id}-${w.id}`);
    return { dashboard, dashboards: all };
  }

  /**
   * Copies one widget (the editor's Copy to…), with its tile names, to a dashboard: on its own one right after it (its
   * covers too, when it's wide), on another at the end of `column` (clamped to its columns), under every wide widget
   * there and, when wide, under everything in the columns it covers. Its id: `as` when free there (the page puts a copy on
   * its own dashboard at once, with that id), else its own when free (ids are unique per dashboard only), else a new one.
   * Running timers stay with the original.
   */
  copyWidget(fromId: string, widgetId: string, toId: string, column: unknown, as?: unknown): { dashboard: WebDashboard, widget: string, dashboards: WebDashboard[] } {
    const all = this.list();
    const from = all.find(d => d.id === fromId);
    const t = all.findIndex(d => d.id === toId);
    if (!from || t < 0) throw new Error('No such dashboard');
    const c = from.columns.findIndex(col => col.some(w => w.id === widgetId));
    if (c < 0) throw new Error('No such widget');
    const i = from.columns[c].findIndex(w => w.id === widgetId);
    const original = from.columns[c][i];
    const to = structuredClone(all[t]);
    if (to.columns.reduce((n, col) => n + col.length, 0) >= MAX_WIDGETS) throw new Error(`At most ${MAX_WIDGETS} widgets`);
    const ids = new Set(to.columns.flat().map(w => w.id));
    const free = (x: unknown): x is string => typeof x === 'string' && ID.test(x) && !ids.has(x);
    let id = free(as) ? as : free(original.id) ? original.id : newId();
    while (ids.has(id)) id = newId();
    const copy: WebWidget = { ...structuredClone(original), id };
    if (to.id === from.id) {
      // Right after it: a wide widget from the left sitting after it in this column now sits after the copy too.
      to.columns.forEach((col, k) => col.forEach((w) => {
        if (k < c && w.span && w.at && k + w.span - 1 >= c && w.at[c - k - 1] > i) w.at[c - k - 1] += 1;
      }));
      to.columns[c].splice(i + 1, 0, copy);
    } else {
      const n = Number(column);
      const k = Number.isInteger(n) ? Math.min(Math.max(n, 0), to.columns.length - 1) : Math.min(c, to.columns.length - 1);
      delete copy.at;
      const span = copy.span ? Math.min(copy.span, pageEnd(to, k) - k) : 1;
      if (span > 1) {
        copy.span = span;
        copy.at = Array.from({ length: span - 1 }, (_, j) => to.columns[k + 1 + j].length);
      } else delete copy.span;
      to.columns[k].push(copy);
    }
    const dashboard = this.normalize(to);
    all[t] = dashboard;
    this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    this.tileNames?.copy(`web-${from.id}-${original.id}`, `web-${dashboard.id}-${id}`);
    return { dashboard, widget: id, dashboards: all };
  }

  /**
   * Adds dashboard `fromId`'s pages after `id`'s (Add page in the editor): a copy of its widgets with their tile names, the
   * other dashboard left as it is. A widget id already here gets a new one. A dashboard of one page gives a page of its
   * name. `page`: the first page added. Running timers stay with the original.
   */
  addPages(id: string, fromId: string): { dashboard: WebDashboard, page: string, dashboards: WebDashboard[] } {
    const all = this.list();
    const t = all.findIndex(d => d.id === id);
    const from = all.find(d => d.id === fromId);
    if (t < 0 || !from) throw new Error('No such dashboard');
    const to = structuredClone(all[t]);
    const count = (d: WebDashboard) => d.columns.reduce((n, col) => n + col.length, 0);
    if (count(to) + count(from) > MAX_WIDGETS) throw new Error(`At most ${MAX_WIDGETS} widgets`);
    const pages = to.pages ?? [{ id: newId(), name: '', columns: to.columns.length }];
    const added = from.pages ?? [{ id: '', name: from.name.slice(0, MAX_PAGE_NAME), columns: from.columns.length }];
    if (pages.length + added.length > MAX_PAGES) throw new Error(`At most ${MAX_PAGES} pages`);
    const used = new Set(to.columns.flat().map(w => w.id));
    const renamed = new Map<string, string>(); // the widget's id there → here
    const columns = structuredClone(from.columns);
    for (const w of columns.flat()) {
      let own = w.id;
      while (used.has(own)) own = newId();
      used.add(own);
      renamed.set(w.id, own);
      w.id = own;
    }
    const pageIds = new Set(pages.map(p => p.id));
    const fresh = added.map((p) => {
      let own = newId();
      while (pageIds.has(own)) own = newId();
      pageIds.add(own);
      return { ...p, id: own };
    });
    const dashboard = this.normalize({ ...to, columns: [...to.columns, ...columns], pages: [...pages, ...fresh] });
    all[t] = dashboard;
    this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    for (const [was, is] of renamed) this.tileNames?.copy(`web-${fromId}-${was}`, `web-${id}-${is}`);
    return { dashboard, page: fresh[0].id, dashboards: all };
  }

  /** The web dashboards as one file (`WebBackup`): every one, or only those `ids` names (in their stored order). */
  backup(ids?: string[]): WebBackup {
    const dashboards = ids ? this.list().filter(d => ids.includes(d.id)) : this.list();
    const instances = instanceIds(dashboards);
    return {
      format: WEB_BACKUP_FORMAT,
      version: WEB_BACKUP_VERSION,
      app: String((this.homey.manifest as any)?.version ?? ''),
      exportedAt: new Date().toISOString(),
      dashboards,
      front: this.front(),
      tileNames: this.tileNames?.entries(id => instances.has(id)) ?? {},
      ...this.custom?.backupOf(designIds(dashboards)),
    };
  }

  /**
   * Restores a backup's dashboards (`backup()`, or the ones the page let through), each checked as a saved one is, ids
   * kept, so the tile names and Dashboard Shortcuts' choices match again: one with a stored id replaces that dashboard
   * in place, a new one goes at the end while there's room (at most 64; the rest are skipped). The other dashboards stay
   * as they are. The restored dashboards' tile names are the file's, as are the Widget Builder designs they show (`restoreFrom()`); the front page's choices only when `complete`
   * (the page sent every dashboard in the file), else the file's sections they're in that aren't here yet. Answers the
   * counts.
   */
  restore(input: unknown): { dashboards: number, widgets: number, skipped: number, designs?: number, skippedDesigns?: number } {
    const b = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
    if (b.format !== WEB_BACKUP_FORMAT || b.version !== WEB_BACKUP_VERSION || !Array.isArray(b.dashboards)) {
      throw new Error('Not a Widgetkeeper backup');
    }
    const all = this.list();
    const restored: WebDashboard[] = [];
    const replaced: WebDashboard[] = [];
    let skipped = 0;
    for (const d of b.dashboards) {
      if (!d || typeof d !== 'object') continue;
      const dashboard = this.normalize(d, true);
      while (restored.some(x => x.id === dashboard.id)) dashboard.id = newId(); // its names stay with the first
      const i = all.findIndex(x => x.id === dashboard.id);
      if (i >= 0) {
        replaced.push(all[i]);
        all[i] = dashboard;
      } else if (all.length < MAX_DASHBOARDS) {
        all.push(dashboard);
      } else {
        skipped++;
        continue;
      }
      restored.push(dashboard);
    }
    this.homey.settings.set(WEB_DASHBOARDS_SETTING, all);
    const fileFront = frontOf(b.front);
    if (b.complete === true) {
      // A backup from before the name and icon existed says nothing about them, so they stay.
      const brand = fileFront.brand ?? this.front().brand;
      this.homey.settings.set(WEB_FRONT_SETTING, brand ? { ...fileFront, brand } : fileFront);
    } else {
      const front = this.front();
      const wanted = fileFront.sections.filter(x => restored.some(d => d.section === x.id) && !front.sections.some(y => y.id === x.id));
      if (wanted.length) this.homey.settings.set(WEB_FRONT_SETTING, { ...front, sections: sectionsOf([...front.sections, ...wanted]) });
    }
    const instances = instanceIds(restored);
    const before = instanceIds(replaced);
    const given = b.tileNames && typeof b.tileNames === 'object' && !Array.isArray(b.tileNames) ? b.tileNames : {};
    const names = Object.fromEntries(Object.keys(given).filter(id => instances.has(id)).map(id => [id, given[id]]));
    if (restored.length) this.tileNames?.replace(id => instances.has(id) || before.has(id), names);
    const designs = this.custom?.restoreFrom({ designs: b.designs, inputs: b.inputs }, designIds(restored));
    const widgets = restored.reduce((n, d) => n + d.columns.reduce((m, c) => m + c.length, 0), 0);
    this.log(`Web dashboards: restored ${restored.length} dashboards (${replaced.length} replaced), ${widgets} widgets, ${skipped} skipped${designs ? `; ${designs.designs} designs, ${designs.skipped} skipped` : ''}`);
    return { dashboards: restored.length, widgets, skipped, ...(designs ? { designs: designs.designs, skippedDesigns: designs.skipped } : {}) };
  }

  remove(id: string) {
    const all = this.list();
    const rest = all.filter(d => d.id !== id);
    if (rest.length !== all.length) this.homey.settings.set(WEB_DASHBOARDS_SETTING, rest);
    return { removed: rest.length !== all.length };
  }

  /** Every widget type, in the manifest's order, with its settings in Homey's language. */
  widgetTypes(language = this.homey.i18n.getLanguage()): WebWidgetType[] {
    return Object.entries(this.manifestWidgets).map(([type, w]) => {
      const settings = (Array.isArray(w.settings) ? w.settings : []).filter((x: any) => !PHONE_ONLY_SETTINGS[type]?.includes(x?.id));
      const { sections, labels } = settingSections(settings, language);
      const devices = this.deviceSetting(type, w);
      return {
        type,
        name: loc(w.name, language) || type,
        height: typeof w.height === 'number' ? w.height : null,
        transparent: w.transparent === true,
        devices: devices ? { singular: devices.singular === true, ...(devices.legacy ? { legacy: true as const } : {}) } : null,
        settings: settings.map((s: any): WebSettingDef => ({
          id: s.id,
          type: s.type,
          title: loc(s.title, language) || s.id,
          label: labels.get(String(s.id))!, // settingSections() labels every setting
          hint: loc(s.hint, language) || null,
          value: s.value ?? null,
          ...(typeof s.min === 'number' ? { min: s.min } : {}),
          ...(typeof s.max === 'number' ? { max: s.max } : {}),
          ...(Array.isArray(s.values) ? { values: s.values.map((v: any) => ({ id: String(v.id), title: loc(v.title, language) || String(v.id) })) } : {}),
          ...(s.type === 'autocomplete' && CAPABILITY_SLOTS[type]?.settings.includes(s.id) ? { picker: 'capability' as const } : {}),
        })),
        sections,
      };
    });
  }

  /**
   * The devices a widget's `devices` setting may pick (its manifest filter), by name, with their rooms and icons. For
   * another app's widget the page sends its filter (`foreign`), as only the page can read that app's manifest.
   */
  async devices(type: string, query = '', foreign: ForeignDeviceFilter = {}): Promise<WebDevice[]> {
    const other = foreignWidget(type, this.ownAppId);
    const w = other ? null : this.manifestWidgets[type];
    const setting = other ? null : this.deviceSetting(type, w);
    if (!other && !setting) throw new Error(`No devices setting: ${type}`);
    const filter = other ? { class: foreign.class || undefined, capabilities: foreign.capabilities || undefined } : setting.filter;
    const [devices, zones] = await devicesAndZones(this.homey);
    return devices
      .filter(d => passesDeviceFilter(d, filter))
      .filter(d => !other || !foreign.app || deviceApp(d) === `homey:app:${other.appId}`)
      .map(d => webDevice(d, zones))
      .filter(d => matches(query, d.name, d.zone?.name))
      .sort(byName(this.homey));
  }

  /**
   * The device value picker of a widget's slots (Device Values, Sparklines, Charts): every device with a value the slots may
   * show, by name, with its room, icon and those values (in the device's order) as they read now.
   */
  async valueDevices(type: string): Promise<WebValueDevice[]> {
    const slots = Object.prototype.hasOwnProperty.call(CAPABILITY_SLOTS, type) ? CAPABILITY_SLOTS[type] : undefined;
    if (!slots) throw new Error(`No device value settings: ${type}`);
    const kind = Object.prototype.hasOwnProperty.call(VALUE_SETTINGS, type) ? VALUE_SETTINGS[type].kind : null;
    // The apps' logs are read alongside the devices, not after them (logDevices() never throws).
    const logs = kind && kind !== 'boolean' ? this.logDevices() : Promise.resolve([]);
    const [devices, zones] = await devicesAndZones(this.homey);
    const out: WebValueDevice[] = [];
    for (const d of devices) {
      const caps = slots.caps(d).map((id) => {
        const c = describeCapability(d.capabilitiesObj?.[id], id);
        return { id, title: c.title, type: String(c.type ?? ''), units: c.units, decimals: c.decimals, min: c.min, max: c.max, values: c.values, value: d.capabilitiesObj?.[id]?.value ?? null };
      });
      if (caps.length) out.push({ ...webDevice(d, zones), caps });
    }
    out.push(...await logs);
    return out.sort(byName(this.homey));
  }

  /**
   * The numbers apps log themselves (Better Logic's variables), as the chart widgets' autocompletes list them: per app a
   * "device" `log` in a "room" of the app's name, its logs as values (`<appId>:<name>`, so the picked id is
   * `log:<appId>:<name>`, `logSlot()`). A failed read leaves them out.
   */
  private async logDevices(): Promise<WebValueDevice[]> {
    let logs;
    try {
      logs = await listAppLogs(this.homey);
    } catch (err) {
      this.log('App logs unavailable:', err);
      return [];
    }
    const apps = new Map<string, WebValueDevice>();
    for (const l of logs) {
      const slot = l.type === 'number' ? logSlot(l.id) : null;
      if (!slot) continue;
      const appId = l.ownerUri.slice('homey:app:'.length);
      const name = l.ownerName ?? appId;
      let dev = apps.get(appId);
      if (!dev) apps.set(appId, dev = { id: 'log', name, zone: { id: `app:${appId}`, name, path: [] }, icon: null, caps: [] });
      dev.caps.push({
        id: slot.slice('log:'.length), title: l.title, type: 'number', units: l.units, decimals: l.decimals,
        min: null, max: null, values: null, value: typeof l.lastValue === 'number' ? l.lastValue : null,
      });
    }
    return [...apps.values()];
  }

  /** An autocomplete setting's items, from the same listener Homey's widget settings use. */
  async autocomplete(type: string, setting: string, query: string, settings: Record<string, any> | undefined): Promise<SettingItem[]> {
    const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
    const listener = own(this.autocompletes, type) && own(this.autocompletes[type], setting) ? this.autocompletes[type][setting] : undefined;
    if (typeof listener !== 'function') throw new Error(`No autocomplete: ${type} ${setting}`);
    return listener(String(query ?? ''), settings && typeof settings === 'object' ? settings : {});
  }

  /**
   * Dashboard Shortcuts' state: each picked dashboard's name (`missing` for a deleted one), and `current`, the dashboard
   * holding the widget instance (`web-<dashboard>-<widget>`, as the page names its frames, with `:<context>` after a
   * Widget Builder widget's; both ids may hold `-`, so it's matched against every widget of the two rather than split).
   */
  shortcuts(ids: string[], instance?: string): { current: string | null, tiles: ({ id: string, name: string } | { id: string, missing: true })[] } {
    const all = this.list();
    const byId = new Map(all.map(d => [d.id, d]));
    const holder = typeof instance === 'string' && instance.startsWith('web-')
      ? all.find(d => d.columns.some(col => col.some(w => (w.type === 'shortcuts' && instance === `web-${d.id}-${w.id}`) || (w.type === 'custom' && instance.startsWith(`web-${d.id}-${w.id}:`)))))
      : undefined;
    return {
      current: holder?.id ?? null,
      tiles: ids.map((id) => {
        const d = byId.get(id);
        return d ? { id, name: d.name || this.homey.__('web.untitled') || 'Dashboard' } : { id, missing: true as const };
      }),
    };
  }

  /** Dashboard Shortcuts' `dashboardN` autocomplete: `None`, then every web dashboard by name, with its widget count. */
  dashboardItems(query: string): AutocompleteItem[] {
    if (!this.list().length) return [hintRow(this.homey.__('autocomplete.noDashboards') || 'No web dashboards yet')];
    return withNone(this.homey.__('shortcuts.none') || 'None', query, this.dashboardList(query));
  }

  /** Every web dashboard matching the query, by name, with its widget count (also the Popups cards' screens). */
  dashboardList(query: string): AutocompleteItem[] {
    return this.list()
      .map((d) => {
        const name = d.name || this.homey.__('web.untitled') || 'Dashboard';
        const count = d.columns.reduce((n, c) => n + c.length, 0);
        return { id: d.id, name, description: this.homey.__('web.widgetCount', { count }) || `${count} widgets` };
      })
      .filter(i => matches(query, i.name))
      .sort(byName(this.homey));
  }

  /** The app's strings (`locales/<lang>.json`) in Homey's language, as Homey gives a widget frame (`Homey.__`). */
  appStrings(language = this.homey.i18n.getLanguage()): Promise<Record<string, unknown>> {
    const lang = LANGUAGES.includes(language) ? language : 'en';
    let cache = this.strings.get(lang);
    if (!cache) {
      // Let go a while after: only a page being opened asks for them, and Homey's SDK holds a copy of its own.
      this.strings.set(lang, cache = sharedCache(async () => JSON.parse(await readFile(new URL(`${lang}.json`, LOCALES_DIR), 'utf8')), { keepFor: STRINGS_KEPT_MS }));
    }
    return cache.get(STRINGS_KEPT_MS);
  }

  /** For the diagnostics report: counts only. */
  describe() {
    const all = this.list();
    return {
      enabled: this.enabled,
      remote: this.remote,
      dashboards: all.length,
      withPages: all.filter(d => d.pages).length,
      widgets: all.reduce((n, d) => n + d.columns.reduce((m, c) => m + c.length, 0), 0),
    };
  }

  /**
   * A dashboard as it's kept: known widget types only, settings only of the widget's own ids (each of its type,
   * with the manifest's default where missing), at most `MAX_DEVICES` device ids. Throws on what can't be one; more
   * widgets than fit are cut, or with `whole` throw too.
   */
  private normalize(input: unknown, fresh = false, whole = false): WebDashboard {
    if (!input || typeof input !== 'object') throw new Error('Not a dashboard');
    const d = input as Record<string, any>;
    const id = typeof d.id === 'string' && ID.test(d.id) ? d.id : (fresh ? newId() : null);
    if (!id) throw new Error('A dashboard needs an id');
    const name = typeof d.name === 'string' ? d.name.trim().slice(0, 60) : '';
    const theme: WebTheme = d.theme === 'dark' || d.theme === 'light' ? d.theme : 'auto';
    const colour = typeof d.background === 'string' ? d.background.toLowerCase() : '';
    const background: WebBackground = CUSTOM_BACKGROUND.test(colour) ? colour as `#${string}`
      : (WEB_BACKGROUNDS as readonly unknown[]).includes(d.background) ? d.background : 'default';
    // How much of a widget's own fill shows over the backdrop, in steps of 5; 100 (as before there was one) isn't stored.
    const surface = typeof d.surface === 'number' && d.surface >= 0 ? Math.min(Math.round(d.surface / 5) * 5, 100) : 100;
    const width: WebColumnWidth = (WEB_COLUMN_WIDTHS as readonly unknown[]).includes(d.columnWidth) ? d.columnWidth : 'normal';
    const { columns: columnsIn, pages } = pagesIn(d);
    const ids = new Set<string>();
    const given = new Map<WebWidget, Record<string, any>>();
    let count = 0;
    const columns = columnsIn.map((col) => {
      const widgets: WebWidget[] = [];
      for (const w of Array.isArray(col) ? col : []) {
        if (count >= MAX_WIDGETS && !whole) break;
        const widget = this.normalizeWidget(w, ids);
        if (!widget) continue;
        if (count >= MAX_WIDGETS) throw new Error(`At most ${MAX_WIDGETS} widgets`);
        widgets.push(widget);
        given.set(widget, w as Record<string, any>);
        count += 1;
      }
      return widgets;
    });
    // A wide widget's columns, now that every column's widgets are known: no further than its page's last column.
    columns.forEach((col, c) => col.forEach((widget, i) => {
      const w = given.get(widget)!;
      const span = Number.isFinite(w.span) ? Math.min(Math.max(Math.round(w.span), 1), pageEnd({ columns, pages }, c) - c) : 1;
      if (span < 2) return;
      const at = Array.isArray(w.at) ? w.at : [];
      widget.span = span;
      widget.at = Array.from({ length: span - 1 }, (_, j) => {
        const n = columns[c + 1 + j].length;
        return Number.isFinite(at[j]) ? Math.min(Math.max(Math.round(at[j]), 0), n) : Math.min(i, n);
      });
    }));
    const section = typeof d.section === 'string' && ID.test(d.section) ? d.section : null;
    const code = d.code && typeof d.code.id === 'string' && CODE_ID.test(d.code.id)
      ? { id: d.code.id, name: typeof d.code.name === 'string' ? d.code.name.slice(0, 40) : '' } : null;
    const icon = iconOf(d.icon);
    return {
      id, name, theme, background, ...(surface < 100 ? { surface } : {}), columns,
      ...(section ? { section } : {}), ...(width !== 'normal' ? { columnWidth: width } : {}), ...(code ? { code } : {}),
      ...(icon ? { icon } : {}), ...(pages ? { pages } : {}),
    };
  }

  private normalizeWidget(input: unknown, ids: Set<string>): WebWidget | null {
    if (!input || typeof input !== 'object') return null;
    const w = input as Record<string, any>;
    const def = typeof w.type === 'string' && Object.prototype.hasOwnProperty.call(this.manifestWidgets, w.type)
      ? this.manifestWidgets[w.type] : null;
    const foreign = def ? null : foreignWidget(w.type, this.ownAppId);
    if (!def && !foreign) return null;
    let id = typeof w.id === 'string' && ID.test(w.id) ? w.id : newId();
    while (ids.has(id)) id = newId();
    ids.add(id);
    const title = typeof w.title === 'string' ? w.title.trim().slice(0, 60) : '';
    if (!def) {
      // Another app's widget: only the page can read its manifest (with its key), so its settings are kept as plain values.
      const deviceIds = Array.isArray(w.deviceIds) ? deviceIdList(w.deviceIds, MAX_DEVICES) : [];
      return {
        id, type: w.type, title, settings: foreignSettings(w.settings), deviceIds,
        ...(w.trusted === true ? { trusted: true as const } : {}), ...(w.scaled === true ? { scaled: true as const } : {}),
      };
    }
    const defs: any[] = Array.isArray(def.settings) ? def.settings : [];
    const given = withOldSpans(defs, w.settings && typeof w.settings === 'object' ? w.settings as Record<string, unknown> : {});
    const settings: Record<string, unknown> = {};
    for (const s of defs) {
      const value = Object.prototype.hasOwnProperty.call(given, s.id) ? settingValue(s, given[s.id]) : undefined;
      settings[s.id] = value === undefined ? (s.value ?? null) : value;
    }
    const devices = this.deviceSetting(w.type, def);
    const deviceIds = devices && Array.isArray(w.deviceIds)
      ? deviceIdList(w.deviceIds, devices.singular ? 1 : MAX_DEVICES)
      : [];
    return { id, type: w.type, title, settings, deviceIds };
  }

}

/** Why an editor's save wasn't made (`saveEdit()`), with the stored dashboard where there is one. */
export type StaleSave = { stale: 'base' | 'gone' | 'conflict', dashboard?: WebDashboard };

/**
 * A dashboard's revision: a hash of what it holds (cyrb53), so whatever writes it (a script, a restore) needs no counter.
 * The page makes the same from the copy it was sent (`revisionOf()` in settings/dashboard.js); a test checks they agree.
 */
export function revisionOf(dashboard: unknown): string {
  const text = JSON.stringify(dashboard);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** A setting's value of its type, or undefined (then the manifest's default is kept). */
function settingValue(def: any, value: unknown): unknown {
  switch (def.type) {
    case 'checkbox':
      return typeof value === 'boolean' ? value : undefined;
    case 'number': {
      if (value === null || value === '') return null;
      const n = Number(value);
      if (!Number.isFinite(n)) return undefined;
      return Math.min(Math.max(n, typeof def.min === 'number' ? def.min : -Infinity), typeof def.max === 'number' ? def.max : Infinity);
    }
    case 'text':
    case 'textarea':
      return typeof value === 'string' ? value.slice(0, MAX_TEXT) : undefined;
    case 'dropdown':
      return (def.values ?? []).some((v: any) => String(v.id) === value) ? value : undefined;
    case 'autocomplete':
      return value === null ? null : autocompleteItem(value);
    default:
      return undefined;
  }
}

const MAX_PAGE_NAME = 40;

/** Where column `c`'s page ends (the index after its last column); without pages, the dashboard. */
function pageEnd(d: { columns: unknown[], pages?: WebPage[] | null }, c: number): number {
  const of = columnPages(d);
  return of.lastIndexOf(of[c]) + 1;
}

/**
 * A dashboard's columns and pages as kept: at least one column on a page and at most six, those past them folded into the
 * sixth, so no widget is lost (without pages, as before there were any, the first six). Columns no page counts are the
 * last page's; fewer than two pages is a dashboard without.
 */
function pagesIn(d: Record<string, any>): { columns: unknown[], pages: WebPage[] | null } {
  const all: unknown[] = Array.isArray(d.columns) ? d.columns : [];
  const given: Record<string, any>[] = (Array.isArray(d.pages) ? d.pages : []).filter((p: unknown) => p && typeof p === 'object').slice(0, MAX_PAGES);
  if (given.length < 2) return { columns: all.length ? all.slice(0, MAX_COLUMNS) : [[]], pages: null };
  const columns: unknown[] = [];
  const pages: WebPage[] = [];
  let next = 0;
  given.forEach((p, i) => {
    const n = Number.isInteger(p.columns) && p.columns > 0 ? p.columns as number : 1;
    const own = i === given.length - 1 ? all.slice(next) : all.slice(next, next + n);
    next += n;
    const kept = own.length > MAX_COLUMNS
      ? [...own.slice(0, MAX_COLUMNS - 1), own.slice(MAX_COLUMNS - 1).flatMap(col => (Array.isArray(col) ? col : []))] : own;
    if (!kept.length) kept.push([]);
    columns.push(...kept);
    // An id that can't be kept is made from the page's place: every read of the same data gives the same one.
    let id = typeof p.id === 'string' && ID.test(p.id) ? p.id : `page${i + 1}`;
    while (pages.some(x => x.id === id)) id = `${id.slice(0, 36)}-${i + 1}`;
    pages.push({ id, name: typeof p.name === 'string' ? p.name.trim().slice(0, MAX_PAGE_NAME) : '', columns: kept.length });
  });
  return { columns, pages };
}

/** The dashboards' widget instances, as the page names their frames (`web-<dashboard>-<widget>`). */
function instanceIds(dashboards: WebDashboard[]): Set<string> {
  return new Set(dashboards.flatMap(d => d.columns.flat().map(w => `web-${d.id}-${w.id}`)));
}

/** The Widget Builder designs dashboards show, each once. */
function designIds(dashboards: WebDashboard[]): string[] {
  const ids = dashboards.flatMap(d => d.columns.flat().filter(w => w.type === 'custom').map(w => (w.settings?.design as { id?: unknown } | undefined)?.id));
  return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
}

/** Device ids, each once, at most `max`. */
function deviceIdList(list: unknown[], max: number): string[] {
  return [...new Set(list.filter((x: unknown): x is string => typeof x === 'string' && ID.test(x)))].slice(0, max);
}

/** The front page's choices as kept (`WebFront`), from what's stored or a backup's. */
function frontOf(saved: unknown): WebFront {
  const f = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const brand = brandOf(f.brand);
  return { widgets: f.widgets !== false, sections: sectionsOf(Array.isArray(f.sections) ? f.sections : []), ...(brand ? { brand } : {}) };
}

/** The name and icon as kept, null when neither is set. */
function brandOf(input: unknown): WebBrand | null {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
  const icon = iconOf(b.icon);
  return name || icon ? { ...(name ? { name } : {}), ...(icon ? { icon } : {}) } : null;
}

/** Sections as kept: an id (unique) and a name each, at most `MAX_SECTIONS`. */
function sectionsOf(input: unknown[]): WebSection[] {
  const out: WebSection[] = [];
  for (const x of input) {
    if (out.length >= MAX_SECTIONS) break;
    const s = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    if (typeof s.id !== 'string' || !ID.test(s.id) || out.some(y => y.id === s.id)) continue;
    out.push({ id: s.id, name: typeof s.name === 'string' ? s.name.trim().slice(0, 60) : '' });
  }
  return out;
}

function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
