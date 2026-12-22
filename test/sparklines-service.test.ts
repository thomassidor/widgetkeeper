import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeDevice, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import SparklineService, { calendarWindow, downsample, historyTtl, MAX_METER_POINTS, MAX_POINTS, meterPointsOf, sparkCaps, spanOf } from '../lib/SparklineService.js';
import { runningTotal } from '../lib/series.js';
import ValueService, { VALUES_STATE_EVENT } from '../lib/ValueService.js';
import sparklinesApi from '../widgets/sparklines/api.js';

vi.mock('homey-api', () => homeyApiMock);

const NOW = Date.parse('2026-10-06T12:00:00Z');
const HOUR = 3600e3;

const sensor = () => fakeDevice({
  id: 'sensor', name: 'Stue', zone: 'z1',
  caps: {
    measure_temperature: { type: 'number', value: 21.5, title: 'Temperature', units: '°C', decimals: 1, insights: true },
    measure_humidity: { type: 'number', value: 48, title: 'Humidity', units: '%', insights: true },
    target_temperature: { type: 'number', value: 20, title: 'Target', units: '°C' },
    alarm_motion: { type: 'boolean', value: false, title: 'Motion', insights: true },
  },
});

/** One log entry a minute over the last 24 hours, rising 0.01 a minute from 20. */
function entries({ resolution }: { resolution: string }) {
  const values = [];
  for (let i = 24 * 60; i > 0; i--) values.push({ t: new Date(NOW - i * 60e3).toISOString(), v: 20 + (24 * 60 - i) / 100 });
  return { values, resolution, step: 60e3 };
}

function setup(logEntries: (args: any) => unknown = entries) {
  const devices = [sensor()];
  const api = fakeApi({ devices, zones: { z1: { name: 'Living room' } }, logEntries });
  const homey = fakeHomey(api);
  const values = new ValueService(homey, () => {});
  const service = new SparklineService(homey, values, () => {});
  return { homey, api, service, devices };
}

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

/** A sensor as an older Homey Pro (2016–2019) sends it through homey-api's V2 API: no `insights` on its capabilities. */
const v2Sensor = () => fakeDevice({
  id: 'old', name: 'Kelder', zone: 'z1',
  caps: {
    measure_temperature: { type: 'number', value: 12.5, title: 'Temperatuur', units: '°C', decimals: 1 },
    alarm_motion: { type: 'boolean', value: false, title: 'Beweging' },
    button: { type: 'string', value: null, title: 'Knop' },
  },
});

describe('sparkCaps', () => {
  it('keeps the numbers Homey logs in Insights', () => {
    expect(sparkCaps(sensor())).toEqual(['measure_temperature', 'measure_humidity']);
  });

  it('keeps every number of a device whose capabilities say nothing about Insights (an older Homey Pro)', () => {
    expect(sparkCaps(v2Sensor())).toEqual(['measure_temperature']);
  });
});

describe('spanOf', () => {
  it('falls back to 24 hours', () => {
    expect(spanOf('7d')).toBe('7d');
    expect(spanOf(undefined)).toBe('24h');
    expect(spanOf('2y')).toBe('24h');
    expect(spanOf('today')).toBe('today');
    expect(spanOf('yesterday')).toBe('yesterday');
    for (const span of ['thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisYear', 'lastYear']) expect(spanOf(span)).toBe(span);
  });
});

