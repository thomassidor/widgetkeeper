import type WidgetkeeperApp from '../app.js';
import { finishList } from './autocomplete.js';
import { VALUE_SETTINGS } from './SparklineService.js';

/**
 * An item of an autocomplete setting: a `name`, and what the widget reads from the choice Homey keeps (usually an
 * `id`; the thermostat's presets carry `capabilityId` and `value` instead).
 */
export type SettingItem = { name: string, description?: string, image?: string, id?: string, [key: string]: unknown };

/** An autocomplete setting's listener: the typed query and the widget's other settings (an autocomplete as the item chosen). */
export type AutocompleteListener = (query: string, settings: Record<string, any> | undefined) => Promise<SettingItem[]>;

const VALUE_SLOTS = [1, 2, 3, 4, 5, 6];
const VARIABLE_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PRESET_SLOTS = [1, 2, 3, 4];
const FLOW_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];
const KEYPAD_BUTTONS = [1, 2, 3];
const SHORTCUT_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];
const MEDIA_BUTTONS = [1, 2, 3, 4, 5, 6, 7, 8];
const DAYS_SINCE_COUNTERS = [1, 2, 3, 4, 5, 6, 7, 8];
const MATRIX_COLUMNS = [1, 2, 3, 4, 5, 6];
const CAMERA_SLOTS = [1, 2, 3, 4, 5, 6];
const MOOD_ROOMS = [1, 2, 3, 4];

/**
 * Every autocomplete setting's listener, by widget and setting id. `app.ts` registers them with Homey (the widget
 * settings in the Homey app) and the web dashboards' editor calls the same ones (`/web/autocomplete`).
 */
