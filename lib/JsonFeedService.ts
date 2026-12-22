import { createHash } from 'node:crypto';
import type Homey from 'homey';
import { matches, type AutocompleteItem } from './autocomplete.js';
import { feedLabel } from './CalendarService.js';
import {
  everyOf, feedAddress, feedId, MAX_FEED_BYTES, MAX_FEEDS, itemsOf, readFeeds, readHeaders, sampleOf, shownValue, valueAt,
  type FeedSecret, type JsonFeed,
} from './jsonFeeds.js';
import Secrets from './secrets.js';
import { fetchAddress, fetchProblem, sameSite } from './typedAddress.js';
import { userAgent } from './userAgent.js';

/** The app setting holding the feeds (`JsonFeed[]`, the builder's order); their addresses and headers are secrets. */
export const JSON_FEEDS_SETTING = 'customFeeds';
/** The secrets file's key for the feeds' addresses and headers: `{[feedId]: FeedSecret}`. */
export const JSON_FEED_SECRETS = 'jsonFeeds';
/** A feed read something new: `{feed}`; widgets reading it read their `/state` again. */
export const JSON_FEED_EVENT = 'custom:feed';
export const JSON_FEED_CHANGED_CARD = 'custom_feed_changed';
export const JSON_FEED_REFRESH_CARD = 'custom_feed_refresh';

const MINUTE = 60e3;
const FETCH_TIMEOUT = 20e3;
/** A widget waits this long for a feed, then gets what's kept of it: its device values mustn't wait for a slow server. */
const WIDGET_WAIT = 2e3;
/** A failed read is tried again after this, while the last good one is shown. */
const RETRY_AFTER_ERROR = 5 * MINUTE;
/** A feed no widget asked for (and no Flow watches) in this long isn't read on the minute's tick, and its data is let go. */
const IDLE = 30 * MINUTE;

/** Why a feed can't be read, as the builder says it. */
export type FeedReason = 'address' | 'fetch' | 'status' | 'large' | 'json' | 'missing';
export class JsonFeedError extends Error {
  constructor(public reason: FeedReason, message: string) { super(message); }
}

type Entry = {
  data: unknown,
  /** When it was last read well, and when it should be read again. */
  at: number,
  freshUntil: number,
  hash: string,
  error: JsonFeedError | null,
  usedAt: number,
  inflight: Promise<unknown> | null,
  bytes: number,
};

/** What a widget gets of a feed: when it was read, why the last read failed, and the values of the paths it reads. */
export type FeedState = { at: number | null, error?: FeedReason, values: Record<string, string | number | boolean | null> };

/**
 * The Widget Builder's JSON feeds: named addresses (kept as secrets, as an address may carry a key) read by the app,
 * once for every widget and Flow, again after the feed's own interval while a widget or a Flow uses it. A read that
 * finds something new tells the widgets (`custom:feed`) and fires *A Widget Builder JSON feed changed*.
 */
export default class JsonFeedService {

