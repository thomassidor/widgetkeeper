import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock, keyApis, memoryStorage } from './helpers/fakeHomey.js';
import PersonalApiKey, { API_KEY_SETTING } from '../lib/PersonalApiKey.js';
import Secrets from '../lib/secrets.js';
import TileNameService from '../lib/TileNameService.js';
import WebDashboardService, { MAX_WIDGETS, revisionOf, WEB_ENABLED_SETTING } from '../lib/WebDashboardService.js';
import WebSyncService, { nextLocalTime, WEB_SYNC_EVENT, WEB_SYNC_SCHEDULE_SETTING } from '../lib/WebSyncService.js';

vi.mock('homey-api', () => homeyApiMock);

// A web dashboard synced with a Homey dashboard through the stored key (lib/WebSyncService.ts, .claude/rules/web-sync.md).
const manifest = JSON.parse(readFileSync('app.json', 'utf8'));
const APP = manifest.id;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const ours = (id: string, type: string, data: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  ({ id, title: '', titleHidden: true, type: 'app_webview', data: { appWidgetId: `homey:app:${APP}:${type}`, settings: {}, deviceIds: [], ...data }, ...extra });

function setup({ scopes = ['homey'], dashboards = {} as Record<string, any> } = {}) {
  const homey = fakeHomey(fakeApi({}));
  homey.manifest = { ...homey.manifest, id: APP, widgets: manifest.widgets };
  homey.settings.set(WEB_ENABLED_SETTING, true);
  const store = new Map<string, any>(Object.entries(JSON.parse(JSON.stringify(dashboards))));
  let made = 100;
  const dash = {
    getDashboards: vi.fn(async () => Object.fromEntries(store)),
    getDashboard: vi.fn(async ({ id }: { id: string }) => {
      if (!store.has(id)) throw Object.assign(new Error('Not Found: Dashboard'), { statusCode: 404 });
      return JSON.parse(JSON.stringify(store.get(id)));
    }),
    updateDashboard: vi.fn(async ({ id, dashboard }: { id: string, dashboard: any }) => {
      if (!scopes.includes('homey') && !scopes.includes('homey.dashboard')) throw new Error('Missing Scopes: homey.dashboard');
      store.set(id, { ...JSON.parse(JSON.stringify(dashboard)), id });
      return store.get(id);
    }),
    createDashboard: vi.fn(async ({ dashboard }: { dashboard: any }) => {
      const id = uuid(made++);
      store.set(id, { ...dashboard, id });
      return store.get(id);
    }),
  };
  keyApis.set('key', { sessions: { getSessionMe: async () => ({ scopes }) }, dashboards: dash });
  Secrets.for(homey).set(API_KEY_SETTING, 'key');
  const tileNames = new TileNameService(homey);
  const web = new WebDashboardService(homey, vi.fn(), {}, tileNames);
  const files = new Map<string, ReturnType<typeof memoryStorage>>();
  const storage = memoryStorage();
  let n = 1;
  const make = (dashboards = web) => new WebSyncService(
    homey, { web: dashboards, tileNames, key: PersonalApiKey.for(homey, vi.fn()) }, vi.fn(), vi.fn(), storage,
    id => files.get(id) ?? files.set(id, memoryStorage()).get(id)!, () => uuid(n++),
  );
  return { homey, web, tileNames, store, dash, files, storage, sync: make(), make };
}

afterEach(() => { keyApis.clear(); vi.useRealTimers(); });

const kitchen = () => ({
  id: 'h1', name: 'Kitchen',
  columns: [
    { id: 'c1', widgets: [
      { id: 'native', type: 'device', title: 'Lamp', data: { deviceId: 'd9' } },
      ours('w1', 'weather', { settings: { density: 'detailed', rows: '2' } }),
    ] },
    { id: 'c2', widgets: [ours('w2', 'lights', { deviceIds: ['d1', 'd2'] }, { title: 'Lamps', titleHidden: false })] },
  ],
});

const flat = (d: any) => d.columns.map((c: any) => (c.widgets ?? c).map((w: any) => w.id));

describe('linking a web dashboard to a Homey dashboard', () => {
  it("copies the Homey dashboard over at the start, without Homey's own widgets, with tile names", async () => {
    const { web, sync, store, tileNames } = setup({ dashboards: { h1: kitchen() } });
    tileNames.set('w2', 'd1', 'Ceiling');
    web.save({ id: 'web1', name: 'Mine', theme: 'dark', columns: [[{ id: 'x', type: 'clock', title: '', settings: {}, deviceIds: [] }]] });
    const { lastSync } = await sync.link('web1', { homeyId: 'h1', start: 'homey' });
    expect(lastSync).toMatchObject({ ok: true, conflicts: [] });
    const d = web.list().find(x => x.id === 'web1')!;
    expect(d).toMatchObject({ name: 'Kitchen', theme: 'dark' });
    expect(flat(d)).toEqual([['w1'], ['w2']]);
    expect(d.columns[0][0].settings).toMatchObject({ density: 'detailed', rows: '2' });
    expect(d.columns[1][0]).toMatchObject({ title: 'Lamps', deviceIds: ['d1', 'd2'] });
    expect(tileNames.get('web-web1-w2').names).toEqual({ d1: 'Ceiling' });
    expect(flat(store.get('h1'))).toEqual([['native', 'w1'], ['w2']]);
  });

  it('makes a new Homey dashboard from the web dashboard, with UUIDs for its widgets', async () => {
    const { web, sync, store, dash } = setup();
    web.save({ id: 'web1', name: 'Hall', columns: [[{ id: 'a', type: 'clock', title: 'Time', settings: {}, deviceIds: [] }], []] });
    await sync.link('web1', { homeyId: 'new' });
    const made = [...store.values()][0];
    expect(made.name).toBe('Hall');
    expect(made.columns).toHaveLength(2);
    expect(made.columns[0].widgets[0]).toMatchObject({
      type: 'app_webview', title: 'Time', titleHidden: false, data: { appWidgetId: `homey:app:${APP}:clock` },
    });
    expect(made.columns[0].widgets[0].id).toMatch(/^[0-9a-f-]{36}$/);
    // Nothing changed since: the second sync writes nothing.
    dash.updateDashboard.mockClear();
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    expect(dash.updateDashboard).not.toHaveBeenCalled();
  });

  it('refuses a Homey dashboard another web dashboard syncs with', async () => {
    const { web, sync } = setup({ dashboards: { h1: kitchen() } });
    web.save({ id: 'a', name: 'A', columns: [[]] });
    web.save({ id: 'b', name: 'B', columns: [[]] });
    await sync.link('a', { homeyId: 'h1' });
    await expect(sync.link('b', { homeyId: 'h1' })).rejects.toThrow(/another web dashboard/);
  });
});

describe('syncing', () => {
  async function linked() {
    const s = setup({ dashboards: { h1: kitchen() } });
    s.web.save({ id: 'web1', name: '', columns: [[]] });
    await s.sync.link('web1', { homeyId: 'h1', start: 'homey' });
    return s;
  }

  it('takes changes both ways and keeps what only one side holds', async () => {
    const { web, sync, store, homey } = await linked();
    const d = structuredClone(web.list()[0]);
    d.columns[0][0].settings.rows = '1';
    d.columns[0].push({ id: 'new', type: 'clock', title: '', settings: {}, deviceIds: [] } as any);
    web.save({ ...d, background: 'ocean' });
    const h = store.get('h1');
    h.columns[1].widgets[0].title = 'Lights';
    store.set('h1', h);
    homey.api.realtime.mockClear();

    const result = await sync.sync('web1');
    expect(result.changes!.homey).toMatchObject({ added: 1, updated: 1 });
    expect(result.changes!.web).toMatchObject({ updated: 1 });
    const after = store.get('h1');
    expect(flat(after)).toEqual([['native', 'w1', expect.stringMatching(/^0{8}-/)], ['w2']]);
    expect(after.columns[0].widgets[1].data.settings.rows).toBe('1');
    expect(after.columns[0].widgets[0]).toEqual({ id: 'native', type: 'device', title: 'Lamp', data: { deviceId: 'd9' } });
    expect(web.list()[0]).toMatchObject({ background: 'ocean' });
    expect(web.list()[0].columns[1][0].title).toBe('Lights');
    expect(homey.api.realtime).toHaveBeenCalledWith(WEB_SYNC_EVENT, expect.objectContaining({ id: 'web1' }));
  });

  it('deletes a widget deleted on one side from the other', async () => {
    const { web, sync, store } = await linked();
    const d = structuredClone(web.list()[0]);
    d.columns[1] = [];
    web.save(d);
    await sync.sync('web1');
    expect(flat(store.get('h1'))).toEqual([['native', 'w1'], []]);
  });

  it('syncs renamed tiles between the two instances', async () => {
    const { sync, tileNames } = await linked();
    tileNames.set('w2', 'd2', 'Floor');
    await sync.sync('web1');
    expect(tileNames.get('web-web1-w2').names).toEqual({ d2: 'Floor' });
    tileNames.set('web-web1-w2', 'd2', 'Standing');
    await sync.sync('web1');
    expect(tileNames.get('w2').names).toEqual({ d2: 'Standing' });
  });

  it('backs both sides up before writing', async () => {
    const { sync, files } = await linked();
    await sync.sync('web1');
    const backup = JSON.parse(files.get('web1')!.text!);
    expect(backup.homey.id).toBe('h1');
    expect(backup.web.id).toBe('web1');
  });

  it("says why it couldn't: the Homey dashboard gone, no key, a key that may not", async () => {
    const { sync, store, homey } = await linked();
    store.delete('h1');
    expect(await sync.sync('web1')).toMatchObject({ ok: false, reason: 'homeyGone' });
    Secrets.for(homey).unset(API_KEY_SETTING);
    expect(await sync.sync('web1')).toMatchObject({ ok: false, reason: 'noKey' });
    expect(sync.status().web1.lastSync).toMatchObject({ ok: false, reason: 'noKey' });

    const narrow = setup({ scopes: ['homey.dashboard.readonly'], dashboards: { h1: kitchen() } });
    narrow.web.save({ id: 'web1', name: '', columns: [[]] });
    expect((await narrow.sync.link('web1', { homeyId: 'h1' })).lastSync).toMatchObject({ ok: false, reason: 'keyScope' });
  });

  it('refuses more widgets than a web dashboard holds, writing nothing', async () => {
    const big = kitchen();
    big.columns[1].widgets = Array.from({ length: MAX_WIDGETS }, (_, i) => ours(`m${i}`, 'clock'));
    const { web, sync, dash } = setup({ dashboards: { h1: big } });
    web.save({ id: 'web1', name: '', columns: [[]] });
    expect((await sync.link('web1', { homeyId: 'h1', start: 'homey' })).lastSync).toMatchObject({ ok: false, reason: 'tooMany' });
    expect(dash.updateDashboard).not.toHaveBeenCalled();
    expect(web.list()[0].columns.flat()).toEqual([]);
  });

  it('skips a sync newer than ifOlderMs (opening a dashboard)', async () => {
    const { sync, dash } = await linked();
    dash.getDashboard.mockClear();
    await sync.sync('web1', { ifOlderMs: 600e3 });
    expect(dash.getDashboard).not.toHaveBeenCalled();
  });

  it('keeps its links over a restart, and forgets one on unlink', async () => {
    const { sync, make, store, web } = await linked();
    sync.stop();
    const again = make();
    expect(again.status().web1).toMatchObject({ homeyId: 'h1', prefer: 'homey' });
    const d = structuredClone(web.list()[0]);
    d.columns[0][0].settings.density = 'compact';
    web.save(d);
    await again.sync('web1');
    expect(store.get('h1').columns[0].widgets[1].data.settings.density).toBe('compact');
    expect(again.unlink('web1')).toEqual({ removed: true });
    expect(again.status()).toEqual({});
  });
});

describe('syncing after an app update', () => {
  const NEW = { id: 'brandNew', type: 'checkbox', title: { en: 'New' }, value: true };
  /** Linked and synced, then the app starts again with another manifest. */
  async function updated(change: (weather: any) => void, prefer = 'homey') {
    const s = setup({ dashboards: { h1: kitchen() } });
    s.homey.manifest = JSON.parse(JSON.stringify(s.homey.manifest));
    s.web.save({ id: 'web1', name: '', columns: [[]] });
    await s.sync.link('web1', { homeyId: 'h1', start: 'homey', prefer });
    s.sync.stop();
    change(s.homey.manifest.widgets.weather);
    const web = new WebDashboardService(s.homey, vi.fn(), {}, s.tileNames);
    return { ...s, web, sync: s.make(web) };
  }
  const ids = (d: any) => d.columns.map((c: any) => (c.widgets ?? c).map((w: any) => w.id));

  it("doesn't bring back a widget deleted on Homey because its type has a new setting", async () => {
    const { web, sync, store } = await updated((w) => { w.settings.push(NEW); });
    store.get('h1').columns[0].widgets.splice(1, 1);
    expect(await sync.sync('web1')).toMatchObject({ ok: true, conflicts: [] });
    expect(ids(store.get('h1'))).toEqual([['native'], ['w2']]);
    expect(ids(web.list()[0])).toEqual([[], ['w2']]);
  });

  it("doesn't bring back a widget deleted on the web because its type lost a setting", async () => {
    const { web, sync, store } = await updated((w) => { w.settings = w.settings.filter((x: any) => x.id !== 'rows'); });
    web.save({ ...web.list()[0], columns: [[], web.list()[0].columns[1]] });
    expect(await sync.sync('web1')).toMatchObject({ ok: true, conflicts: [] });
    expect(ids(store.get('h1'))).toEqual([['native'], ['w2']]);
    expect(ids(web.list()[0])).toEqual([[], ['w2']]);
  });

  it('keeps a new setting changed on Homey, also when the web side wins conflicts', async () => {
    const { web, sync, store } = await updated((w) => { w.settings.push(NEW); }, 'web');
    store.get('h1').columns[0].widgets[1].data.settings.brandNew = false;
    expect(await sync.sync('web1')).toMatchObject({ ok: true, conflicts: [] });
    expect(store.get('h1').columns[0].widgets[1].data.settings.brandNew).toBe(false);
    expect(web.list()[0].columns[0][0].settings.brandNew).toBe(false);
  });
});

describe('the nightly sync', () => {
  it('finds the next local time, across a DST change', () => {
    const tz = 'Europe/Copenhagen';
    expect(new Date(nextLocalTime('03:00', tz, Date.parse('2026-11-03T12:00:00Z'))).toISOString()).toBe('2026-11-04T02:00:00.000Z');
    expect(new Date(nextLocalTime('03:00', tz, Date.parse('2026-07-01T00:30:00Z'))).toISOString()).toBe('2026-07-01T01:00:00.000Z');
    // The night clocks go back (25 October 2026): 03:00 is after it, in winter time.
    expect(new Date(nextLocalTime('03:00', tz, Date.parse('2026-10-24T12:00:00Z'))).toISOString()).toBe('2026-10-25T02:00:00.000Z');
    // The night clocks go forward (29 March 2026): 02:30 doesn't exist and comes an hour later.
    expect(new Date(nextLocalTime('02:30', tz, Date.parse('2026-03-28T12:00:00Z'))).toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('syncs every link at the time, then plans the next night', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-11-03T12:00:00Z') });
    const { web, sync, dash, homey } = setup({ dashboards: { h1: kitchen() } });
    web.save({ id: 'web1', name: '', columns: [[]] });
    await sync.link('web1', { homeyId: 'h1', start: 'homey' });
    sync.start();
    dash.getDashboard.mockClear();
    await vi.advanceTimersByTimeAsync(13 * 3600e3);
    expect(dash.getDashboard).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 3600e3); // 03:00 local
    expect(dash.getDashboard).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24 * 3600e3);
    expect(dash.getDashboard).toHaveBeenCalledTimes(2);

    expect(sync.setSchedule({ nightly: false, time: '25:00' })).toEqual({ nightly: false, time: '03:00' });
    expect(homey.settings.get(WEB_SYNC_SCHEDULE_SETTING)).toEqual({ nightly: false, time: '03:00' });
    await vi.advanceTimersByTimeAsync(48 * 3600e3);
    expect(dash.getDashboard).toHaveBeenCalledTimes(2);
    sync.stop();
  });
});

describe('a sync and what happens around it', () => {
  /** Linked and synced once: `web1` with a Clock (`a`) and a Timers (`b`), Homey's copy under its own ids. */
  async function linked(extra: Record<string, any> = {}) {
    const s = setup({ dashboards: { h1: { id: 'h1', name: 'Hall', columns: [{ id: 'c1', widgets: [] }] }, ...extra } });
    s.web.save({ id: 'web1', name: 'Hall', columns: [[
      { id: 'a', type: 'clock', title: 'A', settings: {}, deviceIds: [] },
      { id: 'b', type: 'timers', title: 'B', settings: {}, deviceIds: [] },
    ]] });
    await s.sync.link('web1', { homeyId: 'h1', start: 'web' });
    return s;
  }
  const webNow = (web: WebDashboardService) => web.list().find(d => d.id === 'web1')!;
  const titles = (d: any) => (d.columns as any[]).flatMap((c: any) => (c.widgets ?? c).map((w: any) => w.title));
  const retitled = (d: any, title: string) => ({ ...d, columns: d.columns.map((c: any[]) => c.map(w => (w.id === 'a' ? { ...w, title } : w))) });

  it('keeps an edit saved while the Homey dashboard is being read', async () => {
    const { web, sync, store, dash } = await linked();
    const read = dash.getDashboard.getMockImplementation()!;
    dash.getDashboard.mockImplementationOnce(async (a: any) => {
      web.save(retitled(webNow(web), 'Edited'));
      return read(a);
    });
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    expect(titles(webNow(web))).toEqual(['Edited', 'B']);
    expect(titles(store.get('h1'))).toEqual(['Edited', 'B']);
  });

  it('keeps an edit saved while the Homey dashboard is being written, and syncs it too', async () => {
    const { web, sync, store, dash } = await linked();
    // A change on Homey, so this sync writes both sides; a change on the web, so it writes Homey at all.
    store.get('h1').columns[0].widgets[1].title = 'From Homey';
    web.save({ ...webNow(web), name: 'From web' });
    const write = dash.updateDashboard.getMockImplementation()!;
    dash.updateDashboard.mockImplementationOnce(async (a: any) => {
      const out = await write(a);
      web.save(retitled(webNow(web), 'Edited'));
      return out;
    });
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    expect(titles(webNow(web))).toEqual(['Edited', 'From Homey']);
    expect(titles(store.get('h1'))).toEqual(['Edited', 'From Homey']);
    expect(webNow(web).name).toBe('From web');
    // Nothing left over: the next sync has nothing to do.
    dash.updateDashboard.mockClear();
    expect(await sync.sync('web1')).toMatchObject({ ok: true, conflicts: [] });
    expect(dash.updateDashboard).not.toHaveBeenCalled();
  });

  it("takes a tile name along when a web widget's sync starts over", async () => {
    const { web, sync, store, dash, tileNames } = await linked();
    web.save({ ...webNow(web), columns: [[...webNow(web).columns[0], { id: 'n', type: 'lights', title: 'New', settings: {}, deviceIds: [] }]] });
    store.get('h1').columns[0].widgets[1].title = 'From Homey';
    tileNames.set('web-web1-n', 'd1', 'Lamp');
    const write = dash.updateDashboard.getMockImplementation()!;
    dash.updateDashboard.mockImplementationOnce(async (a: any) => {
      const out = await write(a);
      web.save(retitled(webNow(web), 'Edited'));
      return out;
    });
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    const onHomey = store.get('h1').columns[0].widgets.find((w: any) => w.title === 'New');
    expect(tileNames.get(onHomey.id).names).toEqual({ d1: 'Lamp' });
    expect(tileNames.get('web-web1-n').names).toEqual({ d1: 'Lamp' });
  });

  it("doesn't bring back a widget deleted on the web when Homey's write fails", async () => {
    const { web, sync, store, dash } = await linked();
    web.save({ ...webNow(web), columns: [webNow(web).columns[0].filter(w => w.id !== 'b')] });
    dash.updateDashboard.mockRejectedValueOnce(new Error('Homey said no'));
    expect(await sync.sync('web1')).toMatchObject({ ok: false, reason: 'failed' });
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    expect(titles(webNow(web))).toEqual(['A']);
    expect(titles(store.get('h1'))).toEqual(['A']);
  });

  it("doesn't double a widget new on the web when Homey took the write but its answer was lost", async () => {
    const { web, sync, store, dash } = await linked();
    web.save({ ...webNow(web), columns: [[...webNow(web).columns[0], { id: 'n', type: 'clock', title: 'New', settings: {}, deviceIds: [] }]] });
    const write = dash.updateDashboard.getMockImplementation()!;
    dash.updateDashboard.mockImplementationOnce(async (a: any) => {
      await write(a);
      throw new Error('Connection lost');
    });
    expect(await sync.sync('web1')).toMatchObject({ ok: false, reason: 'failed' });
    expect(await sync.sync('web1')).toMatchObject({ ok: true });
    expect(titles(webNow(web))).toEqual(['A', 'B', 'New']);
    expect(titles(store.get('h1'))).toEqual(['A', 'B', 'New']);
  });

  it('changes which side wins only to a side, not on a request without one', async () => {
    const { sync } = await linked();
    sync.setPrefer('web1', 'web');
    expect(() => sync.setPrefer('web1', undefined)).toThrow('Pick the side');
    expect(() => sync.setPrefer('web1', 'both')).toThrow('Pick the side');
    expect(sync.status().web1.prefer).toBe('web');
    expect(sync.setPrefer('web1', 'homey')).toMatchObject({ prefer: 'homey' });
  });

  it('leaves both sides alone while web dashboards are turned off, and takes it up again', async () => {
    const { homey, web, sync, store, dash } = await linked();
    store.get('h1').columns[0].widgets[0].title = 'From Homey';
    homey.settings.set(WEB_ENABLED_SETTING, false);
    dash.getDashboard.mockClear();
    expect(await sync.syncAll()).toEqual({});
    expect(dash.getDashboard).not.toHaveBeenCalled();
    expect(sync.status().web1).toBeTruthy();
    homey.settings.set(WEB_ENABLED_SETTING, true);
    expect((await sync.syncAll()).web1).toMatchObject({ ok: true });
    expect(titles(webNow(web))).toEqual(['From Homey', 'B']);
  });

  it("brings a Homey chart's span from before 1.2.0 over as the same span", async () => {
    const { web, sync } = setup({ dashboards: { h1: { id: 'h1', name: 'Energy', columns: [{ id: 'c1', widgets: [ours('w1', 'charts', { settings: { span1: '7d' } })] }] } } });
    web.save({ id: 'web1', name: '', columns: [[]] });
    await sync.link('web1', { homeyId: 'h1', start: 'homey' });
    expect(webNow(web).columns[0][0].settings).toMatchObject({ span1: 'days', count1: 7, leaveOut1: false });
  });

  it("syncs a new link of its own while the old one's sync still runs, which then writes nothing", async () => {
    const { web, sync, store, dash } = await linked({ h2: { id: 'h2', name: 'Second', columns: [{ id: 'z', widgets: [ours('q1', 'clock', {}, { title: 'Q', titleHidden: false })] }] } });
    store.get('h1').columns[0].widgets[0].title = 'From the first';
    dash.updateDashboard.mockClear();
    const old = sync.sync('web1');
    const res = await sync.link('web1', { homeyId: 'h2', start: 'homey' });
    expect(await old).toMatchObject({ ok: false, reason: 'unlinked' });
    expect(res.link).toMatchObject({ homeyId: 'h2', lastSync: { ok: true } });
    expect(titles(webNow(web))).toEqual(['Q']);
    expect(dash.updateDashboard).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'h1' }));
  });

  it('writes neither side when it was stopped while the Homey dashboard was being read', async () => {
    const { web, sync, store, dash } = await linked();
    store.get('h1').columns[0].widgets[0].title = 'From Homey';
    web.save({ ...webNow(web), name: 'From web' });
    dash.updateDashboard.mockClear();
    const running = sync.sync('web1');
    sync.unlink('web1');
    expect(await running).toMatchObject({ ok: false });
    expect(titles(webNow(web))).toEqual(['A', 'B']);
    expect(dash.updateDashboard).not.toHaveBeenCalled();
    expect(sync.status()).toEqual({});
  });

  it("leaves a widget deleted when the other side only kept its settings in another order", async () => {
    const { web, sync, store } = await linked();
    const timers = store.get('h1').columns[0].widgets[1];
    timers.data.settings = Object.fromEntries(Object.entries(timers.data.settings).reverse());
    expect(Object.keys(timers.data.settings).length).toBeGreaterThan(1);
    web.save({ ...webNow(web), columns: [[webNow(web).columns[0][0]]] });
    await sync.sync('web1');
    expect(titles(webNow(web))).toEqual(['A']);
    expect(titles(store.get('h1'))).toEqual(['A']);
  });

  it('keeps an edit the page made on its copy from before the sync, and what came from Homey', async () => {
    const { web, sync, store } = await linked();
    const onScreen = webNow(web);
    store.get('h1').columns[0].widgets[1].title = 'From Homey';
    store.get('h1').columns[0].widgets.push(ours('new', 'clock', {}, { title: 'Added', titleHidden: false }));
    await sync.sync('web1');
    const edit = retitled(onScreen, 'Edited');
    expect(web.saveEdit({ ...edit, rev: revisionOf(onScreen) })).toEqual({ stale: 'base' });
    web.saveEdit({ ...edit, rev: revisionOf(onScreen), base: onScreen });
    await sync.sync('web1');
    expect(titles(webNow(web))).toEqual(['Edited', 'From Homey', 'Added']);
    expect(titles(store.get('h1'))).toEqual(['Edited', 'From Homey', 'Added']);
  });
});
