// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMount, loadWidget } from './helpers/loadWidget.js';
import { meterPointsOf } from '../lib/SparklineService.js';

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY_MS = 24 * HOUR;
const NOW = new Date('2026-10-28T15:30:00').getTime(); // a Wednesday, Europe/Copenhagen (vitest.config.ts), three days after summer time ended

let win: any;
beforeAll(() => { win = loadWidget('totals'); loadMount('totals'); });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  document.body.innerHTML = '';
});
afterEach(() => { vi.useRealTimers(); });

const cap = { title: 'Energy', type: 'number', units: 'kWh', decimals: 2, min: null, max: null, values: null, icon: null };
/**
 * A meter's running total, as `/state` gives it: a point at each hour's middle from `from` until before `to`, rising
 * `perHour` an hour, and the meter's value now.
 */
function meter(from: number, to: number, perHour = 1, extra: Record<string, unknown> = {}) {
  const points: [number, number][] = [];
  for (let t = from + HOUR / 2; t < to; t += HOUR) points.push([t, (t - from) / HOUR * perHour]);
  const value = (NOW - from) / HOUR * perHour;
  return { deviceId: 'm1', capabilityId: 'meter_power', name: 'Meter', capability: cap, value, points, meter: { offset: 0, high: points.at(-1)?.[1] ?? null }, ...extra };
}

function widget(opts: Record<string, unknown>, state: any[]) {
  const root = document.createElement('div');
  document.body.append(root);
  const w = win.createTotalsWidget(root, { locale: 'en-GB', language: 'en', now: () => Date.now(), ...opts });
  w.setState(state);
  const q = (sel: string) => root.querySelector<HTMLElement>(sel);
  const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
  const shown = (el: HTMLElement | null) => !!el && el.style.display !== 'none';
  const header = () => all('.ew-hcol').map(c => `${c.querySelector('.ew-hval')!.textContent} | ${c.querySelector('.ew-hsub')!.textContent}`);
  const heights = (sel = '.series-bars:not(.prev)') => all(`${sel} rect.bar`).map(r => Number(r.getAttribute('height')));
  /** A tap in the middle of slot `k` of `n` (the widget is 368 px wide outside a browser: a 326 px plot from x = 38). */
  const tap = (k: number, n: number) => q('svg')!.dispatchEvent(new PointerEvent('pointerdown', { clientX: 38 + 326 * (k + 0.5) / n, pointerType: 'mouse' }));
  return { w, root, q, all, shown, header, heights, tap };
}

const monday = new Date('2026-10-26T00:00:00').getTime();
/** A day as the widget names it, in Intl's order for the language (`27 Tue` in English). */
const day = (iso: string) => new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric' }).format(new Date(iso));

