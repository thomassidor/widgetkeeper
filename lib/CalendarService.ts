import { createHash } from 'node:crypto';
import type Homey from 'homey';
import { matches } from './autocomplete.js';
import { addDays, type CalendarEvent, dateStart, eventsBetween, FeedError, feedUrl, knownZone, localDate, type ParsedFeed } from './calendarFeed.js';
import { type HttpFetch, type HttpResponse, readCapped } from './httpFetch.js';
import { fetchAddress, fetchProblem } from './typedAddress.js';
import { userAgent } from './userAgent.js';

const MINUTE = 60e3;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A feed is read again after this long (Google's and Outlook's own feeds lag hours behind anyway). */
export const FEED_TTL = 15 * MINUTE;
/** A failed refetch keeps the last feed and tries again after this long. */
const RETRY_AFTER_ERROR = 5 * MINUTE;
/** A first fetch that failed fails again at once for this long, not fetched on every request. */
const RETRY_FIRST_ERROR = MINUTE;
/** A feed no widget or Flow asked for this long is let go. */
const IDLE_DROP = 30 * MINUTE;
const FETCH_TIMEOUT = 20e3;
/**
 * A feed larger than this isn't read: reading one holds its bytes, their text and the parser's copies at once, and a
 * 710-event feed (~1 MB) already grew the process by 30 MB, near Homey's memory limit for the app (CLAUDE.md's *Memory*).
 */
export const MAX_FEED_BYTES = 3 * 1024 * 1024;
/** At most this many feeds per widget. */
export const MAX_FEEDS = 10;
/** At most this many feeds are fetched and parsed at once, for the app's memory; the others wait their turn. */
export const MAX_FETCHES = 5;
/** The longest range a widget asks for: a month's grid is 42 days, the list 30. */
const MAX_RANGE_DAYS = 93;
/** A tick that comes this late (a sleeping Homey) doesn't fire everything it missed, only this far back. */
const MAX_CATCH_UP = 10 * MINUTE;

/** The Flow trigger cards' ids (`.homeycompose/flow/`), never changed. */
export const CALENDAR_STARTS_CARD = 'calendar_event_starts';
export const CALENDAR_ENDS_CARD = 'calendar_event_ends';
export const CALENDAR_NOW_CARD = 'calendar_event_now';

type FeedAnswer = { name: string | null, ok: true } | { name: null, ok: false, reason: FeedError['reason'] };
export type EventsAnswer = {
  language: string,
  /** One per address asked, in that order. */
  feeds: FeedAnswer[],
  /** Every feed's events in the range, by start; `feed` is the index of its address. */
  events: (CalendarEvent & { feed: number })[],
};

/** A trigger's or condition's arguments. */
export type CalendarArgs = { url?: unknown, match?: unknown, before?: unknown };
/** What a trigger fires with, for its run listener. */
export type CalendarState = { url: string, before?: number, title: string };
export type CalendarTokens = { title: string, location: string, description: string, calendar: string };

type Entry = {
  feed: ParsedFeed | null,
  fetchedAt: number,
  /** When the kept feed is read again: `fetchedAt + FEED_TTL`, or sooner after a failed refetch. */
  freshUntil: number,
  usedAt: number,
  error: FeedError | null,
  failedAt: number,
  inflight: Promise<ParsedFeed> | null,
  bytes: number,
};

/** A feed's address in the logs and Diagnostics: the host and a short hash, never the address (a calendar's secret address is a password). */
export function feedLabel(url: string): string {
  let host = '?';
  try { host = new URL(url).host; } catch { /* not one */ }
  return `${host}#${createHash('sha256').update(url).digest('hex').slice(0, 6)}`;
}

/** A `YYYY-MM-DD` date, or null. */
function isoDate(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null;
}

/** The address a Flow card's argument names, or null when it isn't one. */
function argUrl(v: unknown): string | null {
  try { return feedUrl(v); } catch { return null; }
}

/** Minutes before the start from a trigger's dropdown (`0` …), else 0. */
function argBefore(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1440 ? Math.round(n) : 0;
}

/**
 * The Calendar widget's iCal feeds: fetched by the app (a browser may not read them across origins), each address read
 * once for every widget and Flow and kept 15 min, the last good one on a failed refetch. Its Flow cards' triggers are
 * checked every minute for the addresses their Flows name.
 */
export default class CalendarService {

  private entries = new Map<string, Entry>();
  private timer: NodeJS.Timeout | null = null;
  /** The triggers' arguments, from their Flows (`watch()`). */
  private starts: { url: string, before: number }[] = [];
  private ends: string[] = [];
  /** The last tick's time. */
  private checkedAt = 0;
  /** Up to when each watched feed was checked: events whose start (or end) falls after it and up to now fire. */
  private checked = new Map<string, number>();
  private checking = false;
  /** Fetches under way, and those waiting for one to end (`takeTurn()`). */
  private fetching = 0;
  private waiting: (() => void)[] = [];

