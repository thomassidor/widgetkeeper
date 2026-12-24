// Builds one web dashboard per widget type on the active Homey (the one `npx homey select` picked), each with the
// widget in its different configurations, for testing: `Test · <widget>`, id `test-<widget>`. Re-running replaces
// those and keeps every other web dashboard. Devices, flows, variables and the rest are picked on the Homey by their
// capabilities and classes, never by name, so nothing about the house is in here.
//
//   npm run test-dashboards                 every widget type
//   npm run test-dashboards -- lights media only those
//   npm run test-dashboards -- --remove     removes every test dashboard (`test-…` web ones, or `Test · …` with --native)
//   npm run test-dashboards -- --native …   the same as native Homey dashboards (the Homey app's), instead of web ones
//   npm run test-dashboards -- --apps "Widgey,Sun Times"   other apps' widgets instead: `Test · Other apps`, id `test-apps`
//   npm run test-dashboards -- --every [--native]   one dashboard with one widget of each type (the first of its own test
//                                           dashboard's), `Test · Every widget`, id `test-every`; the others stay
//
// It writes the app setting `webDashboards` through the Homey CLI's login (the web dashboards' own API wants the
// password's session too), so the app's `normalize()` checks it on the next read, as for any saved dashboard.
// The "Rename tiles" widgets get a name already typed on a tile, in the app setting `tileNames`. On the front page they're
// under their own section, Test dashboards (the app setting `webFront`), and the chart widgets' (every `Chart · …` one, the
// widgets in scripts/chart-settings.json) under Test charts, the user's ask; each section goes with the last of its dashboards.
// Each type also gets a Vivid copy of its first plain widget (Colour style), one in purple where it has a colour setting,
// and a Muted one in orange. A widget marked `wide()` spans two columns on the web dashboard (native ones can't).
//
// With --native they're Homey dashboards named `Test · <widget>` (the Homey picks a dashboard's id, so the name is the
// marker), updated in place on a re-run. Their widget and column ids are derived from the type and position
// (`stableUuid()`), so a re-run keeps each widget's instance: its typed tile names, a running timer, Media's speaker.
//
// With --apps (app names as the Homey shows them, or app ids, comma-separated) it's one web dashboard of every widget
// those apps have, a column per app, each with its manifest's defaults and its first autocomplete setting filled
// (a Homey variable where there is one, so a toggle switches no device).

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { testDesigns, withTestDesigns } from './test-designs.mjs';
import { APP_ID, WEB_SETTING as SETTING, WEB_FRONT_SETTING, DASHBOARDS, TILE_NAMES, MAX_WEB_DASHBOARDS, connect, widgetManifests } from './homey-session.mjs';

const EN = JSON.parse(readFileSync(new URL('../locales/en.json', import.meta.url), 'utf8'));
const PREFIX = 'test-';
/** The front page's sections the web test dashboards are under, each as long as it has any: the chart widgets' apart. */
const SECTION = { id: 'test-dashboards', name: 'Test dashboards' };
const CHART_SECTION = { id: 'test-charts', name: 'Test charts' };
/** `--every`'s dashboard's own section, the first of the sections (the user's ask, 2026-11-10). */
const EVERY_SECTION = { id: 'test-every', name: 'Every widget' };
// Sparklines takes its time span from the catalog too (1.2.0), but isn't a `Chart · …` widget: it stays with the others.
const CHART_TYPES = new Set(Object.keys(JSON.parse(readFileSync(new URL('chart-settings.json', import.meta.url), 'utf8')).widgets).filter(t => t !== 'sparklines'));
/** A test dashboard's section, by its id (`test-<type>`). */
const sectionOf = id => (id === `${PREFIX}every` ? EVERY_SECTION : CHART_TYPES.has(id.slice(PREFIX.length)) ? CHART_SECTION : SECTION).id;
/** The name every native test dashboard starts with: the Homey picks their ids, so the name is the marker. */
const NATIVE_PREFIX = 'Test · ';
const MISSING = 'missing-device-0000'; // a device id that doesn't exist: the widgets' missing state

const { values: opts, positionals } = parseArgs({ options: { remove: { type: 'boolean' }, native: { type: 'boolean' }, apps: { type: 'string' }, every: { type: 'boolean' } }, allowPositionals: true });

const { api: homeyApi, close } = await connect();

/** A widget's autocomplete items, as Homey's widget settings ask for them (`settings` as `{key: id}`). */
async function autocomplete(widget, settingId, settings = {}, query = '') {
  const p = new URLSearchParams({ settingId, query });
  p.set('settings[wholeList][id]', '1'); // the lists stop at 100 rows for people; these pick from all of them
  for (const [k, id] of Object.entries(settings)) p.set(`settings[${k}][id]`, id);
  const items = await homeyApi('GET', `/api/manager/dashboards/appwidget/${encodeURIComponent(`homey:app:${APP_ID}:${widget}`)}/autocomplete?${p}`);
  return (Array.isArray(items) ? items : []).map(({ image, ...item }) => item);
}

// ---------------------------------------------------------------- the Homey's things

const widgetDefs = widgetManifests();

// Unavailable devices last (then by name): one that stopped reporting shows a flat history and stale values, so a
// widget tested on it looks broken (every gauge read a dead air quality sensor, 2026-11-03); still used where nothing
// else fits.
const devices = Object.values(await homeyApi('GET', '/api/manager/devices/device/'))
  .sort((a, b) => (a.available === false) - (b.available === false) || a.name.localeCompare(b.name));
const unavailable = new Set(devices.filter(d => d.available === false).map(d => d.id));
const has = (d, ...caps) => caps.every(c => d.capabilities?.includes(c));
const where = (fn, n = Infinity) => devices.filter(fn).slice(0, n).map(d => d.id);
const cls = d => d.virtualClass || d.class;

/** Spreads a list over n columns, in order (the first n go across the top, as a reader scans it). */
function columns(widgets, n = 3) {
  const cols = Array.from({ length: n }, () => []);
  widgets.forEach((w, i) => cols[i % n].push(w));
  return cols;
}

/** A widget: its title says what's being tested. */
const w = (type, title, settings = {}, deviceIds = []) => ({ type, title, settings, deviceIds });
/** A widget in rename mode (`renameTiles`) with names already typed on its tiles (tile key → name; see TILE_NAMES). */
const renaming = (type, title, settings, deviceIds, tileNames) => ({ ...w(type, title, { ...settings, renameTiles: true }, deviceIds), tileNames });
/**
 * A widget two columns wide on the web dashboard (`span`, wk-083). Put it first in the builder's list: it then heads the
 * first two columns (`normalize()` gives it `at: [0]`). Native dashboards have no wide widgets, so there it's one column.
 */
const wide = x => ({ ...x, title: `Wide on the web · ${x.title}`, span: 2 });

/**
 * Colour style (`colorStyle`): a Vivid copy of a type's first plain widget (not renaming, no deleted device, not wide),
 * one more in purple and a Muted one in orange where the type has a colour setting, and Weather's Vivid theme.
 */
function deepVariants(type, widgets) {
  const settings = widgetDefs[type].settings || [];
  const ids = settings.map(s => s.id);
  const plain = widgets.find(x => !x.tileNames && !x.settings?.renameTiles && !x.deviceIds?.includes(MISSING) && !x.span);
  if (!plain) return [];
  const { span, ...base } = plain;
  if (type === 'weather') return [{ ...base, title: `Vivid theme · ${base.title}`, settings: { ...base.settings, theme: 'card' } }];
  if (!ids.includes('colorStyle')) return [];
  const deep = { ...base, title: `Vivid · ${base.title}`, settings: { ...base.settings, colorStyle: 'deep' } };
  const colors = settings.find(s => s.id === 'color')?.values?.map(v => v.id) ?? [];
  return [
    deep,
    ...(colors.includes('purple') ? [{ ...deep, title: `Vivid · purple · ${base.title}`, settings: { ...deep.settings, color: 'purple' } }] : []),
    ...(colors.includes('orange') ? [{ ...base, title: `Muted · orange · ${base.title}`, settings: { ...base.settings, color: 'orange' } }] : []),
  ];
}

/** Whether an autocomplete item (a device, or a `<deviceId>:<capabilityId>` value) is an unavailable device's. */
const stale = item => unavailable.has(String(item.id).split(':')[0]);
/** The first n autocomplete items that pass, `None` and the like left out; an unavailable device's after the rest. */
const pick = (items, fn = () => true, n = 1) => items.filter(i => i.id !== 'none' && fn(i))
  .sort((a, b) => stale(a) - stale(b)).slice(0, n);

/**
 * Value items with how far each moved over the last 24 hours (`{item, min, max, now, spread}`), the widest first; the
 * ones without a day's numbers left out. Read one at a time from Insights (`measure_power`'s log is `energy_power`), so
 * a widget showing a value's range doesn't get one that sat still all day (every gauge on a flat temperature or a CO₂
 * far under its levels, 2026-11-03).
 */
async function bySpread(items) {
  const out = [];
  for (const item of items) {
    const [dev, cap] = String(item.id).split(':');
    if (!cap || dev === 'log') continue;
    const logId = `homey:device:${dev}:${cap === 'measure_power' ? 'energy_power' : cap}`;
    const log = await homeyApi('GET', `/api/manager/insights/log/${encodeURIComponent(`homey:device:${dev}`)}/${encodeURIComponent(logId)}/entry?resolution=last24Hours`).catch(() => null);
    const vs = (log?.values || []).map(v => v.v).filter(Number.isFinite);
    if (vs.length < 2) continue;
    const min = Math.min(...vs), max = Math.max(...vs);
    if (max > min) out.push({ item, min, max, now: vs.at(-1), spread: max - min });
  }
  return out.sort((a, b) => stale(a.item) - stale(b.item) || b.spread - a.spread);
}

/** A number rounded to two significant digits (a level or a scale's end a person would type). */
const round2 = x => (x === 0 ? 0 : Number(x.toPrecision(2)));

/** `{slot1: …, slot2: …}` from a list of items (null where a slot stays empty). */
const slots = (prefix, items) => Object.fromEntries(items.map((item, i) => [`${prefix}${i + 1}`, item ?? null]));

/** A flow that may not be harmless to start by hand (a tap starts it for real): security, alarm, lock or siren. */
const RISKY_FLOW = /secur|alarm|siren|lock|fire|smoke|left|came home|restart|rstart/i;

// ---------------------------------------------------------------- one builder per widget type

/** What BUILD.custom made: the designs, Flow inputs and values written to the app settings after the dashboards. */
let customTest = null;