describe('calendarWindow', () => {
  it("is the log's own day, up to now at the latest", () => {
    // Homey's `today` (2026-10-23): start at the local midnight, end the next 5-min mark after now.
    const midnight = NOW - 14 * HOUR;
    expect(calendarWindow({ start: new Date(midnight).toISOString(), end: new Date(NOW + 5 * 60e3).toISOString() }, NOW, 24 * HOUR))
      .toEqual({ to: NOW, ms: 14 * HOUR });
    // `yesterday`: ends a step past the next midnight.
    const y = midnight - 24 * HOUR;
    expect(calendarWindow({ start: new Date(y).toISOString(), end: new Date(midnight + 5 * 60e3).toISOString() }, NOW, 24 * HOUR))
      .toEqual({ to: midnight + 5 * 60e3, ms: 24 * HOUR + 5 * 60e3 });
  });

  it("is the log's own week, month or year", () => {
    // Homey's `lastMonth` (2026-10-27): 6-hour buckets on UTC's hours, from the one holding the local 1 September.
    expect(calendarWindow({ start: '2026-08-31T18:00:00.000Z', end: '2026-10-01T00:00:00.000Z' }, NOW, 31 * 24 * HOUR))
      .toEqual({ to: Date.parse('2026-10-01T00:00:00.000Z'), ms: (30 * 24 + 6) * HOUR });
    // `thisMonth`: up to now.
    expect(calendarWindow({ start: '2026-09-30T18:00:00.000Z', end: '2026-10-06T18:00:00.000Z' }, NOW, 31 * 24 * HOUR))
      .toEqual({ to: NOW, ms: NOW - Date.parse('2026-09-30T18:00:00.000Z') });
  });

  it('falls back to the last 24 hours without a start', () => {
    expect(calendarWindow({ values: [] }, NOW, 24 * HOUR)).toEqual({ to: NOW, ms: 24 * HOUR });
  });
});

describe('historyTtl', () => {
  const FIVE_MIN = 5 * 60e3;

  it('keeps a finished period until the one after it could end', () => {
    // `lastMonth` (September) read on 6 October: its log ends with the 6 hours holding the local 1 October.
    const res = { end: '2026-10-01T00:00:00.000Z' };
    expect(historyTtl('lastMonth', res, NOW)).toBe(Date.parse('2026-09-30T18:00:00.000Z') + 28 * 24 * HOUR - HOUR - NOW);
    // `yesterday`, ends a step past midnight: until 23:00, an hour short for a DST day.
    const midnight = NOW - 14 * HOUR;
    expect(historyTtl('yesterday', { end: new Date(midnight + FIVE_MIN).toISOString() }, NOW)).toBe(9 * HOUR);
  });

  it('reads again in 5 minutes while the log may still be completing, or close to the next period', () => {
    expect(historyTtl('lastMonth', { end: new Date(NOW - HOUR).toISOString() }, NOW)).toBe(FIVE_MIN);
    expect(historyTtl('yesterday', { end: new Date(NOW - 23 * HOUR + FIVE_MIN).toISOString() }, NOW)).toBe(FIVE_MIN);
    expect(historyTtl('thisMonth', { end: '2026-10-01T00:00:00.000Z' }, NOW)).toBe(FIVE_MIN);
    expect(historyTtl('lastWeek', { values: [] }, NOW)).toBe(FIVE_MIN);
  });
});