describe('a week', () => {
  it("draws a bar per day of the meter's use, the days to come empty, and the week's total on top", () => {
    const r = widget({ period: 'thisWeek' }, [meter(monday - 24 * HOUR, NOW)]);
    const h = r.heights();
    expect(h).toHaveLength(3); // Monday, Tuesday and today so far
    expect(h[0]).toBeCloseTo(h[1], 5);
    expect(h[2] / h[0]).toBeCloseTo(15.5 / 24, 2);
    expect(r.header()).toEqual(['63.5kWh | This week']);
    expect([...r.root.querySelectorAll('svg text')].map(t => t.textContent)).toEqual(expect.arrayContaining(['Mon', 'Tue', 'Wed', 'Sun']));
    expect(r.q('.ew-chip')!.textContent).toBe('Meter · Energy – kWh');
  });

  it('shows a tapped day with its use and date, then the total again', () => {
    const r = widget({ period: 'thisWeek' }, [meter(monday - 24 * HOUR, NOW)]);
    r.tap(1, 7);
    expect(r.header()).toEqual([`24.0kWh | ${day('2026-10-27T12:00')}`]);
    expect(r.q('rect.bar.selected')).not.toBeNull();
    r.q('svg')!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect(r.header()).toEqual(['63.5kWh | This week']);
    r.tap(5, 7); // Saturday: nothing yet, nothing to select
    expect(r.header()).toEqual(['63.5kWh | This week']);
  });

  it('grows the day with live values, and counts on across a reset', () => {
    const r = widget({ period: 'thisWeek' }, [meter(monday - 24 * HOUR, NOW)]);
    const total = (NOW - (monday - 24 * HOUR)) / HOUR;
    vi.setSystemTime(NOW + 30 * MIN);
    r.w.pushChange({ deviceId: 'm1', capabilityId: 'meter_power', value: total + 2 });
    expect(r.header()).toEqual(['65.5kWh | This week']);
    // The meter starts again from zero: what it counts from there adds on.
    vi.setSystemTime(NOW + 40 * MIN);
    r.w.pushChange({ deviceId: 'm1', capabilityId: 'meter_power', value: 0.5 });
    expect(r.header()).toEqual(['66.0kWh | This week']);
    r.w.pushChange({ deviceId: 'other', capabilityId: 'meter_power', value: 1 });
    expect(r.header()).toEqual(['66.0kWh | This week']);
  });

  it('keeps live totals newer than a refreshed history', () => {
    const r = widget({ period: 'thisWeek' }, [meter(monday - 24 * HOUR, NOW)]);
    const total = (NOW - (monday - 24 * HOUR)) / HOUR;
    vi.setSystemTime(NOW + 30 * MIN);
    r.w.pushChange({ deviceId: 'm1', capabilityId: 'meter_power', value: total + 2 });
    r.w.setState([meter(monday - 24 * HOUR, NOW)]); // a history cached from before; its value now is the older one
    expect(r.header()).toEqual(['65.5kWh | This week']);
  });

  it('keeps its count when a daily reset leaves a rolling window', () => {
    // An energy-today meter, 1 kWh an hour from each midnight, over the last 24 hours.
    const daily = (now: number) => {
      const h = (t: number) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };
      const samples = [];
      for (let t = now - 24 * HOUR - 10 * MIN; t < now; t += 5 * MIN) samples.push({ t, w: h(t + 2.5 * MIN), step: 5 * MIN });
      return { ...meter(now - DAY_MS, now), value: h(now), ...meterPointsOf(samples) };
    };
    const at = new Date('2026-11-12T00:05:00').getTime();
    vi.setSystemTime(at);
    const r = widget({ period: '24h' }, [daily(at)]);
    for (let m = 1; m <= 15; m++) {
      vi.setSystemTime(at + m * MIN);
      r.w.pushChange({ deviceId: 'm1', capabilityId: 'meter_power', value: (5 + m) / 60 });
      if (m % 5 === 0) r.w.setState([daily(at + m * MIN)]);
      expect(parseFloat(r.header()[0])).toBeLessThan(24.6);
      expect(parseFloat(r.header()[0])).toBeGreaterThan(23.4);
    }
  });
});

describe('a month against the one before', () => {
  const oct1 = new Date('2026-10-01T00:00:00').getTime();
  const sep1 = new Date('2026-09-01T00:00:00').getTime();
  const state = () => [meter(oct1 - 24 * HOUR, NOW), { ...meter(sep1 - 24 * HOUR, oct1 + 24 * HOUR, 2), value: 9999 }];

  it("puts the month before beside each day, paired by date, and both totals on top", () => {
    const r = widget({ period: 'thisMonth', compare: true }, state());
    expect(r.heights()).toHaveLength(28); // 1–28 October
    expect(r.heights('.series-bars.prev')).toHaveLength(30); // 1–30 September, in the first 30 slots
    // The 25th was an hour longer: summer time ended.
    expect(r.heights()[24] / r.heights()[23]).toBeCloseTo(25 / 24, 2);
    expect(r.header()).toEqual(['664.5kWh | This month', '1,440kWh | Last month']);
    expect(r.all('.ew-chip').map(c => c.textContent)).toEqual(['Meter · Energy – kWh', 'Last month']);
    expect(r.q('.ew-header')!.classList.contains('one')).toBe(false);
  });

  it('shows both days of a tapped slot', () => {
    const r = widget({ period: 'thisMonth', compare: true }, state());
    r.tap(2, 31);
    expect(r.header()).toEqual([`24.0kWh | ${day('2026-10-03T12:00')}`, `48.0kWh | ${day('2026-09-03T12:00')}`]);
    r.tap(30, 31); // the 31st: no day of it yet, nor in September
    expect(r.header()).toEqual(['664.5kWh | This month', '1,440kWh | Last month']);
  });
});