const BUILD = {
  async custom() {
    // Every design is placed by its autocomplete item; the app reads the designs when it restarts (`writeDesigns()`).
    const flows = pick(await autocomplete('flows', 'flow1'), i => !RISKY_FLOW.test(`${i.name} ${i.description ?? ''}`), 1);
    const variables = pick(await autocomplete('varpresets', 'variable'), () => true, 1000);
    customTest = testDesigns({ devices, variables, flows });
    const named = id => customTest.designs.find(d => d.id === id)?.name ?? 'Deleted design';
    const item = id => ({ id, name: named(id), description: '' });
    const widgets = customTest.widgets.map(([title, id, settings = {}, device]) => w('custom', title,
      { ...(id ? { design: item(id) } : {}), ...(device ? { device: { id: device.id, name: device.name } } : {}), ...settings },
      device ? [device.id] : []));
    return { cols: 3, widgets: [{ ...w('custom', 'Energy · three columns on the web, one on Homey', { design: item(customTest.wide) }), span: 3 }, ...widgets] };
  },

  async electricity() {
    const meter = where(d => has(d, 'measure_power') && d.class === 'sensor', 1).concat(where(d => has(d, 'measure_power'), 1))[0];
    const m = meter ? [meter] : [];
    return { cols: 3, widgets: [
      wide(w('electricity', 'Separate usage · smooth', { separateUsage: true, smooth: true }, m)),
      w('electricity', 'Defaults', {}, m),
      w('electricity', 'Compact', { layout: 'compact' }, m),
      w('electricity', 'Separate usage · teal', { separateUsage: true, usageColor: 'teal' }, m),
      w('electricity', 'Usage on the live chart · orange · Vivid', { usageColor: 'orange', colorStyle: 'deep' }, m),
      w('electricity', '60 min · smooth · separate usage · purple', { liveWindow: '60', smooth: true, separateUsage: true, usageColor: 'purple' }, m),
      w('electricity', '30 min window', { liveWindow: '30' }, m),
      w('electricity', '5 min window · compact', { liveWindow: '5', layout: 'compact' }, m),
      w('electricity', '1 min · lowest 12 and 24 h', { liveWindow: '1', nextLow: 'both' }, m),
      w('electricity', '30 s · no prices', { liveWindow: '0.5', showPrices: false }, m),
      w('electricity', 'No usage · no lowest price', { showUsage: false, nextLow: 'none' }, m),
      w('electricity', 'Spot prices (no tariffs) · lowest 24 h', { priceCosts: false, nextLow: '24' }, m),
      w('electricity', 'Compact · smooth · separate · purple', { layout: 'compact', smooth: true, separateUsage: true, usageColor: 'purple' }, m),
      w('electricity', 'No meter picked', {}, []),
    ] };
  },

  async thermostat() {
    const devs = await autocomplete('thermostat', 'device');
    // The value beside the name: a room temperature from the widget's own autocomplete, and a deleted device's.
    const sensor = pick(await autocomplete('thermostat', 'sensor'), i => i.id.endsWith(':measure_temperature'), 1);
    const missingSensor = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    const out = [];
    for (const device of devs.slice(0, 2)) {
      const s = { device: device.id };
      const temps = pick(await autocomplete('thermostat', 'b1Temp', s), i => i.capabilityId, 20);
      const modes = pick(await autocomplete('thermostat', 'b1Mode', s), i => i.capabilityId, 50);
      const extras = modes; // b1Mode and b1Extra list the same items
      const modeCap = modes[0]?.capabilityId;
      const mode = n => modes.filter(i => i.capabilityId === modeCap)[n] ?? null;
      const extra = extras.find(i => i.capabilityId !== modeCap) ?? null;
      const temp = n => temps[Math.min(n, temps.length - 1)] ?? null;
      const presets = {
        device, b1Power: 'off',
        b2Power: 'on', b2Mode: mode(1), b2Temp: temp(5),
        b3Power: 'on', b3Mode: mode(0), b3Temp: temp(7), b3Extra: extra,
      };
      out.push(
        w('thermostat', 'Off · mode + temp · mode + temp + extra', presets),
        w('thermostat', 'Compact, same presets', { ...presets, layout: 'compact' }),
        w('thermostat', 'Temperatures only, power kept', { device, b1Power: 'keep', b1Temp: temp(2), b2Power: 'keep', b2Temp: temp(4), b3Power: 'keep', b3Temp: temp(6) }),
        w('thermostat', 'Value beside the name (a temperature)', { ...presets, sensor: sensor[0] ?? null }),
        w('thermostat', 'Own title "Living room" · value beside it', { ...presets, title: 'Living room', sensor: sensor[0] ?? null }),
        w('thermostat', 'Compact · value beside the name of a deleted device', { ...presets, layout: 'compact', sensor: missingSensor }),
        w('thermostat', 'Mode-only presets (setpoint under the name, tap the name)', { device, b1Power: 'off', b2Power: 'on', b2Mode: mode(1), b3Power: 'on', b3Mode: mode(0) }),
        w('thermostat', 'Compact · differ only in extra', { device, layout: 'compact', b1Power: 'on', b1Mode: mode(0), b1Temp: temp(4), b2Power: 'on', b2Mode: mode(0), b2Temp: temp(4), b2Extra: extra, b3Power: 'on', b3Mode: mode(2) }),
      );
    }
    out.push(w('thermostat', 'Defaults (no device)'));
    return { cols: 3, widgets: out };
  },

  async quickactions() {
    const lights = where(d => cls(d) === 'light', 4);
    const sockets = where(d => cls(d) === 'socket', 3);
    const locks = where(d => has(d, 'locked'), 2);
    const others = where(d => has(d, 'onoff') && !['light', 'socket'].includes(cls(d)), 3);
    const custom = where(d => d.ui?.quickAction && !['onoff', 'locked'].includes(d.ui.quickAction), 2);
    return { cols: 2, widgets: [
      w('quickactions', 'Tint · lights and plugs', {}, [...lights.slice(0, 3), ...sockets]),
      w('quickactions', 'Lighter · lights and plugs', { activeStyle: 'lighter' }, [...lights.slice(0, 3), ...sockets]),
      w('quickactions', 'Locks · other on/off · own icons', {}, [...locks, ...others, ...custom]),
      w('quickactions', 'Lighter · locks and others', { activeStyle: 'lighter' }, [...locks, ...others]),
      w('quickactions', 'Pill · lights, plugs and locks', { tileStyle: 'pill', columns: '2' }, [...lights.slice(0, 2), ...sockets.slice(0, 1), ...locks]),
      w('quickactions', 'Pill · lighter · Vivid', { tileStyle: 'pill', activeStyle: 'lighter', colorStyle: 'deep' }, [...lights.slice(0, 2), ...locks, ...others]),
      w('quickactions', 'Double press · locks only', { press: 'double', pressFor: 'locks' }, [...locks, ...others]),
      w('quickactions', 'Long press · every tile', { press: 'long' }, [...lights.slice(0, 3), ...locks]),
      w('quickactions', '2 per row · lights and plugs', { columns: '2' }, [...lights.slice(0, 3), ...sockets]),
      w('quickactions', '2 per row · widen the last of three', { columns: '2', wideLast: true }, [...lights, ...sockets].slice(0, 3)),
      w('quickactions', 'One device', {}, lights.slice(0, 1)),
      w('quickactions', 'Two + a deleted device', {}, [...lights.slice(1, 3), MISSING]),
      renaming('quickactions', 'Rename tiles', {}, [...lights.slice(0, 3), MISSING], lights[0] ? { [lights[0]]: 'Typed name' } : {}),
      w('quickactions', 'No devices picked'),
    ] };
  },

  async adaptive() {
    // Its tiles come from the Homey's own use, so the pins are all a test picks.
    const lights = where(d => cls(d) === 'light' && has(d, 'onoff'), 2);
    const locks = where(d => has(d, 'locked'), 1);
    return { cols: 2, widgets: [
      w('adaptive', 'Defaults · six tiles, nothing pinned'),
      w('adaptive', 'Nine tiles · two lights pinned · Vivid', { count: '9', colorStyle: 'deep' }, lights),
      w('adaptive', 'Three tiles · no reason line · yellow', { count: '3', details: false, color: 'yellow' }),
      w('adaptive', 'Pill · nine tiles · two lights pinned', { tileStyle: 'pill', count: '9' }, lights),
      w('adaptive', 'Pill · no reason line · Vivid', { tileStyle: 'pill', details: false, colorStyle: 'deep' }),
      w('adaptive', 'Double press · locks only · a lock pinned', { press: 'double', pressFor: 'locks' }, locks),
      w('adaptive', 'Long press', { press: 'long' }),
      w('adaptive', 'A deleted device pinned', {}, [MISSING]),
    ] };
  },

  async groupaction() {
    const lights = where(d => cls(d) === 'light' && has(d, 'onoff'), 5);
    const sockets = where(d => cls(d) === 'socket' && has(d, 'onoff'), 3);
    const locks = where(d => has(d, 'locked'), 3);
    return { cols: 2, widgets: [
      w('groupaction', 'Lights · named after their room or the first', {}, lights),
      w('groupaction', 'Plugs · Vivid yellow', { color: 'yellow', colorStyle: 'deep' }, sockets),
      w('groupaction', 'Locks · double press', { press: 'double', name: 'Doors' }, locks),
      w('groupaction', 'Long press · a typed name', { press: 'long', name: 'Everything' }, [...lights.slice(0, 2), ...sockets.slice(0, 1)]),
      w('groupaction', 'Lights and a lock · the lock left out', {}, [...lights.slice(0, 2), ...locks.slice(0, 1)]),
      w('groupaction', 'Two + a deleted device', {}, [...lights.slice(0, 2), MISSING]),
      w('groupaction', 'One device', {}, lights.slice(0, 1)),
      w('groupaction', 'Compact tile', { tileStyle: 'compact' }, lights),
      w('groupaction', 'No devices picked'),
    ] };
  },

  async sensoralarms() {
    const alarmCaps = d => (d.capabilities ?? []).filter(c => c.startsWith('alarm_') && !/^alarm_(battery|motion|presence|contact|person|vehicle|pet|button)\b/.test(c));
    const counted = where(d => alarmCaps(d).length > 0, 8);
    const states = where(d => has(d, 'alarm_contact') || has(d, 'alarm_motion') || has(d, 'alarm_presence'), 6);
    const none = where(d => !(d.capabilities ?? []).some(c => c.startsWith('alarm_')), 1);
    return { cols: 3, widgets: [
      w('sensoralarms', 'Defaults · alarm sensors', {}, counted),
      w('sensoralarms', 'Widen the last of three', { wideLast: true }, counted.slice(0, 3)),
      w('sensoralarms', 'Motion and contact counted', { includeStates: true }, [...states, ...counted.slice(0, 2)]),
      w('sensoralarms', 'Motion and contact not counted', {}, states),
      w('sensoralarms', '3 per row · alarm sensors', { columns: '3' }, [...counted, ...states].slice(0, 6)),
      w('sensoralarms', 'No alarms · deleted device', {}, [...none, MISSING]),
      renaming('sensoralarms', 'Rename tiles', {}, counted.slice(0, 2), counted[0] ? { [counted[0]]: 'Typed name' } : {}),
    ] };
  },

  async sensordots() {
    const motion = where(d => (has(d, 'alarm_motion') || has(d, 'alarm_presence')) && cls(d) !== 'camera');
    const contact = where(d => has(d, 'alarm_contact'));
    const vibration = where(d => has(d, 'alarm_vibration'));
    const cams = where(d => cls(d) === 'camera');
    return { cols: 2, widgets: [
      w('sensordots', 'Defaults · everything', {}, [...contact, ...motion, ...vibration, ...cams]),
      w('sensordots', 'Title · green idle, red active', { title: 'Doors and motion', idleColor: 'green', activeColor: 'red' }, [...contact.slice(0, 5), ...motion.slice(0, 3)]),
      w('sensordots', 'Doors only · blue idle, orange active', { title: 'Doors', idleColor: 'blue', activeColor: 'orange' }, contact),
      w('sensordots', 'Cameras · purple/yellow', { idleColor: 'purple', activeColor: 'yellow' }, cams),
      w('sensordots', 'Vibration sensors', { title: 'Vibration' }, vibration),
      w('sensordots', 'One dot', {}, motion.slice(0, 1)),
      // Times in the app's Time format (the settings page's card).
      w('sensordots', 'Times (tap a dot)', { title: 'Times' }, [...contact.slice(0, 3), ...motion.slice(0, 3)]),
      renaming('sensordots', 'Rename tiles', { title: 'Rename tiles' }, [...contact.slice(0, 2), ...motion.slice(0, 2)], contact[0] ? { [contact[0]]: 'Typed name' } : {}),
      w('sensordots', 'Grey active · with a deleted device', { title: 'Odd ones', idleColor: 'grey', activeColor: 'grey' }, [...motion.slice(0, 2), MISSING]),
    ] };
  },

  async roomhealth() {
    // As lib/RoomHealthService.ts reads them: CO₂, radon, PM and VOC (any case), temperature and humidity also from a
    // room sub-capability (a heat pump's `measure_temperature.room`). Sensors only, so no plug's or fridge's thermometer.
    const air = where(d => (d.capabilities ?? []).some(c => /^measure_(co2|radon|pm25|pm10|voc)$/i.test(c)));
    const climate = where(d => d.class === 'sensor' && has(d, 'measure_temperature') && !air.includes(d.id));
    const tempOnly = where(d => d.class === 'sensor' && has(d, 'measure_temperature') && !(d.capabilities ?? []).some(c => /^measure_(humidity|co2)/i.test(c)), 3);
    const roomSub = where(d => !has(d, 'measure_temperature') && (d.capabilities ?? []).some(c => /^measure_temperature\.(room|indoor|inside)$/.test(c)), 1);
    const zoneOf = id => devices.find(d => d.id === id)?.zone;
    return { cols: 3, widgets: [
      w('roomhealth', 'Defaults · air and climate sensors', {}, [...air, ...climate].slice(0, 16)),
      w('roomhealth', 'Strict: 21–22 °C, 45–50 %, CO₂ 600, radon 40, VOC 200 (yellow and red)',
        { tempMin: 21, tempMax: 22, humidityMin: 45, humidityMax: 50, co2Max: 600, radonMax: 40, vocMax: 200 }, [...air, ...climate].slice(0, 9)),
      w('roomhealth', 'Bars, green when fine, strict CO₂ 600 (yellow and red)',
        { layout: 'bars', greenWhenFine: true, co2Max: 600 }, [...air, ...climate].slice(0, 9)),
      w('roomhealth', '2 per row · bars', { columns: '2', layout: 'bars' }, [...air, ...climate].slice(0, 9)),
      w('roomhealth', '4 per row', { columns: '4' }, [...air, ...climate].slice(0, 12)),
      w('roomhealth', 'Strict PM2.5 5 · PM10 10 (yellow and red where measured)', { pm25Max: 5, pm10Max: 10 }, air.slice(0, 6)),
      w('roomhealth', 'Temperature only', {}, tempOnly),
      w('roomhealth', "A heat pump's room temperature · deleted device", {}, [...roomSub, MISSING]),
      w('roomhealth', 'No devices picked'),
      renaming('roomhealth', 'Rename tiles', {}, air.slice(0, 3), air.length ? { [`zone:${zoneOf(air[0])}`]: 'Typed room name' } : {}),
    ] };
  },

  // Batteries: every setting's values, on the devices with a battery level or a low-battery alarm (it only shows them).
  battery: () => {
    const levels = where(d => (d.capabilities ?? []).some(c => c.split('.')[0] === 'measure_battery'), 24);
    const alarms = where(d => !(d.capabilities ?? []).some(c => c.split('.')[0] === 'measure_battery') && (d.capabilities ?? []).some(c => c.split('.')[0] === 'alarm_battery'), 3);
    const plugs = where(d => has(d, 'measure_power') && cls(d) === 'socket', 1);
    const all = [...levels, ...alarms];
    return { cols: 3, widgets: [
      wide(w('battery', 'Defaults · every battery device', {}, all)),
      w('battery', 'Low/OK only (alarm_battery)', {}, alarms),
      w('battery', '2 per row', { columns: '2' }, all.slice(0, 6)),
      w('battery', '4 per row', { columns: '4' }, all.slice(0, 8)),
      w('battery', 'Yellow below 50 · red below 25', { yellowBelow: 50, redBelow: 25 }, all.slice(0, 9)),
      w('battery', 'Not green when fine', { greenWhenFine: false }, all.slice(0, 9)),
      w('battery', 'Fill to the level', { fillLevel: true }, all.slice(0, 9)),
      w('battery', 'Fill to the level · not green when fine', { fillLevel: true, greenWhenFine: false }, all.slice(0, 9)),
      w('battery', 'Fill to the level · Vivid (no fill)', { fillLevel: true, colorStyle: 'deep' }, all.slice(0, 9)),
      w('battery', 'Vivid', { colorStyle: 'deep' }, all.slice(0, 9)),
      w('battery', 'With a deleted device and a plug without a battery', {}, [...all.slice(0, 2), ...plugs, MISSING]),
      w('battery', 'Only a plug (no battery)', {}, plugs),
      w('battery', 'Nothing picked'),
      renaming('battery', 'Rename tiles', {}, all.slice(0, 3), all[0] ? { [all[0]]: 'Typed name' } : {}),
    ] };
  },

  // Value Board: every setting's values, on the sensors, plugs and alarms (no device is switched: it only shows values).
  // Device Panel: one device per widget, the ones with the most buttons (settable booleans) first, so a robot vacuum or a TV
  // comes up; every setting's values, a light (one on/off), a deleted device and none picked.
  devicepanel: () => {
    const buttons = d => Object.entries(d.capabilitiesObj ?? {}).filter(([id, c]) => c?.type === 'boolean' && c.setable !== false && !id.startsWith('alarm_') && !c.maintenanceAction).length;
    const many = devices.filter(d => buttons(d) >= 3).sort((a, b) => buttons(b) - buttons(a)).slice(0, 3).map(d => d.id);
    const light = where(d => cls(d) === 'light' && has(d, 'onoff'), 1);
    const first = many.slice(0, 1);
    return { cols: 3, widgets: [
      w('devicepanel', 'Defaults · the device with the most buttons', {}, first),
      w('devicepanel', 'Show options', { showPickers: true }, first),
      w('devicepanel', 'Show options · Vivid · purple', { showPickers: true, colorStyle: 'deep', color: 'purple' }, first),
      w('devicepanel', '3 per row · no alarms', { columns: '3', showAlarms: false }, first),
      w('devicepanel', '5 per row', { columns: '5' }, first),
      w('devicepanel', 'Compact', { layout: 'compact' }, first),
      w('devicepanel', 'Compact · Show options · Vivid', { layout: 'compact', showPickers: true, colorStyle: 'deep' }, first),
      ...many.slice(1).map((id, i) => w('devicepanel', `Another device with many buttons (${i + 2})`, { showPickers: true }, [id])),
      w('devicepanel', 'A light (one on/off)', {}, light),
      w('devicepanel', 'Deleted device', {}, [MISSING]),
      w('devicepanel', 'Nothing picked'),
      renaming('devicepanel', 'Rename tiles', { showPickers: true }, first, first[0] ? { [first[0]]: 'Typed name' } : {}),
      w('devicepanel', 'Choose buttons', { chooseButtons: true, showPickers: true }, first),
    ] };
  },

  valueboard: () => {
    const climate = where(d => d.class === 'sensor' && (has(d, 'measure_temperature') || has(d, 'measure_humidity') || has(d, 'measure_co2')), 8);
    const plugs = where(d => has(d, 'measure_power') && cls(d) === 'socket', 3);
    const batteries = where(d => has(d, 'measure_battery'), 6);
    const set = [...new Set([...climate, ...plugs])];
    return { cols: 3, widgets: [
      wide(w('valueboard', 'Rooms · tiles · readings (defaults)', {}, set)),
      w('valueboard', 'Compact (tap a value)', { layout: 'compact' }, set),
      w('valueboard', 'By device', { groupBy: 'devices' }, set.slice(0, 4)),
      w('valueboard', 'Compact · by device', { layout: 'compact', groupBy: 'devices' }, set.slice(0, 4)),
      w('valueboard', 'All values (switches, dim, modes)', { values: 'all' }, plugs),
      w('valueboard', '2 per row', { columns: '2' }, set.slice(0, 4)),
      w('valueboard', '4 per row', { columns: '4' }, set.slice(0, 4)),
      w('valueboard', 'Green when fine · batteries', { greenWhenFine: true }, batteries),
      w('valueboard', 'Vivid · green when fine', { colorStyle: 'deep', greenWhenFine: true }, batteries),
      w('valueboard', 'With a deleted device', {}, [...set.slice(0, 2), MISSING]),
      w('valueboard', 'Nothing picked'),
      renaming('valueboard', 'Rename tiles', {}, set.slice(0, 3), set[0] ? { [set[0]]: 'Typed name' } : {}),
    ] };
  },

  async valuematrix() {
    // The columns from the widget's own autocomplete (every number capability on the Homey, by id).
    const items = await autocomplete('valuematrix', 'col1');
    const col = id => items.find(i => i.id === id) ?? null;
    const [temp, hum, co2, radon, power, battery] = ['measure_temperature', 'measure_humidity', 'measure_co2', 'measure_radon', 'measure_power', 'measure_battery'].map(col);
    const cols = (...list) => Object.fromEntries(list.map((item, i) => [`col${i + 1}`, item]));
    const climate = where(d => d.class === 'sensor' && (has(d, 'measure_temperature') || has(d, 'measure_humidity') || has(d, 'measure_co2')), 12);
    const plugs = where(d => has(d, 'measure_power') && cls(d) === 'socket', 6);
    const batteries = where(d => has(d, 'measure_battery'), 6);
    const zoneOf = id => devices.find(d => d.id === id)?.zone;
    const six = cols(temp, hum, co2, radon, power, battery);
    const typed = { header1: 'Temp', range1: '20–23', header2: 'RH', range2: '35–55', header3: 'CO2', range3: '<800',
      header4: 'Rn', range4: '<80', header5: 'W', range5: '-', header6: 'Batt', range6: '>20' };
    return { cols: 3, widgets: [
      wide(w('valuematrix', 'Six columns · typed headers and ranges', { ...six, ...typed }, climate)),
      w('valuematrix', 'Rooms · °C, %, CO₂, radon (usual ranges)', cols(temp, hum, co2, radon), climate),
      w('valuematrix', 'Strict: 21–22 °C, 45–50 %, CO₂ <600 (orange and red)',
        { ...cols(temp, hum, co2), range1: '21–22', range2: '45-50', range3: '<600' }, climate),
      w('valuematrix', 'Green when fine off (inside the range plain)', { ...cols(temp, hum, co2), greenWhenFine: false }, climate),
      w('valuematrix', 'Devices · no legend', { ...cols(temp, hum, co2), rows: 'devices', showLegend: false }, climate.slice(0, 6)),
      w('valuematrix', 'Power (no range, header "Watt") · battery >30 · deleted device',
        { ...cols(power, battery), header1: 'Watt', range2: '>30', rows: 'devices' }, [...plugs.slice(0, 3), ...batteries.slice(0, 3), MISSING]),
      w('valuematrix', 'Six columns · typed headers and ranges (no range on W)', { ...six, ...typed }, climate),
      w('valuematrix', 'Decimals: °C 2, % 0, CO₂ 1, radon automatic',
        { ...cols(temp, hum, co2, radon), decimals1: '2', decimals2: '0', decimals3: '1', decimals4: 'auto' }, climate),
      w('valuematrix', 'Unreadable range (plain column)', { ...cols(temp, hum), range1: 'warm', range2: '–' }, climate.slice(0, 4)),
      w('valuematrix', 'No values picked', {}, climate.slice(0, 3)),
      renaming('valuematrix', 'Rename tiles', cols(temp, hum), climate.slice(0, 3), climate.length ? { [`zone:${zoneOf(climate[0])}`]: 'Typed room name' } : {}),
    ] };
  },

  // Calendar: public feeds only (holidays; no one's own calendar), every view and setting, two at once, a feed that isn't
  // a calendar and one that isn't an address, and none.
  calendar: () => {
    const DK = 'https://calendar.google.com/calendar/ical/en.danish%23holiday%40group.v.calendar.google.com/public/basic.ics';
    const UK = 'webcal://www.gov.uk/bank-holidays/england-and-wales.ics';
    const two = { feed1: DK, feed1Name: 'Danish holidays', feed2: UK, feed2Color: 'green' };
    return { cols: 3, widgets: [
      wide(w('calendar', 'Month with titles', { ...two, view: 'wall' })),
      w('calendar', 'Defaults · Month · two feeds', two),
      w('calendar', 'Month · week numbers · Sunday first', { ...two, weekNumbers: true, weekStart: 'sunday' }),
      w('calendar', 'Week · Vivid', { ...two, view: 'week', colorStyle: 'deep' }),
      w('calendar', 'List · 30 days · headings', { ...two, view: 'list', days: '30' }),
      w('calendar', 'List · 14 days · date beside · past hidden · no place', { ...two, view: 'list', days: '14', listStyle: 'date', hidePast: true, showLocation: false }),
      w('calendar', 'List · 1 day', { ...two, view: 'list', days: '1' }),
      w('calendar', 'List · 3 days', { ...two, view: 'list', days: '3' }),
      w('calendar', 'Up next · 7 days', { ...two, view: 'next' }),
      w('calendar', 'Not a calendar · not an address', { feed1: 'https://example.com/', feed2: 'not an address', feed3: DK }),
      w('calendar', 'Every colour', { feed1: DK, feed1Color: 'teal', feed2: UK, feed2Color: 'brown', feed3: DK, feed3Color: 'grey', feed4: UK, feed4Color: 'yellow', feed5: DK, feed5Color: 'indigo', feed6: UK, feed6Color: 'red', feed7: DK, feed7Color: 'cyan', feed8: UK, feed8Color: 'blue', feed9: DK, feed9Color: 'orange', feed10: UK, feed10Color: 'pink' }),
      w('calendar', 'No feeds'),
    ] };
  },

  // Moods: the rooms from the widget's own autocomplete (the rooms with Moods, by name). A tap starts a Mood for real,
  // which only sets lights.
  async moods() {
    const rooms = pick(await autocomplete('moods', 'room1'), i => !i.hint, 4);
    const r = (...list) => Object.fromEntries(list.map((item, i) => [`room${i + 1}`, item]));
    return { cols: 3, widgets: [
      w('moods', 'Defaults · every room with Moods'),
      w('moods', 'Compact · every room', { layout: 'rows' }),
      w('moods', 'One room', r(rooms[0])),
      w('moods', 'Two rooms, the second first', r(rooms[1] ?? rooms[0], rooms[0])),
      w('moods', 'Compact · four rooms', { layout: 'rows', ...r(...rooms) }),
      w('moods', 'A deleted room', r({ id: 'deleted-zone', name: 'Deleted room' })),
    ] };
  },

  weather: () => ({ cols: 3, widgets: [
    wide(w('weather', 'Detailed · 2 rows', { density: 'detailed', rows: '2' })),
    w('weather', 'Defaults (compact, 1 row, 1 h)'),
    w('weather', 'Detailed', { density: 'detailed' }),
    w('weather', 'Compact · 2 rows', { rows: '2' }),
    w('weather', 'Detailed · 2 rows · 3 h', { density: 'detailed', rows: '2', step: '3' }),
    w('weather', 'Compact · 2 h · warm and cold', { step: '2', theme: 'vivid' }),
    w('weather', 'Vivid · 2 rows', { theme: 'card', rows: '2' }),
    w('weather', '2 days', { span: '48' }),
    w('weather', '3 days · 2 h', { span: '72', step: '2' }),
    w('weather', '5 days · 3 h', { span: '120', step: '3' }),
    w('weather', '7 days · detailed', { span: '168', density: 'detailed' }),
    w('weather', '9 days · 2 rows · 3 h', { span: '216', rows: '2', step: '3' }),
    w('weather', 'Current weather', { current: true }),
    w('weather', 'Current weather · detailed · 2 rows · warm and cold', { current: true, density: 'detailed', rows: '2', theme: 'vivid' }),
  ] }),

  pollen: () => ({ cols: 3, widgets: [
    w('pollen', 'Defaults (compact: birch, grass, mugwort, UV)'),
    w('pollen', 'Detailed', { density: 'detailed' }),
    w('pollen', 'All six types', { showAlder: true, showOlive: true, showRagweed: true }),
    w('pollen', 'Detailed · all six · no UV', { density: 'detailed', showAlder: true, showOlive: true, showRagweed: true, showUv: false }),
    w('pollen', 'UV only', { showBirch: false, showGrass: false, showMugwort: false }),
    w('pollen', 'Nothing chosen', { showUv: false, showBirch: false, showGrass: false, showMugwort: false }),
  ] }),

  async heatmap() {
    const devs = await autocomplete('heatmap', 'device');
    const pair = async (fn, capId) => {
      const id = where(d => fn(d) && has(d, capId), 1)[0];
      const device = id && devs.find(i => i.id === id);
      const capability = device && (await autocomplete('heatmap', 'capability', { device: id })).find(i => i.id === capId);
      return capability ? { device, capability } : null;
    };
    const temp = await pair(d => d.class === 'sensor', 'measure_temperature');
    const temp2 = await pair(d => d.class === 'thermostat', 'measure_temperature') ?? temp;
    const power = await pair(d => d.class === 'sensor', 'measure_power') ?? await pair(() => true, 'measure_power');
    const motion = await pair(() => true, 'alarm_motion');
    const contact = await pair(() => true, 'alarm_contact');
    const out = [
      temp && wide(w('heatmap', 'Temperature · 14 days · 1 h', { ...temp, period: '14', step: '1' })),
      temp && w('heatmap', 'Temperature · defaults (week, 2 h, blue)', temp),
      temp2 && w('heatmap', 'Temperature · 3 days · 1 h · red', { ...temp2, period: '3', step: '1', color: 'red' }),
      power && w('heatmap', 'Power · 7 days · 3 h · yellow', { ...power, period: 'rolling', step: '3', color: 'yellow' }),
      power && w('heatmap', 'Power · 14 days · 1 h · purple', { ...power, period: '14', step: '1', color: 'purple' }),
      motion && w('heatmap', 'Motion (boolean) · week · orange', { ...motion, color: 'orange' }),
      contact && w('heatmap', 'Contact (boolean) · 10 days · green · no scale', { ...contact, period: '10', color: 'green', showScale: false }),
      temp && w('heatmap', 'No scale, no legend', { ...temp, showScale: false, showLegend: false }),
      temp && w('heatmap', 'Own title "Utility room"', { ...temp, title: 'Utility room' }),
      w('heatmap', 'Nothing picked'),
    ].filter(Boolean);
    return { cols: 3, widgets: out };
  },

  async cameras() {
    const cams = where(d => ['camera', 'doorbell'].includes(cls(d)));
    // Camera 1 … 6: the slots' own list, the cameras the devices list leaves out first (Synology's are class sensor).
    const listed = pick(await autocomplete('cameras', 'camera1'), () => true, 50);
    const others = listed.filter(i => !cams.includes(i.id));
    const slotCams = [...others, ...listed.filter(i => cams.includes(i.id))].slice(0, 6);
    const repeat = listed.find(i => i.id === cams[0]); // the device picked as well, which shows once
    return { cols: 3, widgets: [
      wide(w('cameras', 'Three · large on top', { layout: 'top' }, cams.slice(0, 3))),
      w('cameras', 'One · 5 s', { refresh: '5' }, cams.slice(0, 1)),
      w('cameras', 'Two · defaults (10 s)', {}, cams.slice(1, 3)),
      w('cameras', 'Three (odd last) · 30 s', { refresh: '30' }, cams.slice(0, 3)),
      w('cameras', 'Three · one per row', { layout: 'single' }, cams.slice(0, 3)),
      w('cameras', 'All · 60 s', { refresh: '60' }, cams),
      w('cameras', 'With a deleted camera', {}, [cams[0], MISSING].filter(Boolean)),
      w('cameras', 'Every 6 h (the app keeps the picture)', { refresh: '21600' }, cams.slice(0, 2)),
      w('cameras', 'Only by Flow', { refresh: 'flow' }, cams.slice(0, 2)),
      w('cameras', 'Live until tapped', { liveFor: 'tap' }, cams.slice(0, 2)),
      w('cameras', 'Live opens in full screen (web only)', { liveFull: true }, cams.slice(0, 2)),
      w('cameras', 'Live 30 s', { liveFor: '30' }, cams.slice(0, 1)),
      ...(repeat ? [w('cameras', 'Always live (the first camera)', { autoLive: repeat }, cams.slice(0, 2))] : []),
      w('cameras', 'Live view off (a tap does nothing)', { liveView: false }, cams.slice(0, 2)),
      w('cameras', 'Every 60 s (a late snapshot shows its time)', { refresh: '60' }, cams.slice(0, 2)),
      w('cameras', 'Battery always (cameras without one show none)', { battery: 'always' }, cams.slice(0, 2)),
      w('cameras', 'Battery when low, no percentage', { battery: 'low', batteryPercent: false }, cams.slice(0, 2)),
      w('cameras', 'Names hidden, battery always', { showNames: false, battery: 'always' }, cams.slice(0, 2)),
      w('cameras', 'Battery off', { battery: 'off' }, cams.slice(0, 2)),
      renaming('cameras', 'Rename tiles', {}, cams.slice(0, 2), cams[0] ? { [cams[0]]: 'Typed name' } : {}),
      w('cameras', 'Camera slots replace the device stored here', slots('camera', [repeat, ...others].filter(Boolean).slice(0, 6)), cams.slice(1, 2)),
      w('cameras', 'Camera slots only', slots('camera', slotCams)),
    ] };
  },

  async values() {
    const items = await autocomplete('values', 'slot1');
    const cap = c => i => i.id.endsWith(`:${c}`);
    const temps = pick(items, cap('measure_temperature'), 6);
    const batteries = pick(items, cap('measure_battery'), 6);
    const dims = pick(items, cap('dim'), 3);
    const thermo = where(d => d.class === 'thermostat' && has(d, 'target_temperature'), 1)[0];
    const mixed = [
      pick(items, cap('measure_power'))[0],
      pick(items, i => cap('onoff')(i) && devices.find(d => i.id.startsWith(d.id) && cls(d) === 'socket'))[0],
      pick(items, i => thermo && i.id.startsWith(`${thermo}:`) && !/:(measure|target|onoff|meter)_?/.test(i.id))[0],
      pick(items, cap('alarm_contact'))[0],
      pick(items, cap('locked'))[0],
      pick(items, cap('target_temperature'))[0],
    ];
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    // Second values: each tile's first other value of its device (humidity, battery …), from the widget's own autocomplete.
    const paired = [...temps.slice(0, 3), batteries[0], ...mixed.slice(0, 2)];
    const seconds = await Promise.all(paired.map(async item => (item
      ? (await autocomplete('values', 'second1', { slot1: item.id })).find(i => i.id !== 'none') ?? null
      : null)));
    const otherDevice = batteries.find(b => b && temps[0] && b.id.split(':')[0] !== temps[0].id.split(':')[0]);
    return { cols: 2, widgets: [
      w('values', 'Temperatures · 3 columns', slots('slot', temps)),
      w('values', 'Mixed types · 2 columns', { columns: '2', ...slots('slot', mixed) }),
      w('values', 'Decimals: 0, 1, 2, automatic', { ...slots('slot', temps.slice(0, 4)), decimals1: '0', decimals2: '1', decimals3: '2', decimals4: 'auto' }),
      w('values', 'Batteries · fill (red < 30, yellow < 50)', { percentFill: true, redBelow: 30, yellowBelow: 50, ...slots('slot', batteries) }),
      w('values', 'Brightness (0–1 %) · fill', { percentFill: true, ...slots('slot', dims) }),
      w('values', 'Batteries · Vivid fill (red < 30, yellow < 50)', { colorStyle: 'deep', percentFill: true, redBelow: 30, yellowBelow: 50, ...slots('slot', batteries) }),
      w('values', 'Mixed types · pill', { tileStyle: 'pill', ...slots('slot', mixed) }),
      w('values', 'Batteries · pill · Vivid fill · 2 columns', { tileStyle: 'pill', columns: '2', colorStyle: 'deep', percentFill: true, redBelow: 30, yellowBelow: 50, ...slots('slot', batteries) }),
      w('values', 'Second values · 3 columns', { ...slots('slot', paired), ...slots('second', seconds) }),
      w('values', 'Second values · pill · 2 columns', { tileStyle: 'pill', columns: '2', ...slots('slot', paired), ...slots('second', seconds) }),
      w('values', 'Second values · Vivid fill', { colorStyle: 'deep', percentFill: true, ...slots('slot', paired), ...slots('second', seconds) }),
      // A second value left from another device (Tile 1 changed since): the tile shows only its value.
      w('values', 'Second value of another device: left out', { ...slots('slot', [temps[0]]), ...slots('second', [otherDevice]) }),
      w('values', 'Gaps and a deleted device', { ...slots('slot', [temps[0], null, missing, null, batteries[0]]) }),
      w('values', '2 per row · widen the last of three', { columns: '2', wideLast: true, ...slots('slot', temps.slice(0, 3)) }),
      w('values', 'Nothing picked'),
      // The same value twice: the second tile's key is `#2`.
      renaming('values', 'Rename tiles · a value twice', slots('slot', [temps[0], temps[0], temps[1]]), [], temps[0] ? { [`${temps[0].id}#2`]: 'Typed name' } : {}),
    ] };
  },

  async flowtiles() {
    // The tiles are written by the app's own Flow cards, run here as a Flow would run them (`homey.flow`, which the CLI's
    // login has): the app keeps the boards in memory, so writing its setting would be overwritten. Each board is cleared
    // first, so a re-run starts over. No Flow listens to *A Flow Tile was tapped* here, so no tile can be tapped.
    const uri = `homey:app:${APP_ID}`;
    const card = async (id, args) => {
      const run = cardId => homeyApi('POST', `/api/manager/flow/flowcardaction/${encodeURIComponent(uri)}/${encodeURIComponent(cardId)}/run`, { args });
      // An app's card is `homey:app:<appId>:<id>`; some firmware takes the bare id.
      await run(`${uri}:${id}`).catch(() => run(id));
    };
    const arg = name => ({ id: name, name });
    const BOARD = 'Test · Tiles', COLOURS = 'Test · Colours', EMPTY = 'Test · Empty';
    for (const b of [BOARD, COLOURS, EMPTY]) await card('flowtiles_clear', { board: arg(b) });
    const set = (tile, args) => ({ board: arg(BOARD), tile: arg(tile), ...args });
    await card('flowtiles_set_number', set('Car', { number: 214, units: 'km', decimals: '0' }));
    await card('flowtiles_set_second', set('Car', { text: '82 %' }));
    await card('flowtiles_set_fill', set('Car', { percent: 82 }));
    await card('flowtiles_set_look', set('Car', { icon: { id: 'car' }, color: 'green' }));
    await card('flowtiles_set_text', set('Bins', { text: 'Paper on Thursday' }));
    await card('flowtiles_set_look', set('Bins', { icon: { id: 'trash' }, color: 'purple' }));
    await card('flowtiles_set_text', set('Internet', { text: 'Down' }));
    await card('flowtiles_set_look', set('Internet', { icon: { id: 'wifi' }, color: 'red' }));
    await card('flowtiles_set_number', set('Price', { number: 2.5, units: 'kr', decimals: '2' }));
    await card('flowtiles_set_number', set('Outside', { number: 6.456, units: '°C', decimals: 'auto' }));
    await card('flowtiles_set_look', set('Outside', { icon: { id: 'thermometer' }, color: 'default' }));
    await card('flowtiles_set_fill', set('No colour fill', { percent: 40 }));
    await card('flowtiles_set_text', set('No icon', { text: 'Text without an icon' }));
    await card('flowtiles_set_text', set('Long', { text: 'A text long enough to be cut short on a tile' }));
    await card('flowtiles_set_look', set('Look only', { icon: { id: 'gift' }, color: 'yellow' }));
    for (const [i, color] of ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'teal', 'cyan', 'indigo', 'pink', 'brown', 'grey'].entries()) {
      const c = { board: arg(COLOURS), tile: arg(color[0].toUpperCase() + color.slice(1)) };
      await card('flowtiles_set_number', { ...c, number: (i + 1) * 8, units: '%', decimals: '0' });
      await card('flowtiles_set_look', { ...c, icon: { id: 'star' }, color });
      if (i % 2) await card('flowtiles_set_fill', { ...c, percent: (i + 1) * 8 });
    }
    const board = name => ({ board: arg(name) });
    return { cols: 3, widgets: [
      w('flowtiles', 'Test · Tiles · defaults (3 per row, compact, Muted)', board(BOARD)),
      w('flowtiles', '2 per row · pill', { ...board(BOARD), columns: '2', tileStyle: 'pill' }),
      w('flowtiles', '1 per row · Vivid · show when it changed', { ...board(BOARD), columns: '1', colorStyle: 'deep', showAge: true }),
      w('flowtiles', 'By name · on tap none', { ...board(BOARD), order: 'name', tapEffect: 'none' }),
      w('flowtiles', 'Show only: Internet, car, Nope (that order)', { ...board(BOARD), only: 'Internet, car, Nope' }),
      w('flowtiles', 'Show only: none on the board', { ...board(BOARD), only: 'Nope, Nothing' }),
      w('flowtiles', 'Every colour · Muted · fills on every other', { ...board(COLOURS), columns: '2' }),
      w('flowtiles', 'Every colour · Vivid', { ...board(COLOURS), columns: '2', colorStyle: 'deep' }),
      w('flowtiles', 'Every colour · Vivid pill', { ...board(COLOURS), columns: '2', colorStyle: 'deep', tileStyle: 'pill' }),
      w('flowtiles', 'An empty board', board(EMPTY)),
      w('flowtiles', 'No board picked (Tiles)'),
    ] };
  },

  async combined() {
    // The value from the widget's own autocomplete (every number capability on the Homey, by id); with no devices picked,
    // every device that has it counts.
    const items = await autocomplete('combined', 'capability');
    const cap = id => items.find(i => i.id === id) ?? null;
    const [temp, hum, power, battery, dim] = ['measure_temperature', 'measure_humidity', 'measure_power', 'measure_battery', 'dim'].map(cap);
    const climate = where(d => d.class === 'sensor' && has(d, 'measure_temperature'), 8);
    const humid = where(d => has(d, 'measure_humidity'), 8);
    const plugs = where(d => has(d, 'measure_power') && cls(d) === 'socket', 8);
    const batteries = where(d => has(d, 'measure_battery'), 16);
    const lamps = where(d => has(d, 'dim'), 6);
    const two = where(d => has(d, 'measure_temperature'), 2);
    return { cols: 3, widgets: [
      w('combined', 'Average temperature · range · dots', { capability: temp, name: 'Indoor temperature' }, climate),
      w('combined', 'Average temperature · 0 decimals', { capability: temp, decimals: '0' }, climate),
      w('combined', 'Sum of power · 2 decimals', { capability: power, show: 'sum', decimals: '2' }, plugs),
      w('combined', 'OK range 10–35 · green when fine', { capability: temp, okRange: '10–35', greenWhenFine: true }, climate),
      w('combined', 'Batteries under 20 % · OK range >20 · green when fine', { capability: battery, show: 'out', okRange: '>20', greenWhenFine: true }, batteries),
      w('combined', 'Sum of power · share · no range', { capability: power, show: 'sum', showRange: false, name: 'Power now' }, plugs),
      w('combined', 'Lowest battery · every device with one (none picked)', { capability: battery, show: 'min', name: 'Lowest battery' }),
      w('combined', 'Highest humidity · Muted orange', { capability: hum, show: 'max', color: 'orange' }, humid),
      w('combined', 'Median temperature', { capability: temp, show: 'median' }, climate),
      w('combined', 'Lowest – highest temperature', { capability: temp, show: 'range' }, climate),
      w('combined', 'Sum of power · Vivid green', { capability: power, show: 'sum', color: 'green', colorStyle: 'deep' }, plugs.slice(0, 3)),
      w('combined', 'Brightness (0–1 %) · Vivid, no colour', { capability: dim, colorStyle: 'deep' }, lamps),
      w('combined', 'Two devices · chart off', { capability: temp, chart: false }, two),
      w('combined', 'Chart and range off', { capability: power, show: 'sum', showRange: false, chart: false }, plugs),
      w('combined', 'A deleted device and one without the value', { capability: temp }, [...climate.slice(0, 3), MISSING, ...plugs.slice(0, 1)]),
      w('combined', 'Pill · average · dots', { capability: temp, tileStyle: 'pill' }, climate),
      w('combined', 'Pill · sum · share', { capability: power, tileStyle: 'pill', show: 'sum', showRange: false }, plugs),
      w('combined', 'Pill · lowest battery · Vivid purple', { capability: battery, tileStyle: 'pill', show: 'min', color: 'purple', colorStyle: 'deep' }, batteries),
      w('combined', 'None of the devices has the value', { capability: temp }, lamps.filter(id => !climate.includes(id)).slice(0, 2)),
      w('combined', 'No value picked', {}, climate.slice(0, 3)),
      renaming('combined', 'Rename tiles', { capability: temp, show: 'min' }, climate.slice(0, 3), climate.length ? { [climate[0]]: 'Typed device name' } : {}),
    ] };
  },

  async lights() {
    const colour = where(d => cls(d) === 'light' && has(d, 'light_hue'));
    const dimOnly = where(d => cls(d) === 'light' && has(d, 'dim') && !has(d, 'light_hue'));
    const onoffOnly = where(d => ['light', 'socket'].includes(cls(d)) && has(d, 'onoff') && !has(d, 'dim'), 4);
    const all = where(d => cls(d) === 'light');
    // The lights in rooms with Homey Moods, for the `moods` palette (none without Moods).
    const moodZones = new Set(Object.values(await homeyApi('GET', '/api/manager/moods/mood').catch(() => ({}))).map(m => m.zone));
    const inMoodRooms = where(d => cls(d) === 'light' && moodZones.has(d.zone));
    return { cols: 3, widgets: [
      w('lights', 'Colour lights · defaults', {}, colour.slice(0, 6)),
      w('lights', 'Grouped by room', { groupByZone: true }, all.slice(0, 20)),
      w('lights', 'Grouped by room · brightest light · with on/off lights', { groupByZone: true, roomLevel: 'max' }, [...new Set([...all.slice(0, 20), ...onoffOnly])]),
      w('lights', 'Three lights · last tile widened', { wideLast: true }, all.slice(0, 3)),
      w('lights', 'Warm palette · bar stops at 1 %', { palette: 'warm', barMin: '1' }, colour.slice(6, 10)),
      w('lights', 'Dusk palette', { palette: 'dusk' }, colour.slice(0, 4)),
      w('lights', "Room's Moods · a tile per light", { palette: 'moods' }, inMoodRooms.slice(0, 6)),
      w('lights', "Room's Moods · grouped by room, other rooms without", { palette: 'moods', groupByZone: true }, [...inMoodRooms, ...all.filter(id => !inMoodRooms.includes(id))].slice(0, 20)),
      w('lights', 'Dimmable, no colour', {}, dimOnly.slice(0, 6)),
      w('lights', 'On/off only · deleted device', {}, [...onoffOnly, MISSING]),
      w('lights', 'One light', {}, colour.slice(0, 1)),
      renaming('lights', 'Rename tiles · grouped by room', { groupByZone: true }, all.slice(0, 20), {
        [all[0]]: 'Typed name', [`zone:${devices.find(d => d.id === all[0])?.zone}`]: 'Typed group name',
      }),
    ] };
  },

  async lightrooms() {
    const all = where(d => cls(d) === 'light');
    const onoffOnly = where(d => ['light', 'socket'].includes(cls(d)) && has(d, 'onoff') && !has(d, 'dim'), 4);
    // The lights in rooms with Homey Moods first, so their Moods show (none without Moods).
    const moodZones = new Set(Object.values(await homeyApi('GET', '/api/manager/moods/mood').catch(() => ({}))).map(m => m.zone));
    const inMoodRooms = where(d => cls(d) === 'light' && moodZones.has(d.zone));
    const many = [...inMoodRooms, ...all.filter(id => !inMoodRooms.includes(id))].slice(0, 30);
    return { cols: 3, widgets: [
      w('lightrooms', 'Defaults · many rooms, Moods first', {}, many),
      w('lightrooms', 'Vivid · warm palette · bar stops at 1 %', { colorStyle: 'deep', palette: 'warm', barMin: '1' }, all.slice(0, 12)),
      w('lightrooms', 'Room brightness: brightest light · with on/off lights', { roomLevel: 'max' }, [...new Set([...all.slice(0, 12), ...onoffOnly])]),
      w('lightrooms', 'Moods and colours on closed rooms', { moodsClosed: true, colorsClosed: true }, inMoodRooms.slice(0, 8)),
      w('lightrooms', 'Moods off · colours off · dusk palette', { showMoods: false, showColors: false, palette: 'dusk' }, inMoodRooms.slice(0, 8)),
      w('lightrooms', 'On/off only · deleted device', {}, [...onoffOnly, MISSING]),
      w('lightrooms', 'One light', {}, all.slice(0, 1)),
      w('lightrooms', 'Nothing picked'),
      renaming('lightrooms', 'Rename tiles · rooms and lights · deleted device', {}, [...all.slice(0, 12), MISSING], {
        [all[0]]: 'Typed light name', [`zone:${devices.find(d => d.id === all[0])?.zone}`]: 'Typed room name',
      }),
    ] };
  },

  async sparklines() {
    const items = await autocomplete('sparklines', 'slot1');
    const cap = c => i => i.id.endsWith(`:${c}`);
    const set = [pick(items, cap('measure_temperature'))[0], pick(items, cap('measure_power'))[0], ...pick(items, cap('measure_temperature'), 3).slice(1), pick(items, cap('measure_battery'))[0]];
    // The time span as the chart widgets' (1.2.0): every unit, whole periods with and without the current one, and two
    // spans stored before 1.2.0, which stay in force until a unit is picked.
    const spans = [
      ['24 hours (default)', { count: 24, span: 'hours' }], ['40 minutes', { count: 40, span: 'minutes' }], ['6 hours', { count: 6, span: 'hours' }],
      ['3 days', { count: 3, span: 'days' }], ['2 weeks', { count: 2, span: 'weeks' }], ['18 months', { count: 18, span: 'months' }],
      ['2 years', { count: 2, span: 'years' }], ['Today', { count: 1, span: 'calDays' }], ['Yesterday', { count: 1, span: 'calDays', leaveOut: true }],
      ['This week', { count: 1, span: 'calWeeks' }], ['Last month', { count: 1, span: 'calMonths', leaveOut: true }],
      ['This year', { count: 1, span: 'calYears' }], ['The 3 months before this one', { count: 3, span: 'calMonths', leaveOut: true }],
      ['Set before 1.2.0: 7d', { span: '7d' }], ['Set before 1.2.0: lastMonth', { span: 'lastMonth' }],
    ];
    const out = spans.map(([title, span]) => w('sparklines', title, { ...span, ...slots('slot', set.slice(0, 4)) }));
    out.push(
      w('sparklines', 'Decimals: 0, 1, 2, automatic', { ...slots('slot', set.slice(0, 4)), decimals1: '0', decimals2: '1', decimals3: '2', decimals4: 'auto' }),
      w('sparklines', 'Smooth lines', { smooth: true, ...slots('slot', set.slice(0, 2)) }),
      w('sparklines', 'Purple', { color: 'purple', ...slots('slot', set.slice(0, 2)) }),
      w('sparklines', 'Green · Vivid', { color: 'green', colorStyle: 'deep', ...slots('slot', set.slice(0, 2)) }),
      w('sparklines', '1 column · 7 days · six', { count: 7, span: 'days', columns: '1', ...slots('slot', set) }),
      w('sparklines', '1 hour · 1 column · power', { count: 1, span: 'hours', columns: '1', ...slots('slot', set.slice(1, 2)) }),
      w('sparklines', 'Deleted device', { slot1: { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' } }),
      renaming('sparklines', 'Rename tiles', slots('slot', set.slice(0, 2)), [], set[0] ? { [set[0].id]: 'Typed name' } : {}),
    );
    return { cols: 2, widgets: out };
  },

  async charts() {
    const items = await autocomplete('charts', 'chart1');
    const cap = c => i => i.id.endsWith(`:${c}`);
    const [temp, temp2] = pick(items, cap('measure_temperature'), 2);
    const power = pick(items, cap('measure_power'))[0];
    const other = pick(items, i => i !== temp && i !== power, 3);
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      wide(w('charts', 'On one chart · 7 days · bars + line', { charts: 'overlay', chart1: power, count1: 7, span1: 'days', style1: 'bars', chart2: temp, style2: 'line', color2: 'orange' })),
      w('charts', 'One chart (defaults)', { chart1: temp }),
      w('charts', 'Two · chart 2: blue, own title, from zero, below zero yellow', { charts: '2', chart1: power, chart2: temp, color2: 'blue', title2: 'Typed title', range2: 'zero', negative2: true }),
      w('charts', 'Two · area + bars', { charts: '2', chart1: temp, chart2: power, style2: 'bars' }),
      w('charts', 'Two · line, smooth 6 h + bars 7 d', { charts: '2', chart1: power, count1: 6, span1: 'hours', style1: 'line', smooth1: true, chart2: power, count2: 7, span2: 'days', style2: 'bars', color2: 'orange' }),
      w('charts', 'On one chart · area + line', { charts: 'overlay', chart1: temp, color1: 'purple', chart2: power, style2: 'line', smooth2: true, color2: 'orange' }),
      w('charts', 'On one chart · one scale for both', { charts: 'overlay', sharedScale: true, chart1: temp, chart2: temp2 || power, style2: 'line', color2: 'orange' }),
      w('charts', 'On one chart · bars + bars, from zero', { charts: 'overlay', chart1: power, count1: 6, span1: 'hours', style1: 'bars', range1: 'zero', chart2: other[0] || temp, style2: 'bars' }),
      w('charts', 'Start at zero · below zero yellow', { chart1: temp, range1: 'zero', negative1: true, color1: 'purple' }),
      w('charts', 'Two · today area + yesterday bars', { charts: '2', chart1: temp, count1: 1, span1: 'calDays', chart2: power, count2: 1, span2: 'calDays', leaveOut2: true, style2: 'bars', color2: 'green' }),
      w('charts', 'On one chart · yesterday', { charts: 'overlay', chart1: temp, count1: 1, span1: 'calDays', leaveOut1: true, color1: 'purple', chart2: power, style2: 'line', color2: 'orange' }),
      w('charts', 'On one chart · today + yesterday, one scale', { charts: 'overlay', sharedScale: true, chart1: power, count1: 1, span1: 'calDays', chart2: power, count2: 1, span2: 'calDays', leaveOut2: true, style2: 'line', color2: 'green' }),
      w('charts', 'Two · this week bars + last week line', { charts: '2', chart1: power, count1: 1, span1: 'calWeeks', style1: 'bars', chart2: temp, count2: 1, span2: 'calWeeks', leaveOut2: true, style2: 'line', color2: 'purple' }),
      w('charts', 'Last month · legend below', { chart1: power, count1: 1, span1: 'calMonths', leaveOut1: true, legend: 'below' }),
      w('charts', 'Last year · bars, a month each', { chart1: power, count1: 1, span1: 'calYears', leaveOut1: true, style1: 'bars', color1: 'orange' }),
      w('charts', 'On one chart · this + last month, one scale, legend below', { charts: 'overlay', sharedScale: true, legend: 'below', chart1: power, count1: 1, span1: 'calMonths', style1: 'bars', chart2: power, count2: 1, span2: 'calMonths', leaveOut2: true, style2: 'line', color2: 'green' }),
      w('charts', 'On one chart · this + last year', { charts: 'overlay', chart1: temp, count1: 1, span1: 'calYears', color1: 'purple', chart2: temp, count2: 1, span2: 'calYears', leaveOut2: true, style2: 'line', color2: 'orange' }),
      w('charts', 'Two · legend below · this week + last week, of one value', { charts: '2', legend: 'below', chart1: temp, count1: 1, span1: 'calWeeks', chart2: temp, count2: 1, span2: 'calWeeks', leaveOut2: true, color2: 'green' }),
      w('charts', '1 h · no header · own title', { chart1: power, count1: 1, span1: 'hours', showHeader: false, title1: 'Power now' }),
      w('charts', 'A span stored before 1.2.0 (7d)', { chart1: temp, span1: '7d' }),
      w('charts', '40 minutes', { chart1: power, count1: 40, span1: 'minutes' }),
      w('charts', '30 days · bars, a day each', { chart1: power, count1: 30, span1: 'days', style1: 'bars', color1: 'orange' }),
      w('charts', 'Two · 3 weeks + 2 years', { charts: '2', chart1: temp, count1: 3, span1: 'weeks', chart2: power, count2: 2, span2: 'years', color2: 'orange' }),
      w('charts', 'Two · 2 years + 40 minutes', { charts: '2', chart1: power, count1: 2, span1: 'years', chart2: power, count2: 40, span2: 'minutes' }),
      w('charts', 'Two · 24 hours + 2 months', { charts: '2', chart1: temp, chart2: temp, count2: 2, span2: 'months', color2: 'green' }),
      w('charts', '18 months · line', { chart1: temp, count1: 18, span1: 'months', style1: 'line' }),
      w('charts', 'The 3 months before this one · bars', { chart1: power, count1: 3, span1: 'calMonths', leaveOut1: true, style1: 'bars', color1: 'purple' }),
      w('charts', 'On one chart · this week + last week, set as units', { charts: 'overlay', chart1: temp, count1: 1, span1: 'calWeeks', chart2: temp, count2: 1, span2: 'calWeeks', leaveOut2: true, style2: 'line', color2: 'green' }),
      ...other.map((item, i) => w('charts', `Other value ${i + 1} · ${[2, 3, 5][i]} days`, { chart1: item, count1: [2, 3, 5][i], span1: 'days', color1: ['red', 'yellow', 'green'][i] })),
      w('charts', 'Legend hidden', { chart1: temp, legend: 'hidden' }),
      w('charts', 'On one chart · legend hidden', { charts: 'overlay', chart1: temp, chart2: power, legend: 'hidden' }),
      w('charts', 'Chart height small', { chart1: temp, plotHeight: 'small' }),
      w('charts', 'Chart height tall', { chart1: temp, plotHeight: 'tall' }),
      w('charts', 'Legend hidden · a deleted device (says so)', { chart1: missing, legend: 'hidden' }),
      w('charts', 'Deleted device + empty', { charts: '2', chart1: missing }),
      w('charts', 'Nothing picked'),
    ] };
  },

  async compare() {
    const items = await autocomplete('compare', 'slot1');
    // Temperatures where there are (each room's), else whatever else is logged.
    const temps = pick(items, i => /:measure_temperature/.test(i.id), 8);
    const values = temps.length >= 2 ? temps : pick(items, () => true, 8);
    const slots = list => Object.fromEntries(list.map((v, k) => [`slot${k + 1}`, v]));
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      wide(w('compare', 'Up to 8, today, highest first (defaults)', slots(values))),
      w('compare', 'Lowest first · green', { ...slots(values), sort: 'low', color: 'green' }),
      w('compare', 'As picked · no range · own title', { ...slots(values.slice(0, 4)), sort: 'listed', showRange: false, title: 'Typed title' }),
      w('compare', 'This week · Vivid · purple', { ...slots(values), count: 1, span: 'calWeeks', colorStyle: 'deep', color: 'purple' }),
      w('compare', 'Last week', { ...slots(values.slice(0, 4)), count: 1, span: 'calWeeks', leaveOut: true }),
      w('compare', 'No header', { ...slots(values.slice(0, 3)), showHeader: false }),
      w('compare', 'Typed names', { ...slots(values.slice(0, 3)), name1: 'Typed name', name2: 'Another' }),
      w('compare', 'Legend below', { ...slots(values.slice(0, 3)), legend: 'below' }),
      w('compare', 'Legend hidden', { ...slots(values.slice(0, 3)), legend: 'hidden' }),
      w('compare', 'With a deleted device', { ...slots([missing, ...values.slice(0, 3)]) }),
      w('compare', 'One value', slots(values.slice(0, 1))),
      w('compare', 'Nothing picked'),
    ] };
  },
  async gauge() {
    const items = await autocomplete('gauge', 'slot');
    // Values that moved most over the last day, so the range band and the levels show (a flat one looks broken): a
    // temperature (any, outdoor and heat pump ones too), power (levels that rise; CO₂ where there's no power), a battery
    // (levels that fall), a percentage (0–100), each the widest of its kind. The levels and the set scale come from
    // that value's own day, so the track has all three colours and the value sits inside it.
    const ranked = fn => bySpread(pick(items, fn, Infinity));
    const capIs = re => i => re.test(i.id);
    const fallback = re => pick(items, capIs(re), 1)[0] || pick(items, () => true, 1)[0];
    const temps = await ranked(capIs(/:measure_temperature(\.|$)/));
    const powers = await ranked(capIs(/:measure_power$/));
    const co2s = powers.length ? [] : await ranked(capIs(/:measure_co2$/));
    const batteries = await ranked(capIs(/:measure_battery$/));
    // A percentage other than a battery (the autocomplete's description ends in the reading or the units).
    const percents = await ranked(i => !/:measure_battery$/.test(i.id) && /%$/.test(i.description || ''));
    const temp = temps[0]?.item || fallback(/:measure_temperature$/);
    const rise = powers[0] || co2s[0];
    const high = rise?.item || fallback(/:measure_co2$/);
    const [yellowUp, redUp] = rise ? [round2(rise.min + rise.spread * 0.4), round2(rise.min + rise.spread * 0.75)] : [1000, 1400];
    const low = batteries[0];
    const battery = low?.item || fallback(/:measure_battery$/);
    const [yellowDown, redDown] = low ? [round2(low.min + low.spread * 0.6), round2(low.min + low.spread * 0.25)] : [30, 15];
    const percent = percents[0]?.item || battery;
    const t = temps[0];
    const [from, to] = t ? [Math.floor(t.min / 10) * 10 - 10, Math.ceil(t.max / 10) * 10 + 10] : [0, 40];
    const up = { zones: 'rising', yellowAt: yellowUp, redAt: redUp };
    const down = { zones: 'falling', yellowAt: yellowDown, redAt: redDown };
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      w('gauge', 'Bar, today, fitted scale, one colour (defaults)', { slot: temp }),
      w('gauge', 'Dial', { slot: temp, layout: 'dial' }),
      w('gauge', 'Dial · higher is worse · Vivid', { slot: high, layout: 'dial', ...up, colorStyle: 'deep' }),
      w('gauge', 'Dial · lower is worse · no range', { slot: battery, layout: 'dial', ...down, showRange: false }),
      w('gauge', `Higher is worse · ${yellowUp}/${redUp}`, { slot: high, ...up }),
      w('gauge', `Lower is worse · ${yellowDown}/${redDown} · no range`, { slot: battery, ...down, showRange: false }),
      w('gauge', 'A percentage on 0–100 · teal', { slot: percent, color: 'teal' }),
      w('gauge', `Scale ${from}–${to} as set · 24 hours · own title`, { slot: temp, scale: 'custom', scaleMin: from, scaleMax: to, count: 24, span: 'hours', title: 'Typed title' }),
      w('gauge', 'This week · Vivid · purple', { slot: temp, count: 1, span: 'calWeeks', colorStyle: 'deep', color: 'purple' }),
      w('gauge', 'Vivid with levels', { slot: high, ...up, colorStyle: 'deep' }),
      w('gauge', 'Legend below', { slot: temp, legend: 'below' }),
      w('gauge', 'Legend hidden', { slot: temp, legend: 'hidden' }),
      w('gauge', 'Deleted device', { slot: missing }),
      w('gauge', 'Nothing picked'),
    ].filter(Boolean) };
  },
  async stacked() {
    const items = await autocomplete('stacked', 'slot1');
    // Power values where there are (power is listed first), a meter-like one as the total, else whatever else is logged.
    const powers = pick(items, i => /:measure_power/.test(i.id), 7);
    const values = powers.length >= 2 ? powers : pick(items, () => true, 7);
    const [total, ...layers] = values.length > 2 ? values : [null, ...values];
    const slots = list => Object.fromEntries(list.map((v, k) => [`slot${k + 1}`, v]));
    const temp = pick(items, i => /:measure_temperature/.test(i.id))[0];
    const missing = { id: `${MISSING}:measure_power`, name: 'Deleted device · Power' };
    const withTotal = total ? { total } : {};
    return { cols: 3, widgets: [
      wide(w('stacked', 'Total + up to 6, 24 hours, areas (defaults)', { ...withTotal, ...slots(layers.slice(0, 6)) })),
      w('stacked', 'No total', slots(layers.slice(0, 3))),
      w('stacked', 'Bars · legend below · own colours', { ...withTotal, ...slots(layers.slice(0, 3)), style: 'bars', legend: 'below', color1: 'green', color2: 'purple', color3: 'yellow' }),
      w('stacked', 'Today · Vivid', { ...withTotal, ...slots(layers.slice(0, 4)), count: 1, span: 'calDays', colorStyle: 'deep' }),
      w('stacked', 'Last 7 days · bars', { ...withTotal, ...slots(layers.slice(0, 3)), count: 7, span: 'days', style: 'bars' }),
      w('stacked', 'Last month · own title · no header', { ...slots(layers.slice(0, 3)), count: 1, span: 'calMonths', leaveOut: true, title: 'Typed title', showHeader: false }),
      w('stacked', 'A value in other units', { ...slots([...layers.slice(0, 2), ...(temp ? [temp] : [])]) }),
      w('stacked', 'Chart height small', { ...withTotal, ...slots(layers.slice(0, 3)), plotHeight: 'small' }),
      w('stacked', 'Chart height tall', { ...withTotal, ...slots(layers.slice(0, 3)), plotHeight: 'tall' }),
      w('stacked', 'With a deleted device', { ...withTotal, ...slots([missing, ...layers.slice(0, 2)]) }),
      w('stacked', 'Typed names in the legend', { ...withTotal, ...slots(layers.slice(0, 3)), name1: 'Typed name', name2: 'Another' }),
      w('stacked', 'Smooth areas', { ...withTotal, ...slots(layers.slice(0, 3)), smooth: true }),
      w('stacked', 'Legend hidden', { ...withTotal, ...slots(layers.slice(0, 3)), legend: 'hidden' }),
      w('stacked', 'A total alone', withTotal),
      w('stacked', 'Nothing picked'),
    ] };
  },

  async lines() {
    const items = await autocomplete('lines', 'slot1');
    // Temperatures where there are (each room's), else whatever else is logged; a power value for other units.
    const temps = pick(items, i => /:measure_temperature/.test(i.id), 6);
    const values = temps.length >= 2 ? temps : pick(items, () => true, 6);
    const [power] = pick(items, i => /:measure_power/.test(i.id));
    const [humidity] = pick(items, i => /:measure_humidity/.test(i.id));
    const slots = list => Object.fromEntries(list.map((v, k) => [`slot${k + 1}`, v]));
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      wide(w('lines', 'Up to 6, 24 hours (defaults)', slots(values))),
      w('lines', 'Typed names · legend hidden', { ...slots(values.slice(0, 3)), name1: 'Typed name', legend: 'hidden' }),
      w('lines', 'Typed names · a title with the legend hidden', { ...slots(values.slice(0, 3)), name2: 'Typed name', legend: 'hidden', title: 'Typed title' }),
      w('lines', 'Typed names in the legend', { ...slots(values.slice(0, 3)), name1: 'Typed name', name3: 'Another' }),
      w('lines', 'Areas · smooth · legend below', { ...slots(values.slice(0, 3)), style: 'area', smooth: true, legend: 'below' }),
      w('lines', 'From zero · own colours · own title', { ...slots(values.slice(0, 3)), range: 'zero', color1: 'green', color2: 'purple', color3: 'yellow', title: 'Typed title' }),
      w('lines', 'Last 7 days · Vivid', { ...slots(values.slice(0, 4)), count: 7, span: 'days', colorStyle: 'deep' }),
      w('lines', 'Yesterday (averages)', { ...slots(values.slice(0, 3)), count: 1, span: 'calDays', leaveOut: true }),
      w('lines', 'This year (6-hourly)', { ...slots(values.slice(0, 3)), count: 1, span: 'calYears' }),
      w('lines', '40 minutes · no header', { ...slots(values.slice(0, 3)), count: 40, span: 'minutes', showHeader: false }),
      power && w('lines', 'A second kind on the right', slots([...values.slice(0, 2), power])),
      power && humidity && w('lines', 'A third kind left out', slots([...values.slice(0, 2), power, humidity])),
      w('lines', 'Chart height small', { ...slots(values.slice(0, 3)), plotHeight: 'small' }),
      w('lines', 'Chart height tall', { ...slots(values.slice(0, 3)), plotHeight: 'tall' }),
      w('lines', 'With a deleted device', slots([missing, ...values.slice(0, 2)])),
      w('lines', 'One value', slots(values.slice(0, 1))),
      w('lines', 'Nothing picked'),
    ].filter(Boolean) };
  },

  async timeline() {
    const items = await autocomplete('timeline', 'slot1');
    // A contact, motion and on/off where there are, then whatever else is logged.
    const kinds = ['alarm_contact', 'alarm_motion', 'onoff'];
    const byKind = kinds.flatMap(c => pick(items, i => i.id.endsWith(`:${c}`), 3));
    const values = [...new Set([...byKind, ...pick(items, () => true, 8)])].slice(0, 8);
    // Numbers held against a threshold (1.2.0): power above 50 W, a temperature below 20 °C.
    const [power] = pick(items, i => /:measure_power$/.test(i.id));
    const [temp] = pick(items, i => /:measure_temperature$/.test(i.id));
    const slots = list => Object.fromEntries(list.map((v, k) => [`slot${k + 1}`, v]));
    const missing = { id: `${MISSING}:alarm_contact`, name: 'Deleted device · Contact' };
    return { cols: 3, widgets: [
      w('timeline', 'Up to 8, today (defaults)', slots(values)),
      w('timeline', 'Typed names', { ...slots(values.slice(0, 3)), name1: 'Typed name', name2: 'Another' }),
      w('timeline', 'Own colours · own title', { ...slots(values.slice(0, 4)), color1: 'orange', color2: 'yellow', color3: 'red', color4: 'blue', title: 'Typed title' }),
      w('timeline', 'Last 7 days · Vivid', { ...slots(values.slice(0, 4)), count: 7, span: 'days', colorStyle: 'deep' }),
      w('timeline', 'Yesterday', { ...slots(values.slice(0, 3)), count: 1, span: 'calDays', leaveOut: true }),
      w('timeline', 'Last 6 hours · no header', { ...slots(values.slice(0, 3)), count: 6, span: 'hours', showHeader: false }),
      (power || temp) && w('timeline', 'Numbers · power above 50 W · temperature below 20', {
        ...slots([power, temp, values[0]].filter(Boolean)),
        ...(power ? { threshold1: 50 } : {}), ...(temp ? { [`threshold${power ? 2 : 1}`]: 20, [`when${power ? 2 : 1}`]: 'below' } : {}),
      }),
      power && w('timeline', 'Power above 50 W · last 7 days', { slot1: power, threshold1: 50, count: 7, span: 'days' }),
      w('timeline', 'With a deleted device', slots([missing, ...values.slice(0, 2)])),
      w('timeline', 'One value', slots(values.slice(0, 1))),
      w('timeline', 'Nothing picked'),
    ].filter(Boolean) };
  },

  async dailyrange() {
    const items = await autocomplete('dailyrange', 'slot');
    // A temperature where there is (its days swing), then whatever else is logged.
    const [temp] = pick(items, i => /:measure_temperature/.test(i.id));
    const [other] = pick(items, i => !/:measure_temperature/.test(i.id));
    const value = temp || other;
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      wide(w('dailyrange', 'The last 4 weeks (defaults)', { slot: value })),
      w('dailyrange', 'This month · yellow', { slot: value, count: 1, span: 'calMonths', color: 'yellow' }),
      w('dailyrange', 'Last week · Vivid', { slot: value, count: 1, span: 'calWeeks', leaveOut: true, colorStyle: 'deep' }),
      w('dailyrange', '24 hours, a bar an hour · no average', { slot: value, count: 24, span: 'hours', average: false, color: 'purple' }),
      w('dailyrange', 'This year, a bar a month · from zero', { slot: value, count: 1, span: 'calYears', range: 'zero', color: 'orange' }),
      w('dailyrange', 'Own title · no header', { slot: value, title: 'Typed title', showHeader: false }),
      other && other !== value && w('dailyrange', 'Another value', { slot: other, color: 'green' }),
      w('dailyrange', 'Chart height small', { slot: value, plotHeight: 'small' }),
      w('dailyrange', 'Chart height tall', { slot: value, plotHeight: 'tall' }),
      w('dailyrange', 'Legend below', { slot: value, legend: 'below' }),
      w('dailyrange', 'Legend hidden', { slot: value, legend: 'hidden' }),
      w('dailyrange', 'Deleted device', { slot: missing }),
      w('dailyrange', 'Nothing picked'),
    ].filter(Boolean) };
  },
  async typicalday() {
    const items = await autocomplete('typicalday', 'slot');
    // Power where there is (its day has a shape), then a temperature, then whatever else is logged.
    const [power] = pick(items, i => /:measure_power/.test(i.id));
    const [temp] = pick(items, i => /:measure_temperature/.test(i.id));
    const [other] = pick(items, i => !/:measure_(power|temperature)/.test(i.id));
    const value = power || temp || other;
    const missing = { id: `${MISSING}:measure_power`, name: 'Deleted device · Power' };
    return { cols: 3, widgets: [
      wide(w('typicalday', 'The last 7 days (defaults)', { slot: value })),
      w('typicalday', 'The last 3 days · green · smooth', { slot: value, usual: '3', color: 'green', smooth: true }),
      w('typicalday', 'No spread · from zero · Vivid', { slot: value, band: false, range: 'zero', colorStyle: 'deep' }),
      w('typicalday', 'Own title · no header · purple', { slot: value, title: 'Typed title', showHeader: false, color: 'purple' }),
      temp && temp !== value && w('typicalday', 'A temperature', { slot: temp, color: 'orange' }),
      w('typicalday', 'Chart height small', { slot: value, plotHeight: 'small' }),
      w('typicalday', 'Chart height tall', { slot: value, plotHeight: 'tall' }),
      w('typicalday', 'Legend below', { slot: value, legend: 'below' }),
      w('typicalday', 'Legend hidden', { slot: value, legend: 'hidden' }),
      w('typicalday', 'Deleted device', { slot: missing }),
      w('typicalday', 'Nothing picked'),
    ].filter(Boolean) };
  },
  async scatter() {
    const items = await autocomplete('scatter', 'xValue');
    // A temperature across and a power up where there are, else whatever else is logged.
    const [temp, temp2] = pick(items, i => /:measure_temperature/.test(i.id), 2);
    const [power] = pick(items, i => /:measure_power/.test(i.id));
    const others = pick(items, i => !/:measure_(temperature|power)/.test(i.id), 2);
    const x = temp || others[0], y = power || others[1] || temp2;
    const missing = { id: `${MISSING}:measure_temperature`, name: 'Deleted device · Temperature' };
    return { cols: 3, widgets: [
      wide(w('scatter', 'Up against across · 7 days (defaults)', { xValue: x, yValue: y })),
      w('scatter', '24 hours · red', { xValue: x, yValue: y, count: 24, span: 'hours', color: 'red' }),
      w('scatter', '30 days · a dot a day', { xValue: x, yValue: y, count: 30, span: 'days', dots: 'day', color: 'purple' }),
      w('scatter', 'This month · no trend · no fading · Vivid', { xValue: x, yValue: y, count: 1, span: 'calMonths', trend: false, fade: false, colorStyle: 'deep' }),
      w('scatter', 'Last week · own title · no header', { xValue: x, yValue: y, count: 1, span: 'calWeeks', leaveOut: true, title: 'Typed title', showHeader: false }),
      w('scatter', '6 hours · a dot an hour', { xValue: x, yValue: y, count: 6, span: 'hours', dots: 'hour', color: 'green' }),
      temp2 && w('scatter', 'Two temperatures · 3 days', { xValue: temp, yValue: temp2, count: 3, span: 'days', color: 'orange' }),
      w('scatter', 'Chart height small', { xValue: x, yValue: y, plotHeight: 'small' }),
      w('scatter', 'Chart height tall', { xValue: x, yValue: y, plotHeight: 'tall' }),
      w('scatter', 'Legend below', { xValue: x, yValue: y, legend: 'below' }),
      w('scatter', 'Legend hidden', { xValue: x, yValue: y, legend: 'hidden' }),
      w('scatter', 'Deleted device across', { xValue: missing, yValue: y }),
      w('scatter', 'Nothing picked'),
    ].filter(Boolean) };
  },
  async totals() {
    // The periods as the time span block sets them: one whole day, week, month or year, the current one or the last.
    const whole = (span, leaveOut = false) => ({ count: 1, span, leaveOut });
    const PERIODS = {
      today: whole('calDays'), yesterday: whole('calDays', true), thisWeek: whole('calWeeks'), lastWeek: whole('calWeeks', true),
      thisMonth: whole('calMonths'), lastMonth: whole('calMonths', true), thisYear: whole('calYears'), lastYear: whole('calYears', true),
    };
    const items = await autocomplete('totals', 'slot');
    // Meters first (they count up), then whatever else is logged.
    const [meter, meter2] = [...pick(items, i => /:meter_/.test(i.id), 2), ...pick(items, i => !/:meter_/.test(i.id), 2)];
    const missing = { id: `${MISSING}:meter_power`, name: 'Deleted device · Energy' };
    return { cols: 3, widgets: [
      wide(w('totals', 'This month against last month', { slot: meter, ...PERIODS.thisMonth, compare: true })),
      w('totals', 'This week (defaults)', { slot: meter }),
      ...[['today', 'Today'], ['yesterday', 'Yesterday'], ['lastWeek', 'Last week'], ['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['thisYear', 'This year'], ['lastYear', 'Last year']]
        .map(([period, name]) => w('totals', name, { slot: meter, ...PERIODS[period] })),
      ...[['today', 'Today'], ['thisWeek', 'This week'], ['yesterday', 'Yesterday'], ['lastMonth', 'Last month'], ['thisYear', 'This year'], ['lastYear', 'Last year']]
        .map(([period, name]) => w('totals', `${name} against the one before`, { slot: meter, ...PERIODS[period], compare: true })),
      w('totals', '12 hours', { slot: meter, count: 12, span: 'hours' }),
      w('totals', '30 days', { slot: meter, count: 30, span: 'days' }),
      w('totals', '3 months from the 1st against the 3 before', { slot: meter, count: 3, span: 'calMonths', compare: true }),
      w('totals', 'Another value · no totals · own title', { slot: meter2 || meter, ...PERIODS.thisMonth, showHeader: false, title: 'Typed title' }),
      // Show: Cost (1.2.0): a kWh meter's use at Homey Energy's prices; a year and a compare read many past days' prices.
      w('totals', 'Cost · today', { slot: meter, show: 'cost', ...PERIODS.today }),
      w('totals', 'Cost · this month against last month', { slot: meter, show: 'cost', ...PERIODS.thisMonth, compare: true }),
      w('totals', 'Cost · this year', { slot: meter, show: 'cost', ...PERIODS.thisYear }),
      w('totals', 'Cost · another value (needs kWh)', { slot: meter2 || meter, show: 'cost', ...PERIODS.thisWeek }),
      w('totals', 'Chart height small', { slot: meter, plotHeight: 'small' }),
      w('totals', 'Chart height tall', { slot: meter, plotHeight: 'tall' }),
      w('totals', 'Legend below', { slot: meter, legend: 'below' }),
      w('totals', 'Legend hidden', { slot: meter, legend: 'hidden' }),
      w('totals', 'Deleted device', { slot: missing, compare: true }),
      w('totals', 'Nothing picked'),
    ] };
  },

  async variables() {
    const items = pick(await autocomplete('variables', 'slot1'), () => true, 10);
    const missing = { id: 'missing-variable-0000', name: 'Deleted variable' };
    return { cols: 2, widgets: [
      w('variables', 'Every variable · 1 column', slots('slot', items)),
      w('variables', '2 columns · step 0.5', { columns: '2', step: 0.5, ...slots('slot', items) }),
      renaming('variables', 'Rename tiles', slots('slot', items.slice(0, 3)), [], items[0] ? { [items[0].id]: 'Typed name' } : {}),
      w('variables', 'Step 0.05 · lowest 0 · highest 1', { step: 0.05, min: 0, max: 1, ...slots('slot', items) }),
      w('variables', 'Read only · 2 columns', { readOnly: true, columns: '2', ...slots('slot', items) }),
      w('variables', 'Step 10 · gaps · deleted', { step: 10, ...slots('slot', [items[0], null, missing, items[1]]) }),
      w('variables', 'Nothing picked'),
    ] };
  },

  async varpresets() {
    // A variable of each type (the items carry it), and the buttons' values from the widget's own value autocomplete,
    // typed as a user would: the first item is what's typed, or with nothing typed the current value. As on the
    // Variables dashboard, a tap sets the real variable.
    const vars = pick(await autocomplete('varpresets', 'variable'), () => true, 1000);
    const [bool, num, text] = ['boolean', 'number', 'string'].map(type => vars.find(v => v.type === type) ?? null);
    const value = async (variable, query = '') => pick(await autocomplete('varpresets', 'value1', { variable: variable.id }, query))[0] ?? null;
    const buttons = list => Object.fromEntries(list.flatMap(([item, label], i) => [[`value${i + 1}`, item], [`label${i + 1}`, label ?? '']]));
    const home = pick(await autocomplete('varpresets', 'icon', {}, 'home'), i => i.id === 'home')[0] ?? null;
    const missing = { id: 'missing-variable-0000', name: 'Deleted variable', type: 'string' };
    const out = [];
    if (bool) {
      const [yes, no] = pick(await autocomplete('varpresets', 'value1', { variable: bool.id }), () => true, 2);
      out.push(
        w('varpresets', 'Yes/No · no presets: Yes and No', { variable: bool }),
        w('varpresets', 'Yes/No · labels · green', { variable: bool, color: 'green', ...buttons([[yes, 'On'], [no, 'Off']]) }),
        w('varpresets', 'Yes/No · yellow (dark text when lit) · compact', { variable: bool, color: 'yellow', layout: 'compact', ...buttons([[yes], [no]]) }),
      );
    }
    if (num) {
      const current = (await value(num))?.value;
      const n = typeof current === 'number' ? current : 0;
      const steps = await Promise.all([n - 1, n, n + 1, n + 2].map(x => value(num, String(x))));
      out.push(
        w('varpresets', 'Number · 4 buttons · icon · compact', { variable: num, icon: home, layout: 'compact', ...buttons(steps.map(s => [s])) }),
        w('varpresets', 'Number · typed title · orange · labels', { variable: num, title: 'Typed title', color: 'orange', ...buttons([[steps[0], 'Lower'], [steps[1], 'Now'], [steps[2], 'Higher']]) }),
        w('varpresets', 'Number · none matches · red', { variable: num, color: 'red', ...buttons([[steps[2]], [steps[3]]]) }),
      );
    }
    if (text) {
      const current = await value(text);
      const [home2, away] = await Promise.all(['Home', 'Away'].map(q => value(text, q)));
      out.push(
        w('varpresets', 'Text · current value + 2 · purple · icon', { variable: text, color: 'purple', icon: home, ...buttons([[current], [home2], [away]]) }),
        w('varpresets', 'Text · long labels', { variable: text, ...buttons([[current, 'A label long enough for two lines'], [away, 'Out for the whole day']]) }),
      );
      if (num) out.push(w('varpresets', 'Presets of another type (text on a number)', { variable: num, ...buttons([[home2], [away]]) }));
    }
    out.push(
      w('varpresets', 'Deleted variable', { variable: missing, ...buttons([[{ id: 'string:"Home"', name: 'Home', value: 'Home', type: 'string' }]]) }),
      w('varpresets', 'Nothing picked'),
    );
    return { cols: 3, widgets: out };
  },

  async keypad() {
    // The state from a speaker's repeat mode, a list like an alarm's state that's harmless to change (never an alarm's
    // or a lock's: a tap sets it for real), a yes/no variable (a tap sets it, as on the Variables dashboard), and flows
    // that look harmless to start by hand. The codes are made on the app's side as on its settings page, once: Test 1234
    // and Test 123456, their digits in their names. Adding one takes a code already made: a Test one, else KEYPAD_CODE.
    const codes = `/api/app/${APP_ID}/keypad-codes`;
    const have = (await homeyApi('GET', codes)).codes.map(c => c.name);
    let current = ['1234', '123456'].find(d => have.includes(`Test ${d}`)) ?? process.env.KEYPAD_CODE;
    for (const digits of ['1234', '123456']) {
      if (have.includes(`Test ${digits}`)) continue;
      if (have.length && !current) {
        console.warn('Keypad: adding a code takes one already made; run with KEYPAD_CODE=<one of your codes> to add the test codes');
        break;
      }
      const res = await homeyApi('POST', codes, { name: `Test ${digits}`, code: digits, current });
      if (!res.ok) {
        console.warn(`Keypad: Test ${digits} not added (${res.reason})`);
        break;
      }
      have.push(`Test ${digits}`);
      current ??= digits;
    }
    const codeItem = async name => pick(await autocomplete('keypad', 'code', {}, name), i => i.name === name)[0] ?? null;
    const [code, code6] = await Promise.all([codeItem('Test 1234'), codeItem('Test 123456')]);
    const anyCode = pick(await autocomplete('keypad', 'code', {}, ''), i => i.id === 'any')[0] ?? null;
    const sources = await autocomplete('keypad', 'state');
    const repeat = pick(sources, i => /:speaker_repeat$/.test(i.id))[0] ?? null;
    const yesNo = pick(sources, i => i.id.startsWith('var:') && i.type === 'boolean')[0] ?? null;
    const flows = pick(await autocomplete('keypad', 'flow1'), i => !RISKY_FLOW.test(`${i.name} ${i.description ?? ''}`), 2);
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const values = async state => pick(await autocomplete('keypad', 'value1', { state: state.id }), () => true, 4);
    const out = [];
    if (repeat) {
      const [off, track, playlist] = await values(repeat);
      out.push(
        w('keypad', 'Repeat · no buttons set up: one per value, all behind 1234', { state: repeat, code }),
        w('keypad', 'Repeat · Off without the code · icons · colours · State colour (Off grey: plain)', {
          state: repeat, code, background: 'state', value1: off, label1: 'Off', icon1: icon('power'), color1: 'grey', code1: false,
          value2: track, icon2: icon('music'), value3: playlist, icon3: icon('star'), color3: 'purple',
        }),
        w('keypad', 'Repeat · keypad always · Off without the code', {
          state: repeat, code, keypad: 'always', value1: off, label1: 'Off', icon1: icon('power'), color1: 'grey', code1: false,
          value2: track, icon2: icon('music'), value3: playlist, icon3: icon('star'), color3: 'purple',
        }),
        w('keypad', 'Repeat · keypad always · compact · one button behind 1234', {
          state: repeat, code, keypad: 'always', layout: 'compact', value1: off, icon1: icon('power'), color1: 'grey', code1: false,
          value2: track, icon2: icon('music'), color2: 'green',
        }),
        w('keypad', 'Repeat · Any code (1234 or 123456: OK) · a button only for the Flow card', {
          state: repeat, code: anyCode, value1: off, icon1: icon('power'), color1: 'grey', code1: false,
          value2: track, icon2: icon('music'), color2: 'green', label3: 'Only the Flow card', icon3: icon('star'), color3: 'purple',
        }),
        w('keypad', 'Repeat · compact · Vivid · State colour · 123456 · title', {
          state: repeat, code: code6, layout: 'compact', colorStyle: 'deep', background: 'state', title: 'Typed title',
          value1: off, icon1: icon('power'), color1: 'grey', code1: false, value2: track, icon2: icon('music'), color2: 'green', value3: playlist, icon3: icon('star'), color3: 'orange',
        }),
      );
    }
    if (yesNo) {
      const [yes, no] = await values(yesNo);
      out.push(
        w('keypad', 'Yes/No variable · Yes and No · no code set', { state: yesNo }),
        w('keypad', 'Yes/No variable · labels · Yes behind 1234 · red', { state: yesNo, code, value1: yes, label1: 'Allow', icon1: icon('tv'), color1: 'red', value2: no, label2: 'Stop', icon2: icon('power'), color2: 'grey', code2: false }),
      );
    }
    if (flows.length) {
      out.push(w('keypad', 'Flows · no state · the first behind 1234', {
        title: 'Flows', code, flow1: flows[0], icon1: icon('play'), color1: 'blue', ...(flows[1] ? { flow2: flows[1], color2: 'orange', code2: false } : {}),
      }));
    }
    out.push(
      w('keypad', 'Deleted device', {
        state: { id: `cap:${MISSING}:speaker_repeat`, name: 'Deleted device · Repeat' }, code,
        value1: { id: 'string:"none"', name: 'Off', value: 'none', type: 'string' },
      }),
      w('keypad', 'A code that was removed · keypad always', {
        title: 'Removed code', code: { id: 'removed-code-0000', name: 'Removed' }, keypad: 'always',
        ...(flows[0] ? { flow1: flows[0] } : {}),
      }),
      w('keypad', 'Nothing picked'),
    );
    return { cols: 3, widgets: out };
  },

  async flows() {
    // Only flows that look harmless to start by hand.
    const flows = pick(await autocomplete('flows', 'flow1'), i => !RISKY_FLOW.test(`${i.name} ${i.description ?? ''}`), 8);
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const colours = ['blue', 'red', 'orange', 'yellow', 'green', 'purple', 'grey', 'blue'];
    const icons = ['sun', 'moon', 'music', 'bulb', 'bed', 'coffee', 'tv', 'sparkles'];
    const button = (n, flow, extra = {}) => ({ [`flow${n}`]: flow, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [`${k}${n}`, v])) });
    const all = Object.assign({}, ...flows.map((f, i) => button(i + 1, f, { color: colours[i], icon: icon(icons[i]) })));
    return { cols: 2, widgets: [
      w('flows', '1 column · every colour', { ...all }),
      w('flows', '2 columns · every colour', { columns: '2', ...all }),
      w('flows', 'No icons (play) · renamed', { ...button(1, flows[0], { name: 'Renamed flow' }), ...button(2, flows[1]), ...button(3, flows[2], { color: 'grey' }) }),
      w('flows', 'Gap and a deleted flow', { ...button(1, flows[0], { icon: icon('heart') }), ...button(3, { id: 'flow:missing-flow-0000', name: 'Deleted flow' }) }),
      // A tap doesn't start these: Double asks again (red), Long fills while held.
      w('flows', 'Double press', { press: 'double', ...button(1, flows[0]), ...button(2, flows[1], { color: 'green' }) }),
      w('flows', 'Long press', { press: 'long', ...button(1, flows[0]), ...button(2, flows[1], { color: 'orange' }) }),
      w('flows', 'Nothing picked'),
    ] };
  },

  async shortcuts() {
    // Its own test dashboard first (marked, as it's on it), then the other test dashboards: the user's own aren't linked.
    const self = { id: `${PREFIX}shortcuts`, name: testName('shortcuts') };
    const boards = pick(await autocomplete('shortcuts', 'dashboard1'), i => i.id.startsWith(PREFIX) && i.id !== self.id, 7);
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const colours = ['blue', 'red', 'orange', 'yellow', 'green', 'purple', 'grey'];
    const icons = ['bulb', 'thermometer', 'lock', 'camera', 'music', 'home', 'sparkles'];
    const tile = (n, dashboard, extra = {}) => ({ [`dashboard${n}`]: dashboard, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [`${k}${n}`, v])) });
    const all = Object.assign(tile(1, self), ...boards.map((d, i) => tile(i + 2, d, { color: colours[i], icon: icon(icons[i]) })));
    const other = boards[0] ?? self;
    return { cols: 2, widgets: [
      w('shortcuts', 'Defaults (2 columns) · this dashboard marked · every colour', all),
      w('shortcuts', '1 column', { columns: '1', ...all }),
      renaming('shortcuts', 'Rename tiles · one typed', { ...tile(1, self), ...tile(2, other) }, [], { [other.id]: 'Renamed dashboard' }),
      w('shortcuts', 'Gap and a deleted dashboard', { ...tile(1, other), ...tile(3, { id: 'missing-dashboard-0000', name: 'Deleted dashboard' }) }),
      w('shortcuts', 'Nothing picked'),
    ] };
  },

  price: () => ({ cols: 3, widgets: [
    w('price', 'Defaults (12 h)'),
    w('price', '24 h', { hours: '24' }),
    w('price', '36 h', { hours: '36' }),
    w('price', '12 h · not by level', { tint: false }),
    w('price', 'Not by level · purple', { tint: false, color: 'purple' }),
    w('price', 'Not by level · orange · Vivid', { tint: false, color: 'orange', colorStyle: 'deep' }),
    w('price', 'By level · the colour unused', { color: 'purple' }),
    w('price', '24 h · spot prices', { hours: '24', priceCosts: false }),
    w('price', '36 h · spot · not by level', { hours: '36', priceCosts: false, tint: false }),
  ] }),

  timers: () => ({ cols: 4, widgets: [
    w('timers', 'Defaults (5/10/15/30)'),
    w('timers', 'Named · 30 s and 1 h 30', { minutes1: 0.5, label1: 'Egg', minutes2: 7, label2: 'Pasta', minutes3: 90, label3: 'Bread', minutes4: 12, label4: 'Pizza' }),
    w('timers', 'Two presets · silent', { minutes1: 3, minutes2: 45, minutes3: 0, minutes4: 0, sound: false }),
    w('timers', 'One preset', { minutes1: 25, label1: 'Focus', minutes2: 0, minutes3: 0, minutes4: 0 }),
  ] }),

  async locks() {
    const locks = where(d => has(d, 'locked'));
    const contacts = where(d => has(d, 'alarm_contact') && !has(d, 'locked'));
    const garages = where(d => has(d, 'garagedoor_closed'));
    // The capability that opens (unlatches) a lock, from the widget's own autocomplete: only when a lock has one.
    const [openCapability] = pick(await autocomplete('locks', 'openCapability'));
    return { cols: 3, widgets: [
      w('locks', 'Locks · summary', {}, locks),
      w('locks', 'Locks · list · unlock allowed', { view: 'list', allowUnlock: true }, locks),
      openCapability && w('locks', `Locks · list · Open with ${openCapability.id}`, { view: 'list', allowUnlock: true, openCapability }, locks),
      w('locks', 'Doors and windows · summary', {}, contacts),
      w('locks', 'Everything · list', { view: 'list' }, [...locks, ...garages, ...contacts]),
      w('locks', 'One lock · list', { view: 'list' }, locks.slice(0, 1)),
      w('locks', 'With a deleted device', {}, [...locks, MISSING]),
      w('locks', 'Everything', {}, [...locks, ...garages, ...contacts]),
      w('locks', 'Everything · list', { view: 'list' }, [...locks, ...garages, ...contacts]),
      renaming('locks', 'Rename tiles (the list shows)', {}, locks, locks[0] ? { [locks[0]]: 'Typed name' } : {}),
    ].filter(Boolean) };
  },

  async curtains() {
    const ids = where(d => ['windowcoverings_set', 'windowcoverings_state', 'windowcoverings_closed', 'windowcoverings_tilt_set'].some(c => has(d, c)));
    const note = ids.length ? '' : ' (no curtains on this Homey)';
    const set = ids.length ? ids : [MISSING];
    return { cols: 2, widgets: [
      w('curtains', `Defaults${note}`, {}, set),
      w('curtains', `Widen the last of three${note}`, { wideLast: true }, set.slice(0, 3)),
      w('curtains', `Reverse of last move · inverted${note}`, { between: 'reverse', invert: true }, set),
      w('curtains', `No state line${note}`, { showState: false }, set),
      w('curtains', `Exact ends (0%)${note}`, { ends: '0' }, set),
      w('curtains', `Ends within 2%${note}`, { ends: '2' }, set),
      w('curtains', `Ends within 10%${note}`, { ends: '10' }, set),
      w('curtains', `Wide ends (15%)${note}`, { ends: '15' }, set),
      w('curtains', `Open at 100%, also tilt-only blinds${note}`, { openAt: 'end' }, set),
      w('curtains', `Open at 50% (vertical blinds)${note}`, { openAt: 'middle' }, set),
      w('curtains', `Grouped by room${note}`, { groupByZone: true }, set),
      w('curtains', 'A deleted device', {}, [MISSING]),
      renaming('curtains', `Rename tiles${note}`, {}, set, { [set[0]]: 'Typed name' }),
    ] };
  },

  async media() {
    const speakers = await autocomplete('media', 'device');
    if (!speakers.length) return { cols: 2, widgets: [w('media', 'No speakers on this Homey')] };
    // The first speaker with a TV source card.
    let tv;
    for (const device of speakers) {
      const buttons = pick(await autocomplete('media', 'button1', { device: device.id }), () => true, 100);
      tv ??= { device, buttons };
      if (buttons.some(b => /home_theater|tv_input/.test(b.id))) { tv = { device, buttons }; break; }
    }
    const sp = n => speakers[n % speakers.length];
    const card = re => tv.buttons.find(b => b.id.startsWith('card:') && re.test(b.id)) ?? null;
    const flow = tv.buttons.find(b => b.id.startsWith('flow:') && /sonos|music|noise/i.test(`${b.name} ${b.description}`)) ?? null;
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const buttons = {
      button1: card(/home_theater|tv_input/), button1Icon: icon('tv'), button1Name: 'TV',
      button2: card(/line_in/) ?? card(/:play$/), button2Icon: icon('speaker'),
      button3: flow, button3Icon: icon('music'),
    };
    // Four, each named, the last without an icon.
    const four = { ...buttons, button2Name: 'Line-in', button3Name: 'Music flow', button4: card(/:pause$|:stop$/) ?? card(/./), button4Name: 'Typed name' };
    // Eight: the four, then harmless flows (a tap starts them), with and without icons.
    const more = pick(tv.buttons, b => b.id.startsWith('flow:') && b.id !== flow?.id && !RISKY_FLOW.test(`${b.name} ${b.description ?? ''}`), 4);
    const eight = { ...four };
    more.forEach((b, i) => {
      eight[`button${i + 5}`] = b;
      if (i % 2 === 0) eight[`button${i + 5}Icon`] = icon(i ? 'sun' : 'moon');
    });
    return { cols: 3, widgets: [
      w('media', 'Defaults', { device: sp(0) }),
      w('media', 'Volume buttons · step 10 · max 40 %', { device: sp(1), volumeLayout: 'buttons', volumeStep: '10', maxVolume: 40 }),
      w('media', 'No progress · shuffle · no switching', { device: sp(2), showProgress: false, showShuffle: true, switchSpeakers: false }),
      w('media', 'Buttons (TV, card, flow)', { device: tv.device, ...buttons }),
      w('media', 'Volume buttons · shuffle in overlay · buttons', { device: tv.device, volumeLayout: 'buttons', showShuffle: true, ...buttons }),
      w('media', 'Step 2 · no progress · volume buttons', { device: sp(3), volumeStep: '2', showProgress: false, volumeLayout: 'buttons' }),
      w('media', 'Large', { device: sp(0), layout: 'large' }),
      w('media', 'Large · volume buttons · shuffle · buttons', { device: tv.device, layout: 'large', volumeLayout: 'buttons', showShuffle: true, ...buttons }),
      w('media', 'Four named buttons (the last without an icon)', { device: tv.device, ...four }),
      w('media', 'Shortcut beside ⋯ (button 1)', { device: tv.device, ...four, shortcut: '1' }),
      w('media', 'Large · volume buttons · shortcut without an icon (button 4)', { device: tv.device, layout: 'large', volumeLayout: 'buttons', ...four, shortcut: '4' }),
      w('media', 'Eight buttons · volume buttons · shuffle', { device: tv.device, volumeLayout: 'buttons', showShuffle: true, ...eight }),
      w('media', 'Large · tapping the art doesn\'t switch layout', { device: sp(1), layout: 'large', layoutTap: false }),
      w('media', 'Nothing picked'),
    ] };
  },

  clock: () => ({ cols: 4, widgets: [
    w('clock', 'Defaults (weather)'),
    w('clock', 'No weather', { showWeather: false }),
    w('clock', ''), // no title
  ] }),

  // Web Page: a 550 × 512 map gadget at the Homey's location, a page that may be tapped, a site that refuses frames,
  // and the messages. No page here starts anything: a tap at most follows a link inside the frame.
  webpage: () => {
    const gadget = zoom => `https://gadgets.buienradar.nl/gadget/zoommap/?lat={lat}&lng={lon}&overname=2&zoom=${zoom}&naam=Home&size=3&voor=1`;
    const size = { pageWidth: 550, pageHeight: 512 };
    return { cols: 3, widgets: [
      wide(w('webpage', 'Map gadget · 550 × 512', { url: gadget(8), ...size })),
      w('webpage', 'Defaults (no address)'),
      w('webpage', 'Map gadget · 550 × 512 · four zoom buttons', {
        url: gadget(8), ...size, refresh: 15,
        b1Name: 'Country', b1Url: gadget(6), b2Name: 'Province', b2Url: gadget(8), b3Name: 'Region', b3Url: gadget(11), b4Name: 'City', b4Url: gadget(13),
      }),
      w('webpage', 'Map gadget · unscaled (page width 0)', { url: gadget(8), pageHeight: 512 }),
      w('webpage', 'example.com · may be tapped', { url: 'https://example.com', pageHeight: 240, interactive: true }),
      w('webpage', 'google.com · refuses frames (a note)', { url: 'https://www.google.com', pageHeight: 240 }),
      w('webpage', 'javascript: address (refused)', { url: 'javascript:alert(1)' }),
    ] };
  },

  // Notes: typed messages, `Test …` notes only a Flow card writes to (until one does, they show the typed message),
  // and variables. The `Note` one shows whatever a Flow last wrote.
  async textline() {
    const vars = pick(await autocomplete('textline', 'variable'), i => i.id !== 'none', 1);
    const missing = { id: 'missing-variable-0000', name: 'Deleted variable' };
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const long = 'A long typed message that does not fit on one line of the tile, so it has to be cut off or scroll';
    return { cols: 3, widgets: [
      w('textline', 'Defaults (nothing typed)'),
      w('textline', 'Typed · icon · blue', { message: 'Back at 5', icon: icon('bell'), color: 'blue' }),
      w('textline', 'Typed · yellow tile', { message: 'Bins out tonight', icon: icon('home'), color: 'yellow' }),
      w('textline', 'Typed long · cut off · large · centred', { message: long, size: 'large', align: 'center' }),
      w('textline', 'Typed long · scroll · small', { message: long, overflow: 'scroll', size: 'small', icon: icon('home') }),
      w('textline', 'Typed long · more lines · icon', { message: `${long}\nA second line typed`, overflow: 'wrap', icon: icon('home') }),
      w('textline', 'Typed · more lines · large · centred · green', { message: 'Back at 5\nFeed the cat', overflow: 'wrap', size: 'large', align: 'center', color: 'green' }),
      w('textline', 'Markdown · more lines', { message: '**Bold** and *italic*\n- Bins\n- Bread', overflow: 'wrap' }),
      w('textline', 'Markdown off · the same text', { message: '**Bold** and *italic*\n- Bins\n- Bread', overflow: 'wrap', markdown: false }),
      ...['default', 'orange', 'red', 'purple', 'blue', 'green'].map(color =>
        w('textline', `Post-it · ${color}`, { style: 'postit', message: 'Buy milk,\neggs and rye bread', color })),
      w('textline', 'Post-it · long · right', { style: 'postit', message: long, align: 'right' }),
      w('textline', 'Flow · note Note', { source: 'flow' }),
      w('textline', 'Flow · Test note · typed fallback', { source: 'flow', board: 'Test note', message: 'Nothing written yet' }),
      w('textline', vars.length ? `Variable · ${vars[0].name}` : 'Variable (none on this Homey)', { source: 'variable', variable: vars[0] ?? null }),
      w('textline', 'Variable · deleted', { source: 'variable', variable: missing }),
      w('textline', 'Variable · nothing picked', { source: 'variable' }),
    ] };
  },

  // Days Since: `Test · …` counters, which the app keeps (shared by name: a tap on one widget shows on the others with
  // that counter). They start as Not started; tap them, or back-date them with the Flow card *Set … to … days ago*.
  dayssince: () => {
    const icon = id => ({ id, name: EN.flows.icons[id] ?? id });
    const counter = (n, name, iconId, amber, red) => ({
      [`counter${n}`]: { id: `Test · ${name}`, name: `Test · ${name}` },
      ...(iconId ? { [`icon${n}`]: icon(iconId) } : {}), [`amber${n}`]: amber, [`red${n}`]: red,
    });
    const household = { ...counter(1, 'Plants', 'leaf', 5, 7), ...counter(2, 'Vacuum filter', 'vacuum', 75, 90),
      ...counter(3, 'Bedsheets', 'bed', 12, 14), ...counter(4, 'Fish', 'paw', 2, 3) };
    const eight = ['Towels', 'Fridge', 'Gutters', 'Descale', 'Smoke alarm', 'Oven', 'Car wash', 'Haircut']
      .reduce((s, name, i) => ({ ...s, ...counter(i + 1, name, ['washer', 'snowflake', 'home', 'coffee', 'bell', 'flame', 'car', 'star'][i], 0, 0) }), {});
    return { cols: 3, widgets: [
      w('dayssince', 'Defaults · one counter (Plants)', counter(1, 'Plants', 'leaf', 5, 7)),
      w('dayssince', 'Household · amber and red', household),
      w('dayssince', 'Days only · the same counters', { units: 'days', ...household }),
      w('dayssince', 'Only amber and red · the same counters', { show: 'due', ...household }),
      w('dayssince', 'Only red · the same counters', { show: 'overdue', ...household }),
      w('dayssince', 'Eight · no colours (0 and 0)', eight),
      w('dayssince', 'No icons · Plants red after 2 days (the app takes the last loaded)', {
        ...counter(1, 'Plants', null, 1, 2), icon1: { id: 'none', name: 'None' }, ...counter(2, 'Fish', null, 2, 3), icon2: { id: 'none', name: 'None' } }),
      w('dayssince', 'Nothing picked'),
    ] };
  },

  // Four columns: a clock, a spacer of the height in its title, another clock, so the second row shows the gap Homey
  // adds and how far each spacer moves it down.
  spacer: () => {
    const heights = [32, 16, 48, 76]; // the default, the least (0 showed the iOS app's loading placeholder), more, a clock's height
    const clock = title => w('clock', title, { showWeather: false });
    return { cols: 4, widgets: [
      ...heights.map(h => clock(`${h} px below${h === 32 ? ' (default)' : ''}`)),
      ...heights.map(h => w('spacer', '', h === 32 ? {} : { height: h })),
      ...heights.map(() => clock('')),
    ] };
  },

  async stack() {
    // Not its own test dashboard (with --native): a stack inside a stack shows nothing.
    const boards = pick(await autocomplete('stack', 'dashboard'), i => !/^0 /.test(i.description ?? '') && i.name !== testName('stack'), 3);
    if (!boards.length) return { cols: 2, widgets: [w('stack', 'No Homey dashboard with our widgets, or no API key')] };
    const b = n => boards[n % boards.length];
    return { cols: 2, widgets: [
      w('stack', `${b(0).name} · defaults`, { dashboard: b(0) }),
      w('stack', `${b(1).name} · 10 s · large dots above`, { dashboard: b(1), interval: '10', dotsPosition: 'above', dotsSize: 'large' }),
      w('stack', `${b(2).name} · never rotates · no smart · no dots`, { dashboard: b(2), interval: 'never', smart: false, showDots: false }),
      w('stack', `${b(0).name} · 15 s · resumes after 30 s · small above`, { dashboard: b(0), interval: '15', resumeAfter: '30', dotsPosition: 'above' }),
      w('stack', `${b(1).name} · 1 min · resumes after 2 min`, { dashboard: b(1), interval: '60', resumeAfter: '120' }),
      w('stack', `${b(2).name} · 5 min · resumes after 5 min · large dots`, { dashboard: b(2), interval: '300', resumeAfter: '300', dotsSize: 'large' }),
      w('stack', `${b(0).name} · tabs, icons and names`, { dashboard: b(0), dotsStyle: 'tabs' }),
      w('stack', `${b(1).name} · tabs, names above`, { dashboard: b(1), dotsStyle: 'tabsNames', dotsPosition: 'above' }),
      w('stack', `${b(2).name} · tabs, icons`, { dashboard: b(2), dotsStyle: 'tabsIcons' }),
      w('stack', `${b(0).name} · 2 min · resumes after 1 min`, { dashboard: b(0), interval: '120' }),
      w('stack', 'Nothing picked'),
    ] };
  },

  // A Popups widget is a quiet row, so a clock above and below shows where it is. Send a popup to the screen name
  // "Test" (or "Screen") from a Flow: it opens in the phone app's browser (--native) or over the web dashboard.
  popups: () => ({ cols: 2, widgets: [
    w('clock', 'Above: a Popups widget named Test', { showWeather: false }),
    w('clock', 'Above: a Popups widget with the default name, counting down', { showWeather: false }),
    w('popups', '', { name: 'Test' }),
    w('popups', '', { countdown: true }),
    w('clock', 'Below it', { showWeather: false }),
    w('clock', 'Below it', { showWeather: false }),
  ] }),
};