describe('downsample', () => {
  it('averages into at most 120 points at the bucket middles, carrying the last value over gaps', () => {
    const res = { values: [{ t: NOW - 50 * 60e3, v: 1 }, { t: NOW - 49 * 60e3, v: 3 }, { t: NOW - 10 * 60e3, v: 5 }] };
    const points = downsample(res, NOW, HOUR);
    // Buckets are 30 s; the first 20 minutes (40 buckets) have no value yet.
    expect(points).toHaveLength(MAX_POINTS - 20);
    expect(points[0]).toEqual([NOW - 50 * 60e3 + 15e3, 1]);
    expect(points[2]).toEqual([NOW - 49 * 60e3 + 15e3, 3]);
    expect(points[3][1]).toBe(3);
    expect(points[points.length - 1]).toEqual([NOW - 15e3, 5]);
  });

  it('makes no bucket shorter than the log step', () => {
    const values = Array.from({ length: 72 }, (_, i) => ({ t: NOW - (72 - i) * HOUR, v: i }));
    const points = downsample({ values }, NOW, 48 * HOUR, HOUR);
    expect(points).toHaveLength(48);
    expect(points[0]).toEqual([NOW - 48 * HOUR + HOUR / 2, 24]);
    expect(points[47]).toEqual([NOW - HOUR / 2, 71]);
  });

  it("keeps each entry of an hourly log at its own hour, wherever the span ends", () => {
    // A week of hourly averages up to the running hour, 3000 from 17:00 to 18:00 in Copenhagen (15:00Z).
    const hour = (t: number) => new Date(t).getUTCHours();
    for (const minutes of [5, 10, 45]) {
      const now = NOW + minutes * 60e3;
      const values = Array.from({ length: 169 }, (_, i) => NOW - (168 - i) * HOUR).map(t => ({ t, v: hour(t) === 15 ? 3000 : 100 }));
      const points = downsample({ values, step: HOUR }, now, 7 * 24 * HOUR, HOUR, 'Europe/Copenhagen');
      expect(points).toHaveLength(169); // the first and last hours cut to the span
      expect(points.every(([t, v]) => (hour(t) === 15) === (v === 3000))).toBe(true);
      expect(points[1][0]).toBe(NOW - 166.5 * HOUR);
      expect(points[168][0]).toBe(NOW + minutes * 30e3); // the running hour, so far
    }
  });

  it("keeps a 6-hour log's averages in their own days", () => {
    // Homey's 6 hours run on UTC's, 01–07, 07–13 … in Copenhagen in winter.
    const now = Date.parse('2026-11-20T10:30:00Z'), last = Date.parse('2026-11-20T06:00:00Z');
    const cold = Date.parse('2026-11-05T00:00:00Z');
    const values = Array.from({ length: 125 }, (_, i) => last - (124 - i) * 6 * HOUR).map(t => ({ t, v: t === cold ? -10 : 5 }));
    const points = downsample({ values, step: 6 * HOUR }, now, 30 * 24 * HOUR, 6 * HOUR, 'Europe/Copenhagen');
    expect(points.filter(p => p[1] < 0)).toEqual([[cold + 3 * HOUR, -10]]);
  });

  it('averages whole steps from midnight when there are more entries than points', () => {
    // 5-minute entries over 24 hours: 10 minutes a point, so an hour holds six.
    const now = NOW + 3 * 60e3;
    const values = Array.from({ length: 289 }, (_, i) => ({ t: NOW - (288 - i) * 5 * 60e3, v: i % 2 }));
    const points = downsample({ values, step: 5 * 60e3 }, now, 24 * HOUR, 5 * 60e3, 'Europe/Copenhagen');
    expect(points).toHaveLength(145);
    expect(points[1]).toEqual([NOW - 24 * HOUR + 15 * 60e3, 0.5]);
  });

  it('drops null entries', () => {
    expect(downsample({ values: [{ t: NOW - 60e3, v: null }] }, NOW, HOUR)).toEqual([]);
  });
});

describe('listSlots', () => {
  it('lists every logged number as Device · Capability, with zone and units', async () => {
    const { service } = setup();
    expect((await service.listSlots('')).map(({ image, ...row }) => row)).toEqual([
      { name: 'None', id: 'none' },
      { name: 'Stue · Humidity', description: 'Living room · 48%', id: 'sensor:measure_humidity' },
      { name: 'Stue · Temperature', description: 'Living room · 21.5°C', id: 'sensor:measure_temperature' },
    ]);
    expect((await service.listSlots('temp')).map(i => i.id)).toEqual(['sensor:measure_temperature']);
  });

  it("lists an older Homey Pro's numbers, which come without `insights` (a user's report, 2026-11-01)", async () => {
    const api = fakeApi({ devices: [sensor(), v2Sensor()], zones: { z1: { name: 'Living room' } }, logEntries: entries });
    const homey = fakeHomey(api);
    const service = new SparklineService(homey, new ValueService(homey, () => {}), () => {});
    expect((await service.listSlots('')).map(i => i.id)).toEqual(['none', 'old:measure_temperature', 'sensor:measure_humidity', 'sensor:measure_temperature']);
    expect((await service.listSlots('', 'boolean')).map(i => i.id)).toEqual(['none', 'old:alarm_motion', 'sensor:alarm_motion']);
  });

  it("lists the meters first for a value that counts up (Chart · Totals')", async () => {
    const meter = fakeDevice({
      id: 'meter', name: 'Zähler', zone: 'z1',
      caps: { meter_power: { type: 'number', value: 1234, title: 'Energy', units: 'kWh', insights: true } },
    });
    const api = fakeApi({ devices: [sensor(), meter], zones: { z1: { name: 'Living room' } }, logEntries: entries });
    const homey = fakeHomey(api);
    const service = new SparklineService(homey, new ValueService(homey, () => {}), () => {});
    expect((await service.listSlots('', 'counter')).map(i => i.id)).toEqual(['none', 'meter:meter_power', 'sensor:measure_humidity', 'sensor:measure_temperature']);
    expect((await service.listSlots('')).map(i => i.id)).toEqual(['none', 'sensor:measure_humidity', 'sensor:measure_temperature', 'meter:meter_power']);
  });
});