export function widgetAutocompletes(app: WidgetkeeperApp): Record<string, Record<string, AutocompleteListener>> {
  const table: Record<string, Record<string, AutocompleteListener>> = {};
  // Every list ends the same way: best matches first, then at most `MAX_ROWS` (`settings.wholeList`, not a setting of
  // any widget: everything, for `npm run test-dashboards`, which picks devices by capability from the whole list).
  const add = (widget: string, setting: string, fn: AutocompleteListener, { cap = true } = {}) => {
    (table[widget] ??= {})[setting] = async (query, settings) => finishList(app.homey, query, await fn(query, settings), { cap: cap && !settings?.wholeList });
  };

  // Thermostat: the device, the value beside its name (Device Values' pairs), then per-button options read from the device.
  add('thermostat', 'device', query => app.thermostat.listDevices(query));
  add('thermostat', 'sensor', query => app.values.listSlots(query));
  for (const n of [1, 2, 3]) {
    add('thermostat', `b${n}Temp`, (query, settings) => app.thermostat.listTemperatures(settings?.device?.id, query));
    for (const field of ['Mode', 'Extra']) {
      add('thermostat', `b${n}${field}`, (query, settings) => app.thermostat.listEnumOptions(settings?.device?.id, query));
    }
  }

  // Heatmap: the device, then one of its logged capabilities.
  add('heatmap', 'device', query => app.heatmap.listDevices(query));
  add('heatmap', 'capability', (query, settings) => app.heatmap.listCapabilities(settings?.device?.id, query));

  // Device values and sparklines: every tile slot lists the `Device · Capability` pairs; a value tile's second value, the
  // other values of that tile's device.
  for (const n of VALUE_SLOTS) {
    add('values', `slot${n}`, query => app.values.listSlots(query));
    add('values', `second${n}`, (query, settings) => app.values.listSecondValues(settings?.[`slot${n}`]?.id, query, n));
  }
  // Value matrix: each column's capability, from every number capability on the Homey.
  for (const n of MATRIX_COLUMNS) add('valuematrix', `col${n}`, query => app.valueMatrix.listColumns(query));
  // Combined value: the value it folds, from the same list.
  add('combined', 'capability', query => app.combined.listCapabilities(query));
  // Flow tiles: the board, by name (what's typed is a new one, which a Flow card fills later).
  add('flowtiles', 'board', async query => app.flowTiles.listBoards(query, { create: true }), { cap: false });

  // Sparklines and the chart widgets: each value from Sparklines' list (logged numbers; Chart · Totals' meters first,
  // Chart · Stacked's power first, Chart · Timeline's booleans and numbers), by `VALUE_SETTINGS`.
  for (const [widget, { ids, kind }] of Object.entries(VALUE_SETTINGS)) {
    for (const id of ids) add(widget, id, query => app.sparklines.listSlots(query, kind));
  }

  // Variables: every slot lists all Logic variables.
  for (const n of VARIABLE_SLOTS) add('variables', `slot${n}`, query => app.variables.listVariables(query));

  // Variable presets: the variable, the header's icon, then each button's value, read from the variable.
  add('varpresets', 'variable', query => app.variables.listVariables(query));
  add('varpresets', 'icon', async query => app.flows.listIcons(query, { none: true }));
  for (const n of PRESET_SLOTS) {
    add('varpresets', `value${n}`, (query, settings) => app.variables.listPresetValues(settings?.variable?.id, query));
  }

  // Moods: the rooms whose Moods it shows.
  for (const n of MOOD_ROOMS) add('moods', `room${n}`, query => app.lights.listMoodRooms(query));

  // Flow buttons: each button's flow and icon.
  for (const n of FLOW_SLOTS) {
    add('flows', `flow${n}`, query => app.flows.listFlows(query));
    add('flows', `icon${n}`, async query => app.flows.listIcons(query));
  }

  // Keypad: the state (a variable or a device value), the code, then each button's Flow, its value (read from the state)
  // and its icon.
  add('keypad', 'state', query => app.keypad.listSources(query));
  add('keypad', 'code', async query => app.keypad.codeItems(query));
  for (const n of KEYPAD_BUTTONS) {
    add('keypad', `flow${n}`, query => app.flows.listFlows(query));
    add('keypad', `value${n}`, (query, settings) => app.keypad.listStateValues(settings?.state?.id, query));
    add('keypad', `icon${n}`, async query => app.flows.listIcons(query, { none: true }));
  }

  // Dashboard Shortcuts: each tile's web dashboard and icon.
  for (const n of SHORTCUT_SLOTS) {
    add('shortcuts', `dashboard${n}`, async query => app.web.dashboardItems(query));
    add('shortcuts', `icon${n}`, async query => app.flows.listIcons(query));
  }

  // Widget Builder: a design from the builder page's library.
  add('custom', 'design', async query => app.custom.designItems(query));
  add('custom', 'device', query => app.custom.deviceItems(query));

  // Notes: a text variable to show, and the tile's icon.
  add('textline', 'variable', query => app.variables.listVariables(query, { types: ['string'] }));
  add('textline', 'icon', async query => app.flows.listIcons(query, { none: true }));

  // Media: the speaker, then each button's Flow card of that speaker or flow, and its icon.
  add('media', 'device', query => app.media.listDevices(query));

  // Cameras: the cameras the `devices` list leaves out (any device with a camera image or a video).
  for (const n of CAMERA_SLOTS) add('cameras', `camera${n}`, query => app.cameras.listCameras(query));
  add('cameras', 'autoLive', query => app.cameras.listCameras(query));
  for (const n of MEDIA_BUTTONS) {
    add('media', `button${n}`, (query, settings) => app.media.listButtons(settings?.device?.id, query));
    add('media', `button${n}Icon`, async query => app.flows.listIcons(query, { none: true }));
  }

  // Days Since: each counter (a known one, or a new name) and its icon.
  for (const n of DAYS_SINCE_COUNTERS) {
    add('dayssince', `counter${n}`, async query => app.daysSince.listCounters(query, { none: true, create: true }));
    add('dayssince', `icon${n}`, async query => app.flows.listIcons(query, { none: true }));
  }

  // Locks and Doors: the capability that opens (unlatches) a lock, from every lock's on/off capabilities.
  add('locks', 'openCapability', query => app.locks.listOpenCapabilities(query));

  // Smart Stack: the dashboard whose widgets it shows.
  add('stack', 'dashboard', query => app.stack.listDashboards(query));

  return table;
}