// ---------------------------------------------------------------- write

if (opts.every && (opts.apps || positionals.length)) throw new Error('--every builds one dashboard of every type: no --apps or widget types with it');
if (opts.apps && (opts.native || positionals.length)) throw new Error('--apps builds a web dashboard of its own: no --native or widget types with it');
/** Widgets Homey's own dashboards don't offer (deprecated there): left out with --native. */
const WEB_ONLY = Object.keys(widgetDefs).filter(t => widgetDefs[t].deprecated === true);
if (opts.native && positionals.some(t => WEB_ONLY.includes(t))) throw new Error(`Web dashboards only: ${positionals.filter(t => WEB_ONLY.includes(t)).join(', ')}`);
const types = (opts.apps ? [] : positionals.length ? positionals : Object.keys(widgetDefs)).filter(t => !opts.native || !WEB_ONLY.includes(t));
for (const t of types) if (!BUILD[t]) throw new Error(`Unknown widget type: ${t} (known: ${Object.keys(BUILD).join(', ')})`);
const missingBuilders = Object.keys(widgetDefs).filter(t => !BUILD[t]);
if (missingBuilders.length) console.warn(`No test dashboard for: ${missingBuilders.join(', ')}`);
/** Whether a type's test dashboard is rebuilt or removed this run. */
const replacing = type => (opts.every ? type === 'every' : types.includes(type) || (opts.remove && !positionals.length));
/** `--every`'s dashboard's name: native ones are found by it. */
const EVERY_NAME = `${NATIVE_PREFIX}Every widget`;