  private feeds: JsonFeed[];
  private entries = new Map<string, Entry>();
  private timer: NodeJS.Timeout | null = null;
  /** The feeds the trigger's Flows name, read on the minute's tick whether a widget shows them or not. */
  private watched = new Set<string>();
  private secrets: Secrets;
  /** The feeds widgets were answered without: they're told once the read is done. */
  private late = new Set<string>();

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void = () => {},
    private debug: (...args: any[]) => void = () => {},
    private hooks: { fetch?: typeof fetch, onChange?: (tokens: { feed: string }, state: { feed: string }) => Promise<unknown> | unknown, secrets?: Secrets } = {},
  ) {
    this.feeds = readFeeds(homey.settings.get(JSON_FEEDS_SETTING));
    this.secrets = hooks.secrets ?? Secrets.for(homey, log);
  }

  start() {
    this.timer = this.homey.setInterval(() => { void this.tick(); }, MINUTE);
  }

  stop() {
    if (this.timer) this.homey.clearInterval(this.timer);
    this.timer = null;
    this.entries.clear();
  }

  // ---------------------------------------------------------------- the feeds

  list(): JsonFeed[] {
    return this.feeds.map(f => ({ ...f }));
  }

  get(id: string): JsonFeed | undefined {
    return this.feeds.find(f => f.id === id);
  }

  private secretsOf(): Record<string, FeedSecret> {
    const v = this.secrets.get(JSON_FEED_SECRETS);
    return v && typeof v === 'object' ? v as Record<string, FeedSecret> : {};
  }

  private secretOf(id: string): FeedSecret | null {
    const s = this.secretsOf()[id];
    const url = feedAddress(s?.url);
    return url ? { url, headers: readHeaders(s?.headers) } : null;
  }

  /**
   * The builder's list: each feed with its address (the builder's own session sees it, to change it), its headers'
   * names only (their values never leave the app; `blank` those without one, to give again after `save()` let them go),
   * when it was last read and why it failed.
   */
  summary() {
    return this.feeds.map((f) => {
      const s = this.secretOf(f.id);
      const e = this.entries.get(f.id);
      const blank = (s?.headers ?? []).filter(([, value]) => !value).map(([name]) => name);
      return {
        ...f,
        url: s?.url ?? '',
        headers: (s?.headers ?? []).map(([name]) => name),
        ...(blank.length ? { blank } : {}),
        at: e?.at || null,
        ...(e?.error ? { error: e.error.reason } : {}),
      };
    });
  }

  /**
   * Adds a feed (no id) or changes one: `{id?, name, url, every, headers?}`. `headers` as `[{name, value}]` replaces
   * them; a header whose value is left out (`{name}`) keeps the value it had; leaving `headers` out keeps them all. An
   * address on another site keeps their names only: the page may change an address but never sees a value, so a kept
   * one goes nowhere but where it was given for (`sameSite()`).
   * Throws with `reason`: `address` (not http or https), `taken` (another has the name), `full`.
   */
  save(body: any): JsonFeed {
    const url = feedAddress(body?.url);
    if (!url) throw Object.assign(new Error('Not an http or https address'), { reason: 'address' });
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 40) : '';
    if (!name) throw Object.assign(new Error('Missing name'), { reason: 'name' });
    const id = feedId(body?.id) && this.get(body.id) ? body.id as string : undefined;
    if (this.feeds.some(f => f.id !== id && f.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error('Name taken'), { reason: 'taken' });
    if (!id && this.feeds.length >= MAX_FEEDS) throw Object.assign(new Error('Too many feeds'), { reason: 'full' });
    const feed: JsonFeed = { id: id ?? newFeedId(this.feeds), name, every: everyOf(body?.every) };
    const old = id ? this.secretOf(id) : null;
    const known = old && !sameSite(old.url, url) ? old.headers.map(([n]): [string, string] => [n, '']) : old?.headers ?? [];
    let headers = known;
    if (Array.isArray(body?.headers)) {
      headers = readHeaders(body.headers.map((h: any) => {
        const kept = typeof h?.value === 'string' ? h.value : known.find(([n]) => n.toLowerCase() === String(h?.name ?? '').trim().toLowerCase())?.[1];
        return [h?.name, kept ?? ''];
      }));
    }
    this.secrets.set(JSON_FEED_SECRETS, { ...this.secretsOf(), [feed.id]: { url, headers } });
    const i = this.feeds.findIndex(f => f.id === feed.id);
    if (i >= 0) this.feeds[i] = feed; else this.feeds.push(feed);
    this.homey.settings.set(JSON_FEEDS_SETTING, this.feeds);
    // A new address or headers: read it again next time it's asked for.
    if (!old || old.url !== url || JSON.stringify(old.headers) !== JSON.stringify(headers)) this.entries.delete(feed.id);
    else { const e = this.entries.get(feed.id); if (e) e.freshUntil = Math.min(e.freshUntil, e.at + feed.every * MINUTE); }
    return { ...feed };
  }

  remove(id: string): boolean {
    const i = this.feeds.findIndex(f => f.id === id);
    if (i < 0) return false;
    this.feeds.splice(i, 1);
    this.homey.settings.set(JSON_FEEDS_SETTING, this.feeds);
    const rest = { ...this.secretsOf() };
    delete rest[id];
    this.secrets.set(JSON_FEED_SECRETS, rest);
    this.entries.delete(id);
    return true;
  }

  /** The Flow cards' feed argument. */
  listFeeds(query: string): AutocompleteItem[] {
    return this.feeds.filter(f => matches(query, f.name)).map(f => ({ id: f.id, name: f.name }));
  }

  /** The feeds the trigger's Flows name (`getArgumentValues()`), read every minute when they're due. */
  watch(args: { feed?: { id?: string } }[]) {
    this.watched = new Set(args.map(a => a?.feed?.id).filter((x): x is string => !!x));
  }

  // ---------------------------------------------------------------- reading

  /** A feed's data: the one kept while it's fresh, else the read under way, else a new one (the last good one if it fails). */
  data(id: string, { force = false } = {}): Promise<unknown> {
    const feed = this.get(id);
    if (!feed) return Promise.reject(new JsonFeedError('missing', 'No such feed'));
    const now = Date.now();
    let e = this.entries.get(id);
    if (!e) {
      e = { data: undefined, at: 0, freshUntil: 0, hash: '', error: null, usedAt: now, inflight: null, bytes: 0 };
      this.entries.set(id, e);
    }
    e.usedAt = now;
    if (e.inflight) return e.inflight;
    if (!force && now < e.freshUntil) return e.error && !e.at ? Promise.reject(e.error) : Promise.resolve(e.data);
    const entry = e;
    const promise = this.fetchFeed(id).then(({ data, bytes, hash }) => {
      const changed = !!entry.at && hash !== entry.hash;
      const back = !entry.at && !!entry.error; // the widgets show nothing of it yet, and only read again when told
      Object.assign(entry, { data, bytes, hash, at: Date.now(), freshUntil: Date.now() + feed.every * MINUTE, error: null });
      this.debug(`Widget Builder: read the JSON feed ${feed.name}, ${Math.round(bytes / 1024)} kB${changed ? ', changed' : ''}`);
      // Not for a read the feed outlived: removed, or its address or headers changed while it was on its way.
      if (this.entries.get(id) === entry && this.get(id)) {
        if (changed) this.changed(feed);
        else if (back) this.homey.api.realtime(JSON_FEED_EVENT, { feed: id });
      }
      return data;
    }, (err) => {
      const error = err instanceof JsonFeedError ? err : new JsonFeedError('fetch', 'Could not connect');
      Object.assign(entry, { error, freshUntil: Date.now() + Math.min(RETRY_AFTER_ERROR, feed.every * MINUTE) });
      this.log(`Widget Builder: the JSON feed ${feed.name} could not be read (${error.reason}): ${error.message}${entry.at ? ', showing the last one read' : ''}`);
      if (!entry.at) throw error;
      return entry.data;
    }).finally(() => { entry.inflight = null; });
    e.inflight = promise;
    return promise;
  }

  /**
   * `data()` for a widget's `/state`: within `WIDGET_WAIT`, else what's kept (nothing before a first read), and
   * `custom:feed` once the read is done, so the widgets read again.
   */
  async soon(id: string): Promise<unknown> {
    const read = this.data(id);
    const kept = () => this.entries.get(id)?.data;
    if (this.late.has(id)) { read.catch(() => {}); return kept(); }
    let timer: NodeJS.Timeout | undefined;
    const wait = new Promise((resolve) => {
      timer = this.homey.setTimeout(() => {
        const old = kept();
        this.late.add(id);
        read.then((data) => {
          this.late.delete(id);
          if (data !== old && this.get(id)) this.homey.api.realtime(JSON_FEED_EVENT, { feed: id });
        }, () => { this.late.delete(id); });
        resolve(old);
      }, WIDGET_WAIT);
    });
    try {
      return await Promise.race([read, wait]);
    } finally {
      this.homey.clearTimeout(timer!);
    }
  }

  private changed(feed: JsonFeed) {
    this.homey.api.realtime(JSON_FEED_EVENT, { feed: feed.id });
    Promise.resolve(this.hooks.onChange?.({ feed: feed.name }, { feed: feed.id })).catch(err => this.log('Widget Builder: the JSON feed trigger failed:', err));
  }

  /**
   * The Flow card *Read a Widget Builder JSON feed again*: reads it now, whatever its interval. A read that fails throws
   * to the Flow, though the last good one stays (as Cameras' card for a new picture).
   */
  async refresh(id: string): Promise<void> {
    await this.data(id, { force: true });
    const error = this.entries.get(id)?.error;
    if (error) throw error;
  }

  /** Reads the feeds a widget showed or a Flow watches lately, when they're due; lets go of the others. */
  private async tick() {
    const now = Date.now();
    for (const f of this.feeds) {
      const e = this.entries.get(f.id);
      const wanted = this.watched.has(f.id) || (e && now - e.usedAt < IDLE);
      if (!wanted) { if (e && !e.inflight) this.entries.delete(f.id); continue; }
      if (e && (e.inflight || now < e.freshUntil)) continue;
      // A watched feed is kept in use by the tick itself.
      const used = e?.usedAt;
      await this.data(f.id).catch(() => {});
      const after = this.entries.get(f.id);
      if (after && used !== undefined && !this.watched.has(f.id)) after.usedAt = used;
    }
  }

  private async fetchFeed(id: string): Promise<{ data: unknown, bytes: number, hash: string }> {
    const secret = this.secretOf(id);
    if (!secret) throw new JsonFeedError('address', 'No address');
    let res: Response;
    try {
      res = await fetchAddress(secret.url, {
        headers: { 'User-Agent': userAgent(this.homey), Accept: 'application/json, */*;q=0.5' },
        secret: secret.headers.filter(([, value]) => value), // one waiting for its value isn't sent
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      }, this.hooks.fetch);
    } catch (err) {
      // Never fetch's own message: it may hold the address.
      throw new JsonFeedError('fetch', `${feedLabel(secret.url)}: ${fetchProblem(err)}`);
    }
    if (!res.ok) throw new JsonFeedError('status', `HTTP ${res.status}`);
    if (Number(res.headers.get('content-length')) > MAX_FEED_BYTES) throw new JsonFeedError('large', 'Too large');
    const text = await readCapped(res, MAX_FEED_BYTES);
    let data: unknown;
    try {
      data = JSON.parse(text.replace(/^﻿/, ''));
    } catch {
      throw new JsonFeedError('json', 'Not JSON');
    }
    return { data, bytes: text.length, hash: createHash('sha256').update(text).digest('hex') };
  }

  // ---------------------------------------------------------------- what widgets get

  /**
   * The values of `paths` in each feed (`{[feedId]: paths}`), as a widget shows them (`shownValue()`), and when each was
   * read; a feed that can't be read says why (with the last good values where there are some).
   */
  async values(wanted: Map<string, Set<string>>): Promise<Record<string, FeedState>> {
    const out: Record<string, FeedState> = {};
    await Promise.all([...wanted].map(async ([id, paths]) => {
      let data: unknown;
      let error: FeedReason | undefined;
      try {
        data = await this.soon(id);
      } catch (err) {
        error = err instanceof JsonFeedError ? err.reason : 'fetch';
      }
      const e = this.entries.get(id);
      if (!error && e?.error) error = e.error.reason;
      out[id] = {
        at: e?.at || null,
        ...(error ? { error } : {}),
        values: Object.fromEntries([...paths].map(p => [p, data === undefined ? null : shownValue(valueAt(data, p))])),
      };
    }));
    return out;
  }

  /**
   * The items of a list in a feed (`itemsOf()`: a list's indexes or an object's keys, at most `MAX_FEED_ITEMS`), none
   * where it isn't a list or an object or can't be read.
   */
  async items(id: string, path: string): Promise<(number | string)[]> {
    return itemsOf(valueAt(await this.soon(id).catch(() => undefined), path)) ?? [];
  }

  /** How many items a list in a feed has (`items()`). */
  async count(id: string, path: string): Promise<number> {
    return (await this.items(id, path)).length;
  }

  /**
   * The builder's look at a feed (`sampleOf()`): read now, `{ok, data, at}` (with `error` when the last read failed and
   * the data is from the one before) or `{ok: false, reason}`.
   */
  async sample(id: string, { force = false } = {}) {
    try {
      const data = await this.data(id, { force });
      const e = this.entries.get(id);
      return { ok: true as const, data: sampleOf(data), at: e?.at ?? null, ...(e?.error ? { error: e.error.reason } : {}) };
    } catch (err) {
      return { ok: false as const, reason: err instanceof JsonFeedError ? err.reason : 'fetch' };
    }
  }

  /** Diagnostics: each feed's label (never its address), interval, kB, minutes since read, error. */
  describe() {
    const now = Date.now();
    return this.feeds.map((f) => {
      const s = this.secretOf(f.id);
      const e = this.entries.get(f.id);
      return {
        name: f.name,
        feed: s ? feedLabel(s.url) : null,
        every: f.every,
        headers: s?.headers.length ?? 0,
        kB: e?.at ? Math.round(e.bytes / 1024) : null,
        minutesSinceRead: e?.at ? Math.round((now - e.at) / MINUTE) : null,
        watched: this.watched.has(f.id),
        error: e?.error ? `${e.error.reason}: ${e.error.message}` : null,
      };
    });
  }
}

function newFeedId(feeds: JsonFeed[]): string {
  for (;;) {
    const id = `f${Math.random().toString(36).slice(2, 9)}`;
    if (!feeds.some(f => f.id === id)) return id;
  }
}

/** A response's text, refusing one over `max` bytes as it comes in. */
async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    if (text.length > max) throw new JsonFeedError('large', 'Too large');
    return text;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel().catch(() => {});
      throw new JsonFeedError('large', 'Too large');
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
