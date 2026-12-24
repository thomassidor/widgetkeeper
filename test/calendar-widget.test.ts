// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_FEEDS } from '../lib/CalendarService.js';
import { loadWidget } from './helpers/loadWidget.js';

const MANIFEST = JSON.parse(readFileSync('widgets/calendar/widget.compose.json', 'utf8'));
let win: any;
beforeAll(() => { win = loadWidget('calendar'); });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 11, 14, 35)); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const FEEDS = [{ n: 1, name: 'Family', color: 'blue' }, { n: 2, name: '', color: 'purple' }];
const timed = (title: string, d: number, h: number, hEnd: number, feed = 0, more: object = {}) =>
  ({ uid: title, title, location: null, description: null, allDay: false, start: at(d, h), end: at(d, hEnd), feed, ...more });
const allDay = (title: string, from: string, to: string, feed = 0) =>
  ({ uid: title, title, location: null, description: null, allDay: true, start: new Date(`${from}T00:00`).getTime(), end: new Date(`${to}T00:00`).getTime(), startDate: from, endDate: to, feed });
const ANSWER = () => ({
  language: 'en',
  feeds: [{ name: 'Family cal', ok: true }, { name: 'Work', ok: true }],
  events: [
    allDay('Bins', '2026-12-11', '2026-12-12', 0),
    timed('Standup', 11, 9, 9, 1, { end: at(11, 9, 15) }),
    timed('Swimming', 11, 14, 15, 0, { location: 'Pool', description: 'Bring a towel https://x.example/s.' }),
    timed('Pizza', 11, 18, 21),
    timed('Market', 12, 11, 14),
    allDay('Holidays', '2026-12-19', '2027-01-04', 0),
  ],
});

function widget(opts: object = {}, answer: any = ANSWER()) {
  const root = document.createElement('div');
  document.body.append(root);
  const w = win.createCalendarWidget(root, { feeds: FEEDS, ...opts });
  if (answer) w.setState(answer);
  const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
  const titles = () => all('.cl-ti').map(n => n.textContent);
  return { w, root, all, titles };
}

