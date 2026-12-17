/**
 * The Widget Builder's JSON feeds (1.6.0, 2026-12-15, the user's picks): named, app-wide addresses the app reads as
 * JSON, whose values a design shows through a source `{feed, path}` and whose lists a List or Repeater repeats.
 * Pure: no Homey, so the widget's copies of `readPath()`/`valueAt()` can be checked against these.
 */
import { isReservedKey } from './storedSetting.js';

/** How often a feed is read again, in minutes (the builder's choices). */
export const FEED_EVERY = [1, 5, 15, 30, 60, 180, 360, 1440] as const;
export const DEFAULT_FEED_EVERY = 15;
export const MAX_FEEDS = 20;
export const MAX_FEED_HEADERS = 6;
const MAX_NAME = 40;
const MAX_URL = 1000;
const MAX_PATH = 200;
/** The most a feed may be, in bytes, and the most items a List or Repeater takes from one of its lists. */
export const MAX_FEED_BYTES = 2 * 1024 * 1024;
export const MAX_FEED_ITEMS = 48;

/** A feed as the app setting keeps it; its address and headers are secrets, kept apart (`FeedSecret`). */
export type JsonFeed = { id: string, name: string, every: number };
/** A feed's address and request headers (`[name, value]`), in the secrets file: an address may carry a key. */
export type FeedSecret = { url: string, headers: [string, string][] };
/** A path's steps: an object's key, an array's index (from the end when negative), or, last, `KEY`. */
export type PathStep = string | number | typeof KEY;
/**
 * A path's last step `~` (JSONPath Plus's): not the value but its key in the object or list holding it, so a Repeater's
 * or a List's item over an object (`{"a.com": 3, …}`) can show its name (`~` alone in a ready-made: the item's key).
 */
export const KEY: { readonly key: true } = Object.freeze({ key: true as const });

const ID = /^[A-Za-z0-9_-]{1,24}$/;
/** A header's name as HTTP allows it. */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/;

export function feedId(v: unknown): string | undefined {
  return typeof v === 'string' && ID.test(v) && !isReservedKey(v) ? v : undefined;
}

/** The feeds as kept: valid ids, names trimmed (unique without case: a later one keeps its id as its name), at most `MAX_FEEDS`. */
export function readFeeds(v: unknown): JsonFeed[] {
  const out: JsonFeed[] = [];
  const names = new Set<string>();
  for (const x of Array.isArray(v) ? v : []) {
    const id = feedId(x?.id);
    if (!id || out.some(f => f.id === id)) continue;
    let name = typeof x?.name === 'string' ? x.name.trim().slice(0, MAX_NAME) : '';
    if (!name || names.has(name.toLowerCase())) name = id;
    names.add(name.toLowerCase());
    out.push({ id, name, every: everyOf(x?.every) });
    if (out.length >= MAX_FEEDS) break;
  }
  return out;
}

export function everyOf(v: unknown): number {
  return (FEED_EVERY as readonly number[]).includes(v as number) ? v as number : DEFAULT_FEED_EVERY;
}

/**
 * An address the app may read: http or https only, on the internet or the home network (the user's pick), at most
 * 1000 characters; null otherwise.
 */
export function feedAddress(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > MAX_URL) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Request headers as kept: valid names, values of tabs and printable ISO-8859-1 only (fetch refuses any other
 * character, which would fail every read as if the address couldn't be reached), at most `MAX_FEED_HEADERS`.
 */
export function readHeaders(v: unknown): [string, string][] {
  const out: [string, string][] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const [name, value] = Array.isArray(x) ? x : [x?.name, x?.value];
    if (typeof name !== 'string' || !HEADER_NAME.test(name.trim()) || typeof value !== 'string' || /[^\t\x20-\x7e\x80-\xff]/.test(value)) continue;
    out.push([name.trim(), value.slice(0, 2000)]);
    if (out.length >= MAX_FEED_HEADERS) break;
  }
  return out;
}

/**
 * A path's steps, or null for one that can't be read. `current.temp`, `items[0].name`, `items.0.name`, `list[-1]`
 * (the last), `["a key"]` for a key with dots or spaces (JSON's escapes in double quotes); a leading `$` (JSONPath's
 * root: alone or before `.` or `[`, so a key `$id` stays one) or `.` is left out. The empty path is the whole feed (or
 * a list's item itself). A last `~` is the key of what's before it (`KEY`).
 */