describe('getState', () => {
  it("returns Device Values' state with the history, in order, missing slots marked", async () => {
    const { service } = setup();
    const state = await service.getState(['sensor:measure_temperature', 'nope:measure_power', 'bad'], '24h');
    expect(state).toHaveLength(2);
    expect(state[0]).toMatchObject({ deviceId: 'sensor', capabilityId: 'measure_temperature', name: 'Stue', value: 21.5 });
    expect(state[1]).toEqual({ deviceId: 'nope', capabilityId: 'measure_power', missing: true });
    const points = (state[0] as any).points as [number, number][];
    expect(points).toHaveLength(24 * 6); // two 5-minute steps each
    expect(points[0][1]).toBeCloseTo(20.045, 2);
    expect(points[points.length - 1][1]).toBeCloseTo(34.345, 2);
  });

  it('asks Insights for the resolution of the span', async () => {
    const { service, api } = setup();
    const calendar = ['thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisYear', 'lastYear'];
    for (const span of ['1h', '6h', '24h', 'today', 'yesterday', '2d', '3d', '5d', '7d', ...calendar, undefined]) {
      await service.getState(['sensor:measure_humidity'], span);
    }
    expect(api.insights.getLogEntries.mock.calls.map((c: any[]) => c[0].resolution))
      .toEqual(['lastHour', 'last6Hours', 'last24Hours', 'today', 'yesterday', 'last3Days', 'last7Days', ...calendar]); // 2d/3d and 5d/7d share a log
    expect(api.insights.getLogEntries.mock.calls[0][0]).toMatchObject({
      uri: 'homey:device:sensor', id: 'homey:device:sensor:measure_humidity',
    });
  });

  it("draws today over the log's day, up to now", async () => {
    const midnight = NOW - 14 * HOUR;
    const { service } = setup(args => ({ ...entries(args), start: new Date(midnight).toISOString(), end: new Date(NOW + 5 * 60e3).toISOString() }));
    const points = ((await service.getState(['sensor:measure_temperature'], 'today'))[0] as any).points as [number, number][];
    // 14 hours of 5-min log steps, from midnight on.
    expect(points).toHaveLength(14 * 12);
    expect(points[0][0]).toBe(midnight + 2.5 * 60e3);
    expect(points[points.length - 1][0]).toBe(NOW - 2.5 * 60e3);
  });

  it("draws last year over its log's year: Homey's 6-hour averages, three days a point", async () => {
    // As `lastYear` read on 2026-10-27: 1460 values from the 6 hours holding the local 1 January, a step past the year.
    const start = Date.parse('2024-12-31T18:00:00.000Z');
    const end = Date.parse('2026-01-01T00:00:00.000Z');
    const values = Array.from({ length: 1460 }, (_, i) => ({ t: new Date(start + i * 6 * HOUR).toISOString(), v: i % 4 }));
    const { service } = setup(() => ({ values, start: new Date(start).toISOString(), end: new Date(end).toISOString(), step: 6 * HOUR }));
    const points = ((await service.getState(['sensor:measure_temperature'], 'lastYear'))[0] as any).points as [number, number][];
    expect(points.length).toBeGreaterThan(120);
    expect(points.length).toBeLessThan(124);
    expect(points[0][0]).toBeGreaterThan(start);
    expect(points[points.length - 1][0]).toBeLessThan(end);
    expect(points[61][0] - points[60][0]).toBe(72 * HOUR);
    // Each three days of the four 6-hour values (0 1 2 3): their average.
    expect(points[60][1]).toBe(1.5);
  });

  it('reuses a history for 5 minutes and shares one fetch between concurrent requests', async () => {
    const { service, api } = setup();
    await Promise.all([
      service.getState(['sensor:measure_temperature'], '24h'),
      service.getState(['sensor:measure_temperature'], '24h'),
    ]);
    await service.getState(['sensor:measure_temperature'], '24h');
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60e3 + 1);
    await service.getState(['sensor:measure_temperature'], '24h');
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(2);
  });

  it('shows the value without a history when the log is unavailable', async () => {
    const { service } = setup(() => { throw new Error('Log not found'); });
    const [s] = await service.getState(['sensor:measure_temperature'], '24h');
    expect(s).toMatchObject({ value: 21.5, points: [] });
  });

  it('asks again after 30 s for a history Homey was too busy to give', async () => {
    let busy = true;
    const { service, api } = setup((args) => {
      if (busy) throw Object.assign(new Error('Too many requests.'), { statusCode: 429 });
      return entries(args);
    });
    expect((await service.getState(['sensor:measure_temperature'], '24h'))[0]).toMatchObject({ points: [] });
    busy = false;
    await service.getState(['sensor:measure_temperature'], '24h');
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30e3 + 1);
    const [s] = await service.getState(['sensor:measure_temperature'], '24h');
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(2);
    expect((s as any).points.length).toBeGreaterThan(0);
  });

  it('keeps a missing log for 5 minutes', async () => {
    const { service, api } = setup(() => { throw new Error('Not Found: LogLocal'); });
    await service.getState(['sensor:measure_temperature'], '24h');
    vi.advanceTimersByTime(60e3);
    await service.getState(['sensor:measure_temperature'], '24h');
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(1);
  });

  it('reads power from its energy_power log, as Homey logs it, and remembers that', async () => {
    const meter = fakeDevice({
      id: 'meter', name: 'Meter',
      caps: { measure_power: { type: 'number', value: 3000, title: 'Power', units: 'W', insights: true } },
    });
    const api = fakeApi({
      devices: [sensor(), meter], logEntries: entries,
      logs: [
        { id: 'homey:device:meter:energy_power', ownerUri: 'homey:device:meter', ownerId: 'energy_power' },
        { id: 'homey:device:sensor:measure_temperature', ownerUri: 'homey:device:sensor', ownerId: 'measure_temperature' },
      ],
    });
    const homey = fakeHomey(api);
    const service = new SparklineService(homey, new ValueService(homey, () => {}), () => {});
    const ids = () => api.insights.getLogEntries.mock.calls.map((c: any[]) => c[0].id);
    const [power, temp] = await service.getState(['meter:measure_power', 'sensor:measure_temperature'], '24h') as any[];
    expect(power.points).toHaveLength(24 * 6);
    expect(temp.points).toHaveLength(24 * 6);
    expect(ids().sort()).toEqual(['homey:device:meter:energy_power', 'homey:device:sensor:measure_temperature']);
    api.insights.getLogEntries.mockClear();
    vi.advanceTimersByTime(5 * 60e3 + 1);
    await service.getState(['meter:measure_power'], '1h');
    expect(ids()).toEqual(['homey:device:meter:energy_power']);
  });

  it("sends live values as Device Values' realtime events", async () => {
    const { service, homey, devices } = setup();
    await service.getState(['sensor:measure_temperature'], '24h');
    devices[0].report('measure_temperature', 22);
    expect(homey.api.realtime).toHaveBeenCalledWith(VALUES_STATE_EVENT, { deviceId: 'sensor', capabilityId: 'measure_temperature', value: 22 });
  });

  it('drops a cached history after 10 minutes without a request', async () => {
    const { service } = setup();
    service.start();
    await service.getState(['sensor:measure_temperature'], '24h');
    expect(service.describe()).toHaveLength(1);
    vi.advanceTimersByTime(12 * 60e3);
    expect(service.describe()).toHaveLength(0);
    await service.stop();
  });
});