describe('Calendar', () => {
  it('asks to add an address without feeds', () => {
    const { root } = widget({ feeds: [] }, null);
    expect(root.querySelector('.cl-message')!.textContent).toBe('Add an iCal address in the widget settings.');
    expect(root.querySelector('.cl-card')).toBeNull();
  });

  it('reads the feeds from the settings: those with an address, each with its number and default colour', () => {
    expect(win.calendarFeeds({ feed2: ' https://a ', feed2Name: 'Work', feed4: 'webcal://b', feed4Color: 'red', feed1: '' })).toEqual([
      { n: 2, url: 'https://a', name: 'Work', color: 'purple' }, { n: 4, url: 'webcal://b', name: '', color: 'red' },
    ]);
  });

  it('takes as many feeds as the settings and the app do, each in the settings\' own colour', () => {
    const ids = MANIFEST.settings.map((s: any) => s.id).filter((id: string) => /^feed\d+$/.test(id));
    expect(ids).toHaveLength(MAX_FEEDS);
    const feeds = win.calendarFeeds(Object.fromEntries(ids.map((id: string) => [id, `https://${id}.example/x`])));
    expect(feeds.map((f: any) => `feed${f.n}`)).toEqual(ids);
    const defaults = ids.map((id: string) => MANIFEST.settings.find((s: any) => s.id === `${id}Color`).value);
    expect(feeds.map((f: any) => f.color)).toEqual(defaults);
    expect(new Set(defaults).size).toBe(MAX_FEEDS);
  });

  it('draws the month with today marked, a dot per feed, and today\'s events below', () => {
    const { root, all, titles } = widget();
    expect(root.querySelector('.cl-title')!.textContent).toBe('December2026');
    const today = root.querySelector('.cl-day.today')!;
    expect(today.getAttribute('data-day')).toBe('2026-12-11');
    expect([...today.querySelectorAll('.cl-dots i')].map(i => i.getAttribute('data-wk-color'))).toEqual(['blue', 'purple']);
    // Weeks from Monday: 30 November first, 3 January last.
    expect(all('.cl-day')[0].getAttribute('data-day')).toBe('2026-11-30');
    expect(all('.cl-day').at(-1)!.getAttribute('data-day')).toBe('2027-01-03');
    expect(all('.cl-chip').map(c => c.textContent)).toEqual(['Bins']);
    expect(titles()).toEqual(['Standup', 'Swimming', 'Pizza']);
  });

  it('dims what has ended, tints what\'s on now with the time left, or hides the past', () => {
    const { root } = widget();
    const rows = [...root.querySelectorAll('.cl-ev')];
    expect(rows[0].classList.contains('done')).toBe(true);
    expect(rows[1].classList.contains('now')).toBe(true);
    expect(rows[1].querySelector('.cl-lo')!.textContent).toBe('25 min left · Pool');
    const hidden = widget({ hidePast: true });
    expect(hidden.titles()).toEqual(['Swimming', 'Pizza']);
  });

  it('dims or hides a reminder, which has no length, once its time has passed', () => {
    const reminders = { ...ANSWER(), events: [timed('Medicine', 11, 8, 8), timed('Water the plants', 11, 20, 20)] };
    const { all } = widget({}, reminders);
    expect(all('.cl-ev').map(r => r.classList.contains('done'))).toEqual([true, false]);
    expect(widget({ view: 'list', hidePast: true }, reminders).titles()).toEqual(['Water the plants']);
  });

  it('picks a day with a tap, and goes a month on and back to today', () => {
    const { root, titles, all } = widget();
    root.querySelector<HTMLElement>('[data-day="2026-12-12"]')!.click();
    expect(titles()).toEqual(['Market']);
    expect(root.querySelector('.cl-dayhead')!.textContent).toMatch(/^Tomorrow · /);
    all('.cl-arrow')[1].click();
    expect(root.querySelector('.cl-title')!.textContent).toBe('January2027');
    root.querySelector<HTMLElement>('.cl-today')!.click();
    expect(root.querySelector('.cl-title')!.textContent).toBe('December2026');
    expect(root.querySelector('.cl-today')).toBeNull();
  });

  it('asks the mount to read again when the days it shows change', () => {
    const onRange = vi.fn();
    const { w, all } = widget({ onRange });
    expect(w.range()).toEqual({ from: '2026-11-30', to: '2027-01-03' });
    all('.cl-arrow')[1].click();
    expect(onRange).toHaveBeenCalledTimes(1);
    expect(w.range()).toEqual({ from: '2026-12-28', to: '2027-01-31' });
  });

  it('starts the week on Sunday when set, with week numbers', () => {
    const { all, root } = widget({ view: 'week', weekStart: 'sunday', weekNumbers: true });
    expect(all('.cl-day').map(d => d.getAttribute('data-day'))).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
    expect(root.querySelector('.cl-title')!.firstChild!.textContent).toBe('Week 50');
  });

  it('lists the coming days\' events grouped by day, with headings or the date beside', () => {
    const { all } = widget({ view: 'list', days: 3 });
    expect(all('.cl-gh b').map(n => n.textContent)).toEqual(['Today', 'Tomorrow']);
    const side = widget({ view: 'list', listStyle: 'date', days: 3 });
    expect(side.all('.cl-big-d').map(n => n.textContent)).toEqual(['11', '12']);
    const none = widget({ view: 'list', days: 1 }, { language: 'en', feeds: [], events: [] });
    expect(none.root.querySelector('.cl-none')!.textContent).toBe('Nothing planned in the coming days.');
  });

  it('shows what\'s on now large in Up next, then the next ones', () => {
    const { root, titles } = widget({ view: 'next' });
    expect(root.querySelector('.cl-when')!.textContent).toBe('Now · 25 min left');
    expect(root.querySelector('.cl-lead-ti')!.textContent).toBe('Swimming');
    expect(titles()).toEqual(['Pizza', 'Market']);
    expect(root.querySelector('.cl-tm.wide')!.textContent).toBe('18:00');
  });

  it('says Now for a second event that\'s on as well in Up next', () => {
    const { root, all } = widget({ view: 'next' }, { ...ANSWER(), events: [timed('Workshop', 11, 13, 16), timed('Call', 11, 14, 15), timed('Tea', 11, 15, 16)] });
    expect(root.querySelector('.cl-lead-ti')!.textContent).toBe('Workshop');
    expect(all('.cl-then .cl-ev').map(r => r.textContent)).toEqual(['NowCall', 'in 25 minTea']);
  });

  it('draws Month with titles as Month when narrow', () => {
    const { root } = widget({ view: 'wall' });
    expect(root.querySelector('.cl-wall')).toBeNull();
    expect(root.querySelector('.cl-grid')).not.toBeNull();
  });

  it('opens an event\'s details, its links through Homey, and goes back', () => {
    const onOpen = vi.fn();
    const { root, all } = widget({ onOpen });
    all('.cl-ev')[1].click();
    expect(root.querySelector('.cl-d-ti')!.textContent).toBe('Swimming');
    expect(root.querySelector('.cl-d-when')!.textContent).toBe('14:00–15:00');
    expect(root.querySelector('.cl-d-cal')!.textContent).toBe('Family');
    const link = root.querySelector<HTMLAnchorElement>('.cl-link')!;
    expect(link.textContent).toBe('https://x.example/s');
    link.click();
    expect(onOpen).toHaveBeenCalledWith('https://x.example/s');
    root.querySelector<HTMLElement>('.cl-back')!.click();
    expect(root.querySelector('.cl-grid')).not.toBeNull();
  });

  it('shows a multi-day all-day event as a chip until its last day, in the feed\'s colour', () => {
    const { root } = widget();
    root.querySelector<HTMLElement>('[data-day="2026-12-22"]')!.click();
    const chip = root.querySelector('.cl-chip')!;
    expect(chip.textContent).toBe('Holidays · Until Jan 3');
    expect(chip.getAttribute('data-wk-color')).toBe('blue');
  });

  it('names a feed that can\'t be read: the typed name, else its own, else Calendar N', () => {
    const answer = ANSWER();
    answer.feeds = [{ name: null, ok: false, reason: 'format' } as any, { name: null, ok: false, reason: 'fetch' } as any];
    const { root } = widget({}, answer);
    expect(root.querySelector('.cl-message')!.textContent).toBe('Family is not an iCal feed. Calendar 2 could not be read.');
  });

  it('moves on at midnight', () => {
    const onRange = vi.fn();
    const { root } = widget({ view: 'list', days: 1, onRange });
    vi.setSystemTime(new Date(2026, 11, 12, 0, 0, 30));
    vi.advanceTimersByTime(60e3);
    expect(onRange).toHaveBeenCalled();
    expect(root.querySelector('.cl-gh b')!.textContent).toBe('Today');
    expect([...root.querySelectorAll('.cl-ti')].map(n => n.textContent)).toEqual(['Market']);
  });
});