describe('a year', () => {
  it('draws a bar per month, named by month (narrow names where short ones would crowd)', () => {
    const jan1 = new Date('2026-01-01T00:00:00').getTime();
    const points: [number, number][] = [];
    for (let t = jan1 + 3 * HOUR; t < NOW; t += 6 * HOUR) points.push([t, (t - jan1) / HOUR]);
    const r = widget({ period: 'thisYear' }, [{ ...meter(jan1, NOW), points }]);
    const h = r.heights();
    expect(h).toHaveLength(10); // January to October
    expect(h[1] / h[0]).toBeCloseTo(28 / 31, 2); // February is shorter
    const months = [...r.root.querySelectorAll('svg text')].map(t => t.textContent).slice(-12);
    expect(months.join('')).toBe('JFMAMJJASOND');
    r.tap(1, 12);
    expect(r.header()[0]).toBe('672.0kWh | February');
  });
});

describe('a day', () => {
  it('draws an hour a bar, labelled 6:00, 12:00 and 18:00', () => {
    const midnight = new Date('2026-10-28T00:00:00').getTime();
    const r = widget({ period: 'today' }, [meter(midnight - HOUR, NOW)]);
    expect(r.heights()).toHaveLength(16); // 00:00 up to 15:30
    expect([...r.root.querySelectorAll('svg text')].map(t => t.textContent)).toEqual(expect.arrayContaining(['6:00', '12:00', '18:00']));
    r.tap(13, 24);
    expect(r.header()).toEqual(['1.00kWh | 13:00–14:00']);
  });
});

describe('states', () => {
  it('says when the meter is gone, or has no history yet', () => {
    const gone = widget({ period: 'thisWeek' }, [{ deviceId: 'm1', capabilityId: 'meter_power', missing: true }]);
    expect(gone.header()).toEqual(['– | Unavailable']);
    expect(gone.q('.ew-chip')!.textContent).toBe('Unavailable');
    expect(gone.shown(gone.q('svg'))).toBe(false);
    const empty = widget({ period: 'thisWeek', title: 'Heat pump' }, [{ ...meter(monday, monday), points: [] }]);
    expect(empty.q('.tt-note')!.textContent).toBe('No history yet.');
    expect(empty.q('.ew-chip')!.textContent).toBe('Heat pump – kWh');
  });

  it('has no header without showHeader, and a message in place of the chart', () => {
    const r = widget({ period: 'thisWeek', showHeader: false }, [meter(monday, NOW)]);
    expect(r.shown(r.q('.ew-header'))).toBe(false);
    r.w.setMessage('Could not load the chart.', true);
    expect(r.shown(r.q('.tt-transient'))).toBe(true);
    expect(r.shown(r.q('svg'))).toBe(true);
    vi.advanceTimersByTime(8100);
    expect(r.shown(r.q('.tt-transient'))).toBe(false);
    r.w.setMessage('Pick a value that counts up in the widget settings.');
    expect(r.q('.ew-message')!.textContent).toBe('Pick a value that counts up in the widget settings.');
    expect(r.shown(r.q('.tt-chart'))).toBe(false);
  });

  it("colours itself by the colour setting, and strengthens it with Vivid", () => {
    const r = widget({ period: 'thisWeek', color: 'purple', colorStyle: 'deep' }, [meter(monday, NOW)]);
    expect(r.root.dataset.wkColor).toBe('purple');
    expect(r.root.classList.contains('wk-deep')).toBe(true);
  });
});