describe('the widget API', () => {
  function apiHomey() {
    const { homey, api, service } = setup();
    homey.app = { sparklines: service, tileNames: { get: () => ({}) }, log: vi.fn(), debug: vi.fn(), error: vi.fn() };
    return { homey, api, service };
  }

  it('reads the window the widget draws, any span, as the chart widgets do (1.2.0)', async () => {
    const { homey, api, service } = apiHomey();
    const windows = vi.spyOn(service, 'getWindows');
    const from = NOW - 40 * 60e3;
    const res: any = await sparklinesApi.getState({ homey, query: { slots: 'sensor:measure_temperature,nope', window: `40m~${from}~${NOW}~` } });
    const request = { span: '40m', from, end: NOW, unit: null, use: false, window: true };
    expect(windows).toHaveBeenCalledWith([{ slot: 'sensor:measure_temperature', ...request }, { slot: 'nope', ...request }]);
    expect(api.insights.getLogEntries.mock.calls.map((c: any[]) => c[0].resolution)).toEqual(['lastHour']);
    expect(res).toMatchObject([{ deviceId: 'sensor', name: 'Stue', value: 21.5 }, { deviceId: 'nope', missing: true }]);
    expect(res[0].points.length).toBeGreaterThan(2);
    expect(res[0].points.every(([t]: number[]) => t >= from && t <= NOW)).toBe(true);
  });

  it('still answers a span from a page loaded before', async () => {
    const { homey, service } = apiHomey();
    const state = vi.spyOn(service, 'getState');
    await sparklinesApi.getState({ homey, query: { slots: 'sensor:measure_temperature', span: '6h' } });
    expect(state).toHaveBeenCalledWith(['sensor:measure_temperature'], '6h');
  });
});

