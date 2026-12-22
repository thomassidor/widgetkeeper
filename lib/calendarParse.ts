import ICAL from 'ical.js';
import { type CalendarEvent, DAY, FeedError, instant, knownZone, MAX_STEPS, MAX_TEXT, occurrence, overlaps, type ParsedFeed, zoneOffset } from './calendarFeed.js';

/*
 * The one part of the Calendar that needs ical.js at hand, so `CalendarService` loads it (and ical.js, ~0.5 MB of
 * source and its code) only when a feed is first read, not at every app start (the memory review, 2026-12-15).
 *
 * What a feed keeps is small on purpose (2026-12-16): the user's 710-event feed, kept as ical.js' events, held 7 MB
 * of the app's 73 MB heap, and parsing it in one go grew the heap by 11 MB and the process by 30 MB, which Homey never
 * got back. So each event is parsed by itself (what one leaves behind is collected before the next), one that doesn't
 * repeat becomes the plain event the widget gets, and only a repeating one is kept as ical.js read it (jCal, plain
 * arrays), made into an ical.js event again each time its occurrences are asked for.
 */

/** A repeating event as ical.js parsed it, with its moved or changed occurrences. */
type Series = { master: any[], exceptions: any[][] };

const EVENT = /^BEGIN:VEVENT[ \t]*\r?$[\s\S]*?^END:VEVENT[ \t]*\r?$/gim;

const eventOf = (jcal: any[]) => new ICAL.Event(new ICAL.Component(jcal), { strictExceptions: false });

/** One `VEVENT` block as jCal, or null when ical.js can't read it. */
function parseEvent(block: string): any[] | null {
  try {
    const jcal = ICAL.parse(`BEGIN:VCALENDAR\r\n${block}\r\nEND:VCALENDAR`);
    const event = (Array.isArray(jcal[0]) ? jcal[0] : jcal)[2]?.[0];
    return Array.isArray(event) && event[0] === 'vevent' ? event : null;
  } catch {
    return null; // a broken event is left out
  }
}

/**
 * Runs `fn` with the feed's own zones (`VTIMEZONE`s, by `TZID`) in ical.js' global `TimezoneService`, which ical.js
 * reads as it makes each time: put there for the call and taken out after (another feed's zone of the same name back),
 * so one feed's definition never changes another feed's times and none stays registered. Everything inside is
 * synchronous, so no other feed's parsing comes in between.
 */
function withZones<T>(zones: ICAL.Timezone[], fn: () => T): T {
  const before = zones.map(z => [z.tzid, ICAL.TimezoneService.has(z.tzid) ? ICAL.TimezoneService.get(z.tzid) : null] as const);
  for (const z of zones) ICAL.TimezoneService.register(z, z.tzid);
  try {
    return fn();
  } finally {
    for (const [tzid, was] of before.reverse()) {
      if (was) ICAL.TimezoneService.register(was, tzid);
      else ICAL.TimezoneService.remove(tzid);
    }
  }
}

/** A jCal property: name, parameters, type, then its values. */
type Prop = [string, Record<string, any>, string, ...any[]];
const propsOf = (jcal: any[], name: string): Prop[] => jcal[1].filter((p: Prop) => p[0] === name);

/**
 * The zone a repeating event is stepped in by its wall times alone: one Intl knows and the feed doesn't define, whose
 * times ical.js reads as floating. Null when ical.js steps it right itself.
 */
function wallZone(jcal: any[], zones: ICAL.Timezone[]): string | null {
  const tzid = propsOf(jcal, 'dtstart')[0]?.[1].tzid;
  return typeof tzid === 'string' && knownZone(tzid) && !zones.some(z => z.tzid === tzid) ? tzid : null;
}

/** A jCal time in UTC as `tz`'s wall time, so ical.js compares it with the series' own; any other as it is. */
function wallTime(v: any, tz: string): any {
  if (typeof v !== 'string' || !/T.*Z$/.test(v)) return v;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t + zoneOffset(t, tz)).toISOString().slice(0, 19);
}

/** Every value of the properties `names` in UTC as `tz`'s wall time. */
function toWall(jcal: any[], names: string[], tz: string) {
  for (const p of names.flatMap(n => propsOf(jcal, n))) {
    for (let i = 3; i < p.length; i++) p[i] = wallTime(p[i], tz);
  }
}

/** Makes a repeating event's jCal into one ical.js steps as iCal means it. */
function prepareSeries(jcal: any[], tz: string | null) {
  // An added date given as a period: its start (ical.js can't step periods, and the whole event was lost).
  for (const p of propsOf(jcal, 'rdate')) {
    if (p[2] !== 'period') continue;
    p[2] = 'date-time';
    for (let i = 3; i < p.length; i++) if (Array.isArray(p[i])) p[i] = p[i][0];
  }
  if (tz) {
    toWall(jcal, ['exdate', 'rdate'], tz);
    for (const p of propsOf(jcal, 'rrule')) if (p[3]?.until) p[3].until = wallTime(p[3].until, tz);
  }
  // Without a rule, ical.js steps the added dates only; the event's own start is the first one.
  if (!propsOf(jcal, 'rrule').length) {
    const { component, startDate } = eventOf(jcal);
    const dates = component.getAllProperties('rdate').flatMap(p => p.getValues() as ICAL.Time[]);
    const [, params, type, value] = propsOf(jcal, 'dtstart')[0];
    if (!dates.some(d => d.compare(startDate) === 0)) jcal[1].push(['rdate', params, type, value]);
  }
}