  constructor(
    private homey: Homey.App['homey'],
    private log: (...args: any[]) => void,
    private debug: (...args: any[]) => void = () => {},
    private hooks: {
      onStart?: (tokens: CalendarTokens, state: CalendarState) => Promise<unknown> | unknown,
      onEnd?: (tokens: CalendarTokens, state: CalendarState) => Promise<unknown> | unknown,
      fetch?: HttpFetch,
    } = {},
  ) {}

  start() {
    this.checkedAt = Date.now();
    this.timer = this.homey.setInterval(() => { void this.tick(); }, MINUTE);
  }

  async stop() {
    if (this.timer) this.homey.clearInterval(this.timer);
    this.timer = null;
    this.entries.clear();
  }

  private timeZone(): string {
    return this.homey.clock.getTimezone() || 'UTC';
  }

  /** The feed at `address`: the one kept while it's fresh, else the fetch under way, else a new one (the last one kept if it fails). */
  feed(address: unknown): Promise<ParsedFeed> {
    let url: string;
    try { url = feedUrl(address); } catch (err) { return Promise.reject(err); }
    const now = Date.now();
    let e = this.entries.get(url);
    if (!e) {
      e = { feed: null, fetchedAt: 0, freshUntil: 0, usedAt: now, error: null, failedAt: 0, inflight: null, bytes: 0 };
      this.entries.set(url, e);
    }
    e.usedAt = now;
    // Its one-off events are in the zone the Homey had when it was read: after a change of zone it's read again.
    if (e.feed && now < e.freshUntil && e.feed.tz === this.timeZone()) return Promise.resolve(e.feed);
    if (e.inflight) return e.inflight;
    if (!e.feed && e.error && now - e.failedAt < RETRY_FIRST_ERROR) return Promise.reject(e.error);
    const entry = e;
    const promise = this.takeTurn(() => this.fetchFeed(url)).then(({ feed, bytes }) => {
      Object.assign(entry, { feed, bytes, fetchedAt: Date.now(), freshUntil: Date.now() + FEED_TTL, error: null });
      this.debug(`Calendar: read ${feedLabel(url)}, ${feed.count} events, ${Math.round(bytes / 1024)} kB`);
      return feed;
    }, (err) => {
      const error = err instanceof FeedError ? err : new FeedError('fetch', err instanceof Error ? err.message : String(err));
      Object.assign(entry, { error, failedAt: Date.now() });
      this.log(`Calendar: ${feedLabel(url)} could not be read (${error.reason}): ${error.message}${entry.feed ? ', showing the last one read' : ''}`);
      if (!entry.feed) throw error;
      entry.freshUntil = Date.now() + RETRY_AFTER_ERROR;
      return entry.feed;
    }).finally(() => { entry.inflight = null; });
    e.inflight = promise;
    return promise;
  }

  /** Runs `read` once fewer than `MAX_FETCHES` others are under way, in the order asked. */
  private async takeTurn<T>(read: () => Promise<T>): Promise<T> {
    if (this.fetching < MAX_FETCHES) this.fetching++;
    else await new Promise<void>(resolve => { this.waiting.push(resolve); });
    try {
      return await read();
    } finally {
      // The turn goes straight to the next one waiting.
      const next = this.waiting.shift();
      if (next) next(); else this.fetching--;
    }
  }

