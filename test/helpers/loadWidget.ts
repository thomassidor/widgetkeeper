import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileFunction } from 'node:vm';

/**
 * Runs a widget's `public/widget.js` (a plain-browser IIFE that assigns its API to `window`) in
 * the current DOM environment, unchanged, and returns `window`.
 */
export function loadWidget(name: WidgetName): any {
  loadKit();
  for (const dep of DEPS[name] || []) loadFile(dep);
  return loadScript(name, 'widget.js');
}

/** The shared kit, which every index.html loads first (`../spacer/kit.js`). */
export const KIT = 'spacer/kit.js';

/**
 * Loads the kit with the app's time format at 24 hours, as the widgets' times were written before it was a setting:
 * Node's own locale (en-US) would make Automatic 12 hours. A test of the format sets its own (`setTimeFormat()`).
 */
function loadKit() {
  try { window.localStorage?.removeItem('widgetkeeper.timeFormat'); } catch { /* none */ }
  loadFile(KIT);
  (window as any).WidgetkeeperKit.setTimeFormat('24');
}

/**
 * The scripts a widget's index.html loads from another widget's folder (or a shared file in its own) before its
 * widget.js, besides the kit, as `<widget>/<file>`. The kit's `WIDGET_DEPS` (widgets/spacer/public/kit.js) must match;
 * test/widget-html.test.ts checks both against the index.html files.
 */
export const DEPS: Partial<Record<WidgetName, string[]>> = {
  electricity: ['electricity/chart.js'],
  charts: ['electricity/chart.js'],
  totals: ['electricity/chart.js'],
  scatter: ['electricity/chart.js'],
  typicalday: ['electricity/chart.js'],
  dailyrange: ['electricity/chart.js'],
  compare: ['electricity/chart.js'],
  timeline: ['electricity/chart.js'],
  stacked: ['electricity/chart.js'],
  lines: ['electricity/chart.js'],
  gauge: ['electricity/chart.js'],
  thermostat: ['thermostat/presets.js'],
  varpresets: ['thermostat/presets.js'],
  flowtiles: ['values/widget.js'],
};

/** Runs a widget's `public/mount.js` (which wires it to a Homey) the same way; load its widget.js first. */
export function loadMount(name: WidgetName): any {
  if (!(window as any).WidgetkeeperKit) loadKit();
  return loadScript(name, 'mount.js');
}

export type WidgetName = 'electricity' | 'thermostat' | 'quickactions' | 'adaptive' | 'groupaction' | 'sensoralarms' | 'sensordots' | 'roomhealth' | 'valuematrix' | 'valueboard' | 'battery' | 'devicepanel' | 'calendar' | 'moods' | 'weather' | 'heatmap'
  | 'cameras' | 'values' | 'combined' | 'flowtiles' | 'lights' | 'lightrooms' | 'sparklines' | 'charts' | 'totals' | 'scatter' | 'typicalday' | 'dailyrange' | 'compare' | 'timeline' | 'stacked' | 'lines' | 'gauge' | 'variables' | 'varpresets' | 'flows' | 'price' | 'timers' | 'locks' | 'curtains' | 'media' | 'clock'
  | 'spacer' | 'textline' | 'dayssince' | 'stack' | 'shortcuts' | 'webpage' | 'pollen' | 'popups' | 'keypad' | 'custom';

function loadScript(name: WidgetName, file: string): any {
  loadFile(`${name}/${file}`);
  return window;
}

function loadFile(file: string) {
  const [widget, name] = file.split('/');
  runFile(`widgets/${widget}/public/${name}`);
}

/**
 * Runs a plain-browser script of the repo (`path` from its root) unchanged in the current environment, as a function
 * (its top-level names stay its own, as `new Function` would keep them) of `args`' names, and returns what it returns.
 * It runs under its file's name, so a coverage report (`npm run coverage`) counts its lines.
 */
export function runFile(path: string, args: Record<string, unknown> = {}): any {
  const file = resolve(import.meta.dirname, '../..', path);
  const fn = compileFunction(readFileSync(file, 'utf8'), Object.keys(args), { filename: pathToFileURL(file).href });
  return fn(...Object.values(args));
}
