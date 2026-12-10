import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeDevice, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import AdaptiveService, {
  ADAPTIVE_RESET_EVENT, ADAPTIVE_RESET_SETTING, adaptiveCandidates, changeEvents, dropBursts, hourWeight, localTime, rankCandidates,
  type AdaptiveCandidate, type AdaptiveEvent,
} from '../lib/AdaptiveService.js';
import QuickActionService from '../lib/QuickActionService.js';

vi.mock('homey-api', () => homeyApiMock);

const TZ = 'Europe/Copenhagen';
const H = 3600e3;
const D = 24 * H;
/** Wednesday 2026-12-02, at a local hour (CET, UTC+1). */
const wed = (hour: number) => Date.UTC(2026, 11, 2, hour - 1);
const iso = (t: number) => new Date(t).toISOString();

const switchable = (id: string, last: number, extra: object = {}) => fakeDevice({
  id, name: `Device ${id}`, caps: { onoff: { type: 'boolean', value: false, lastUpdated: iso(last), ...extra } }, ui: { quickAction: 'onoff' },
});

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('adaptiveCandidates', () => {
  const now = wed(12);
  it('takes settable quick actions changed in the last 14 days, newest first, not buttons, sensors or old ones', () => {
    const devices = [
      switchable('old', now - 15 * D),
      switchable('a', now - 2 * H),
      switchable('b', now - H),
      fakeDevice({ id: 'lock', caps: { locked: { type: 'boolean', value: true, lastUpdated: iso(now - 3 * H) } }, ui: { quickActionOverride: 'locked' } }),
      fakeDevice({ id: 'btn', caps: { button: { type: 'boolean', value: false, lastUpdated: iso(now) } }, ui: { quickAction: 'button' } }),
      fakeDevice({ id: 'ro', caps: { onoff: { type: 'boolean', value: false, setable: false, lastUpdated: iso(now) } }, ui: { quickAction: 'onoff' } }),
      fakeDevice({ id: 'none', caps: { onoff: { type: 'boolean', value: false, lastUpdated: iso(now) } } }),
      switchable('quiet', now - H, { insights: false }),
    ];
    const got = adaptiveCandidates(devices, now);
    expect(got.map(c => c.id)).toEqual(['b', 'quiet', 'a', 'lock']);
    expect(got.find(c => c.id === 'quiet')!.logged).toBe(false);
    expect(got.find(c => c.id === 'lock')!.capabilityId).toBe('locked');
    expect(adaptiveCandidates(devices, now, 2).map(c => c.id)).toEqual(['b', 'quiet']);
  });
});

describe('changeEvents', () => {
  it('counts each change of value from `from` on; the one before only says where it started', () => {
    expect(changeEvents('a', [[1, 0], [10, 1], [11, 1], [20, 0], [30, 1]], 5)).toEqual([{ id: 'a', t: 10 }, { id: 'a', t: 20 }, { id: 'a', t: 30 }]);
    expect(changeEvents('a', [[10, 1], [20, 0]], 15)).toEqual([{ id: 'a', t: 20 }]);
    expect(changeEvents('a', [], 0)).toEqual([]);
  });
});

describe('dropBursts', () => {
  it('drops a run touching three devices within 2 s of each other, keeps the rest', () => {
    const events: AdaptiveEvent[] = [
      { id: 'a', t: 0 },
      { id: 'b', t: 10e3 }, { id: 'c', t: 11e3 }, { id: 'd', t: 12.5e3 }, { id: 'b', t: 13e3 },
      { id: 'e', t: 30e3 }, { id: 'e', t: 31e3 }, { id: 'f', t: 31.5e3 },
    ];
    const { kept, dropped } = dropBursts(events);
    expect(dropped).toBe(4);
    expect(kept.map(e => `${e.id}@${e.t / 1e3}`)).toEqual(['a@0', 'e@30', 'e@31', 'f@31.5']);
  });
});