describe('mount', () => {
  async function requested(settings: Record<string, unknown>) {
    const api = vi.fn(async () => ({ current: { missing: true }, language: 'en' }));
    const Homey = { getSettings: () => settings, api, on: () => {}, ready: () => {}, setHeight: () => {}, __: (k: string) => k };
    const root = document.createElement('div');
    document.body.append(root);
    win.mountTotalsWidget(Homey, { root, frame: root });
    await vi.advanceTimersByTimeAsync(0);
    return { api, root, url: api.mock.calls.length ? decodeURIComponent((api.mock.calls[0] as any)[1]) : null };
  }

  it("asks for the meter's running total over the period, and the one before with compare", async () => {
    const month = (back: number) => {
      const w = win.WidgetkeeperKit.timeSpan('thisMonth', Date.now(), back);
      return `m1:meter_power~1mo!~${w.from}~${Math.ceil(w.end)}~month~use`;
    };
    expect((await requested({ slot: { id: 'm1:meter_power' }, count: 1, span: 'calMonths', compare: true })).url)
      .toMatch(new RegExp(`^/state\\?charts=${month(0)},${month(1)}(&|$)`));
    // Missing: this week. A span stored before the count and unit existed is used as it was.
    expect((await requested({ slot: { id: 'm1:meter_power' } })).url).toMatch(/^\/state\?charts=m1:meter_power~1w!~\d+~\d+~week~use(&|$)/);
    expect((await requested({ slot: { id: 'm1:meter_power' }, span: 'lastMonth' })).url).toMatch(/^\/state\?charts=m1:meter_power~lastMonth~\d+~\d+~month~use(&|$)/);
    expect((await requested({ slot: { id: 'm1:meter_power' }, count: 30, span: 'days' })).url).toMatch(/^\/state\?charts=m1:meter_power~30d~\d+~\d+~~use(&|$)/);
  });

  it('asks for a value without one', async () => {
    const r = await requested({ slot: null });
    expect(r.api).not.toHaveBeenCalled();
    expect(r.root.textContent).toContain('Pick a value that counts up in the widget settings.');
  });
});

describe('cost (Show: Cost, 1.2.0)', () => {
  const midnight = new Date('2026-10-28T00:00:00').getTime();
  /** Today's hours at 2 kr until noon and 3 kr after, as `/state`'s prices. */
  const prices = (extra: Record<string, unknown> = {}) => ({
    currency: 'DKK', fixed: null, missing: 0, pending: 0,
    hours: Array.from({ length: 24 }, (_, i) => [midnight + i * HOUR, i < 12 ? 2 : 3]),
    ...extra,
  });
  function costWidget(opts: Record<string, unknown>, state: any[], p: unknown = prices()) {
    const r = widget({ period: 'today', show: 'cost', ...opts }, []);
    r.w.setState(state, 'en', p);
    return r;
  }

  it("prices each hour's use at that hour's price, in the currency", () => {
    // 1 kWh an hour since midnight: 12 h at 2 kr, 3.5 h at 3 kr.
    const r = costWidget({}, [meter(midnight, NOW)]);
    expect(r.header()).toEqual(['34.50kr. | Today']);
    expect(r.q('.ew-chip')!.textContent).toBe('Meter · Energy – kr');
    const h = r.heights();
    expect(h).toHaveLength(16);
    expect(h[12] / h[0]).toBeCloseTo(1.5, 2);
    expect(r.shown(r.q('.tt-note'))).toBe(false);
    // A tapped hour: its cost.
    r.tap(13, 24);
    expect(r.header()[0]).toMatch(/^3\.00kr\. \| /);
  });

  it('prices both hours of the one that comes twice when summer time ends', () => {
    // 25 October: 02:00 comes at 00:00Z and again at 01:00Z, at 1 and 3 kr; the other hours are free.
    const day = new Date('2026-10-25T00:00:00').getTime();
    vi.setSystemTime(new Date('2026-10-25T12:00:00').getTime());
    const hours = Array.from({ length: 25 }, (_, i) => [day + i * HOUR, i === 2 ? 1 : i === 3 ? 3 : 0]);
    expect(costWidget({}, [{ ...meter(day, Date.now()), value: 13 }], prices({ hours })).header()).toEqual(['4.00kr. | Today']);
  });

  it('scales Wh and MWh to kWh, and needs energy', () => {
    expect(costWidget({}, [meter(midnight, NOW, 1000, { capability: { ...cap, units: 'Wh' } })]).header()).toEqual(['34.50kr. | Today']);
    const r = costWidget({}, [meter(midnight, NOW, 1, { capability: { ...cap, units: 'm³' } })]);
    expect(r.q('.tt-note')!.textContent).toBe('Cost needs a value in kWh, Wh or MWh.');
  });

  it('a fixed price prices every hour', () => {
    expect(costWidget({}, [meter(midnight, NOW)], prices({ fixed: 2, hours: [] })).header()).toEqual(['31.00kr. | Today']);
  });

  it('says when some hours have no price, and counts the others', () => {
    const p = prices();
    p.hours = p.hours.filter(([t]) => t !== midnight + 13 * HOUR);
    const r = costWidget({}, [meter(midnight, NOW)], p);
    expect(r.header()).toEqual(['31.50kr. | Today']);
    expect(r.q('.tt-note')!.textContent).toBe('Some hours have no price.');
    expect(r.shown(r.q('.tt-note'))).toBe(true);
  });

  it('says while prices are being read, when there are none, and when they could not be read', () => {
    expect(costWidget({}, [meter(midnight, NOW)], prices({ pending: 4 })).q('.tt-note')!.textContent).toBe('Reading prices…');
    const none = costWidget({}, [meter(midnight, NOW)], prices({ hours: [] }));
    expect(none.q('.tt-note')!.textContent).toBe('No electricity prices in Homey Energy for this period.');
    expect(costWidget({}, [meter(midnight, NOW)], null).q('.tt-note')!.textContent).toBe('Could not read the electricity prices.');
  });

  it('asks for the prices over both periods with compare', () => {
    const r = widget({ period: 'today', show: 'cost', compare: true }, []);
    expect(r.w.priceSpan()).toBe(`${midnight - 24 * HOUR}~${NOW}`);
    expect(widget({ period: 'today' }, []).w.priceSpan()).toBeNull();
  });

  it('the mount asks for prices and again in 10 s while some are still coming', async () => {
    const api = vi.fn(async () => ({ charts: [meter(midnight, NOW)], language: 'en', prices: prices({ pending: 2 }) }));
    const Homey = { getSettings: () => ({ slot: { id: 'm1:meter_power' }, count: 1, span: 'calDays', show: 'cost' }), api, on: () => {}, ready: () => {}, setHeight: () => {}, __: (k: string) => k };
    const root = document.createElement('div');
    document.body.append(root);
    win.mountTotalsWidget(Homey, { root, frame: root });
    await vi.advanceTimersByTimeAsync(0);
    expect(decodeURIComponent((api.mock.calls[0] as any)[1])).toMatch(new RegExp(`&prices=${midnight}~${NOW}(&|$)`));
    // The /state requests (the app's time format is asked once too).
    const states = () => api.mock.calls.filter(c => String((c as any)[1]).startsWith('/state')).length;
    await vi.advanceTimersByTimeAsync(10e3);
    expect(states()).toBe(2);
    api.mockResolvedValue({ charts: [meter(midnight, NOW)], language: 'en', prices: prices() });
    await vi.advanceTimersByTimeAsync(10e3);
    expect(states()).toBe(3);
    await vi.advanceTimersByTimeAsync(60e3);
    expect(states()).toBe(3);
  });
});

