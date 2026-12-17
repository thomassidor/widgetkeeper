import ICAL from 'ical.js';
import { type CalendarEvent, DAY, FeedError, instant, MAX_STEPS, MAX_TEXT, occurrence, overlaps, type ParsedFeed } from './calendarFeed.js';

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

/** A series' occurrences overlapping `[from, to)`, cancelled ones left out. */
function occurrences(series: Series, from: number, to: number, homeyTz: string, out: CalendarEvent[]) {
  try {
    const ev = eventOf(series.master);
    for (const x of series.exceptions) {
      try { ev.relateException(eventOf(x)); } catch { /* left out */ }
    }
    const it = ev.iterator();
    let next: ICAL.Time | null;
    for (let steps = 0; (next = it.next()) && steps < MAX_STEPS; steps++) {
      const d = ev.getOccurrenceDetails(next);
      const o = occurrence(d.item, d.startDate, d.endDate, homeyTz);
      // A day's slack: an all-day event's dates are compared by the Homey's midnights. A moved occurrence may start
      // after a later one, so the loop stops on the series' own time.
      if (instant(next, homeyTz) >= to + DAY && (!o || o.start >= to)) break;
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
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(tz); } catch { /* an unusable zone: its times are floating */ }
  }
  const once: CalendarEvent[] = [];
  const masters = new Map<string, Series>();
  const repeating: Series[] = [];
  const exceptions: any[][] = [];
  let count = 0;
  /** An event that happens once, as the widget gets it (a cancelled one is left out). */
  const single = (ev: ICAL.Event) => {
    const o = occurrence(ev, ev.startDate, ev.endDate, homeyTz);
    if (o) once.push(o);
  };
  for (const [block] of text.matchAll(EVENT)) {
    const jcal = parseEvent(block);
    if (!jcal) continue;
    try {
      const ev = eventOf(jcal);
      if (ev.component.hasProperty('recurrence-id')) { exceptions.push(jcal); continue; }
      if (!ev.startDate) continue;
      count += 1;
      if (ev.isRecurring()) {
        const series = { master: jcal, exceptions: [] };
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
      if (series) series.exceptions.push(jcal);
      else if (ev.startDate) { count += 1; single(ev); }
    } catch { /* left out */ }
  }
  const name = comp.getFirstPropertyValue('x-wr-calname');
  return {
    name: typeof name === 'string' && name.trim() ? name.trim().slice(0, MAX_TEXT) : null,
    count,
    tz: homeyTz,
    once,
    repeating: (from, to, tz) => {
      const out: CalendarEvent[] = [];
      for (const series of repeating) occurrences(series, from, to, tz, out);
      return out;
    },
  };
}
