import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock, memoryStorage, realtimeDevice } from './helpers/fakeHomey.js';
import HeatmapService from '../lib/HeatmapService.js';
import ValueService from '../lib/ValueService.js';

vi.mock('homey-api', () => homeyApiMock);

const MINUTE = 60e3;
const SLOT = 'd1:measure_temperature';

beforeEach(() => { vi.useFakeTimers({ now: Date.parse('2026-12-22T12:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); });

function values(caps: Record<string, any> = { measure_temperature: { type: 'number', value: 20, units: '°C' } }) {
  const device = realtimeDevice({ capabilitiesObj: caps });
  const api = fakeApi();
  api.devices.getDevice = vi.fn(async () => device.read()) as any;
  const homey = fakeHomey(api);
  const debug = vi.fn();
  const service = new ValueService(homey, () => {}, debug);
  service.start();
  const sent = () => homey.api.realtime.mock.calls.filter((c: any[]) => c[0] === 'values:state').map((c: any[]) => c[1].value);
  return { device, api, service, debug, sent, reads: () => (api.devices.getDevice as any).mock.calls.length };
}

describe('a tracked device\'s realtime subscription', () => {
  it('is made once and left alone while it works', async () => {
    const { device, service, sent, reads } = values();
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    device.report('measure_temperature', 21);
    expect(sent()).toEqual([21]);
    expect(device.subscribes).toBe(1);
    expect(reads()).toBe(1);
    await service.stop();
  });

  it('is tried again after it failed, and brings in what changed meanwhile', async () => {
    const { device, service, debug, sent, reads } = values();
    device.failSubscribes = 2;
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(1000);
    device.report('measure_temperature', 21);
    expect(sent()).toEqual([]);
    await vi.advanceTimersByTimeAsync(3 * MINUTE);
    expect(sent()).toEqual([21]);
    device.report('measure_temperature', 22);
    expect(sent()).toEqual([21, 22]);
    expect(device.subscribes).toBe(3);
    expect(reads()).toBe(2);
    expect(debug.mock.calls.filter(c => String(c[0]).startsWith('Could not subscribe'))).toHaveLength(1);
    await service.stop();
  });

  it('that came up late brings in a change made since the first read', async () => {
    const { device, service, sent, reads } = values();
    device.subscribeTime = 2000; // the socket's handshake, just after the app's start
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(1000);
    device.report('measure_temperature', 25);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent()).toEqual([25]);
    expect(reads()).toBe(2);
    await service.stop();
  });

  it('lost with the socket is restored by homey-api, with what changed meanwhile', async () => {
    const { device, service, sent } = values();
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(100);
    device.drop();
    device.report('measure_temperature', 23);
    device.restore();
    await vi.advanceTimersByTimeAsync(100);
    expect(sent()).toEqual([23]);
    expect(device.subscribes).toBe(2);
    await service.stop();
  });

  it('is made again when homey-api\'s only try to restore it failed', async () => {
    const { device, service, sent } = values();
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(100);
    device.drop();
    device.failSubscribes = 1;
    device.restore();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    device.report('measure_temperature', 24);
    expect(sent()).toEqual([24]);
    await service.stop();
  });

  it('isn\'t tried again once the device is no longer tracked', async () => {
    const { device, service } = values();
    device.failSubscribes = 1000;
    await service.getState([SLOT]);
    await vi.advanceTimersByTimeAsync(20 * MINUTE); // no request for 10 min
    const { subscribes } = device;
    expect(subscribes).toBeGreaterThan(5);
    await vi.advanceTimersByTimeAsync(20 * MINUTE);
    expect(device.subscribes).toBe(subscribes);
    await service.stop();
  });

  it('tries at most four devices at a time', async () => {
    const devices = Array.from({ length: 12 }, (_, i) => realtimeDevice({ id: `d${i}`, capabilitiesObj: { onoff: { type: 'boolean', value: false } } }));
    for (const d of devices) d.failSubscribes = 1;
    const api = fakeApi();
    api.devices.getDevice = vi.fn(async ({ id }: { id: string }) => devices.find(d => d.id === id)!.read()) as any;
    const service = new ValueService(fakeHomey(api), () => {}, () => {});
    service.start();
    await service.getState(devices.map(d => `${d.id}:onoff`));
    await vi.advanceTimersByTimeAsync(1000);
    for (const d of devices) d.subscribeTime = 5000;
    await vi.advanceTimersByTimeAsync(MINUTE - 1000);
    expect(devices.reduce((n, d) => n + d.subscribes, 0)).toBe(12 + 4);
    await vi.advanceTimersByTimeAsync(20e3);
    expect(devices.map(d => d.subscribes)).toEqual(devices.map(() => 2));
    await service.stop();
  });
});

describe('a recorded boolean\'s subscription', () => {
  it('is tried again after it failed, with what changed meanwhile', async () => {
    const device = realtimeDevice({ name: 'Door', capabilitiesObj: { alarm_contact: { type: 'boolean', value: false, insights: true } } });
    device.failSubscribes = 1;
    const api = fakeApi();
    api.devices.getDevice = vi.fn(async () => device.read()) as any;
    const now = Date.now();
    const storage = memoryStorage(JSON.stringify({ 'd1:alarm_contact': { deviceId: 'd1', capabilityId: 'alarm_contact', lastRequested: now, changes: [[now - 3600e3, 0]] } }));
    const log = vi.fn();
    const service = new HeatmapService(fakeHomey(api), log, () => {}, storage);
    service.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(service.describe().recorded[0].subscribed).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^Could not subscribe to Door/), expect.anything());
    device.report('alarm_contact', true);
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    expect(service.describe().recorded[0]).toMatchObject({ subscribed: true, changes: 2 });
    device.report('alarm_contact', false);
    expect(service.describe().recorded[0].changes).toBe(3);
    await service.stop();
  });

  it('has Insights fill in what it missed, for Adaptive Shortcuts too', async () => {
    const device = realtimeDevice({ name: 'Lamp', capabilitiesObj: { onoff: { type: 'boolean', value: false, insights: true } } });
    device.failSubscribes = 1;
    const api = fakeApi();
    api.devices.getDevice = vi.fn(async () => device.read()) as any;
    const service = new HeatmapService(fakeHomey(api), () => {}, () => {}, memoryStorage());
    service.start();
    const ask = () => service.getChanges('d1', 'onoff', 0, { once: true });
    await ask();
    await vi.advanceTimersByTimeAsync(10 * MINUTE); // subscribed again after a minute
    await ask();
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    await ask(); // recorded as they come
    expect(api.insights.getLogEntries).toHaveBeenCalledTimes(2);
    await service.stop();
  });
});