const WEEK = 7 * DAY;
/** The repeating events' occurrences are expanded for whole weeks around what's asked, and the last few windows kept. */
const KEPT_WINDOWS = 4;

/**
 * A series' occurrences overlapping `[from, to)`, cancelled ones left out: a time without a zone in the Homey's, an
 * all-day one's midnights in `dayTz` (the asker's).
 */
function occurrences(series: Series, from: number, to: number, homeyTz: string, dayTz: string, out: CalendarEvent[]) {
  try {
    const ev = eventOf(series.master);
    const tzOf = (t: ICAL.Time) => (t.isDate ? dayTz : homeyTz);
    let last = -Infinity; // the latest occurrence that was moved into the range, maybe from long after it
    for (const x of series.exceptions) {
      try {
        const moved = eventOf(x);
        ev.relateException(moved);
        const o = occurrence(moved, moved.startDate, moved.endDate, tzOf(moved.startDate));
        if (o && overlaps(o, from, to)) last = Math.max(last, instant(moved.recurrenceId, tzOf(moved.recurrenceId)));
      } catch { /* left out */ }
    }
    const it = ev.iterator();
    let next: ICAL.Time | null;
    for (let steps = 0; (next = it.next()) && steps < MAX_STEPS; steps++) {
      const d = ev.getOccurrenceDetails(next);
      const o = occurrence(d.item, d.startDate, d.endDate, tzOf(d.startDate));
      const at = instant(next, tzOf(next));
      // A day's slack: an all-day event's dates are compared by the Homey's midnights. A moved occurrence may start
      // after a later one, so the loop stops on the series' own time.
      if (at >= to + DAY && at > last && (!o || o.start >= to)) break;
      if (o && overlaps(o, from, to)) out.push(o);
    }
  } catch { /* a series ical.js can't step through is left out */ }
}

/**
 * Parses a feed's text, its times that name no zone in `homeyTz`; throws `FeedError('format')` for anything that
 * isn't a calendar.
 */
export function parseFeed(text: string, homeyTz: string): ParsedFeed {
  // The calendar without its events: its name and the zones it defines.
  let comp: ICAL.Component;
  try {
    const jcal = ICAL.parse(text.replace(EVENT, ''));
    comp = new ICAL.Component(Array.isArray(jcal[0]) ? jcal[0] : jcal);
  } catch {
    throw new FeedError('format', 'Not an iCal feed');
  }
  if (comp.name !== 'vcalendar') throw new FeedError('format', 'Not an iCal feed');
  const zones: ICAL.Timezone[] = [];
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    try {
      const zone = new ICAL.Timezone(tz);
      if (zone.tzid) zones.push(zone);
    } catch { /* an unusable zone: its times are floating */ }
  }
  const once: CalendarEvent[] = [];
  const masters = new Map<string, Series & { tz: string | null }>();
  const repeating: Series[] = [];
  const exceptions: any[][] = [];
  let count = 0;
  /** An event that happens once, as the widget gets it (a cancelled one is left out). */
  const single = (ev: ICAL.Event) => {
    const o = occurrence(ev, ev.startDate, ev.endDate, homeyTz);
    if (o) once.push(o);
  };
  withZones(zones, () => {
    for (const [block] of text.matchAll(EVENT)) {
      const jcal = parseEvent(block);
      if (!jcal) continue;
      try {
        const ev = eventOf(jcal);
        if (ev.component.hasProperty('recurrence-id')) { exceptions.push(jcal); continue; }
        if (!ev.startDate) continue;
        count += 1;
        if (ev.isRecurring()) {
          const tz = wallZone(jcal, zones);
          prepareSeries(jcal, tz);
          const series = { master: jcal, exceptions: [], tz };
          repeating.push(series);
          if (ev.uid) masters.set(ev.uid, series);
        } else {
          single(ev);
        }
      } catch { /* a broken event is left out */ }
    }
    for (const jcal of exceptions) {
      try {
        const ev = eventOf(jcal);
        const series = ev.uid ? masters.get(ev.uid) : undefined;
        // A moved occurrence of a repeating event; one whose series isn't in the feed stands alone.
        if (series) {
          if (series.tz) toWall(jcal, ['recurrence-id'], series.tz);
          series.exceptions.push(jcal);
        } else if (ev.startDate) { count += 1; single(ev); }
      } catch { /* left out */ }
    }
  });
  const name = comp.getFirstPropertyValue('x-wr-calname');
  const windows: { tz: string, start: number, end: number, list: CalendarEvent[] }[] = [];
  return {
    name: typeof name === 'string' && name.trim() ? name.trim().slice(0, MAX_TEXT) : null,
    count,
    tz: homeyTz,
    once,
    // Stepping every series from its first occurrence is costly (the minute's Flow check asks each time), so the
    // occurrences are expanded for whole weeks around the range and kept for the next ask in the same weeks.
    repeating: (from, to, tz) => {
      if (!repeating.length) return [];
      const start = Math.floor(from / WEEK) * WEEK - WEEK;
      const end = Math.ceil(to / WEEK) * WEEK + WEEK;
      let list = windows.find(w => w.tz === tz && w.start <= from && w.end >= to)?.list;
      if (!list) {
        const out: CalendarEvent[] = [];
        withZones(zones, () => { for (const series of repeating) occurrences(series, start, end, homeyTz, tz, out); });
        list = out;
        windows.unshift({ tz, start, end, list });
        windows.length = Math.min(windows.length, KEPT_WINDOWS);
      }
      return list.filter(e => overlaps(e, from, to));
    },
  };
}