function testName(type) {
  return `${NATIVE_PREFIX}${widgetDefs[type]?.name?.en ?? type}`;
}

// ---------------------------------------------------------------- other apps' widgets

/** Preferred autocomplete items, by setting id (a widget's own): DataVista's line chart gets temperature and humidity. */
const APP_PICKS = {
  datasource1: i => /:measure_temperature$/.test(i.id),
  datasource2: i => /:measure_humidity$/.test(i.id),
};

/** Another app's autocomplete items (Homey's `homey:app:<appId>:<widgetId>` id), as the page asks for them. */
async function appAutocomplete(id, settingId) {
  const items = await homeyApi('GET', `/api/manager/dashboards/appwidget/${encodeURIComponent(id)}/autocomplete?${new URLSearchParams({ settingId, query: '' })}`);
  return (Array.isArray(items) ? items : []).map(({ image, ...item }) => item);
}

/** `Test · Other apps`: every widget of the apps `--apps` names, a column per app, in the order given. */
async function buildApps() {
  const all = Object.values(await homeyApi('GET', '/api/manager/dashboards/appwidget') ?? {})
    .filter(x => !x.deprecated && !x.id.startsWith(`homey:app:${APP_ID}:`));
  const appOf = x => x.id.split(':')[2];
  const names = opts.apps.split(',').map(n => n.trim().toLowerCase()).filter(Boolean);
  const apps = names.map(n => {
    const found = all.filter(x => x.ownerName?.toLowerCase() === n || appOf(x).toLowerCase() === n);
    if (!found.length) throw new Error(`No widgets from an app called ${n} (apps with widgets: ${[...new Set(all.map(x => x.ownerName))].join(', ')})`);
    return found;
  });
  const placed = [];
  for (const [col, widgets] of apps.entries()) {
    for (const def of widgets) {
      const settings = Object.fromEntries((def.settings ?? []).filter(s => s.value !== undefined).map(s => [s.id, s.value]));
      const autos = (def.settings ?? []).filter(s => s.type === 'autocomplete');
      const filled = [];
      for (const s of autos.filter((s, i) => i === 0 || APP_PICKS[s.id])) {
        const items = await appAutocomplete(def.id, s.id);
        const item = (APP_PICKS[s.id] && items.find(APP_PICKS[s.id])) ?? (i => i && (items.find(x => x.type === 'variable') ?? i))(items[0]);
        if (item) { settings[s.id] = item; filled.push(item.name); }
      }
      // Widgey's WiFi QR code is empty without a network: a made-up one.
      if (def.settings?.some(s => s.id === 'ssid')) Object.assign(settings, { ssid: 'Test network', password: 'not-a-real-password' });
      const title = `${def.ownerName} · ${def.name}${filled.length ? ` · ${filled.join(', ')}` : autos.length ? ' · nothing to pick' : ''}`;
      placed.push({ id: `apps-${placed.length + 1}`, col, type: def.id, title: title.slice(0, 60), settings, deviceIds: [] });
      console.log(`  ${def.id}${filled.length ? ` (${filled.join(', ')})` : ''}`);
    }
  }
  return { type: 'apps', name: 'Test · Other apps', cols: apps.length, placed };
}

