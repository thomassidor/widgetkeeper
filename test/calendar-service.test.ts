import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarService, { FEED_TTL, feedLabel, MAX_FEED_BYTES, titleMatches } from '../lib/CalendarService.js';
import { dateStart, eventsBetween, FeedError, feedUrl, plainDescription, wallToEpoch } from '../lib/calendarFeed.js';
import { parseFeed } from '../lib/calendarParse.js';
import { fakeApi, fakeHomey } from './helpers/fakeHomey.js';

const TZ = 'Europe/Copenhagen';
const cph = (y: number, m: number, d: number, h = 0, mi = 0) => wallToEpoch(y, m, d, h, mi, 0, TZ);

/** A feed with Outlook's Windows zone (defined in the feed), an IANA zone without a definition, UTC, a floating time, all-day ones and a repeat. */
const FEED = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//EN
X-WR-CALNAME:Family
BEGIN:VTIMEZONE
TZID:Romance Standard Time
BEGIN:STANDARD
DTSTART:16010101T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010101T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:standup
DTSTART;TZID=Romance Standard Time:20261207T090000
DTEND;TZID=Romance Standard Time:20261207T091500
RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261231T230000Z
EXDATE;TZID=Romance Standard Time:20261209T090000
SUMMARY:Standup
LOCATION:Teams
DESCRIPTION:Join: https://teams.example.com/x
END:VEVENT
BEGIN:VEVENT
UID:standup
RECURRENCE-ID;TZID=Romance Standard Time:20261211T090000
DTSTART;TZID=Romance Standard Time:20261211T100000
DTEND;TZID=Romance Standard Time:20261211T101500
SUMMARY:Standup (moved)
END:VEVENT
BEGIN:VEVENT
UID:standup
RECURRENCE-ID;TZID=Romance Standard Time:20261214T090000
DTSTART;TZID=Romance Standard Time:20261214T090000
DTEND;TZID=Romance Standard Time:20261214T091500
STATUS:CANCELLED
SUMMARY:Standup
END:VEVENT
BEGIN:VEVENT
UID:market
DTSTART;TZID=Europe/Copenhagen:20261212T110000
DTEND;TZID=Europe/Copenhagen:20261212T140000
SUMMARY:Christmas market
END:VEVENT
BEGIN:VEVENT
UID:holidays
DTSTART;VALUE=DATE:20261219
DTEND;VALUE=DATE:20270104
SUMMARY:Christmas holidays
END:VEVENT
BEGIN:VEVENT
UID:bins
DTSTART;VALUE=DATE:20261211
SUMMARY:Plastic and metal
END:VEVENT
BEGIN:VEVENT
UID:utc
DTSTART:20261213T150000Z
DURATION:PT1H
SUMMARY:Lucia concert
END:VEVENT
BEGIN:VEVENT
UID:floating
DTSTART:20261214T190000
DTEND:20261214T203000
SUMMARY:Parents' evening
END:VEVENT
BEGIN:VEVENT
UID:gone
DTSTART:20261215T100000Z
DTEND:20261215T110000Z
STATUS:CANCELLED
SUMMARY:Called off
END:VEVENT
END:VCALENDAR
`;

describe('calendar feeds', () => {
  const feed = parseFeed(FEED, TZ);
  const dec = (from: number, to: number) => eventsBetween(feed, cph(2026, 12, from), cph(2026, 12, to), TZ);

  it('reads the feed\'s own name', () => {
    expect(feed.name).toBe('Family');
  });

  it('repeats an event, skipping its excluded dates and taking its moved and cancelled occurrences', () => {
    const standups = dec(7, 19).filter(e => e.uid === 'standup');
    expect(standups.map(e => [e.title, new Date(e.start).toISOString()])).toEqual([
      ['Standup', '2026-12-07T08:00:00.000Z'],
      // The 9th is excluded, the 11th moved to 10:00, the 14th cancelled.
      ['Standup (moved)', '2026-12-11T09:00:00.000Z'],
      ['Standup', '2026-12-16T08:00:00.000Z'],
      ['Standup', '2026-12-18T08:00:00.000Z'],
    ]);
    expect(standups[0]).toMatchObject({ location: 'Teams', description: 'Join: https://teams.example.com/x', allDay: false, end: standups[0].start + 15 * 60e3 });
  });

  it('turns every kind of time into the right instant', () => {
    const at = (uid: string) => dec(1, 31).find(e => e.uid === uid)!;
    // An IANA zone the feed doesn't define: through Intl.
    expect(at('market').start).toBe(cph(2026, 12, 12, 11));
    expect(at('utc')).toMatchObject({ start: Date.UTC(2026, 11, 13, 15), end: Date.UTC(2026, 11, 13, 16) });
    // A floating time is the Homey's.
    expect(at('floating').start).toBe(cph(2026, 12, 14, 19));
    expect(at('floating').end).toBe(cph(2026, 12, 14, 20, 30));
  });

  it('keeps all-day events as dates, a missing end one day', () => {
    const all = dec(1, 31).filter(e => e.allDay);
    expect(all.map(e => [e.title, e.startDate, e.endDate])).toEqual([
      ['Plastic and metal', '2026-12-11', '2026-12-12'],
      ['Christmas holidays', '2026-12-19', '2027-01-04'],
    ]);
    expect(all[0].start).toBe(dateStart('2026-12-11', TZ));
  });

  it('leaves out cancelled events and those outside the range; a multi-day one overlapping it is in', () => {
    expect(dec(15, 16).some(e => e.uid === 'gone')).toBe(false);
    // The standup repeats until the 31st (Monday 28th, Wednesday 30th).
    expect(dec(28, 31).map(e => e.uid)).toEqual(['holidays', 'standup', 'standup']);
    expect(eventsBetween(feed, cph(2027, 2, 1), cph(2027, 3, 1), TZ)).toEqual([]);
  });

  it('refuses what isn\'t a calendar', () => {
    expect(() => parseFeed('<html>Sign in</html>', TZ)).toThrow(FeedError);
    expect(() => parseFeed('BEGIN:VCARD\nVERSION:3.0\nEND:VCARD', TZ)).toThrow(/iCal/);
  });

  it('reads webcal:// as https and refuses other schemes', () => {
    expect(feedUrl(' webcal://p01-caldav.icloud.com/x.ics ')).toBe('https://p01-caldav.icloud.com/x.ics');
    expect(() => feedUrl('file:///etc/passwd')).toThrow(FeedError);
    expect(() => feedUrl('')).toThrow(FeedError);
    expect(() => feedUrl('not an address')).toThrow(FeedError);
  });

  it('turns a description\'s HTML into text', () => {
    expect(plainDescription('Hi<br>see <a href="https://x.example/a">the agenda</a> &amp; more')).toBe('Hi\nsee the agenda https://x.example/a & more');
    expect(plainDescription('  ')).toBeNull();
  });

  it('keeps a feed small: plain events for those that happen once, nothing of ical.js\' on them', () => {
    const crlf = FEED.replace(/\r?\n/g, '\r\n');
    const small = parseFeed(crlf, TZ);
    expect(small.count).toBe(feed.count);
    expect(small.tz).toBe(TZ);
    expect(eventsBetween(small, cph(2026, 12, 1), cph(2027, 1, 1), TZ)).toEqual(eventsBetween(feed, cph(2026, 12, 1), cph(2027, 1, 1), TZ));
    for (const e of small.once) expect(Object.getPrototypeOf(e)).toBe(Object.prototype);
    expect(Object.keys(small).sort()).toEqual(['count', 'name', 'once', 'repeating', 'tz']);
  });

  it('leaves out an event ical.js can\'t read, and keeps the rest', () => {
    const text = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:bad\nDTSTART:not a time\nSUMMARY:Broken\nEND:VEVENT\n'
      + 'BEGIN:VEVENT\nUID:ok\nDTSTART:20261205T100000Z\nDTEND:20261205T110000Z\nSUMMARY:Fine\nEND:VEVENT\nEND:VCALENDAR';
    const list = eventsBetween(parseFeed(text, TZ), cph(2026, 12, 1), cph(2027, 1, 1), TZ);
    expect(list.map(e => e.title)).toEqual(['Fine']);
  });

  it('stops a series without an end at the range', () => {
    const daily = parseFeed(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:d\nDTSTART:20000101T080000Z\nDTEND:20000101T081500Z\nRRULE:FREQ=DAILY\nSUMMARY:Pills\nEND:VEVENT\nEND:VCALENDAR`, TZ);
    const list = eventsBetween(daily, cph(2026, 12, 1), cph(2026, 12, 8), TZ);
    expect(list).toHaveLength(7);
  });
});