  private async fetchFeed(url: string): Promise<{ feed: ParsedFeed, bytes: number }> {
    let res: HttpResponse;
    try {
      res = await fetchAddress(url, {
        headers: { 'User-Agent': userAgent(this.homey), Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      }, this.hooks.fetch);
    } catch (err) {
      // The message never holds the address (fetch's own may).
      throw new FeedError('fetch', fetchProblem(err));
    }
    if (!res.ok) throw new FeedError('fetch', `HTTP ${res.status}`);
    const length = Number(res.headers.get('content-length'));
    if (length > MAX_FEED_BYTES) throw new FeedError('fetch', 'Too large');
    const body = await readCapped(res, MAX_FEED_BYTES);
    if (!body) throw new FeedError('fetch', 'Too large');
    // Loaded here, so ical.js isn't in memory while no calendar is used.
    const { parseFeed } = await import('./calendarParse.js');
    return { feed: parseFeed(new TextDecoder().decode(body), this.timeZone()), bytes: body.length };
  }

  /**
   * The events of `addresses` (a widget's feeds, at most `MAX_FEEDS`) from `from` through `to` (`YYYY-MM-DD`, days in `zone`:
   * the widget's own, which draws its days in it, else the Homey's). A feed that can't be read says why and the others
   * still come.
   */
  async getEvents(addresses: unknown, from: unknown, to: unknown, zone?: unknown): Promise<EventsAnswer> {
    const list = (Array.isArray(addresses) ? addresses : []).slice(0, MAX_FEEDS);
    const first = isoDate(from);
    let last = isoDate(to);
    if (!first || !last) throw new Error('Missing from or to');
    if (last < first) last = first;
    if (last > addDays(first, MAX_RANGE_DAYS)) last = addDays(first, MAX_RANGE_DAYS);
    const tz = typeof zone === 'string' && zone.length <= 64 && knownZone(zone) ? zone : this.timeZone();
    const start = dateStart(first, tz), end = dateStart(addDays(last, 1), tz);
    const feeds: FeedAnswer[] = [];
    const events: EventsAnswer['events'] = [];
    const read = await Promise.allSettled(list.map(a => this.feed(a)));
    read.forEach((r, i) => {
      if (r.status === 'rejected') {
        const reason = r.reason instanceof FeedError ? r.reason.reason : 'fetch';
        feeds.push({ name: null, ok: false, reason });
        return;
      }
      feeds.push({ name: r.value.name, ok: true });
      for (const e of eventsBetween(r.value, start, end, tz)) events.push({ ...e, feed: i });
    });
    events.sort((a, b) => a.start - b.start || Number(b.allDay) - Number(a.allDay) || a.feed - b.feed);
    return { language: this.homey.i18n.getLanguage(), feeds, events };
  }

  /** The Flows' trigger arguments (both cards' `getArgumentValues()`): the addresses the minute's check reads. */
  watch(starts: CalendarArgs[], ends: CalendarArgs[]) {
    const s = new Map<string, { url: string, before: number }>();
    for (const a of starts) {
      const url = argUrl(a?.url);
      if (url) { const before = argBefore(a.before); s.set(`${url} ${before}`, { url, before }); }
    }
    this.starts = [...s.values()];
    this.ends = [...new Set(ends.map(a => argUrl(a?.url)).filter((u): u is string => !!u))];
    this.debug(`Calendar: Flows watch ${new Set([...this.starts.map(x => x.url), ...this.ends]).size} feeds`);
  }

  /** Whether a trigger's arguments match what fired: its address, its minutes before, and the title holding `match`'s words. */
  matches(args: CalendarArgs, state: CalendarState): boolean {
    if (argUrl(args?.url) !== state?.url) return false;
    if (state.before != null && argBefore(args.before) !== state.before) return false;
    return titleMatches(args.match, state.title);
  }

  /** The condition: whether an event of `args.url` whose title has `match`'s words is on now (an all-day one all day). */
  async isOn(args: CalendarArgs): Promise<boolean> {
    const feed = await this.feed(args?.url);
    const now = Date.now();
    return eventsBetween(feed, now, now + 1, this.timeZone()).some(e => titleMatches(args.match, e.title));
  }

  /** Every minute: fires the triggers for the events that started (or will, so many minutes ahead) or ended since the last check, and lets go of unused feeds. */
  async tick(now = Date.now()) {
    for (const [url, e] of this.entries) {
      if (!e.inflight && now - e.usedAt > IDLE_DROP) this.entries.delete(url);
    }
    if (this.checking) return;
    const urls = new Set([...this.starts.map(s => s.url), ...this.ends]);
    for (const url of this.checked.keys()) if (!urls.has(url)) this.checked.delete(url);
    for (const url of urls) if (!this.checked.has(url)) this.checked.set(url, this.checkedAt);
    this.checkedAt = now;
    if (!urls.size) return;
    this.checking = true;
    try {
      for (const url of urls) {
        let feed: ParsedFeed;
        try { feed = await this.feed(url); } catch { continue; } // logged where it failed; looked back on once it's read
        const since = Math.max(this.checked.get(url) ?? now, now - MAX_CATCH_UP);
        this.checked.set(url, now);
        const befores = this.starts.filter(s => s.url === url).map(s => s.before);
        const reach = Math.max(0, ...befores) * MINUTE;
        const events = eventsBetween(feed, since - DAY, now + reach + DAY, this.timeZone());
        const name = feed.name ?? '';
        for (const e of events) {
          for (const before of befores) {
            const at = e.start - before * MINUTE;
            if (at > since && at <= now) await this.fire('onStart', e, name, { url, before, title: e.title });
          }
          if (this.ends.includes(url) && e.end > since && e.end <= now) await this.fire('onEnd', e, name, { url, title: e.title });
        }
      }
    } finally {
      this.checking = false;
    }
  }

  private async fire(hook: 'onStart' | 'onEnd', e: CalendarEvent, calendar: string, state: CalendarState) {
    const tokens: CalendarTokens = { title: e.title, location: e.location ?? '', description: e.description ?? '', calendar };
    try {
      await this.hooks[hook]?.(tokens, state);
    } catch (err) {
      this.log(`Calendar: the ${hook === 'onStart' ? 'starts' : 'ends'} trigger failed`, err);
    }
  }

  /** Diagnostics: each feed by its host and hash (never its address). */
  describe() {
    const now = Date.now();
    return {
      feeds: [...this.entries].map(([url, e]) => ({
        feed: feedLabel(url),
        events: e.feed?.count ?? null,
        kB: e.bytes ? Math.round(e.bytes / 1024) : null,
        readMinAgo: e.fetchedAt ? Math.round((now - e.fetchedAt) / MINUTE) : null,
        error: e.error ? `${e.error.reason}: ${e.error.message}` : null,
      })),
      flows: { starts: this.starts.length, ends: this.ends.length },
      today: localDate(now, this.timeZone()),
    };
  }

}

/** Whether `title` has every word of `match` (any order, case and accents; an empty match is any title). */
export function titleMatches(match: unknown, title: string): boolean {
  return matches(typeof match === 'string' ? match : '', title);
}