/** `Test · Every widget`: one widget of each type, the first of that type on its own test dashboard (not a wide one), titled by the widget's name. */
async function buildEvery() {
  const placed = [];
  for (const type of types) {
    const { widgets } = await BUILD[type]();
    // Each one column wide (the user's ask): a type's first that isn't wide, and no span on any.
    const own = widgets.filter(x => x.type === type);
    const { span, ...first } = own.find(x => !x.span) ?? own[0] ?? widgets[0];
    placed.push({ id: `every-${placed.length + 1}`, ...first, title: widgetDefs[type]?.name?.en ?? type });
  }
  return { type: 'every', name: EVERY_NAME, cols: 3, placed };
}

/** Every listed type's test dashboard: the builder's widgets and their Vivid copies, numbered (`id`). */
async function buildAll() {
  const out = [];
  for (const type of types) {
    const { cols, widgets } = await BUILD[type]();
    widgets.push(...deepVariants(type, widgets));
    out.push({ type, name: testName(type), cols, placed: widgets.map((x, i) => ({ id: `${type.slice(0, 20)}-${i + 1}`, ...x })) });
  }
  return out;
}

/** The typed names of the test widgets `dropped()` names are replaced by `typed` (instance → tile key → name); the user's own are kept. */
async function writeTileNames(dropped, typed) {
  const saved = await homeyApi('GET', TILE_NAMES);
  const names = Object.fromEntries(Object.entries(saved && typeof saved === 'object' ? saved : {})
    .filter(([instance]) => !dropped(instance)));
  for (const [instance, map] of Object.entries(typed)) {
    if (Object.keys(map).length) names[instance] = { names: map, updatedAt: Date.now() };
  }
  await homeyApi('PUT', TILE_NAMES, { value: names });
}