describe('CalendarService', () => {
  let homey: any;
  let fetch: ReturnType<typeof vi.fn>;
  let svc: CalendarService;
  const ok = (body = FEED) => new Response(body, { status: 200, headers: { 'content-type': 'text/calendar' } });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(cph(2026, 12, 11, 14, 35));
    homey = fakeHomey(fakeApi());
    fetch = vi.fn(async () => ok());
    svc = new CalendarService(homey, vi.fn(), vi.fn(), { fetch: fetch as any, onStart: vi.fn(), onEnd: vi.fn() });
  });
  afterEach(async () => { await svc.stop(); vi.useRealTimers(); });

  it('answers each feed\'s events in the range, by start, with the feed\'s index', async () => {
    const res = await svc.getEvents(['webcal://cal.example/a.ics'], '2026-12-11', '2026-12-13');
    expect(fetch).toHaveBeenCalledWith('https://cal.example/a.ics', expect.objectContaining({ redirect: 'follow' }));
    expect(res.language).toBe('en');
    expect(res.feeds).toEqual([{ name: 'Family', ok: true }]);
    expect(res.events.map(e => [e.title, e.feed])).toEqual([
      ['Plastic and metal', 0], ['Standup (moved)', 0], ['Christmas market', 0], ['Lucia concert', 0],
    ]);
  });

  it('reads a feed once for every request within 15 min, and again after', async () => {
    await Promise.all([svc.getEvents(['https://a.example/x'], '2026-12-11', '2026-12-11'), svc.getEvents(['https://a.example/x'], '2026-12-11', '2026-12-11')]);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + FEED_TTL + 1);
    await svc.getEvents(['https://a.example/x'], '2026-12-11', '2026-12-11');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps the last feed when a refetch fails, and says why a feed that never came can\'t be read', async () => {
    await svc.getEvents(['https://a.example/x'], '2026-12-11', '2026-12-11');
    vi.setSystemTime(Date.now() + FEED_TTL + 1);
    fetch.mockResolvedValue(new Response('nope', { status: 500 }));
    const again = await svc.getEvents(['https://a.example/x', 'https://b.example/y', 'ftp://c', 'https://d.example/z'], '2026-12-11', '2026-12-11');
    expect(again.feeds[0]).toEqual({ name: 'Family', ok: true });
    expect(again.feeds.slice(1)).toEqual([
      { name: null, ok: false, reason: 'fetch' }, { name: null, ok: false, reason: 'address' }, { name: null, ok: false, reason: 'fetch' },
    ]);
    expect(again.events.length).toBeGreaterThan(0);
    // A first fetch that failed isn't tried again for a minute.
    const calls = fetch.mock.calls.length;
    await svc.getEvents(['https://b.example/y'], '2026-12-11', '2026-12-11');
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it('says a page that isn\'t a calendar is no feed, and refuses one that\'s too large', async () => {
    fetch.mockResolvedValueOnce(ok('<html>login</html>'));
    expect((await svc.getEvents(['https://a.example/x'], '2026-12-11', '2026-12-11')).feeds[0]).toMatchObject({ ok: false, reason: 'format' });
    fetch.mockResolvedValueOnce(new Response('x', { headers: { 'content-length': String(MAX_FEED_BYTES + 1) } }));
    expect((await svc.getEvents(['https://big.example/x'], '2026-12-11', '2026-12-11')).feeds[0]).toMatchObject({ ok: false, reason: 'fetch' });
  });

  it('never logs a feed\'s address', async () => {
    const log = vi.fn();
    svc = new CalendarService(homey, log, log, { fetch: vi.fn(async () => { throw new Error('getaddrinfo ENOTFOUND secret.example/private-token'); }) as any });
    await svc.getEvents(['https://secret.example/private-token/basic.ics'], '2026-12-11', '2026-12-11');
    const logged = JSON.stringify(log.mock.calls.map(c => c.map(String)));
    expect(logged).not.toContain('private-token');
    expect(logged).toContain(feedLabel('https://secret.example/private-token/basic.ics'));
    expect(JSON.stringify(svc.describe())).not.toContain('private-token');
  });

  it('needs dates, and caps the range', async () => {
    await expect(svc.getEvents([], 'today', '2026-12-11')).rejects.toThrow(/Missing/);
    const res = await svc.getEvents(['https://a.example/x'], '2026-12-01', '2027-12-01');
    expect(res.events.every(e => e.start < cph(2027, 3, 5))).toBe(true);
  });

  it('fires starts (so many minutes ahead) and ends for the watched feeds, once', async () => {
    const onStart = vi.fn(), onEnd = vi.fn();
    svc = new CalendarService(homey, vi.fn(), vi.fn(), { fetch: fetch as any, onStart, onEnd });
    svc.watch([{ url: 'webcal://a.example/x', before: '0' }, { url: 'https://a.example/x', before: '30' }], [{ url: 'https://a.example/x' }]);
    vi.setSystemTime(cph(2026, 12, 13, 15, 59));
    svc.start();
    await svc.tick(cph(2026, 12, 13, 16, 0)); // Lucia concert: 16:00–17:00 local
    expect(onStart).toHaveBeenCalledWith(
      { title: 'Lucia concert', location: '', description: '', calendar: 'Family' },
      { url: 'https://a.example/x', before: 0, title: 'Lucia concert' });
    expect(onStart).toHaveBeenCalledTimes(1);
    await svc.tick(cph(2026, 12, 13, 16, 1));
    expect(onStart).toHaveBeenCalledTimes(1);
    await svc.tick(cph(2026, 12, 13, 17, 0));
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lucia concert' }), { url: 'https://a.example/x', title: 'Lucia concert' });
    // 30 minutes before the Parents' evening (19:00).
    await svc.tick(cph(2026, 12, 14, 18, 30));
    expect(onStart).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Parents' evening" }), expect.objectContaining({ before: 30 }));
  });

  it('matches a trigger by its address, its minutes and the title\'s words', () => {
    const state = { url: 'https://a.example/x', before: 30, title: 'Tandlæge Jensen' };
    expect(svc.matches({ url: 'webcal://a.example/x', before: '30', match: 'TANDLÆGE' }, state)).toBe(true);
    expect(svc.matches({ url: 'webcal://a.example/x', before: '0', match: '' }, state)).toBe(false);
    expect(svc.matches({ url: 'https://b.example/x', before: '30' }, state)).toBe(false);
    expect(svc.matches({ url: 'https://a.example/x', match: 'jensen' }, { url: 'https://a.example/x', title: 'Tandlæge Jensen' })).toBe(true);
    expect(titleMatches('dentist', 'Tandlæge')).toBe(false);
  });

  it('knows whether an event is on now, an all-day one all day', async () => {
    expect(await svc.isOn({ url: 'https://a.example/x' })).toBe(true); // the bins, all day
    expect(await svc.isOn({ url: 'https://a.example/x', match: 'standup' })).toBe(false);
    vi.setSystemTime(cph(2026, 12, 12, 12));
    expect(await svc.isOn({ url: 'https://a.example/x', match: 'market' })).toBe(true);
  });
});
