import type Homey from 'homey';
import { getAppApi } from './appApi.js';
import { capabilityReading, describeCapability } from './capabilities.js';
import { sharedCache } from './sharedCache.js';
import { valueGlyphImage } from './valueGlyphs.js';

/** An item of a widget setting's or a Flow card argument's autocomplete. */
export type AutocompleteItem = { name: string, description?: string, image?: string, id: string };

/** Text as searches compare it: lower case, without accents (`Café` is found by `cafe`). */
function folded(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const queryWords = (query: string) => folded(query || '').split(/\s+/).filter(Boolean);

/**
 * Whether every word of the query is in at least one of the texts (any case and accents, in any order, so
 * `living room temperature` finds a `Sensor · Temperature` in the Living room); an empty query matches everything.
 */
export function matches(query: string, ...texts: (string | undefined | null)[]) {
  const words = queryWords(query);
  if (!words.length) return true;
  const hay = texts.filter((t): t is string => typeof t === 'string').map(folded);
  return words.every(w => hay.some(t => t.includes(w)));
}

/** The items whose name or description, what a row shows, or an `extra` text (a capability's id) has the query's words. */
export function filterItems<T extends { name: string, description?: string }>(query: string, items: T[], extra: (item: T) => (string | undefined | null)[] = () => []): T[] {
  return items.filter(i => matches(query, i.name, i.description, ...extra(i)));
}

/** Compares names in Homey's language, numbers by their value: `Spot 2` before `Spot 10`, and `Å` where a Dane looks for it. */
export function nameOrder(homey: Homey.App['homey']): (a: string, b: string) => number {
  let language: string | undefined;
  try { language = homey.i18n.getLanguage(); } catch { /* the default */ }
  const key = language ?? '';
  let compare = collators.get(key);
  if (!compare) {
    try {
      compare = new Intl.Collator(language, { numeric: true }).compare;
    } catch {
      compare = new Intl.Collator(undefined, { numeric: true }).compare;
    }
    collators.set(key, compare);
  }
  return compare;
}

/** One collator per language, kept: every list and many a `/state` sorts by name, and building one each time costs time and native memory. */
const collators = new Map<string, (a: string, b: string) => number>();

/** `nameOrder()` for items with a `name`. */
export function byName(homey: Homey.App['homey']): (a: { name: string }, b: { name: string }) => number {
  const order = nameOrder(homey);
  return (a, b) => order(a.name, b.name);
}

/** "None" first (id `none`, which the widgets skip), so a slot can be emptied again; left out when the query doesn't match it. */
export function withNone(none: string, query: string, items: AutocompleteItem[]): AutocompleteItem[] {
  return matches(query, none) ? [{ name: none, id: 'none' }, ...items] : items;
}

/**
 * A row that only says something (`Pick a thermostat first`, `No speakers found`), for the lists where a setting's first
 * pick is missing or nothing qualifies. The phone has no row that can't be tapped, so its id is `none`, which the widgets
 * read as nothing chosen; `hint` lets the web editor show it as plain text.
 */
export function hintRow(name: string, description?: string): AutocompleteItem & { hint: true } {
  return { name, ...(description ? { description } : {}), id: 'none', hint: true };
}

/** At most this many rows in a list, so a large Homey's thousand device values aren't sent on every keystroke. */
export const MAX_ROWS = 100;

/** Whether a row isn't a choice of its own (`None`, a hint, the thermostat's `Don't change`): these stay on top. */
const pinned = (item: { id?: unknown, capabilityId?: unknown }) => item.id === 'none' || (item.id === undefined && item.capabilityId === undefined);

/** Whether every word starts a word of the text. */
function startsWords(words: string[], text: string) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let starts = false;
    for (let at = text.indexOf(w); at >= 0 && !starts; at = text.indexOf(w, at + 1)) {
      starts = at === 0 || !LETTER_OR_DIGIT.test(text[at - 1]);
    }
    if (!starts) return false;
  }
  return true;
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * The last step of every setting's list: the rows whose words start with what's typed before those that only hold it
 * (`lamp` puts `Lamp 1` before `Clamp`; otherwise the listers' order stays), then at most `MAX_ROWS`, the last row saying
 * how many more there are. `cap: false` for a list whose id is what the widget keeps as a name (Flow Tiles' boards).
 */
export function finishList<T extends { name: string, description?: string, id?: unknown, capabilityId?: unknown }>(
  homey: Homey.App['homey'], query: string, items: T[], { cap = true } = {},
): (T | ReturnType<typeof hintRow>)[] {
  const words = queryWords(query);
  let ranked = items;
  if (words.length) {
    // Pinned rows, then those whose words start with the query's (by the name only: a description may be a live
    // reading, which isn't searched), then the rest, each in the listers' order. Buckets rather than a sort of
    // `{item, rank}` pairs: this runs over up to every device value on each keystroke.
    const top: T[] = [], starting: T[] = [], others: T[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      (pinned(item) ? top : startsWords(words, folded(item.name)) ? starting : others).push(item);
    }
    ranked = top.concat(starting, others);
  }
  let rows = 0;
  for (let i = 0; i < ranked.length; i++) if (!pinned(ranked[i])) rows++;
  if (!cap || rows <= MAX_ROWS) return ranked;
  let left = MAX_ROWS;
  const kept = ranked.filter(i => pinned(i) || left-- > 0);
  const more = rows - MAX_ROWS;
  return [...kept, hintRow(homey.__('autocomplete.more', { count: more }) || `${more} more: keep typing`)];
}

/** How long one read of every device serves the lists; also how long it's kept. */
const DEVICES_SHARED = 30e3;
const deviceReads = new WeakMap<object, ReturnType<typeof sharedCache<[any[], Record<string, any>]>>>();

/**
 * Every device and the zones, for the lists below, the web editor's pickers and Media's speaker list: one read shared
 * for 30 s, as an autocomplete asks on every keystroke. 5 s until 2026-12-17 (the user's choice then): each read builds
 * every device (~4.5 MB on a Homey with 133), and one every 5 s of typing grew the process by 12-17 MB, which near the
 * memory limit restarted the app (the 1.5.3 report, reproduced under Docker). So a list's readings, and a device just
 * added or renamed, can be up to 30 s old. A failed zone read only loses the rooms.
 */
export function devicesAndZones(homey: Homey.App['homey']): Promise<[any[], Record<string, any>]> {
  let cache = deviceReads.get(homey);
  if (!cache) {
    // Every device and zone as homey-api Items: let go 30 s after the read, not kept until the next autocomplete.
    deviceReads.set(homey, cache = sharedCache(async () => {
      const api = await getAppApi(homey);
      const [devices, zones] = await Promise.all([
        api.devices.getDevices(),
        api.zones.getZones().catch(() => ({})),
      ]);
      return [Object.values(devices) as any[], zones as Record<string, any>];
    }, { keepFor: DEVICES_SHARED }));
  }
  return cache.get(DEVICES_SHARED);
}

/**
 * The devices that pass `filter`, by name, described by their zone. `empty`: what one row says when no device on the
 * Homey passes (whatever's typed).
 */
export async function listDevicesWhere(homey: Homey.App['homey'], query: string, filter: (device: any) => boolean, { empty }: { empty?: string } = {}): Promise<AutocompleteItem[]> {
  const [devices, zones] = await devicesAndZones(homey);
  const passing = devices.filter(filter);
  if (!passing.length && empty) return [hintRow(empty)];
  return passing
    .map(d => ({ name: d.name as string, description: zones[d.zone]?.name as string | undefined, id: d.id as string }))
    .filter(d => matches(query, d.name, d.description))
    .sort(byName(homey));
}

/**
 * Every device × capability pair that `capsOf` gives, as `Device · Capability` with the id `<deviceId>:<capabilityId>`,
 * described by the zone and the value as it reads now (the units when there's none; a reading isn't searched, or `on`
 * would find every switch that's on), with the capability's glyph. "None" first, so a tile can be emptied again: its id
 * has no colon, so the widget skips the slot.
 */
export async function listCapabilitySlots(
  homey: Homey.App['homey'], query: string, capsOf: (device: any) => string[], first: (capabilityId: string) => boolean = () => false,
): Promise<AutocompleteItem[]> {
  const [devices, zones] = await devicesAndZones(homey);
  const words = queryWords(query);
  // The prepared rows themselves, not copies: nothing downstream changes a row (`finishList()` makes new lists). A copy
  // per row with a `first` flag `delete`d afterwards made every row a dictionary-mode object, and each keystroke walked
  // every device's capabilities again: ~460 KB of garbage per keystroke on a Homey with 700 values (Docker, 2026-12-17).
  const firsts: AutocompleteItem[] = [];
  const rest: AutocompleteItem[] = [];
  // Indexed loops: unoptimized code allocates a result object per step of a `for…of` (~120 bytes per row with the
  // words' loop, measured), and this one runs over every value on every keystroke.
  const slots = preparedSlots(homey, devices, zones, capsOf);
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (!holdsAll(slot.hay, words)) continue;
    (first(slot.capabilityId) ? firsts : rest).push(slot.row);
  }
  // The capabilities `first` picks (a meter's for Chart · Totals) before the rest, each alphabetically.
  const order = byName(homey);
  firsts.sort(order);
  rest.sort(order);
  return withNone(homey.__('values.none') || 'None', query, firsts.length ? firsts.concat(rest) : rest);
}

type PreparedSlot = { row: AutocompleteItem, hay: string, capabilityId: string };
const prepared = new WeakMap<object, Map<string, PreparedSlot>>();
const preparedLists = new WeakMap<object, Map<(device: any) => string[], PreparedSlot[]>>();

/** Whether the text holds every word. */
function holdsAll(text: string, words: string[]) {
  for (let i = 0; i < words.length; i++) if (!text.includes(words[i])) return false;
  return true;
}

/**
 * Every row `capsOf` gives for one device read (`devices` is the same array for the whole read), made once: the
 * listers are module functions, so each keeps one list per read, which goes with the read.
 */
function preparedSlots(homey: Homey.App['homey'], devices: any[], zones: Record<string, any>, capsOf: (device: any) => string[]): PreparedSlot[] {
  let byLister = preparedLists.get(devices);
  if (!byLister) preparedLists.set(devices, byLister = new Map());
  let list = byLister.get(capsOf);
  if (!list) {
    list = [];
    for (const d of devices) for (const id of capsOf(d)) list.push(preparedSlot(homey, d, id, zones));
    byLister.set(capsOf, list);
  }
  return list;
}

/**
 * A device value's row and the folded text a query is matched against (its name, room, id and units, as `matches()`),
 * made once per device read: the list is asked on every keystroke, and a large Homey has thousands of values. Kept with
 * the device object, so it goes when `devicesAndZones()` lets the read go.
 */
function preparedSlot(homey: Homey.App['homey'], d: any, id: string, zones: Record<string, any>): PreparedSlot {
  let byCap = prepared.get(d);
  if (!byCap) prepared.set(d, byCap = new Map());
  let slot = byCap.get(id);
  if (!slot) {
    const zone = zones[d.zone]?.name as string | undefined;
    const c = describeCapability(d.capabilitiesObj[id], id);
    const name = `${d.name} · ${c.title}`;
    const value = d.capabilitiesObj[id]?.value;
    const row: AutocompleteItem = {
      name,
      description: [zone, capabilityReading(homey, c, value) ?? c.units].filter(Boolean).join(' · ') || undefined,
      image: valueGlyphImage(id, value),
      id: `${d.id}:${id}`,
    };
    // One string per text, joined by a character no query word holds (words are split on spaces).
    const hay = [name, zone, id, c.units].filter((t): t is string => typeof t === 'string').map(folded).join(' ');
    byCap.set(id, slot = { row, hay, capabilityId: id });
  }
  return slot;
}