export function readPath(v: unknown): PathStep[] | null {
  if (typeof v !== 'string') return null;
  let s = v.trim();
  if (s.length > MAX_PATH) return null;
  if (/^\$(?=$|[.[])/.test(s)) s = s.slice(1);
  const wantsKey = s.endsWith('~');
  if (wantsKey) s = s.slice(0, -1).replace(/\.$/, '');
  const steps: PathStep[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '.') {
      i++;
      continue;
    }
    if (c === '[') {
      let j = i + 1;
      while (s[j] === ' ') j++;
      const q = s[j];
      if (q === '"' || q === "'") {
        // A quoted key, read to its closing quote (a `]` or an escaped quote inside is part of it).
        let k = j + 1;
        while (k < s.length && s[k] !== q) k += s[k] === '\\' ? 2 : 1;
        if (k >= s.length) return null;
        const raw = s.slice(j + 1, k);
        let key: string;
        if (q === '"') {
          try { key = JSON.parse(`"${raw}"`); } catch { return null; }
        } else key = raw.replace(/\\(.)/g, '$1');
        k++;
        while (s[k] === ' ') k++;
        if (s[k] !== ']') return null;
        steps.push(key);
        i = k + 1;
        continue;
      }
      const close = s.indexOf(']', i);
      if (close < 0) return null;
      const inner = s.slice(i + 1, close).trim();
      if (/^-?\d+$/.test(inner)) steps.push(Number(inner));
      else return null;
      i = close + 1;
      continue;
    }
    let j = i;
    while (j < s.length && s[j] !== '.' && s[j] !== '[') j++;
    const key = s.slice(i, j).trim();
    if (key) steps.push(/^\d+$/.test(key) ? Number(key) : key);
    i = j;
  }
  return wantsKey ? [...steps, KEY] : steps;
}

/** A path written back from its steps (`items[0].name`): how the builder and a List's items name it. */
export function pathText(steps: PathStep[]): string {
  let out = '';
  for (const s of steps) {
    if (typeof s === 'object') { out += '~'; break; }
    if (typeof s === 'number') out += `[${s}]`;
    // Not a bare first key starting with `$`, which `readPath()` would take for the root.
    else if (/^[A-Za-z_][\w$-]*$/.test(s) || (out && /^\$[\w$-]*$/.test(s))) out += out ? `.${s}` : s;
    else out += `[${JSON.stringify(s)}]`;
  }
  return out;
}

/** A path as kept on a source: its text, normalised (`$.a.0` → `a[0]`), or undefined when it can't be read. */
export function pathOf(v: unknown): string | undefined {
  const steps = readPath(v ?? '');
  return steps ? pathText(steps) : undefined;
}

/** Joins a list's path, an item's index (or an object's key) and a path within the item. */
export function itemPath(list: string, item: number | string, within: string): string {
  return pathText([...(readPath(list) ?? []), item, ...(readPath(within) ?? [])]);
}

/**
 * The items a List or a Repeater repeats over: a list's indexes, or an object's own keys in its order (never
 * `__proto__` and the like; 1.6.0, the user's ask: a feed's `{"site": visitors, …}`), at most `MAX_FEED_ITEMS`; null
 * for anything else.
 */
export function itemsOf(v: unknown): (number | string)[] | null {
  if (Array.isArray(v)) return Array.from({ length: Math.min(v.length, MAX_FEED_ITEMS) }, (_, i) => i);
  if (v && typeof v === 'object') return Object.keys(v).filter(k => !isReservedKey(k)).slice(0, MAX_FEED_ITEMS);
  return null;
}

/** What's at a path, or undefined. A key is an object's own (never `__proto__` and the like); `KEY` gives the last key. */
export function valueAt(data: unknown, path: string | PathStep[]): unknown {
  const steps = typeof path === 'string' ? readPath(path) : path;
  if (!steps) return undefined;
  let x: unknown = data;
  let last: number | string | undefined;
  for (const s of steps) {
    if (typeof s === 'object') return last;
    if (Array.isArray(x)) {
      const i = typeof s === 'number' ? s : /^-?\d+$/.test(s) ? Number(s) : NaN;
      if (!Number.isInteger(i)) return undefined;
      last = i < 0 ? x.length + i : i;
      x = x[last];
    } else if (x && typeof x === 'object') {
      const k = String(s);
      if (isReservedKey(k) || !Object.prototype.hasOwnProperty.call(x, k)) return undefined;
      last = k;
      x = (x as Record<string, unknown>)[k];
    } else {
      return undefined;
    }
  }
  return x;
}

/**
 * A value a widget shows: a number, text (at most 500 characters), yes/no or null as they are; a list as how many
 * items it has; an object as null (pick a value inside it).
 */
export function shownValue(v: unknown): string | number | boolean | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.length > 500 ? v.slice(0, 500) : v;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.length;
  return null;
}

/**
 * The builder's look at a feed (its tree to pick a path from): at most `depth` levels, 30 items a list (with how many
 * there are), 60 keys an object, texts cut at 120 characters.
 */
export function sampleOf(v: unknown, depth = 8): unknown {
  if (Array.isArray(v)) {
    if (depth <= 0) return { $more: v.length };
    const items = v.slice(0, 30).map(x => sampleOf(x, depth - 1));
    return v.length > 30 ? [...items, { $more: v.length - 30 }] : items;
  }
  if (v && typeof v === 'object') {
    if (depth <= 0) return { $more: Object.keys(v).length };
    const entries = Object.entries(v).filter(([k]) => !isReservedKey(k));
    const out: Record<string, unknown> = Object.fromEntries(entries.slice(0, 60).map(([k, x]) => [k, sampleOf(x, depth - 1)]));
    if (entries.length > 60) out.$more = entries.length - 60;
    return out;
  }
  if (typeof v === 'string' && v.length > 120) return `${v.slice(0, 120)}…`;
  return v;
}
