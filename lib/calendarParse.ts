import ICAL from 'ical.js';
import { FeedError, MAX_TEXT, type ParsedFeed } from './calendarFeed.js';

/*
 * The one part of the Calendar that needs ical.js at hand, so `CalendarService` loads it (and ical.js, ~0.5 MB of
 * source and its code) only when a feed is first read, not at every app start (the memory review, 2026-12-15). The
 * events it returns carry ical.js' classes, so the rest of `calendarFeed.ts` needs only their types.
 */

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
