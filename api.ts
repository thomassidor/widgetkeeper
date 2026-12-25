import type { App } from 'homey';
import type WidgetkeeperApp from './app.js';
import { deviceNamesState, setDeviceNames } from './lib/deviceNames.js';
import { scopesAllow, type KeyUse } from './lib/PersonalApiKey.js';
import { setTimeFormat, timeFormatOf } from './lib/timeFormat.js';
import { homeyTemperatureScale, setTemperatureUnit, shownTemperatureScale, temperatureUnitOf } from './lib/temperatureUnit.js';
import { idList, keyResult, requireId } from './lib/widgetApi.js';
import { MAX_DASHBOARDS, MAX_PAGES, MAX_SECTIONS, MAX_WIDGETS } from './lib/WebDashboardService.js';
import { autocompleteKeyUse, callWidgetRoute, pageKeyUse, type WidgetApis } from './lib/widgetRoutes.js';
import adaptive from './widgets/adaptive/api.js';
import battery from './widgets/battery/api.js';
import calendar from './widgets/calendar/api.js';
import dayssince from './widgets/dayssince/api.js';
import devicepanel from './widgets/devicepanel/api.js';
import keypad from './widgets/keypad/api.js';
import lightrooms from './widgets/lightrooms/api.js';
import moods from './widgets/moods/api.js';
import popups from './widgets/popups/api.js';
import shortcuts from './widgets/shortcuts/api.js';
import custom from './widgets/custom/api.js';
import stack, { PAGE_APIS } from './widgets/stack/api.js';
import valueboard from './widgets/valueboard/api.js';
import webpage from './widgets/webpage/api.js';
import { readEnergyReport } from './lib/energyReport.js';
import { finishList } from './lib/autocomplete.js';
import { APP_SETTINGS_SCOPE, appSettingValues, findAppSettingsRoute, setAppSettingFlag } from './lib/webAppSettings.js';

type Homey = App['homey'];

/**
 * Every widget's API, by widget id, for the web dashboards' frames (the Smart Stack's included, and Days Since, Lights by
 * Room, Value Board, Batteries, Device Panel, Calendar, Moods, Adaptive Shortcuts, Dashboard Shortcuts, Web Page, Popups and Keypad, which aren't stack pages; a Popups widget on a web dashboard never
 * calls it).
 */
export const WEB_APIS: WidgetApis = { ...PAGE_APIS, stack, dayssince, lightrooms, valueboard, battery, devicepanel, calendar, moods, adaptive, shortcuts, webpage, popups, keypad, custom };

/** Why the web page's own key (`key`) may not do what the app's stored key would do here, or null when it may. */
async function pageKeyProblem(app: WidgetkeeperApp, key: unknown, use: KeyUse): Promise<'keyInvalid' | 'keyScope' | null> {
  const scopes = typeof key === 'string' && key ? await app.apiKey.scopesOf(key) : null;
  if (!scopes) return 'keyInvalid';
  return scopesAllow(scopes, use) ? null : 'keyScope';
}

/** The page opened through Homey's cloud says so on every request (`?away=1`); see `WEB_REMOTE_SETTING`. */
function isAway(query: Record<string, string> | undefined) {
  return query?.away === '1';
}

/**
 * While the web dashboards have a password (`WebPassword`), their routes only answer a browser that also signed in
 * with it: its session token is `?session=` on every request, on top of the personal API key Homey checks.
 */
function assertWebSession(app: WidgetkeeperApp, query: Record<string, string> | undefined) {
  app.web.assertEnabled(isAway(query));
  if (!signedIn(app, query)) throw new Error('Web dashboards password required');
}

/** No password, or a browser signed in with it, or a screen added with it (`WebScreens`). */
function signedIn(app: WidgetkeeperApp, query: Record<string, string> | undefined) {
  return !app.webPassword.isSet || app.webPassword.check(query?.session) || !!app.webScreens?.checkSession(query?.session);
}

