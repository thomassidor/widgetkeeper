import ICAL from 'ical.js';

/**
 * The Calendar widget's iCal feeds, read and expanded: pure functions, no fetching (that's `CalendarService`). ical.js
 * (Mozilla, MPL-2.0) parses and repeats; the times are turned into instants here, as its own conversion only knows the
 * zones a feed defines (`VTIMEZONE`): a `TZID` that's an IANA name goes through Intl, one the feed defines through
 * ical.js, and a floating time (or an unknown zone without a definition) is in the Homey's zone.
 */

const DAY = 864e5;
/** At most this many occurrences of one repeating event are stepped through (a daily one since 1970 is ~20 000). */
const MAX_STEPS = 25000;
/** At most this many events in one answer. */
export const MAX_EVENTS = 1500;
const MAX_DESCRIPTION = 1500;
const MAX_TEXT = 200;

/** One event as the widget gets it: a timed one by instants, an all-day one by dates (`endDate` the day after its last). */
export type CalendarEvent = {
  uid: string,
  title: string,
  location: string | null,
  description: string | null,
  allDay: boolean,
  /** ms; an all-day event's is its first day's midnight in the Homey's zone. */
  start: number,
  /** ms, exclusive. */
  end: number,
  /** `YYYY-MM-DD`: an all-day event's first day. */
  startDate?: string,
  /** `YYYY-MM-DD`: the day after an all-day event's last (iCal's own `DTEND`). */
  endDate?: string,
};

/** A feed read: its own name (`X-WR-CALNAME`) and its events, each a series with its moved or changed occurrences. */
export type ParsedFeed = { name: string | null, series: ICAL.Event[] };

/** Why a feed can't be shown: no address, not http(s), the server's answer, or not a calendar. */
export class FeedError extends Error {
  constructor(public reason: 'address' | 'fetch' | 'format', message: string) { super(message); }
}

/** The address to fetch: `webcal://` and `webcals://` are https (what Apple's and Google's links mean). Throws for anything not http(s). */
export function feedUrl(address: unknown): string {
  const s = typeof address === 'string' ? address.trim() : '';
  if (!s) throw new FeedError('address', 'No address');
  const fixed = s.replace(/^webcals?:\/\//i, 'https://');
  let u: URL;
  try { u = new URL(fixed); } catch { throw new FeedError('address', 'Not an address'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new FeedError('address', 'Not http(s)');
  return u.href;
}

/** Parses a feed's text; throws `FeedError('format')` for anything that isn't a calendar. */
export function parseFeed(text: string): ParsedFeed {
  let comp: ICAL.Component;
  try {
    const jcal = ICAL.parse(text);
    comp = new ICAL.Component(Array.isArray(jcal[0]) ? jcal[0] : jcal);
  } catch {
    throw new FeedError('format', 'Not an iCal feed');
  }
  if (comp.name !== 'vcalendar') throw new FeedError('format', 'Not an iCal feed');
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(tz); } catch { /* an unusable zone: its times are floating */ }
  }
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Component[] = [];
  const series: ICAL.Event[] = [];
  for (const v of comp.getAllSubcomponents('vevent')) {
    if (v.hasProperty('recurrence-id')) { exceptions.push(v); continue; }
    try {
      const ev = new ICAL.Event(v, { strictExceptions: false });
      if (!ev.startDate) continue;
      series.push(ev);
      if (ev.uid) masters.set(ev.uid, ev);
    } catch { /* a broken event is left out */ }
  }
  for (const v of exceptions) {
    try {
      const ev = new ICAL.Event(v, { strictExceptions: false });
      const master = ev.uid ? masters.get(ev.uid) : undefined;
      // A moved occurrence of a repeating event; one whose series isn't in the feed stands alone.
      if (master && master.isRecurring()) master.relateException(ev);
      else if (ev.startDate) series.push(ev);
    } catch { /* left out */ }
  }
  const name = comp.getFirstPropertyValue('x-wr-calname');
  return { name: typeof name === 'string' && name.trim() ? name.trim().slice(0, MAX_TEXT) : null, series };
}

const zoneOk = new Map<string, boolean>();
/** Whether Intl knows `tz` as a time zone. */
function knownZone(tz: string): boolean {
  if (!zoneOk.has(tz)) {
    let ok = false;
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); ok = true; } catch { /* not one */ }
    zoneOk.set(tz, ok);
  }
  return zoneOk.get(tz)!;
}

/** The offset of `tz` from UTC at the instant `t`, in ms. */
function zoneOffset(t: number, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
  }).formatToParts(t).map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}