describe('time of day', () => {
  it('reads the local hour and the kind of day in the Homey\'s time zone', () => {
    expect(localTime(wed(7) + 30 * 60e3, TZ)).toEqual({ hour: 7.5, weekend: false });
    expect(localTime(wed(12) + 3 * D, TZ).weekend).toBe(true); // Saturday
  });
  it('weighs an hour by its distance around the clock, nothing past three hours', () => {
    expect(hourWeight(7, 7)).toBe(1);
    expect(hourWeight(8, 7)).toBeCloseTo(0.61, 2);
    expect(hourWeight(23.5, 0.5)).toBeCloseTo(0.61, 2);
    expect(hourWeight(12, 7)).toBe(0);
  });
});

describe('rankCandidates', () => {
  const c = (id: string, last: number | null = null): AdaptiveCandidate => ({ id, capabilityId: 'onoff', last, logged: true });
  /** A device used at `hour` on each of the last `days` weekdays before Wednesday. */
  function habit(id: string, hour: number, days = 9): AdaptiveEvent[] {
    const out: AdaptiveEvent[] = [];
    for (let k = 1; out.length < days * 2; k++) {
      const day = wed(hour) - k * D;
      if (localTime(day, TZ).weekend) continue;
      out.push({ id, t: day }, { id, t: day + 10 * 60e3 });
    }
    return out;
  }
  const events = [...habit('coffee', 7), ...habit('tv', 20), ...habit('kitchen', 7, 3)];
  const candidates = [c('coffee'), c('tv'), c('kitchen'), c('fan', wed(6))];

  it('ranks by what is used around this time of day', () => {
    const morning = rankCandidates(candidates, events, wed(7), TZ);
    expect(morning.enough).toBe(true);
    expect(morning.ranked.map(r => r.id).slice(0, 2)).toEqual(['coffee', 'kitchen']);
    expect(morning.ranked[0].why).toBe('now');
    const evening = rankCandidates(candidates, events, wed(20), TZ);
    expect(evening.ranked[0]).toMatchObject({ id: 'tv', why: 'now' });
    expect(evening.ranked.find(r => r.id === 'coffee')!.why).toBe('often');
  });

  it('counts weekdays less on a weekend, and old changes less', () => {
    const saturday = rankCandidates(candidates, events, wed(7) + 3 * D, TZ);
    const weekday = rankCandidates(candidates, events, wed(7), TZ);
    expect(saturday.ranked[0].score).toBeLessThan(weekday.ranked[0].score);
    const later = rankCandidates(candidates, events, wed(7) + 7 * D, TZ);
    expect(later.ranked[0].score).toBeLessThan(weekday.ranked[0].score);
  });

  it('before enough, shows the most recently used first, by its changes or its last update', () => {
    const few = [{ id: 'tv', t: wed(5) }, { id: 'coffee', t: wed(4) }];
    const r = rankCandidates(candidates, few, wed(7), TZ);
    expect(r.enough).toBe(false);
    expect(r.ranked.map(x => x.id)).toEqual(['fan', 'tv', 'coffee', 'kitchen']);
    expect(r.ranked.every(x => x.why === 'recent')).toBe(true);
    expect(r.ranked[1].last).toBe(wed(5));
  });

  it('needs three days, not only twenty changes', () => {
    const burst = Array.from({ length: 30 }, (_, i) => ({ id: 'tv', t: wed(5) + i * 60e3 }));
    expect(rankCandidates(candidates, burst, wed(7), TZ).enough).toBe(false);
  });
});