const api = {
  /**
   * Used by the app settings page: `GET /diagnostics[?device=<id or name>]`. With `heatmap=<deviceId>:<capabilityId>[:<days>]`,
   * the report also has the heatmap widget's history for it (`npm run diagnostics -- --heatmap …`). With `gc=1`, the
   * memory again after a full garbage collection (`npm run diagnostics -- --gc`).
   */
  async getDiagnostics({ homey, query }: { homey: Homey, query: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    const report: Record<string, unknown> = await app.diagnostics.report(query.device || undefined, { gc: query.gc === '1', memoryOnly: query.memory === '1' });
    if (query.memory === '1') return report;
    if (query.heatmap) {
      const [deviceId, capabilityId, days] = query.heatmap.split(':');
      try {
        report.heatmapHistory = await app.heatmap.getHistory(deviceId, capabilityId, Number(days) || 7);
      } catch (err) {
        report.heatmapHistory = { error: err instanceof Error ? err.message : String(err) };
      }
    }
    // Homey Energy's own report for a period, as it comes, to learn its shape (lib/energyReport.ts).
    if (query.energyReport) report.energyReport = await readEnergyReport(homey, query.energyReport);
    return report;
  },

  /**
   * Used by the app settings page: whether the personal API key (Variables and Flow Buttons) is saved, never
   * the key itself. The path predates Flow Buttons.
   */
  async getVariablesKey({ homey }: { homey: Homey }) {
    const app = homey.app as WidgetkeeperApp;
    return { set: app.apiKey.has() };
  },

  /**
   * Used by the app settings page: checks and saves the personal API key (`{key: ''}` removes it). The answer says
   * whether it may change variables and start flows, or why it wasn't saved.
   */
  async putVariablesKey({ homey, body }: { homey: Homey, body: { key?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.apiKey.save(typeof body?.key === 'string' ? body.key : '');
  },

  /** Used by the app settings page: how the widgets show device names, with examples from the Homey's own. */
  async getDeviceNames({ homey }: { homey: Homey }) {
    const app = homey.app as WidgetkeeperApp;
    return deviceNamesState(homey, (...args) => app.log(...args));
  },

  /** Used by the app settings page: `{mode, separator?}` → `{ok, …}` as above, or `{ok: false, reason: 'separator'}`. */
  async putDeviceNames({ homey, body }: { homey: Homey, body: { mode?: unknown, separator?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    try {
      return await setDeviceNames(homey, (...args) => app.log(...args), body);
    } catch (err) {
      // In the diagnostics report: the settings page may only learn that it failed.
      app.error(`Names: could not save ${JSON.stringify(body)}:`, err);
      throw err;
    }
  },

  /** Used by the app settings page: the widgets' time format, `{timeFormat}` (`auto`, `24` or `12`). */
  async getTimeFormat({ homey }: { homey: Homey }) {
    return { timeFormat: timeFormatOf(homey) };
  },

  /** Used by the app settings page: `{timeFormat}` → `{ok, timeFormat}`, sent to open widgets; `{ok: false}` for another value. */
  async putTimeFormat({ homey, body }: { homey: Homey, body: { timeFormat?: unknown } }) {
    return setTimeFormat(homey, body);
  },

  /** Used by the app settings page: what Adaptive Shortcuts has learnt, `{events, enough, since, resetAt}`. */
  async getAdaptive({ homey }: { homey: Homey }) {
    return (homey.app as WidgetkeeperApp).adaptive.summary();
  },

  /** Used by the app settings page: forgets what Adaptive Shortcuts has learnt (open widgets read again). */
  async putAdaptiveReset({ homey }: { homey: Homey }) {
    return (homey.app as WidgetkeeperApp).adaptive.reset();
  },

  /**
   * Used by the app settings page: the widgets' temperature unit, `{temperatureUnit, shown, homey}` (the setting, `auto`,
   * `c` or `f`; the scale shown; the Homey's own, which Automatic follows).
   */
  async getTemperatureUnit({ homey }: { homey: Homey }) {
    return { temperatureUnit: temperatureUnitOf(homey), shown: shownTemperatureScale(homey), homey: homeyTemperatureScale(homey) };
  },

  /** Used by the app settings page: `{temperatureUnit}` → `{ok, temperatureUnit, shown}`, sent to open widgets; `{ok: false}` for another value. */
  async putTemperatureUnit({ homey, body }: { homey: Homey, body: { temperatureUnit?: unknown } }) {
    return setTemperatureUnit(homey, body);
  },

  /** The running app's version: an open web dashboards page reloads itself when it's not the one it started with. */
  async getWebVersion({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    assertWebSession(homey.app as WidgetkeeperApp, query);
    return { version: homey.manifest.version };
  },

  /** The Widget Builder's designs, read again as its page opens: another browser may have changed them. */
  async getWebDesigns({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { designs: app.custom.all() };
  },

  /**
   * The Widget Builder's page: saves a design (a new one gets an id); answers it as kept and the library. `base`: the
   * `updatedAt` the page's copy started from; a design saved or deleted elsewhere since isn't written over
   * (`{ok: false, reason: 'changed', designs}`). `by`: the open page, whose own save it may have been.
   */
  async putWebDesign({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const { id, base, by } = (body ?? {}) as { id?: unknown, base?: unknown, by?: unknown };
    if (typeof base === 'number' && app.custom.changedSince(id, base, by)) return { ok: false, reason: 'changed', designs: app.custom.all() };
    const design = app.custom.save(body, by);
    return { design, designs: app.custom.all() };
  },

  async deleteWebDesign({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { ...app.custom.remove(params?.id || ''), designs: app.custom.all() };
  },

  /** Duplicate: a copy of a design with new ids, last in the library. */
  async postWebDesignCopy({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const design = app.custom.duplicate(params?.id || '');
    return { design, designs: app.custom.all() };
  },

  /** The Widget Builder's home, edit mode: the designs' new order (`{order: ids}`; ones left out keep theirs, last). */
  async putWebDesignOrder({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { order?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    app.custom.reorder(body?.order);
    return { designs: app.custom.all() };
  },

  /** The Widget Builder's Flow inputs: each with its value now, how many devices have one, and the designs using it. */
  async getWebInputs({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { inputs: app.custom.inputSummary() };
  },

  /** Adds a Flow input (no id) or changes one; `{ok: false, reason: 'taken'}` for a name another has. */
  async putWebInput({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    try {
      const input = app.custom.saveInput(body);
      return { ok: true, input, inputs: app.custom.inputSummary() };
    } catch (err) {
      if ((err as { reason?: string }).reason === 'taken') return { ok: false, reason: 'taken' };
      throw err;
    }
  },

  /** Deletes a Flow input and its values; settings bound to it show their own again. */
  async deleteWebInput({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { ...app.custom.removeInput(params?.id || ''), inputs: app.custom.inputSummary() };
  },

  /**
   * The Widget Builder's JSON feeds: each with its address (this session may change it), its headers' names (never
   * their values), when it was last read and why it failed.
   */
  async getWebFeeds({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { feeds: app.feeds.summary() };
  },

  /**
   * Adds a feed (no id) or changes one (`{id?, name, url, every, headers?: [{name, value?}]}`, a header without a value
   * keeping the one it had); `{ok: false, reason: 'address' | 'name' | 'taken' | 'full'}`.
   */
  async putWebFeed({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    try {
      const feed = app.feeds.save(body);
      return { ok: true, feed, feeds: app.feeds.summary() };
    } catch (err) {
      const reason = (err as { reason?: string }).reason;
      if (reason) return { ok: false, reason };
      throw err;
    }
  },

  /** Deletes a feed and its address; the values reading it show nothing. */
  async deleteWebFeed({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { removed: app.feeds.remove(params?.id || ''), feeds: app.feeds.summary() };
  },

  /** The builder's look at a feed to pick a path from (`{force}` reads it now): `{ok, data, at}` or `{ok: false, reason}`. */
  async postWebFeedSample({ homey, query, params, body }: { homey: Homey, query?: Record<string, string>, params: Record<string, string>, body?: { force?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.feeds.sample(params?.id || '', { force: body?.force === true });
  },

  /** The builder's preview of a design as it's being built (not saved): what the widget's `/state` would answer. */
  async postWebDesignPreview({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { design?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.custom.previewState(body?.design);
  },

  /** The builder's lists to pick from (`{what: flow | variable, query}`), as the widgets' autocompletes list them. */
  async postWebDesignPick({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { what?: unknown, query?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const q = String(body?.query ?? '');
    if (body?.what === 'flow') return finishList(homey, q, await app.flows.listFlows(q));
    if (body?.what === 'variable') return finishList(homey, q, await app.variables.listVariables(q));
    if (body?.what === 'image') return finishList(homey, q, await app.custom.imageDevices(q));
    throw new Error('Nothing to pick');
  },

  /** The builder's preview of a Widget Builder image: a device's picture (`{device}`), `{type, data}` base64. */
  async postWebDesignImage({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { device?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.custom.deviceImage(requireId(body?.device, 'device'));
  },

  /** The icon picker's list: `[{id, name}]`, the page draws the icons itself. */
  async getWebIcons({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    assertWebSession(homey.app as WidgetkeeperApp, query);
    return (homey.app as WidgetkeeperApp).flows.iconNames();
  },

  /**
   * The web dashboards page (`settings/dashboard.html`, opened in a browser with a personal API key): what it needs
   * to start: the widget types and their settings, the app's strings and the dashboards, all in Homey's language.
   */
  async getWebSetup({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    const language = homey.i18n.getLanguage();
    // Turned off: only what the page needs to say so.
    if (!app.web.enabled) return { appId: homey.manifest.id, disabled: true, language, strings: await app.web.appStrings(language) };
    // Away from home without remote access: the same, and why.
    if (isAway(query) && !app.web.remote) {
      return { appId: homey.manifest.id, disabled: true, away: true, language, strings: await app.web.appStrings(language) };
    }
    // A password set and this browser not signed in with it: only what the page needs to ask for it.
    if (!signedIn(app, query)) {
      return { appId: homey.manifest.id, passwordRequired: true, language, strings: await app.web.appStrings(language) };
    }
    // The Homey id is for the realtime socket's handshake (`handshakeClient {token, homeyId}`).
    const [homeyId, strings] = await Promise.all([homey.cloud.getHomeyId(), app.web.appStrings(language)]);
    return {
      appId: homey.manifest.id,
      appVersion: homey.manifest.version,
      homeyId,
      language,
      strings,
      widgets: app.web.widgetTypes(language),
      dashboards: app.web.list(),
      front: app.web.front(),
      codes: app.keypad.listCodes(), // names and lengths, for a dashboard's code
      maxDashboards: MAX_DASHBOARDS, maxWidgets: MAX_WIDGETS, maxPages: MAX_PAGES,
      maxSections: MAX_SECTIONS,
      popups: app.popups.all(),
      dim: app.webDim?.state() ?? null,
      sync: app.webSync?.status() ?? {},
      designs: app.custom?.all() ?? [], // the Widget Builder's library (`lib/CustomWidgetService.ts`)
      inputs: app.custom?.inputSummary() ?? [], // its Flow inputs
      feeds: app.feeds?.summary() ?? [], // its JSON feeds
    };
  },

  /**
   * Used by the app settings page: the web dashboards page's address on the home network, and away from home through
   * Homey's cloud relay (`https://<homeyId>.connect.athom.com`, which serves the page and relays the API and socket;
   * the SDK has no getter for it). Shown while they're on.
   */
  async getWebAddress({ homey }: { homey: Homey }) {
    const [address, homeyId] = await Promise.all([homey.cloud.getLocalAddress(), homey.cloud.getHomeyId()]);
    const page = `/app/${homey.manifest.id}/settings/dashboard.html`;
    return { url: `http://${address.replace(/:80$/, '')}${page}`, remoteUrl: `https://${homeyId}.connect.athom.com${page}` };
  },

  /**
   * The web dashboards' editor: the devices a widget's devices setting may pick (`?type=&query=`; another app's widget
   * also sends its filter, `&class=&capabilities=&app=1`).
   */
  async getWebDevices({ homey, query }: { homey: Homey, query: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.devices(query.type || '', query.query || '', { class: query.class, capabilities: query.capabilities, app: query.app === '1' });
  },

  /** The web dashboards' editor: the devices and their values for a widget's device value slots (`?type=`). */
  async getWebValues({ homey, query }: { homey: Homey, query: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.valueDevices(query.type || '');
  },

  /**
   * The web dashboards' editor: an autocomplete setting's items (`{type, setting, query, settings, key}`). One that
   * reads with the app's stored key (the Smart Stack's dashboards) answers only when the page's own key may too.
   */
  async postWebAutocomplete({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: Record<string, any> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const [type, setting] = [String(body?.type ?? ''), String(body?.setting ?? '')];
    const use = autocompleteKeyUse(type, setting);
    const problem = use && await pageKeyProblem(app, body?.key, use);
    if (problem) return [{ id: 'none', name: homey.__(`stack.${problem}`) || problem, description: homey.__('stack.keyHint') || 'Widgetkeeper → Configure: an API key with the Homey permission.' }];
    return app.web.autocomplete(type, setting, String(body?.query ?? ''), body?.settings);
  },

  /**
   * Saves a web dashboard (a new one gets an id); answers it as kept. The editor sends the revision its edits started
   * from, `rev`; when the stored one is newer: `{stale: 'base'}` (sent again with `base`, that copy, both sides' changes
   * are kept), `{stale: 'conflict', dashboard}` or `{stale: 'gone'}` (`saveEdit()`).
   */
  async putWebDashboard({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.saveEdit(body);
  },

  /** The front page's edit mode: `{order?: dashboard ids, widgets?: boolean}` (the carousel). */
  async putWebFront({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.saveFront(body);
  },

  async deleteWebDashboard({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const removed = app.web.remove(params?.id || '');
    if (removed.removed) app.webSync?.unlink(params?.id || '');
    return removed;
  },

  /** Syncing with Homey dashboards (`lib/WebSyncService.ts`): the nightly schedule and each linked dashboard's state. */
  async getWebSync({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { schedule: app.webSync.schedule(), links: app.webSync.status() };
  },

  /** The front page's Settings: `{nightly?, time?: 'HH:MM'}`; answers the schedule as kept. */
  async putWebSync({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.webSync.setSchedule(body);
  },

  /** Sync all now: `{results: {[id]: LastSync}}`. */
  async postWebSyncAll({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return { results: await app.webSync.syncAll() };
  },

  /**
   * The Homey dashboards to link to (`{ok, dashboards: [{id, name, linked}]}`), or why not: the stored key can't read
   * them, or (`page: true`) this page's own (`{key}`) may not.
   */
  async postWebSyncHomey({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body?: { key?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const reason = await pageKeyProblem(app, body?.key, 'dashboards');
    if (reason) return { ok: false, reason, page: true };
    return keyResult(app, 'Web sync dashboards', async () => ({ dashboards: await app.webSync.homeyDashboards() }));
  },

  /**
   * The editor's Sync: links the dashboard (`{homeyId: <id> | 'new', start: 'web'|'homey', prefer, key}`) and syncs it, or
   * for a linked one with only `{prefer}`, changes which side wins a conflict. A new link acts on Homey's dashboards with
   * the stored key, so the page's own must be allowed to as well; an existing one syncs for every page.
   */
  async putWebDashboardSync({ homey, query, params, body }: { homey: Homey, query?: Record<string, string>, params: Record<string, string>, body?: any }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const id = params?.id || '';
    if (body?.homeyId === undefined && app.webSync.status()[id]) return { ok: true, link: app.webSync.setPrefer(id, body?.prefer) };
    const reason = await pageKeyProblem(app, body?.key, 'dashboards');
    if (reason) return { ok: false, reason, page: true };
    return keyResult(app, 'Web sync link', () => app.webSync.link(id, body ?? {}));
  },

  /** Sync now (`?ifOlder=<seconds>`: only when the last sync is older, as when a dashboard is opened): the `LastSync`. */
  async postWebDashboardSync({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const older = Number(query?.ifOlder);
    return app.webSync.sync(params?.id || '', Number.isFinite(older) && older > 0 ? { ifOlderMs: older * 1000 } : {});
  },

  /** Stops syncing a dashboard; both stay as they are. */
  async deleteWebDashboardSync({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.webSync.unlink(params?.id || '');
  },

  /**
   * A dashboard's code (`{code}`), typed to edit it or go back to the front page: `{ok}`, or `{ok: false, reason:
   * wrongCode (left) | locked (retryAfter) | missing}`. The page asks it; wrong ones count as at a Keypad.
   */
  async postWebDashboardUnlock({ homey, query, params, body }: { homey: Homey, query?: Record<string, string>, params: Record<string, string>, body: { code?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const dashboard = app.web.list().find(d => d.id === params?.id);
    if (!dashboard) return { ok: false, reason: 'missing' };
    return app.keypad.unlock(dashboard.code?.id ?? null, body?.code, dashboard.name);
  },

  /** The front page's edit mode: copies a dashboard right after it; answers `{dashboard, dashboards}`. */
  async postWebDashboardCopy({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.duplicate(params?.id || '');
  },

  /**
   * The editor: copies one widget, with its tile names, to a dashboard (`{to, column, as?}`, the same one or another);
   * answers `{dashboard, widget, dashboards}`, `widget` the copy's id.
   */
  async postWebWidgetCopy({ homey, query, params, body }: { homey: Homey, query?: Record<string, string>, params: Record<string, string>, body?: any }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.copyWidget(params?.id || '', params?.widget || '', String(body?.to ?? ''), body?.column, body?.as);
  },

  /**
   * The editor's Add page: another dashboard's pages (`{from}`) copied after this one's; answers `{dashboard, page,
   * dashboards}`, `page` the first one added.
   */
  async postWebDashboardPages({ homey, query, params, body }: { homey: Homey, query?: Record<string, string>, params: Record<string, string>, body?: any }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.addPages(params?.id || '', String(body?.from ?? ''));
  },

  /** The front page's edit mode: the web dashboards as one file (`WebBackup`), every one or those `?ids=a,b` names. */
  async getWebBackup({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.backup(query?.ids === undefined ? undefined : idList(query.ids));
  },

  /** The front page's edit mode: restores a backup's dashboards, keeping the others; answers `{dashboards, widgets, skipped, designs, skippedDesigns}`. */
  async putWebBackup({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: unknown }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.web.restore(body);
  },

  /**
   * `{type, method, path, query, body, key}`: a web dashboard widget's own request (`Homey.api(method, path, body)`
   * in its frame), handed to that widget's API as if it came from a Homey dashboard. A route that acts with the
   * app's stored key (a variable, a flow, a speaker's card, a dashboard; `routeKeyUse()`) runs only when the page's
   * own `key` may do the same, so a weaker key can't borrow the stored one's permissions. Otherwise it answers
   * `{ok: false, reason}`, as those routes do without a usable key. Likewise a route that changes a device with the
   * app's own token (`DEVICE_WRITES`) runs only when the page's key may control devices; otherwise it throws, and the
   * widget shows its own failure.
   */
  async postWebCall({ homey, query, body }: {
    homey: Homey,
    query?: Record<string, string>,
    body: { type?: unknown, method?: unknown, path?: unknown, query?: unknown, body?: unknown, key?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const [type, method, path] = [String(body?.type ?? ''), String(body?.method ?? ''), String(body?.path ?? '')];
    const use = pageKeyUse(type, method, path, body?.body);
    const problem = use && await pageKeyProblem(app, body?.key, use);
    if (problem && use === 'devices') throw new Error(`This browser's API key may not change devices (${problem})`);
    if (problem) return { ok: false, reason: problem };
    return callWidgetRoute(homey, WEB_APIS, type, method, path, body?.query, body?.body);
  },

  /**
   * The web dashboards' Settings dialog: the app settings page's cards (`settings/app-settings.js`), whose calls come
   * here as `{key, method, path, body}` (`lib/webAppSettings.ts`): one of the settings page's routes, answered as it
   * would be, or `GET`/`PUT /settings` for the app settings the cards read and write. Signed in as every web route,
   * and only with this browser's own key having full access (`homey`); otherwise it throws `… (keyScope)` or
   * `… (keyInvalid)`, and the dialog leaves the app's tabs out.
   */
  async postWebAppSettings({ homey, query, body }: {
    homey: Homey,
    query?: Record<string, string>,
    body: { key?: unknown, method?: unknown, path?: unknown, body?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    const scopes = typeof body?.key === 'string' && body.key ? await app.apiKey.scopesOf(body.key) : null;
    if (!scopes) throw new Error("This browser's API key wasn't accepted (keyInvalid)");
    if (!scopes.includes(APP_SETTINGS_SCOPE)) throw new Error("This browser's API key may not change the app's settings (keyScope)");
    const method = String(body?.method ?? '').toUpperCase();
    if (body?.path === '/settings' && method === 'GET') return appSettingValues(homey);
    if (body?.path === '/settings' && method === 'PUT') return setAppSettingFlag(homey, body?.body, isAway(query));
    const route = findAppSettingsRoute(method, body?.path);
    if (!route) throw new Error(`Not an app setting: ${method} ${String(body?.path)}`);
    const handler = (api as Record<string, any>)[route.handler] as (args: object) => Promise<unknown>;
    return handler({ homey, params: route.params, query: route.query, body: body?.body ?? {} });
  },

  /** The app settings page: the Keypad's codes by name and length (`{codes}`), never their digits or hashes. */
  async getKeypadCodes({ homey }: { homey: Homey }) {
    const app = homey.app as WidgetkeeperApp;
    return { codes: app.keypad.listCodes() };
  },

  /**
   * The app settings page: a new Keypad code, `{name, code, current}` → `{ok, codes}` or `{ok: false, reason}`. While
   * there are codes, `current` must be one of them: anyone whose API key may call the app reaches this route.
   */
  async postKeypadCode({ homey, body }: { homey: Homey, body: { name?: unknown, code?: unknown, current?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.keypad.addCode(body?.name, body?.code, body?.current);
  },

  /**
   * The app settings page: a Keypad code's new digits, `{current, code}`. The current one is needed: anyone whose API key
   * may call the app reaches this route, not only the owner.
   */
  async putKeypadCode({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { current?: unknown, code?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.keypad.changeCode(params?.id, body?.current, body?.code);
  },

  /** The app settings page: removes a Keypad code (its widgets refuse their buttons until another is picked). */
  async deleteKeypadCode({ homey, params }: { homey: Homey, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    return app.keypad.removeCode(params?.id);
  },

  /** Used by the app settings page: whether the web dashboards have a password, never the password. */
  async getWebPassword({ homey }: { homey: Homey }) {
    const app = homey.app as WidgetkeeperApp;
    return { set: app.webPassword.isSet };
  },

  /**
   * Used by the app settings page: sets the web dashboards' password (`{password: ''}` removes it). While one is set,
   * `current` must be it (anyone whose API key may call the app reaches this route, not only the owner).
   */
  async putWebPassword({ homey, body }: { homey: Homey, body: { password?: unknown, current?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    const password = typeof body?.password === 'string' ? body.password : '';
    const res = await app.webPassword.setPassword(password, body?.current);
    // Set by someone who knew it: the screens stay signed in (browsers sign in again).
    if (res.ok && password) app.webScreens.grantAll();
    return res;
  },

  /**
   * The web dashboards page, with its API key: signs the browser in with the password (`{password}` →
   * `{ok: true, token}` or `{ok: false, reason: notSet|wrong|locked, retryAfter}`).
   */
  async postWebLogin({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { password?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    app.web.assertEnabled(isAway(query));
    return app.webPassword.login(body?.password);
  },

  /** The app settings page: the screens added with a code (`WebScreens`), by name, never their codes or keys. */
  async getWebScreens({ homey }: { homey: Homey }) {
    const app = homey.app as WidgetkeeperApp;
    await app.webScreens.checkKeys();
    // With the dashboards' names, for each screen's Opens on (the page's own front page lists them to any key holder too).
    return { screens: app.webScreens.list(), dashboards: app.web.list().map(d => ({ id: d.id, name: d.name })) };
  },

  /**
   * The app settings page: a new screen, `{name, key, current}` → `{ok, code, devices, screens}` (the code only this
   * once) or `{ok: false, reason: name | keyInvalid | full | wrong | locked}`. While the password is set, `current`
   * must be it: anyone whose API key may call the app reaches this route.
   */
  async postWebScreen({ homey, body }: { homey: Homey, body: { name?: unknown, key?: unknown, current?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.webScreens.add(body?.name, body?.key, body?.current);
  },

  /**
   * The app settings page's New code: `{key, current}` (the screen's key pasted again, or a new one) → as adding one,
   * or `{ok: false, reason: 'missing'}`. The old code stops working.
   */
  async putWebScreen({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { key?: unknown, current?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.webScreens.renew(params?.id, body?.key, body?.current);
  },

  /**
   * The app settings page's *Opens on*: `{dashboard}`, a web dashboard's id or null (the front page, or the address the
   * screen was given) → `{ok, screens}`, or `{ok: false, reason: 'missing' | 'dashboard'}` (no such screen or dashboard).
   */
  async putWebScreenDashboard({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { dashboard?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    const dashboard = body?.dashboard ?? null;
    if (dashboard !== null && !app.web.list().some(d => d.id === dashboard)) return { ok: false, reason: 'dashboard' };
    return app.webScreens.setDashboard(params?.id, dashboard);
  },

  /** The app settings page: removes a screen (its code stops working; the page forgets the key it got from it). */
  async deleteWebScreen({ homey, params }: { homey: Homey, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    return app.webScreens.remove(params?.id);
  },

  /**
   * The web dashboards page on a screen without a key yet: its code (`{code}`, from `#code=` or typed) → `{ok, key,
   * session?}` or `{ok: false, reason: wrong | locked | keyApps, retryAfter}`. Public, as the screen has no key to call the app
   * with; wrong codes lock every code for a while. Only while the web dashboards are on (and away from home, Remote
   * access; as for the rest, Homey doesn't say where a request came from, so that's the page's `away=1`).
   */
  async postWebScreenCode({ homey, query, body }: { homey: Homey, query?: Record<string, string>, body: { code?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    app.web.assertEnabled(isAway(query));
    const res = await app.webScreens.redeem(body?.code);
    // A dashboard deleted since isn't sent: the page opens where it would without one.
    if (res.ok && res.dashboard && !app.web.list().some(d => d.id === res.dashboard)) delete res.dashboard;
    return res;
  },

  /** The web dashboards page: signs the browser out (`?session=`). */
  async postWebLogout({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    app.webPassword.logout(query?.session);
    return null;
  },

  /** The web dashboards page: the open popups (after a reconnect, so a screen that was offline catches up). */
  async getWebPopups({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.popups.all();
  },

  /** The web dashboards page: the levels Flows set (after a reconnect, so a screen that was offline catches up). */
  async getWebDim({ homey, query }: { homey: Homey, query?: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.webDim.state();
  },

  /** The web dashboards page: a popup's picture, `{type, data}` (a camera's is read again on every call). */
  async getWebPopupImage({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.popups.imageFromSession(params.id);
  },

  /** The web dashboards page: an open popup's camera streams, `{videos, h265}`, to play it live. */
  async getWebPopupVideos({ homey, query, params }: { homey: Homey, query?: Record<string, string>, params: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.popups.videosFromSession(params.id);
  },

  /** The web dashboards page: the answer to a question (`{answer: true|false}`); the first one from any screen wins. */
  async postWebPopupAnswer({ homey, query, params, body }: {
    homey: Homey, query?: Record<string, string>, params: Record<string, string>, body: { answer?: unknown },
  }) {
    const app = homey.app as WidgetkeeperApp;
    assertWebSession(app, query);
    return app.popups.answerFromSession(params.id, body?.answer);
  },

  /**
   * The prompt page a Popups widget opens in the phone app's in-app browser (`settings/popup.html`), which has no login:
   * public, so only the popup's token (`{t}`, in the body) lets it read the popup, its picture or answer it. Its first
   * call asks for the strings (`{strings: true}`); its polls don't.
   */
  async postPopup({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { t?: unknown, strings?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    const popup = app.popups.page(params.id, body?.t);
    if (body?.strings !== true) return popup;
    const language = homey.i18n.getLanguage();
    const strings = await app.web.appStrings(language);
    return { ...popup, language, strings: (strings as any)?.popups ?? {} };
  },

  async postPopupImage({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { t?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.popups.imageWithToken(params.id, body?.t);
  },

  async postPopupAnswer({ homey, params, body }: { homey: Homey, params: Record<string, string>, body: { t?: unknown, answer?: unknown } }) {
    const app = homey.app as WidgetkeeperApp;
    return app.popups.answerWithToken(params.id, body?.answer, body?.t);
  },
};

export default api;