/** The instant a wall-clock time in `tz` is (a time a DST change skips comes an hour later). */
export function wallToEpoch(y: number, m: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const wall = Date.UTC(y, m - 1, d, h, mi, s);
  let at = wall - zoneOffset(wall, tz);
  at = wall - zoneOffset(at, tz);
  return at;
}

/** `YYYY-MM-DD` of an instant in `tz`. */
export function localDate(t: number, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
}

/** Midnight at the start of `YYYY-MM-DD` in `tz`. */
export function dateStart(date: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return wallToEpoch(y, m, d, 0, 0, 0, tz);
}

/** `YYYY-MM-DD` `n` days after `date`. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;

/** An ical.js time as an instant: UTC as it is, an IANA zone through Intl, a zone the feed defines through ical.js, else the Homey's zone. */
export function instant(t: ICAL.Time, homeyTz: string): number {
  const zone = t.zone?.tzid;
  if (zone === 'UTC' || zone === 'Z') return t.toUnixTime() * 1000;
  const tzid = (t as any).timezone || (zone && zone !== 'floating' ? zone : null);
  if (tzid && knownZone(tzid)) return wallToEpoch(t.year, t.month, t.day, t.hour, t.minute, t.second, tzid);
  if (zone && zone !== 'floating') return t.toUnixTime() * 1000;
  return wallToEpoch(t.year, t.month, t.day, t.hour, t.minute, t.second, homeyTz);
}

/** A text property, trimmed and cut, or null. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
}

/** A description as plain text: Google's and Outlook's bits of HTML (line breaks, links) taken out, entities decoded. */
export function plainDescription(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  let s = v;
  if (/<[a-z][\s\S]*>/i.test(s)) {
    s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => (label.replace(/<[^>]*>/g, '').trim() === href ? href : `${label} ${href}`))
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  s = s.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return text(s, MAX_DESCRIPTION);
}

/** One occurrence as the widget gets it, or null when it's cancelled. */
function occurrence(item: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, homeyTz: string): CalendarEvent | null {
  const status = item.component.getFirstPropertyValue('status');
  if (typeof status === 'string' && status.toUpperCase() === 'CANCELLED') return null;
  const base = {
    uid: item.uid || '',
    title: text(item.summary, MAX_TEXT) || '',
    location: text(item.location, MAX_TEXT),
    description: plainDescription(item.description),
  };
  if (start.isDate) {
    const startDate = dateOf(start);
    let endDate = end ? dateOf(end) : addDays(startDate, 1);
    if (endDate <= startDate) endDate = addDays(startDate, 1);
    return { ...base, allDay: true, start: dateStart(startDate, homeyTz), end: dateStart(endDate, homeyTz), startDate, endDate };
  }
  const s = instant(start, homeyTz);
  const e = end ? instant(end, homeyTz) : s;
  return { ...base, allDay: false, start: s, end: Math.max(s, e) };
}

/** Whether an occurrence is shown in `[from, to)`: it overlaps it, or it's an instant inside it. */
const overlaps = (e: CalendarEvent, from: number, to: number) => (e.end > e.start ? e.start < to && e.end > from : e.start >= from && e.start < to);

/** Every occurrence of the feed's events overlapping `[from, to)` (ms), by start, cancelled ones left out. */
export function eventsBetween(feed: ParsedFeed, from: number, to: number, homeyTz: string, max = MAX_EVENTS): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const ev of feed.series) {
    try {
      if (!ev.isRecurring()) {
        const o = occurrence(ev, ev.startDate, ev.endDate, homeyTz);
        if (o && overlaps(o, from, to)) out.push(o);
        continue;
      }
      // A day's slack on each side: an all-day event's dates are compared by the Homey's midnights.
      const it = ev.iterator();
      let next: ICAL.Time | null;
      for (let steps = 0; (next = it.next()) && steps < MAX_STEPS; steps++) {
        const d = ev.getOccurrenceDetails(next);
        const o = occurrence(d.item, d.startDate, d.endDate, homeyTz);
        // A moved occurrence may start after a later one: the loop stops on the series' own time.
        if (instant(next, homeyTz) >= to + DAY && (!o || o.start >= to)) break;
        if (o && overlaps(o, from, to)) out.push(o);
      }
    } catch { /* a series ical.js can't step through is left out */ }
  }
  out.sort((a, b) => a.start - b.start || Number(b.allDay) - Number(a.allDay) || a.end - b.end || a.title.localeCompare(b.title));
  return out.slice(0, max);
}