describe('runningTotal', () => {
  const at = (vs: number[]) => vs.map((w, i) => ({ t: i, w }));
  const totals = (vs: number[]) => runningTotal(at(vs)).totals.map(s => s.w);

  it('follows a value that only counts up', () => {
    expect(totals([100, 101, 103, 103, 110])).toEqual([100, 101, 103, 103, 110]);
    expect(runningTotal(at([100, 110])).meter).toEqual({ offset: 0, high: 110 });
  });

  it('counts on across a reset', () => {
    expect(totals([700, 750, 800, 4, 30])).toEqual([700, 750, 800, 804, 830]);
    expect(runningTotal(at([700, 800, 4, 30])).meter).toEqual({ offset: 800, high: 30 });
  });

  it('leaves out a step averaged across a reset', () => {
    // The step holding the reset averages 800 before it and 0–10 after: under half (380) it's left out, over half it holds.
    expect(runningTotal(at([795, 800, 380, 8, 20])).totals).toEqual([{ t: 0, w: 795 }, { t: 1, w: 800 }, { t: 3, w: 808 }, { t: 4, w: 820 }]);
    expect(totals([795, 800, 420, 8, 20])).toEqual([795, 800, 800, 808, 820]);
  });

  it('leaves out the newest step too when the value now shows the reset was inside it', () => {
    const run = (vs: number[], current: number) => runningTotal(at(vs), current);
    expect(run([9, 10, 4], 0.02).meter).toEqual({ offset: 0, high: 10 });
    expect(run([9, 10, 4], 0.02).totals).toHaveLength(2);
    expect(run([9, 10, 4], 4.1).meter).toEqual({ offset: 10, high: 4 });
  });

  it("holds the total through a dip, so it isn't counted twice", () => {
    expect(totals([100, 99.5, 100, 101])).toEqual([100, 100, 100, 101]);
  });

  it('is empty without samples', () => {
    expect(runningTotal([])).toEqual({ totals: [], meter: { offset: 0, high: null } });
  });
});

describe('meterPointsOf', () => {
  const at = (values: { t: string, v: number }[], step: number) => values.map(e => ({ t: Date.parse(e.t), w: e.v, step }));

  it("puts each entry at its step's middle and averages runs beyond the most points", () => {
    const values = Array.from({ length: 1000 }, (_, i) => ({ t: new Date(NOW + i * HOUR).toISOString(), v: i }));
    const { points } = meterPointsOf(at(values, HOUR));
    expect(points).toHaveLength(Math.ceil(1000 / 3));
    expect(points.length).toBeLessThanOrEqual(MAX_METER_POINTS);
    // Runs of three entries (0–2, 3–5 …): the middle one's middle.
    expect(points[0]).toEqual([NOW + HOUR + HOUR / 2, 1]);
    expect(points[1]).toEqual([NOW + 4 * HOUR + HOUR / 2, 4]);
    expect(meterPointsOf(at(values.slice(0, 3), HOUR)).points.map(p => p[0]))
      .toEqual([0, 1, 2].map(i => NOW + i * HOUR + HOUR / 2));
  });

  it("puts each entry at its own log's step middle", () => {
    // Homey's thisWeek came in 5-minute steps (2026-10-27), whatever the table says.
    expect(meterPointsOf(at([{ t: new Date(NOW).toISOString(), v: 1 }], 5 * 60e3)).points).toEqual([[NOW + 2.5 * 60e3, 1]]);
  });
});