describe('AdaptiveService', () => {
  function setup(changes: Record<string, [number, 0 | 1][]>, now = wed(7)) {
    vi.setSystemTime(now);
    const devices = [switchable('coffee', now - H), switchable('tv', now - 2 * H), switchable('pin', now - 3 * H), switchable('quiet', now - 10 * 60e3, { insights: false })];
    const homey = fakeHomey(fakeApi({ devices }));
    const quickActions = new QuickActionService(homey, () => {});
    const heatmap = { getChanges: vi.fn(async (id: string) => ({ changes: changes[id] ?? [], since: null })) };
    const service = new AdaptiveService(homey, quickActions, heatmap as any, () => {});
    homey.app = { adaptive: service };
    return { homey, service, heatmap };
  }

  it('ranks from the recordings, pins first, and asks no recording for a quick action without Insights', async () => {
    const { service, heatmap } = setup({ tv: [[wed(6), 1]], coffee: [[wed(5), 1]] });
    const res = await service.getState(['pin'], 3);
    expect(res.pinned).toEqual(['pin']);
    expect(res.ranked.map(r => r.id)).toEqual(['quiet', 'coffee']); // recent first while learning
    expect(res.state.map((d: any) => d.id)).toEqual(['pin', 'quiet', 'coffee']);
    expect(heatmap.getChanges.mock.calls.map(c => c[0]).sort()).toEqual(['coffee', 'pin', 'tv']);
    expect(res.enough).toBe(false);
  });

  it('sends the shown ones too, so a held order keeps its states, and shares one ranking', async () => {
    const { service, heatmap } = setup({});
    const res = await service.getState([], 3, ['tv', 'pin']);
    expect(res.state.map((d: any) => d.id).sort()).toEqual(['coffee', 'pin', 'quiet', 'tv']);
    await service.getState([], 6);
    expect(heatmap.getChanges).toHaveBeenCalledTimes(3);
  });

  it('forgets: changes before the reset don\'t count, and open widgets hear of it', async () => {
    const { homey, service, heatmap } = setup({ tv: [[wed(6), 1]] });
    await service.getRanking();
    vi.setSystemTime(wed(7) + 60e3);
    expect(service.reset()).toMatchObject({ ok: true });
    expect(homey.settings.get(ADAPTIVE_RESET_SETTING)).toBe(wed(7) + 60e3);
    expect(homey.api.realtime).toHaveBeenCalledWith(ADAPTIVE_RESET_EVENT, expect.anything());
    const r = await service.getRanking();
    expect(heatmap.getChanges).toHaveBeenLastCalledWith(expect.any(String), 'onoff', wed(7) + 60e3, { once: true });
    // Nothing used since the reset: none ranked, rather than every one in its old order of use.
    expect(r.ranked).toEqual([]);
    expect(await service.summary()).toMatchObject({ events: 0, enough: false, resetAt: wed(7) + 60e3 });
  });

  it('the settings card ranks nothing until a widget has asked, so opening it records no device', async () => {
    const { service, heatmap } = setup({ tv: [[wed(6), 1]] });
    expect(await service.summary()).toMatchObject({ events: 0, enough: false, since: null });
    expect(heatmap.getChanges).not.toHaveBeenCalled();
    await service.getState([], 3);
    const calls = heatmap.getChanges.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect((await service.summary()).events).toBeGreaterThan(0);
  });

  it('answers with the last ranking while a new one is made, but not with one over half an hour old', async () => {
    const { service, heatmap } = setup({});
    const first = await service.getRanking();
    let finish = () => {};
    const slow = () => heatmap.getChanges.mockImplementation(() => new Promise((r) => { const before = finish; finish = () => { before(); r({ changes: [], since: null }); }; }));
    slow();
    vi.setSystemTime(wed(7) + 11 * 60e3);
    expect(await service.getRanking()).toBe(first);
    await vi.waitFor(() => expect(heatmap.getChanges).toHaveBeenCalledTimes(6));
    finish();
    await vi.waitFor(async () => expect((await service.getRanking()).at).toBe(wed(7) + 11 * 60e3));
    heatmap.getChanges.mockImplementation(async () => ({ changes: [], since: null }));
    vi.setSystemTime(wed(9));
    expect((await service.getRanking()).at).toBe(wed(9));
  });

  it('describes the last ranking for diagnostics', async () => {
    const { service } = setup({});
    expect(service.describe().ranking).toBeNull();
    await service.getRanking();
    expect(service.describe().ranking).toMatchObject({ candidates: 4, events: 0, enough: false });
  });
});
