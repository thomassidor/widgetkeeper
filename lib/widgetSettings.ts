import { isReservedKey } from './storedSetting.js';

/** Widget settings kept without a manifest to check them by (a web dashboard's other apps' widgets, a Widget Builder context's). */
const MAX_FOREIGN_SETTINGS = 60; // per widget
const MAX_TEXT = 2000;
const FOREIGN = /^homey:app:([A-Za-z0-9][A-Za-z0-9._-]{0,99}):([A-Za-z0-9_-]{1,60})$/;
/** This app's id, whose widgets are never "another app's" (the manifest's `id`; `test/custom-service.test.ts` checks). */
export const OWN_APP_ID = 'com.thomassidor.widgetkeeper';

/**
 * Another app's widget type (`homey:app:<appId>:<widgetId>`, its id on Homey's dashboards), split; null for ours, a
 * malformed one or our own app's. No app id starting with a dot: `.` or `..` would make its folder leave `/app/`.
 */
export function foreignWidget(type: unknown, ownAppId = OWN_APP_ID): { appId: string, widgetId: string } | null {
  const m = typeof type === 'string' ? FOREIGN.exec(type) : null;
  return m && m[1] !== ownAppId ? { appId: m[1], widgetId: m[2] } : null;
}

/**
 * An autocomplete's choice as Homey keeps it: the item's own fields (an `id`, or the thermostat's `capabilityId` and
 * `value`), without the image (Flow Buttons' icons are data URLs); undefined for what isn't one.
 */
export function autocompleteItem(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const item: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 10)) {
    if (k === 'image' || k.length > 40 || isReservedKey(k)) continue;
    if (typeof v === 'string') item[k] = v.slice(0, 200);
    else if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) item[k] = v;
  }
  return typeof item.name === 'string' ? item : undefined;
}

/**
 * A widget's settings without its manifest (another app's widget's, a Widget Builder context's): at most `MAX_FOREIGN_SETTINGS`, each a plain value (a
 * checkbox's, number's, text's or dropdown's) or an autocomplete's choice; anything else is dropped.
 */
export function plainSettings(input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (count >= MAX_FOREIGN_SETTINGS) break;
    if (k.length > 40 || isReservedKey(k)) continue;
    const value = v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) ? v
      : typeof v === 'string' ? v.slice(0, MAX_TEXT)
        : autocompleteItem(v);
    if (value === undefined) continue;
    out[k] = value;
    count += 1;
  }
  return out;
}