async function writeWeb(built) {
  const saved = await homeyApi('GET', SETTING);
  const current = Array.isArray(saved) ? saved : [];
  const replace = new Set([
    ...current.filter(d => d.id.startsWith(PREFIX) && replacing(d.id.slice(PREFIX.length))).map(d => d.id),
    ...built.map(b => PREFIX + b.type),
  ]);
  const typed = {};
  const dashboards = built.map(({ type, name, cols, placed }) => {
    for (const { id, tileNames } of placed) if (tileNames) typed[`web-${PREFIX}${type}-${id}`] = tileNames;
    console.log(`${name}: ${placed.length} widgets`);
    const widgets = placed.map(({ tileNames, col, ...x }) => x);
    // Other apps' widgets come with their column; the rest are spread across.
    const laid = placed.some(x => x.col !== undefined)
      ? Array.from({ length: cols }, (_, i) => widgets.filter((x, j) => placed[j].col === i))
      : columns(widgets, cols);
    return { id: PREFIX + type, name, theme: 'auto', columns: laid, section: sectionOf(PREFIX + type) };
  });
  // The user's dashboards first, as they were; then the test ones in the manifest's order.
  const order = ['every', ...Object.keys(widgetDefs), 'apps'].map(t => PREFIX + t);
  const tests = [...current.filter(d => d.id.startsWith(PREFIX) && !replace.has(d.id)), ...dashboards]
    .map(d => ({ ...d, section: sectionOf(d.id) }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const next = [...current.filter(d => !d.id.startsWith(PREFIX)), ...tests];
  if (next.length > MAX_WEB_DASHBOARDS) throw new Error(`That would make ${next.length} web dashboards; at most ${MAX_WEB_DASHBOARDS}`);
  // The section first, so the app never reads a test dashboard in one it doesn't know (it'd show under Your dashboards).
  const front = await homeyApi('GET', WEB_FRONT_SETTING);
  // Each where it is when it's there already (the user may have moved or renamed it), else last (Every widget first);
  // gone without dashboards.
  let kept = front && Array.isArray(front.sections) ? front.sections : [];
  for (const section of [SECTION, CHART_SECTION, EVERY_SECTION]) {
    const has = kept.some(x => x && x.id === section.id);
    if (!tests.some(d => d.section === section.id)) kept = kept.filter(x => !x || x.id !== section.id);
    else if (!has) kept = section === EVERY_SECTION ? [section, ...kept] : [...kept, section];
  }
  await homeyApi('PUT', WEB_FRONT_SETTING, { value: { ...(front && typeof front === 'object' ? front : {}), sections: kept } });
  await homeyApi('PUT', SETTING, { value: next });
  await writeTileNames(instance => [...replace].some(id => instance.startsWith(`web-${id}-`)), typed);
  console.log(`${opts.remove ? 'Removed' : 'Saved'}; ${next.length} web dashboards on the Homey now.`);
}

/** A UUID (version 8, which the dashboards' id pattern allows) that's the same for the same key on every run. */
function stableUuid(key) {
  const h = createHash('sha256').update(`${APP_ID}:${key}`).digest('hex');
  const variant = (8 + (parseInt(h[16], 16) & 3)).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * A widget as a Homey dashboard keeps it: the manifest's defaults under the builder's settings (only the manifest's
 * ids, as the web dashboards' `normalize()` keeps them), one device for a singular devices setting.
 */
function nativeWidget(uuid, { type, title, settings, deviceIds }) {
  const def = widgetDefs[type];
  const ids = (def.settings || []).map(s => s.id);
  const defaults = Object.fromEntries((def.settings || []).filter(s => s.value !== undefined).map(s => [s.id, s.value]));
  const own = Object.fromEntries(Object.entries(settings).filter(([k]) => ids.includes(k)));
  return {
    id: uuid, title, titleHidden: !title, titleModified: true, type: 'app_webview',
    data: {
      appWidgetId: `homey:app:${APP_ID}:${type}`,
      settings: { ...defaults, ...own },
      deviceIds: def.devices?.singular ? deviceIds.slice(0, 1) : deviceIds,
    },
  };
}

async function writeNative(built) {
  const all = Object.values(await homeyApi('GET', DASHBOARDS) ?? {});
  const typeOf = new Map(Object.keys(widgetDefs).map(t => [testName(t), t]));
  // Without widget types named, every `Test · …` dashboard goes or is replaced, also one of a type no longer built.
  // With --every only its own one.
  const old = opts.every ? all.filter(d => d.name === EVERY_NAME) : all.filter(d => typeOf.has(d.name)
    ? replacing(typeOf.get(d.name))
    : !positionals.length && String(d.name ?? '').startsWith(NATIVE_PREFIX));
  const dropped = new Set(old.flatMap(d => (d.columns ?? []).flatMap(c => (c.widgets ?? []).map(x => x.id))));
  const typed = {};
  let count = all.length;
  for (const { type, name, cols, placed } of built) {
    const widgets = placed.map(({ id, tileNames, ...x }) => {
      const uuid = stableUuid(`${PREFIX}${type}-${id}`);
      if (tileNames) typed[uuid] = tileNames;
      dropped.add(uuid);
      return nativeWidget(uuid, x);
    });
    const body = { name, columns: columns(widgets, cols).map((list, i) => ({ id: stableUuid(`${PREFIX}${type}-col${i + 1}`), widgets: list })) };
    // Updated in place (its id, its place in the Homey app, a Smart Stack pointing at it); a second one by that name goes.
    const [existing, ...extra] = old.filter(d => d.name === name);
    if (existing) await homeyApi('PUT', `${DASHBOARDS}${existing.id}`, body);
    else { await homeyApi('POST', DASHBOARDS, body); count++; }
    for (const d of extra) { await homeyApi('DELETE', `${DASHBOARDS}${d.id}`); count--; }
    console.log(`${name}: ${widgets.length} widgets (${existing ? 'updated' : 'created'})`);
  }
  for (const d of old) {
    if (built.some(b => b.name === d.name)) continue;
    await homeyApi('DELETE', `${DASHBOARDS}${d.id}`);
    console.log(`${d.name}: removed`);
    count--;
  }
  await writeTileNames(instance => dropped.has(instance), typed);
  console.log(`${opts.remove ? 'Removed' : 'Saved'}; ${count} Homey dashboards now.`);
}

const DESIGN_SETTINGS = [['designs', 'customDesigns'], ['inputs', 'customInputs'], ['values', 'customInputValues']];
const SETTING_OF = key => `/api/manager/apps/app/${APP_ID}/setting/${key}`;
/**
 * The Widget Builder's test designs, Flow inputs and their values (`test-…` ids; the user's own stay), then the app
 * restarted, as it reads the designs only when it starts. All three are read before anything is written, and a read that
 * fails stops the run: Homey answers null for a setting never made, so a failure is never "none yet".
 */
async function writeDesigns() {
  const saved = {};
  for (const [part, key] of DESIGN_SETTINGS) saved[part] = await homeyApi('GET', SETTING_OF(key));
  const next = withTestDesigns(saved, customTest);
  for (const [part, key] of DESIGN_SETTINGS) await homeyApi('PUT', SETTING_OF(key), { value: next[part] });
  console.log(`Widget Builder: ${customTest?.designs.length ?? 0} test designs, ${customTest?.inputs.length ?? 0} Flow inputs (${next.own} of your own designs kept); restarting the app.`);
  await homeyApi('POST', `/api/manager/apps/app/${APP_ID}/restart`);
}

const built = opts.remove ? [] : opts.apps ? [await buildApps()] : opts.every ? [await buildEvery()] : await buildAll();
await (opts.native ? writeNative(built) : writeWeb(built));
if (customTest || (opts.remove && replacing('custom'))) await writeDesigns();
await close();