describe('the Legend setting (1.3.0)', () => {
  it('is above by default, or under the drawing, whose top moves up', () => {
    const above = widget({}, [meter(monday, Date.now())]);
    expect([...above.q('.tt-chart')!.children].map(e => e.tagName.toLowerCase())[0]).toBe('div');
    const below = widget({ legend: 'below' }, [meter(monday, Date.now())]);
    expect(below.q('.ew-frame')!.classList.contains('legend-below')).toBe(true);
    const order = [...below.q('.tt-chart')!.children];
    expect(order.findIndex(e => e.classList.contains('ew-chips'))).toBeGreaterThan(order.findIndex(e => e.tagName.toLowerCase() === 'svg'));
    expect(Number(below.q('svg')!.getAttribute('height'))).toBeLessThan(Number(above.q('svg')!.getAttribute('height')));
  });

  it('hidden shows no chips, and a missing value says why in the note', () => {
    const hidden = widget({ legend: 'hidden' }, [meter(monday, Date.now())]);
    for (const c of hidden.all('.ew-chips')) expect(c.style.display).toBe('none');
    expect(hidden.q('svg')!.style.display).not.toBe('none');
    const gone = widget({ legend: 'hidden' }, [{ deviceId: 'm1', capabilityId: 'c', missing: true }]);
    expect(gone.q('.tt-note')!.style.display).not.toBe('none');
    expect(gone.q('.tt-note')!.textContent).toBe('Unavailable');
  });
});

describe('the Chart height setting (1.3.0)', () => {
  it('makes the plot lower or taller; normal and a missing setting keep it', () => {
    const height = (plotHeight?: string) => Number((widget({ plotHeight }, [meter(monday, Date.now())])).q('svg')!.getAttribute('height'));
    expect(height('normal')).toBe(height());
    expect(height('small')).toBeLessThan(height());
    expect(height('tall')).toBeGreaterThan(height());
  });
});
