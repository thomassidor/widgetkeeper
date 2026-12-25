import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock, keyApis } from './helpers/fakeHomey.js';
import { logSlot } from '../lib/appLogs.js';
import PersonalApiKey from '../lib/PersonalApiKey.js';
import TileNameService, { TILE_NAMES_EVENT, TILE_NAMES_SETTING, tileNameRoutes } from '../lib/TileNameService.js';
import { timeFormatRoutes } from '../lib/timeFormat.js';
import CustomWidgetService from '../lib/CustomWidgetService.js';
import WebDashboardService, { MAX_DASHBOARDS, MAX_ICON_PICTURE, MAX_PAGES, MAX_WIDGETS, passesDeviceFilter, revisionOf, settingSections, WEB_BACKUP_FORMAT, WEB_DASHBOARDS_SETTING, WEB_ENABLED_SETTING, WEB_FRONT_SETTING, WEB_REMOTE_SETTING } from '../lib/WebDashboardService.js';
import { widgetAutocompletes } from '../lib/widgetAutocompletes.js';
import { DEVICE_WRITES, pageKeyUse, routeKeyUse } from '../lib/widgetRoutes.js';
import WebPassword from '../lib/WebPassword.js';
import PopupService from '../lib/PopupService.js';
import KeypadService from '../lib/KeypadService.js';
import api from '../api.js';
import { webPageSource } from './helpers/webPage.js';

vi.mock('homey-api', () => homeyApiMock);

const app = JSON.parse(readFileSync('app.json', 'utf8'));

function setup(autocompletes = {}, enabled = true) {
  const homey = fakeHomey(fakeApi({}));
  homey.manifest = { ...homey.manifest, widgets: app.widgets };
  if (enabled) homey.settings.set(WEB_ENABLED_SETTING, true);
  const log = vi.fn();
  const tileNames = new TileNameService(homey);
  const web = new WebDashboardService(homey, log, autocompletes, tileNames);
  const popups = new PopupService(homey, { cameras: {} as any, web }, log);
  const keypad = new KeypadService(homey, {} as any, log);
  homey.app = { web, tileNames, webPassword: new WebPassword(homey, log), popups, keypad, log, debug: vi.fn() };
  return { homey, web, log, tileNames, keypad };
}

describe('web dashboards: storage', () => {
  it('keeps a dashboard with known widgets, filling in the manifest defaults', () => {
    const { web, homey } = setup();
    const saved = web.save({
      name: '  Kitchen  ',
      columns: [[
        { type: 'timers', settings: { minutes1: 3, bogus: 1 } },
        { type: 'nope' },
      ], [
        { id: 'w1', type: 'lights', deviceIds: ['a', 'b', 'a', 7], settings: { barMin: 'x', groupByZone: true } },
      ]],
    });
    expect(saved.id).toMatch(/^[a-z0-9]+$/);
    expect(saved.name).toBe('Kitchen');
    expect(saved.theme).toBe('auto');
    expect(saved.background).toBe('default');
    expect(saved).not.toHaveProperty('columnWidth'); // normal
    expect(saved.columns[0]).toHaveLength(1); // the unknown type is dropped
    const timers = saved.columns[0][0];
    expect(timers.settings.minutes1).toBe(3);
    expect(timers.settings).not.toHaveProperty('bogus');
    expect(timers.settings.minutes2).toBe(10); // the manifest's default
    expect(timers.deviceIds).toEqual([]); // timers have no devices setting
    const lights = saved.columns[1][0];
    expect(lights.id).toBe('w1');
    expect(lights.deviceIds).toEqual(['a', 'b']);
    expect(lights.settings.barMin).toBe('0'); // not one of the dropdown's values: the default
    expect(lights.settings.groupByZone).toBe(true);
    expect(homey.settings.get(WEB_DASHBOARDS_SETTING)).toEqual([saved]);
    expect(web.list()).toEqual([saved]);
  });

  it('reads the saved dashboards once for a burst of lists, and again after a write by anyone or half a minute', () => {
    vi.useFakeTimers();
    try {
      const { web, homey } = setup();
      const saved = web.save({ name: 'Kitchen', columns: [[]] });
      const read = vi.spyOn(homey.settings, 'get');
      const reads = () => read.mock.calls.filter(([key]: any) => key === WEB_DASHBOARDS_SETTING).length;
      const list = web.list();
      expect(web.list()).toEqual([saved]);
      expect(reads()).toBe(1);
      list.pop(); // each caller's own list
      expect(web.list()).toEqual([saved]);
      homey.settings.set(WEB_DASHBOARDS_SETTING, [{ ...saved, name: 'By a script' }]);
      expect(web.list()[0].name).toBe('By a script');
      expect(reads()).toBe(2);
      vi.advanceTimersByTime(31e3);
      web.list();
      expect(reads()).toBe(3);
      homey.settings.unset(WEB_DASHBOARDS_SETTING);
      expect(web.list()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a Widget background in steps of 5, and stores none at 100', () => {
    const { web } = setup();
    expect(web.save({ name: 'A', surface: 40, columns: [[]] }).surface).toBe(40);
    expect(web.save({ name: 'B', surface: 0, columns: [[]] }).surface).toBe(0);
    expect(web.save({ name: 'C', surface: 42, columns: [[]] }).surface).toBe(40);
    for (const surface of [100, 140, -5, '40', null, Number.NaN]) {
      expect(web.save({ name: 'D', surface, columns: [[]] })).not.toHaveProperty('surface');
    }
  });

  it('keeps a known background and drops an unknown one', () => {
    const { web } = setup();
    expect(web.save({ name: 'A', background: 'ocean', columns: [[]] }).background).toBe('ocean');
    expect(web.save({ name: 'B', background: 'neon', columns: [[]] }).background).toBe('default');
    expect(web.save({ name: 'C', background: '__proto__', columns: [[]] }).background).toBe('default');
  });

  it('keeps a custom #rrggbb background, in lower case, and nothing that only looks like one', () => {
    const { web } = setup();
    expect(web.save({ name: 'A', background: '#1A2B3C', columns: [[]] }).background).toBe('#1a2b3c');
    for (const background of ['#abc', '#12345g', '#1a2b3c; color: red', 'url(x)', '#1a2b3c\n', 1193046]) {
      expect(web.save({ name: 'B', background, columns: [[]] }).background).toBe('default');
    }
  });

  it("keeps a Keypad code (Any code or a code's id) and drops anything else", () => {
    const { web } = setup();
    expect(web.save({ name: 'Hall', code: { id: 'any', name: 'Any code' }, columns: [[]] }).code).toEqual({ id: 'any', name: 'Any code' });
    expect(web.save({ name: 'Hall', code: { id: '0123456789ab', name: 'x'.repeat(50) }, columns: [[]] }).code).toEqual({ id: '0123456789ab', name: 'x'.repeat(40) });
    for (const code of [{ id: 'none' }, { id: '__proto__' }, { id: 'ABCDEF012345' }, 'any', null]) expect(web.save({ name: 'X', code, columns: [[]] })).not.toHaveProperty('code');
    const kept = web.save({ name: 'Hall', code: { id: 'any' }, columns: [[]] });
    expect(web.duplicate(kept.id).dashboard.code).toEqual({ id: 'any', name: '' }); // a copy keeps it
  });

  it("checks a dashboard's code for the page: counted as at a Keypad, and none once it no longer locks", async () => {
    const { web, homey, keypad } = setup();
    const added = keypad.addCode('Anna', '4711');
    const anna = added.ok ? added.codes[0].id : '';
    const open = web.save({ name: 'Open', columns: [[]] });
    const hall = web.save({ name: 'Hall', code: { id: anna, name: 'Anna' }, columns: [[]] });
    const any = web.save({ name: 'Any', code: { id: 'any', name: 'Any code' }, columns: [[]] });
    const unlock = (id: string, code: unknown) => api.postWebDashboardUnlock({ homey, params: { id }, body: { code } } as any);
    (homey as any).cloud = { getHomeyId: async () => 'homey-id' };
    expect((await api.getWebSetup({ homey } as any) as any).codes).toEqual([{ id: anna, name: 'Anna', digits: 4 }]);
    expect(await unlock(open.id, '')).toEqual({ ok: true });
    expect(await unlock(hall.id, '0000')).toEqual({ ok: false, reason: 'wrongCode', left: 4 });
    expect(await unlock(hall.id, '4711')).toEqual({ ok: true });
    expect(await unlock(any.id, '4711')).toEqual({ ok: true });
    expect(await unlock('gone', '4711')).toEqual({ ok: false, reason: 'missing' });
    for (let i = 0; i < 4; i++) await unlock(hall.id, '0000');
    expect(await unlock(hall.id, '0000')).toEqual({ ok: false, reason: 'locked', retryAfter: 30 });
    keypad.removeCode(anna); // a forgotten code: removing it on the app settings page opens the dashboards
    expect(await unlock(hall.id, '')).toEqual({ ok: true });
    expect(await unlock(any.id, '')).toEqual({ ok: true });
  });

  it('keeps a known column width, but not normal (the default) or an unknown one', () => {
    const { web } = setup();
    for (const width of ['narrow', 'wide', 'fit']) expect(web.save({ name: width, columnWidth: width, columns: [[]] }).columnWidth).toBe(width);
    for (const width of ['normal', 'huge', '__proto__', 440]) expect(web.save({ name: 'X', columnWidth: width, columns: [[]] })).not.toHaveProperty('columnWidth');
  });

  it("keeps an autocomplete choice's own fields, without the image", () => {
    const { web } = setup();
    const saved = web.save({
      columns: [[{
        type: 'thermostat',
        settings: {
          device: { id: 'd1', name: 'Aircon', description: 'Garage', image: 'data:image/png;base64,AAAA' },
          b1Temp: { name: '21°', capabilityId: 'target_temperature', value: 21 },
          b1Mode: { capabilityId: 'mode' }, // no name: not a choice
        },
      }]],
    });
    const s = saved.columns[0][0].settings;
    expect(s.device).toEqual({ id: 'd1', name: 'Aircon', description: 'Garage' });
    expect(s.b1Temp).toEqual({ name: '21°', capabilityId: 'target_temperature', value: 21 });
    expect(s.b1Mode).toBeNull(); // the manifest has no default
  });

  it('keeps one device for a singular devices setting, and clamps numbers to the range', () => {
    const { web } = setup();
    const saved = web.save({
      columns: [[
        { type: 'electricity', deviceIds: ['m1', 'm2'] },
        { type: 'media', settings: { maxVolume: 500 } },
      ]],
    });
    expect(saved.columns[0][0].deviceIds).toEqual(['m1']);
    expect(saved.columns[0][1].settings.maxVolume).toBe(100);
  });

  it('gives a widget a new id when two share one', () => {
    const { web } = setup();
    const saved = web.save({ columns: [[{ id: 'x', type: 'timers' }], [{ id: 'x', type: 'price' }]] });
    expect(saved.columns[0][0].id).toBe('x');
    expect(saved.columns[1][0].id).not.toBe('x');
  });

  it('replaces a dashboard by id, and removes one', () => {
    const { web } = setup();
    const a = web.save({ name: 'A', columns: [[]] });
    const b = web.save({ name: 'B', columns: [[], []] });
    web.save({ ...a, name: 'A2' });
    expect(web.list().map(d => d.name)).toEqual(['A2', 'B']);
    expect(web.remove(a.id)).toEqual({ removed: true });
    expect(web.remove('missing')).toEqual({ removed: false });
    expect(web.list().map(d => d.id)).toEqual([b.id]);
    expect(web.describe()).toEqual({ enabled: true, remote: false, dashboards: 1, withPages: 0, widgets: 0 });
  });

  it('turns a chart span from before 1.2.0 into the time span settings, which the manifest no longer lists as old values', () => {
    const { web } = setup();
    const saved = web.save({ name: 'Old', columns: [[
      { id: 'a', type: 'charts', settings: { span1: '7d', span2: 'lastMonth', count1: 3 } },
      { id: 'b', type: 'sparklines', settings: { span: 'today' } },
      { id: 'c', type: 'charts', settings: { span1: 'weeks', count1: 2, span2: 'nonsense' } },
    ]] });
    const [a, b, c] = saved.columns[0];
    expect(a.settings).toMatchObject({ span1: 'days', count1: 7, leaveOut1: false, span2: 'calMonths', count2: 1, leaveOut2: true });
    expect(b.settings).toMatchObject({ span: 'calDays', count: 1, leaveOut: false });
    expect(c.settings).toMatchObject({ span1: 'weeks', count1: 2 }); // already new, or unknown: as any other setting
    expect(web.list().find(d => d.id === saved.id)).toEqual(saved); // the same again when read
  });

  it("keeps a wide widget's span within the columns and its place in each column it covers", () => {
    const { web } = setup();
    const saved = web.save({
      columns: [
        [{ id: 'a', type: 'cameras', span: 2.2, at: [1] }, { id: 'b', type: 'timers', span: 9, at: ['x', -4, 99] }],
        [{ id: 'c', type: 'clock' }, { id: 'd', type: 'clock' }],
        [{ id: 'e', type: 'price', span: 3, at: [0, 0] }],
      ],
    });
    const [[a, b], [c], [e]] = saved.columns;
    expect(a).toMatchObject({ span: 2, at: [1] });
    expect(b).toMatchObject({ span: 3, at: [1, 0] }); // three columns at most; a bad index is its own, a large one the end
    expect(c).not.toHaveProperty('span');
    expect(e).not.toHaveProperty('span'); // the last column: nothing to its right
    expect(e).not.toHaveProperty('at');
    expect(web.save({ columns: [[{ type: 'clock', span: 3 }], [], []] }).columns[0][0]).toMatchObject({ span: 3, at: [0, 0] });
    expect(web.save({ columns: [[{ type: 'clock', span: 1, at: [0] }], []] }).columns[0][0]).not.toHaveProperty('at');
  });

  it('keeps a wide widget in a duplicate and a backup', () => {
    const { web } = setup();
    const d = web.save({ name: 'Wide', columns: [[{ id: 'a', type: 'cameras', span: 2, at: [1] }], [{ id: 'b', type: 'clock' }]] });
    const { dashboard: copy } = web.duplicate(d.id);
    expect(copy.columns[0][0]).toMatchObject({ span: 2, at: [1] });
    const file = web.backup();
    web.remove(d.id);
    web.restore(file);
    expect(web.list().find(x => x.id === d.id)!.columns[0][0]).toMatchObject({ span: 2, at: [1] });
  });

  it('has at least one column and at most six', () => {
    const { web } = setup();
    expect(web.save({ columns: [] }).columns).toEqual([[]]);
    expect(web.save({ columns: Array.from({ length: 9 }, () => []) }).columns).toHaveLength(6);
    expect(() => web.save(null)).toThrow();
  });

  // Any key holder can store a dashboard (`PUT /web/dashboards`, a backup): each value keeps to its type and size.
  it("keeps each setting to its type and size, and the dashboard's name, title, widgets and devices to their counts", () => {
    const { web, homey } = setup();
    homey.manifest = {
      ...homey.manifest,
      widgets: {
        ...app.widgets,
        probe: {
          devices: { singular: false },
          settings: [
            { id: 'n', type: 'number', value: 5, min: 0, max: 10 },
            { id: 't', type: 'text', value: 'x' },
            { id: 'a', type: 'autocomplete', value: null },
            { id: 'c', type: 'colorpicker', value: '#fff' },
          ],
        },
      },
    };
    const probe = (w: object) => web.save({ columns: [[{ type: 'probe', ...w }]] }).columns[0][0];
    const settings = (s: object) => probe({ settings: s }).settings;
    expect(settings({ n: '' }).n).toBeNull();
    expect(settings({ n: null }).n).toBeNull();
    expect(settings({ n: '7' }).n).toBe(7);
    expect(settings({ n: -3 }).n).toBe(0);
    expect(settings({ n: 'x' }).n).toBe(5); // not a number: the default
    expect(settings({ n: Infinity }).n).toBe(5);
    expect(settings({ t: 'y'.repeat(5000) }).t).toHaveLength(2000);
    expect(settings({ t: 42 }).t).toBe('x');
    expect(settings({ a: null }).a).toBeNull();
    expect(settings({ a: { id: 'x' } }).a).toBeNull(); // no name: not a choice, so the default
    expect(settings({ c: '#000' }).c).toBe('#fff'); // a type it doesn't know keeps the default
    expect(settings(JSON.parse('{"n": 1, "__proto__": {"polluted": true}, "extra": 1}'))).toEqual({ n: 1, t: 'x', a: null, c: '#fff' });

    const ids = Array.from({ length: 120 }, (_, i) => `d${i}`);
    const widget = probe({ id: '../x', title: ` ${'T'.repeat(80)} `, deviceIds: [...ids, '../bad', 7, 'd0'] });
    expect(widget.id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
    expect(widget.title).toHaveLength(60);
    expect(widget.deviceIds).toEqual(ids.slice(0, 100));

    // At most 120 widgets: one stored with more reads as its first 120, a save of more is refused.
    const many = { id: 'big', name: 'N'.repeat(80), columns: Array.from({ length: 6 }, (_, c) => Array.from({ length: 24 }, (_x, i) => ({ id: `w${c}-${i}`, type: 'clock' }))) };
    homey.settings.set(WEB_DASHBOARDS_SETTING, [many]);
    const big = web.list()[0];
    expect(big.name).toHaveLength(60);
    expect(big.columns.map(c => c.length)).toEqual([24, 24, 24, 24, 24, 0]);
    expect(() => web.save(many)).toThrow('At most 120 widgets');
    expect(web.save(big).columns.flat()).toHaveLength(MAX_WIDGETS);
  });

  it('drops a stored dashboard it cannot read, and refuses one past 64', () => {
    const { web, homey, log } = setup();
    homey.settings.set(WEB_DASHBOARDS_SETTING, [null, 'x', { id: '../x', name: 'Bad id', columns: [] }, { name: 'No id' }, { id: 'ok', name: 'Kept', columns: [[]] }]);
    expect(web.list().map(d => d.name)).toEqual(['Kept']);
    expect(log).toHaveBeenCalledWith('Web dashboards: dropped a saved dashboard:', 'A dashboard needs an id');
    expect(log).toHaveBeenCalledWith('Web dashboards: dropped a saved dashboard:', 'Not a dashboard');
    homey.settings.set(WEB_DASHBOARDS_SETTING, Array.from({ length: MAX_DASHBOARDS }, (_, i) => ({ id: `d${i}`, columns: [[]] })));
    expect(() => web.save({ name: 'One more', columns: [[]] })).toThrow(/At most 64/);
    expect(web.save({ id: 'd3', name: 'Replaced', columns: [[]] }).name).toBe('Replaced'); // a stored one is still replaced
  });

  it('keeps at most 20 sections, each id once, names cut at 60', () => {
    const { web } = setup();
    const sections = [{ id: 's0', name: 'Again' }, ...Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, name: `${'S'.repeat(70)}${i}` })), { id: '../x', name: 'Bad' }];
    const { front } = web.saveFront({ sections });
    expect(front.sections).toHaveLength(20);
    expect(front.sections[0]).toEqual({ id: 's0', name: 'Again' });
    expect(front.sections.map(s => s.id)).toEqual(['s0', ...Array.from({ length: 19 }, (_, i) => `s${i + 1}`)]);
    expect(front.sections[1].name).toHaveLength(60);
  });
});

describe("web dashboards: other apps' widgets", () => {
  it('keeps them with plain settings (no manifest to check them against)', () => {
    const { web } = setup();
    const long = 'x'.repeat(3000);
    const saved = web.save({
      columns: [[{
        type: 'homey:app:com.example.plants:status',
        title: 'Plants',
        deviceIds: ['p1', 'p1', 'p2', 3],
        trusted: true,
        scaled: true,
        settings: {
          stage: 'beta',
          count: 3,
          inf: Infinity,
          on: false,
          none: null,
          note: long,
          device: { id: 'd1', name: 'Fern', image: 'data:image/png;base64,AAAA', nested: { a: 1 } },
          bare: { id: 'no-name' },
          list: [1, 2],
          ['k'.repeat(41)]: 1,
          constructor: 'x',
        },
      }, {
        type: 'homey:app:com.example.plants:status',
        trusted: 'yes',
        scaled: 1,
      }]],
    });
    const [w, untrusted] = saved.columns[0];
    expect(w.type).toBe('homey:app:com.example.plants:status');
    expect(w.title).toBe('Plants');
    expect(w.trusted).toBe(true);
    expect(w.scaled).toBe(true);
    expect(w.deviceIds).toEqual(['p1', 'p2']);
    expect(w.settings).toEqual({ stage: 'beta', count: 3, on: false, none: null, note: 'x'.repeat(2000), device: { id: 'd1', name: 'Fern' } });
    expect(untrusted).not.toHaveProperty('trusted');
    expect(untrusted).not.toHaveProperty('scaled');
    expect(untrusted.settings).toEqual({});
  });

  it("drops our own app's id in that form, a malformed one and a trusted or scaled flag on ours", () => {
    const { web } = setup();
    const saved = web.save({
      columns: [[
        { type: 'homey:app:com.thomassidor.widgetkeeper:timers' },
        { type: 'homey:app:com.example' },
        { type: 'homey:app:com.example:a/b' },
        { type: 'homey:app:..:plants' },
        { type: 'homey:app:.:plants' },
        { type: 'homey:app:.hidden:plants' },
        { type: 'homey:manager:dashboards:x' },
        { type: 'timers', trusted: true, scaled: true },
      ]],
    });
    expect(saved.columns[0].map(w => w.type)).toEqual(['timers']);
    expect(saved.columns[0][0]).not.toHaveProperty('trusted');
    expect(saved.columns[0][0]).not.toHaveProperty('scaled');
  });

  it('keeps at most 60 settings', () => {
    const settings = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`s${i}`, i]));
    const saved = setup().web.save({ columns: [[{ type: 'homey:app:com.example:w', settings }]] });
    expect(Object.keys(saved.columns[0][0].settings)).toHaveLength(60);
  });

  it("lists their devices by the filter the page sends, and only the app's own with app=1", async () => {
    const homey = fakeHomey(fakeApi({
      devices: [
        { id: 'w1', name: 'Washer', class: 'other', capabilities: ['washer_state'], ownerUri: 'homey:app:com.example' },
        { id: 'w2', name: 'Other washer', class: 'other', capabilities: ['washer_state'], ownerUri: 'homey:app:com.else' },
        { id: 'l1', name: 'Lamp', class: 'light', capabilities: ['onoff'], ownerUri: 'homey:app:com.example' },
      ] as any,
      zones: {} as any,
    }));
    const web = new WebDashboardService(homey, vi.fn(), {});
    const ids = async (filter: any) => (await web.devices('homey:app:com.example:washer', '', filter)).map(d => d.id);
    expect(await ids({})).toEqual(['l1', 'w2', 'w1']);
    expect(await ids({ capabilities: 'washer_state' })).toEqual(['w2', 'w1']);
    expect(await ids({ capabilities: 'washer_state', app: true })).toEqual(['w1']);
    expect(await ids({ class: 'light|socket' })).toEqual(['l1']);
  });

  it('passes the filter on from the route', async () => {
    const { homey, web } = setup();
    const spy = vi.spyOn(web, 'devices').mockResolvedValue([]);
    await api.getWebDevices({ homey, query: { type: 'homey:app:com.example:washer', query: 'w', class: 'other', capabilities: 'a|b', app: '1' } } as any);
    expect(spy).toHaveBeenCalledWith('homey:app:com.example:washer', 'w', { class: 'other', capabilities: 'a|b', app: true });
  });
});

describe('web dashboards: the old Variables names', () => {
  it("reads each Variables widget's row names from the saved dashboards, by tile key", () => {
    const { web, homey } = setup();
    homey.settings.set(WEB_DASHBOARDS_SETTING, [
      { id: 'd1', name: 'Home', columns: [[
        { id: 'w1', type: 'variables', settings: {
          slot1: { id: 'a' }, name1: ' Guests ', slot2: { id: 'b' }, name2: '', slot3: { id: 'a' }, name3: 'Again',
          slot4: { id: 'none' }, name4: 'Nothing', name5: 'No slot',
        } },
        { id: 'w2', type: 'variables', settings: { slot1: { id: 'a' } } }, // no names: nothing to take over
        { id: 'w3', type: 'values', settings: { slot1: { id: 'x:y' }, name1: 'Power' } },
      ], [
        { id: 'bad id', type: 'variables', settings: { slot1: { id: 'a' }, name1: 'x' } },
      ]] },
      null,
    ]);
    expect(web.oldVariableNames()).toEqual([{ instance: 'web-d1-w1', names: { a: 'Guests', 'a#2': 'Again' } }]);
    // The dashboards as read no longer have them.
    expect(web.list()[0].columns[0][0].settings.name1).toBeUndefined();
  });
});

describe('web dashboards: Dashboard Shortcuts', () => {
  const saved = [
    { id: 'home-1', name: 'Home', columns: [[{ id: 'w-1', type: 'shortcuts', settings: {} }, { id: 'w2', type: 'clock', settings: {} }, { id: 'b1', type: 'custom', settings: {} }]] },
    { id: 'home', name: '', columns: [[{ id: '1-w-1', type: 'shortcuts', settings: {} }]] },
    { id: 'lights', name: 'Lights', columns: [[]] },
  ];

  it("names each picked dashboard (missing when deleted) and finds the one holding the widget, ids with '-' and all", () => {
    const { web, homey } = setup();
    homey.settings.set(WEB_DASHBOARDS_SETTING, saved);
    // `web-home-1-w-1` could split as home + 1-w-1 too: only Home has a shortcuts widget w-1.
    expect(web.shortcuts(['lights', 'gone', 'home'], 'web-home-1-w-1')).toEqual({
      current: 'home-1',
      tiles: [{ id: 'lights', name: 'Lights' }, { id: 'gone', missing: true }, { id: 'home', name: 'Dashboard' }],
    });
    // In a Widget Builder widget's context.
    expect(web.shortcuts([], 'web-home-1-b1:tv').current).toBe('home-1');
    expect(web.shortcuts([], 'web-home-1-w2:tv').current).toBeNull();
    expect(web.shortcuts(['lights'], 'web-home-1-w2').current).toBeNull(); // the clock, not a shortcuts widget
    expect(web.shortcuts(['lights'], 'a-homey-dashboard-widget').current).toBeNull();
    expect(web.shortcuts([], undefined)).toEqual({ current: null, tiles: [] });
  });

  it('answers through its widget route with the typed names, as a frame asks', async () => {
    const { web, homey } = setup();
    homey.settings.set(WEB_DASHBOARDS_SETTING, saved);
    homey.app.tileNames = { get: () => ({ names: { lights: 'Lamps' } }) };
    await expect(api.postWebCall({ homey, body: { type: 'shortcuts', method: 'GET', path: '/state', query: { ids: 'lights', instance: 'web-home-w' }, body: {} } }))
      .resolves.toEqual({ state: { current: null, tiles: [{ id: 'lights', name: 'Lights' }] }, tileNames: { lights: 'Lamps' }, tileShadow: true });
    expect(web.widgetTypes().map(t => t.type)).toContain('shortcuts'); // offered on the web though Homey hides it
  });

  it('lists the dashboards for its settings: None, then by name, with their widget counts', () => {
    const { web, homey } = setup();
    homey.settings.set(WEB_DASHBOARDS_SETTING, saved);
    expect(web.dashboardItems('')).toEqual([
      { id: 'none', name: 'None' },
      { id: 'home', name: 'Dashboard', description: '1 widgets' }, // no name: en.json's "Dashboard"
      { id: 'home-1', name: 'Home', description: '3 widgets' },
      { id: 'lights', name: 'Lights', description: '0 widgets' },
    ]);
    expect(web.dashboardItems('lig').map(i => i.id)).toEqual(['lights']);
  });

  it('is hidden from Homey\'s own dashboards (deprecated), and its autocompletes are the dashboards and the icons', async () => {
    expect(app.widgets.shortcuts.deprecated).toBe(true);
    const app2 = { web: { dashboardItems: vi.fn(() => []) }, flows: { listIcons: vi.fn(() => []) } };
    const table = widgetAutocompletes(app2 as any);
    await table.shortcuts.dashboard3('x', {});
    await table.shortcuts.icon8('y', {});
    expect(app2.web.dashboardItems).toHaveBeenCalledWith('x');
    expect(app2.flows.listIcons).toHaveBeenCalledWith('y');
  });
});

describe('web dashboards: what the editor needs', () => {
  it("lists the widget types with their settings in Homey's language", () => {
    const { web } = setup();
    const types = web.widgetTypes('da');
    const lights = types.find(t => t.type === 'lights')!;
    expect(lights.name).toBe('Lysstyring');
    expect(lights.transparent).toBe(true);
    expect(lights.devices).toEqual({ singular: false });
    const barMin = lights.settings.find(s => s.id === 'barMin')!;
    expect(barMin.type).toBe('dropdown');
    expect(barMin.values!.map(v => v.id)).toEqual(['0', '1']);
    expect(types.find(t => t.type === 'electricity')!.devices).toEqual({ singular: true });
    expect(types.find(t => t.type === 'timers')!.devices).toBeNull();
    expect(types.map(t => t.type).sort()).toEqual(Object.keys(app.widgets).sort());
  });

  it("groups the settings by their titles: a group's head, the rows under it, and numbered slots", () => {
    const types = setup().web.widgetTypes('en');
    const of = (type: string) => types.find(t => t.type === type)!;
    // The groups and slots in order (plain runs only by their place: other settings may join them), and which run a setting is in.
    const shape = (type: string) => of(type).sections.map(s => (s.kind === 'group' ? `${s.title}${s.numbered ? '#' : ''}:${s.ids.length}` : s.kind === 'slots' ? `slots:${s.ids.length}` : 'plain'))
      .filter((s, i, all) => s !== 'plain' || all[i - 1] !== 'plain');
    const plainHas = (type: string, id: string) => of(type).sections.some(s => s.kind === 'plain' && s.ids.includes(id));
    const groups = (type: string) => shape(type).filter(s => s !== 'plain');
    expect(groups('flows')).toEqual(Array.from({ length: 8 }, (_, i) => `Button\u00A0${i + 1}#:4`));
    expect(plainHas('flows', 'columns')).toBe(true);
    expect(of('flows').settings.filter(s => /^(flow|color|icon|name)1$/.test(s.id)).map(s => s.label)).toEqual(['Flow', 'Colour', 'Icon', 'Name']);
    expect(groups('timers')).toEqual(Array.from({ length: 4 }, (_, i) => `Timer\u00A0${i + 1}#:2`));
    expect(plainHas('timers', 'sound')).toBe(true);
    expect(groups('roomhealth')).toEqual(['Temperature:2', 'Humidity:2']);
    expect(plainHas('roomhealth', 'co2Max')).toBe(true);
    expect(of('roomhealth').settings.find(s => s.id === 'tempMax')!.label).toBe('Highest (°C/°F)');
    expect(groups('stack')).toEqual(['Show page dots or tabs:4']);
    expect(groups('values')).toEqual(Array.from({ length: 6 }, (_, i) => `Tile ${i + 1}#:3`));
    expect(of('values').settings.filter(s => /^(slot|second)1$/.test(s.id)).map(s => s.label)).toEqual(['Value', 'Second value']);
    expect(groups('variables')).toEqual(['slots:10']);
    expect(of('variables').settings.find(s => s.id === 'slot3')!.label).toBe('Variable\u00A03');
    expect(groups('media')).toEqual(Array.from({ length: 8 }, (_, i) => `Button\u00A0${i + 1}#:3`)); // heads without a colon
    expect(groups('clock')).toEqual([]);
    for (const t of types) expect(t.sections.flatMap(s => s.ids), t.type).toEqual(t.settings.map(s => s.id));
  });

  it('groups the settings the same way in every language', () => {
    const { web } = setup();
    const kinds = (lang: string) => web.widgetTypes(lang).map(t => ({ type: t.type, sections: t.sections.map(s => [s.kind, s.ids, s.kind === 'group' && s.numbered]) }));
    const en = kinds('en');
    for (const lang of ['nl', 'de', 'fr', 'it', 'sv', 'no', 'es', 'da', 'ru', 'pl', 'ko', 'ar']) expect(kinds(lang), lang).toEqual(en);
    // The labels are the language's: a head's after the colon, a row's without its dash.
    const flows = web.widgetTypes('de').find(t => t.type === 'flows')!;
    expect(flows.sections.find(s => s.kind === 'group')).toMatchObject({ title: 'Button\u00A01' });
    expect(flows.settings.filter(s => /^(flow|color)1$/.test(s.id)).map(s => s.label)).toEqual(['Flow', 'Farbe']);
  });

  it("keeps Cameras' Devices picker and saved picks on the web, though its manifest has none (Homey's editor would demand a pick)", async () => {
    const { web } = setup();
    expect((app.widgets as any).cameras.devices).toBeUndefined();
    expect(web.widgetTypes().find(t => t.type === 'cameras')!.devices).toEqual({ singular: false, legacy: true });
    const saved = web.save({ name: 'Cams', columns: [[{ id: 'a', type: 'cameras', deviceIds: ['c1', 'c2'] }]] });
    expect(saved.columns[0][0].deviceIds).toEqual(['c1', 'c2']);
    await expect(web.devices('cameras')).resolves.toEqual([]);
  });

  it("filters devices as the widget's devices setting does", () => {
    const light = { class: 'light', capabilities: ['onoff', 'dim'] };
    const plug = { class: 'socket', virtualClass: 'light', capabilities: ['onoff'] };
    const sensor = { class: 'sensor', capabilities: ['measure_temperature'] };
    expect(passesDeviceFilter(light, { class: 'light|socket', capabilities: 'onoff|dim' })).toBe(true);
    expect(passesDeviceFilter(plug, { class: 'light' })).toBe(true); // by its virtual class
    expect(passesDeviceFilter(sensor, { class: 'light|socket' })).toBe(false);
    expect(passesDeviceFilter(sensor, { capabilities: 'onoff|dim' })).toBe(false);
    expect(passesDeviceFilter(sensor, undefined)).toBe(true);
    // MyNissan's widget lists its capabilities with commas.
    const car = { class: 'car', capabilities: ['car_charging', 'car_plugged'] };
    expect(passesDeviceFilter(car, { capabilities: 'car_charging,car_plugged,hvac_on_off' })).toBe(true);
    expect(passesDeviceFilter(sensor, { capabilities: 'car_charging,car_plugged,hvac_on_off' })).toBe(false);
  });

  it('gives the device picker the rooms (with the zones above them) and the icons', async () => {
    const homey = fakeHomey(fakeApi({
      devices: [
        { id: 'l1', name: 'Pendant', class: 'light', capabilities: ['onoff', 'dim'], zone: 'k', iconObj: { url: '/api/icon/abc' } },
        { id: 'l2', name: 'Lamp', class: 'light', capabilities: ['onoff'], zone: 'gone', iconOverride: 'christmas-lights' },
        { id: 's1', name: 'Sensor', class: 'sensor', capabilities: ['measure_temperature'], zone: 'k' },
      ] as any,
      zones: { home: { name: 'Home', parent: null }, gf: { name: 'Ground floor', parent: 'home' }, k: { name: 'Kitchen', parent: 'gf' } } as any,
    }));
    homey.manifest = { ...homey.manifest, widgets: app.widgets };
    const web = new WebDashboardService(homey, vi.fn(), {});
    expect(await web.devices('lights')).toEqual([
      { id: 'l2', name: 'Lamp', zone: null, icon: 'https://my.homey.app/img/devices/christmas-lights.svg' },
      { id: 'l1', name: 'Pendant', zone: { id: 'k', name: 'Kitchen', path: ['Ground floor'] }, icon: '/api/icon/abc' },
    ]);
    expect((await web.devices('lights', 'kitch')).map(d => d.id)).toEqual(['l1']);
  });

  it('marks the device value slots for the value picker', () => {
    const types = setup().web.widgetTypes('en');
    const picker = (type: string) => types.find(t => t.type === type)!.settings.filter(s => s.picker === 'capability').map(s => s.id);
    expect(picker('values')).toEqual(['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6']);
    expect(picker('sparklines')).toEqual(['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6']);
    expect(picker('charts')).toEqual(['chart1', 'chart2']);
    expect(picker('flows')).toEqual([]); // other autocompletes keep the search list
  });

  it('gives the value picker each device with the values its slots may show, as they read now', async () => {
    const homey = fakeHomey(fakeApi({
      devices: [
        {
          id: 't1', name: 'Thermometer', class: 'sensor', zone: 'k', iconObj: { url: '/api/icon/t' },
          capabilities: ['measure_temperature', 'alarm_battery', 'button'],
          capabilitiesObj: {
            measure_temperature: { type: 'number', title: 'Temperature', units: '°C', decimals: 1, value: 21.46, insights: true },
            alarm_battery: { type: 'boolean', title: 'Battery alarm', value: false, insights: true },
            button: { type: 'boolean', title: 'Button', getable: false, value: null },
          },
        },
        { id: 'b1', name: 'Button', class: 'button', zone: 'k', capabilities: ['button'], capabilitiesObj: { button: { type: 'boolean', getable: false } } },
      ] as any,
      zones: { home: { name: 'Home', parent: null }, k: { name: 'Kitchen', parent: 'home' } } as any,
    }));
    homey.manifest = { ...homey.manifest, widgets: app.widgets };
    const web = new WebDashboardService(homey, vi.fn(), {});
    const values = await web.valueDevices('values');
    expect(values).toHaveLength(1); // the button has nothing to show
    expect(values[0]).toMatchObject({ id: 't1', name: 'Thermometer', zone: { id: 'k', name: 'Kitchen', path: [] }, icon: '/api/icon/t' });
    expect(values[0].caps.map(c => [c.id, c.title, c.value])).toEqual([
      ['measure_temperature', 'Temperature', 21.46], ['alarm_battery', 'Battery alarm', false],
    ]);
    // Sparklines only list logged numbers.
    expect((await web.valueDevices('sparklines'))[0].caps.map(c => c.id)).toEqual(['measure_temperature']);
    await expect(web.valueDevices('lights')).rejects.toThrow();
    await expect(web.valueDevices('__proto__')).rejects.toThrow();
  });

  it("gives the chart widgets' value picker the numbers apps log, a device `log` per app in a room of its name", async () => {
    const bll = (name: string, type = 'number') => ({
      id: `homey:app:net.i-dev.betterlogic:${name}`, ownerUri: 'homey:app:net.i-dev.betterlogic', ownerId: name, ownerName: null,
      type, title: name, units: 'Value', decimals: 2, lastValue: type === 'number' ? 7 : true,
    });
    const api = fakeApi({ logs: [bll('Heat, today'), bll('Alarm', 'boolean'), { id: 'homey:manager:logic:v1', ownerUri: 'homey:manager:logic', ownerId: 'v1' }] as any });
    (api as any).apps = { getApps: async () => ({ 'net.i-dev.betterlogic': { id: 'net.i-dev.betterlogic', name: 'Better Logic Library' } }) };
    const homey = fakeHomey(api);
    homey.manifest = { ...homey.manifest, widgets: app.widgets };
    const web = new WebDashboardService(homey, vi.fn(), {});
    const [dev] = await web.valueDevices('charts');
    expect(dev).toMatchObject({ id: 'log', name: 'Better Logic Library', zone: { id: 'app:net.i-dev.betterlogic', name: 'Better Logic Library', path: [] }, icon: null });
    expect(dev.caps).toEqual([{ id: logSlot(bll('Heat, today').id)!.slice(4), title: 'Heat, today', type: 'number', units: null, decimals: 2, min: null, max: null, values: null, value: 7 }]);
    // Not Device Values (live values only) or a booleans-only list.
    expect(await web.valueDevices('values')).toEqual([]);
    // A log list that can't be read leaves just the devices.
    const failing = fakeApi({});
    failing.insights.getLogs.mockRejectedValue(new Error('Missing Scopes'));
    const other = fakeHomey(failing);
    other.manifest = { ...other.manifest, widgets: app.widgets };
    expect(await new WebDashboardService(other, vi.fn(), {}).valueDevices('lines')).toEqual([]);
  });

  it("calls an autocomplete setting's listener with the draft settings", async () => {
    const listener = vi.fn(async () => [{ name: 'One', id: '1' }]);
    const { web } = setup({ values: { slot1: listener } });
    await expect(web.autocomplete('values', 'slot1', 'on', { columns: '3' })).resolves.toEqual([{ name: 'One', id: '1' }]);
    expect(listener).toHaveBeenCalledWith('on', { columns: '3' });
    await expect(web.autocomplete('values', 'nope', '', {})).rejects.toThrow();
    await expect(web.autocomplete('__proto__', 'x', '', {})).rejects.toThrow();
  });

  it("reads the app's strings, falling back to English", async () => {
    const { web } = setup();
    expect(((await web.appStrings('da')) as any).web.edit).toBe('Redigér');
    expect(((await web.appStrings('xx')) as any).web.edit).toBe('Edit');
  });

  it('has a listener for every autocomplete setting in the manifest, and none other', () => {
    const table = widgetAutocompletes({} as any);
    const want: string[] = [];
    for (const [type, w] of Object.entries(app.widgets) as [string, any][]) {
      for (const s of w.settings ?? []) if (s.type === 'autocomplete') want.push(`${type}.${s.id}`);
    }
    const have = Object.entries(table).flatMap(([type, listeners]) => Object.keys(listeners).map(id => `${type}.${id}`));
    expect(have.sort()).toEqual(want.sort());
  });
});

describe('web dashboards: the app API', () => {
  it("hands a frame's request to its widget's API, the Smart Stack's included", async () => {
    const { homey } = setup();
    const startTimer = vi.fn(async () => ({ instance: 'web-d-w', timers: [], now: 1 }));
    homey.app.timers = { startTimer };
    await api.postWebCall({ homey, body: { type: 'timers', method: 'POST', path: '/start', query: {}, body: { instance: 'web-d-w', minutes: 5, label: '' } } });
    expect(startTimer).toHaveBeenCalledWith('web-d-w', 5, '');
    await expect(api.postWebCall({ homey, body: { type: 'timers', method: 'GET', path: '/start' } })).rejects.toThrow(/Not a widget route/);
    await expect(api.postWebCall({ homey, body: { type: 'constructor', method: 'GET', path: '/x' } })).rejects.toThrow(/Not a widget route/);
    // The stack's own routes are reachable from a web frame (a stack on a web dashboard), unlike from a stack page.
    homey.app.stack = { getPages: vi.fn(async () => ({ ok: true, pages: [] })) };
    homey.app.apiKey = new PersonalApiKey(homey, vi.fn());
    keyApis.set('page-key', { sessions: { getSessionMe: async () => ({ scopes: ['homey.dashboard.readonly'] }) } });
    await expect(api.postWebCall({ homey, body: { type: 'stack', method: 'GET', path: '/pages', query: { dashboardId: 'd' }, key: 'page-key' } }))
      .resolves.toMatchObject({ ok: true, pages: [] });
    keyApis.delete('page-key');
  });

  it("runs a route that acts with the stored key only when the page's own key may do the same", async () => {
    const { homey } = setup();
    const trigger = vi.fn(async () => ({ ok: true }));
    const setVariable = vi.fn(async () => ({ ok: true }));
    homey.app.flows = { trigger };
    homey.app.variables = { set: setVariable };
    homey.app.apiKey = new PersonalApiKey(homey, vi.fn());
    keyApis.set('weak', { sessions: { getSessionMe: async () => ({ scopes: ['homey.app.control'] }) } });
    keyApis.set('flows', { sessions: { getSessionMe: async () => ({ scopes: ['homey.flow.start'] }) } });
    const call = (type: string, path: string, body: object, key?: string) =>
      api.postWebCall({ homey, body: { type, method: 'POST', path, body, key } });
    await expect(call('flows', '/trigger', { id: 'flow:a' }, 'weak')).resolves.toEqual({ ok: false, reason: 'keyScope' });
    await expect(call('flows', '/trigger', { id: 'flow:a' })).resolves.toEqual({ ok: false, reason: 'keyInvalid' });
    await expect(call('flows', '/trigger', { id: 'flow:a' }, 'nope')).resolves.toEqual({ ok: false, reason: 'keyInvalid' });
    await expect(call('variables', '/set', { id: 'v', value: true }, 'flows')).resolves.toEqual({ ok: false, reason: 'keyScope' });
    await expect(call('varpresets', '/set', { id: 'v', value: true }, 'flows')).resolves.toEqual({ ok: false, reason: 'keyScope' });
    // Through a Smart Stack on the page, and a speaker's card (which needs homey.flow, not only flow.start).
    await expect(call('stack', '/call', { type: 'flows', method: 'POST', path: '/trigger', body: { id: 'flow:a' } }, 'weak'))
      .resolves.toEqual({ ok: false, reason: 'keyScope' });
    await expect(call('media', '/button', { deviceId: 'd', id: 'card:homey:device:d:x' }, 'flows')).resolves.toEqual({ ok: false, reason: 'keyScope' });
    expect(trigger).not.toHaveBeenCalled();
    expect(setVariable).not.toHaveBeenCalled();
    await call('flows', '/trigger', { id: 'flow:a' }, 'flows');
    expect(trigger).toHaveBeenCalledTimes(1);
    keyApis.delete('weak');
    keyApis.delete('flows');
  });
});

describe('web dashboards: the routes that act with the stored key', () => {
  // A route left out of routeKeyUse() would let a page whose own key may do less borrow the stored key's permissions.
  it('routeKeyUse() names exactly the widget routes that answer through keyResult()', () => {
    const missed: string[] = [];
    const extra: string[] = [];
    for (const id of readdirSync('widgets')) {
      let source: string;
      try { source = readFileSync(`widgets/${id}/api.ts`, 'utf8'); } catch { continue; }
      // Light Controls' and Lights by Room's shared routes (`...lightRoutes()`): read as if written in the widget's api.ts.
      if (source.includes('...lightRoutes(')) {
        const shared = readFileSync('lib/lightRoutes.ts', 'utf8');
        source += `\n${shared.slice(shared.indexOf('\n    async ') + 1).replace(/^ {2}/gm, '')}`;
      }
      const handlers = source.split(/\n {2}async (?=\w+\()/).slice(1);
      const tileState = source.includes('...tileStateRoute(') || source.includes('...chartStateRoute(');
      expect(handlers.length + (tileState ? 1 : 0)).toBeGreaterThan(0);
      // Every route in the manifest is a handler read here (or the spread tile names, tile or chart state and time format routes,
      // which use no key), so a handler written in another form fails here instead of being skipped.
      const read = [...handlers.map(h => h.match(/^\w+/)![0]), ...(source.includes('...tileNameRoutes') ? Object.keys(tileNameRoutes) : []),
        ...(tileState ? ['getState'] : []), ...(source.includes('...timeFormatRoutes') ? Object.keys(timeFormatRoutes) : [])];
      expect([id, read.sort()]).toEqual([id, Object.keys(app.widgets[id]?.api ?? {}).sort()]);
      for (const handler of handlers) {
        const name = handler.match(/^\w+/)![0];
        const route = app.widgets[id]?.api?.[name];
        if (!route) continue;
        const usesKey = handler.includes('keyResult(');
        const use = routeKeyUse(id, route.method, route.path, { id: '' });
        if (id === 'stack' && name === 'call') continue; // its page's route, checked below
        if (usesKey && !use) missed.push(`${id} ${name}`);
        if (!usesKey && use) extra.push(`${id} ${name}`);
      }
    }
    expect({ missed, extra }).toEqual({ missed: [], extra: [] });
    expect(routeKeyUse('media', 'POST', '/button', { id: 'card:x' })).toBe('cards');
    expect(routeKeyUse('stack', 'POST', '/call', { type: 'flows', method: 'POST', path: '/trigger' })).toBe('flows');
    expect(routeKeyUse('stack', 'POST', '/call', { type: 'lights', method: 'POST', path: '/set' })).toBe(null);
  });
});

describe('web dashboards: the front page', () => {
  it('reorders the dashboards and keeps whether the widgets show', async () => {
    const { homey, web } = setup();
    const [a, b, c] = ['A', 'B', 'C'].map(name => web.save({ name, columns: [[]] }));
    expect(web.front()).toEqual({ widgets: true, sections: [] });
    // Ids it doesn't name keep their order after the named ones; unknown and repeated ids are ignored.
    const res = await api.putWebFront({ homey, body: { order: [c.id, 'nope', a.id, c.id] } });
    expect(res.dashboards.map(d => d.name)).toEqual(['C', 'A', 'B']);
    expect(web.list().map(d => d.id)).toEqual([c.id, a.id, b.id]);
    expect(res.front).toEqual({ widgets: true, sections: [] });
    expect((await api.putWebFront({ homey, body: { widgets: false } })).front).toEqual({ widgets: false, sections: [] });
    expect(web.list().map(d => d.id)).toEqual([c.id, a.id, b.id]); // no order: left as it is
    expect(web.front()).toEqual({ widgets: false, sections: [] });
  });

  it('keeps sections, puts dashboards in them, and takes them out of one deleted', async () => {
    const { homey, web } = setup();
    const [a, b, c] = ['A', 'B', 'C'].map(name => web.save({ name, columns: [[]] }));
    const res = await api.putWebFront({
      homey,
      body: {
        sections: [{ id: 'tests', name: '  Tests  ' }, { id: 'tests', name: 'Again' }, { id: 'bad id!', name: 'X' }, { id: 'rooms', name: 7 }],
        placement: { [a.id]: 'tests', [c.id]: 'nope', [b.id]: 'rooms' },
        order: [b.id, c.id, a.id],
      },
    });
    expect(res.front).toEqual({ widgets: true, sections: [{ id: 'tests', name: 'Tests' }, { id: 'rooms', name: '' }] });
    expect(web.list().map(d => [d.name, d.section])).toEqual([['B', 'rooms'], ['C', undefined], ['A', 'tests']]);
    expect(web.list()[1]).not.toHaveProperty('section');
    // A save from the editor keeps it; a placement of null takes it out.
    web.save({ ...web.list()[2], name: 'A2' });
    expect(web.list()[2].section).toBe('tests');
    web.saveFront({ placement: { [b.id]: null } });
    expect(web.list()[0]).not.toHaveProperty('section');
    // Deleting a section (the list without it) leaves its dashboards in none; the carousel's choice stays.
    web.saveFront({ widgets: false });
    expect(web.saveFront({ sections: [{ id: 'rooms', name: 'Rooms' }] }).front).toEqual({ widgets: false, sections: [{ id: 'rooms', name: 'Rooms' }] });
    expect(web.list().map(d => d.section)).toEqual([undefined, undefined, undefined]);
    // At most 20.
    web.saveFront({ sections: Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, name: `S${i}` })) });
    expect(web.front().sections).toHaveLength(20);
  });

  it('keeps a dashboard\'s icon: an icon setting\'s id or a small picture, never anything else', () => {
    const { web } = setup();
    const icon = (value: unknown) => web.save({ name: 'A', columns: [[]], icon: value }).icon;
    expect(icon('home')).toBe('home');
    expect(icon('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA');
    for (const bad of ['constructor', 'nope', 'data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'javascript:alert(1)', 'data:image/png;base64,AA"', 7, null]) {
      expect(web.save({ name: 'A', columns: [[]], icon: bad })).not.toHaveProperty('icon');
    }
    expect(web.save({ name: 'A', columns: [[]], icon: `data:image/png;base64,${'A'.repeat(MAX_ICON_PICTURE)}` })).not.toHaveProperty('icon');
    const saved = web.save({ name: 'A', columns: [[]], icon: 'home' });
    expect(web.duplicate(saved.id).dashboard.icon).toBe('home');
  });

  it('keeps the web dashboards\' own name and icon, and takes what\'s left out back to Widgetkeeper\'s', () => {
    const { web } = setup();
    expect(web.front()).not.toHaveProperty('brand');
    expect(web.saveFront({ brand: { name: `  ${'x'.repeat(70)}`, icon: 'home' } }).front.brand).toEqual({ name: 'x'.repeat(60), icon: 'home' });
    // Another save of the front page leaves it alone; a name alone drops the icon; nothing valid drops it all.
    expect(web.saveFront({ widgets: false }).front.brand).toEqual({ name: 'x'.repeat(60), icon: 'home' });
    expect(web.saveFront({ brand: { name: 'Solbakken', icon: 'javascript:alert(1)' } }).front.brand).toEqual({ name: 'Solbakken' });
    expect(web.saveFront({ brand: {} }).front).not.toHaveProperty('brand');
  });

  it('a whole restore takes the file\'s name and icon, and keeps these for a file without any', () => {
    const { web } = setup();
    web.save({ name: 'A', columns: [[]] });
    web.saveFront({ brand: { name: 'Solbakken' } });
    const older = JSON.parse(JSON.stringify(web.backup()));
    delete older.front.brand;
    web.restore({ ...older, complete: true });
    expect(web.front().brand).toEqual({ name: 'Solbakken' });
    web.restore({ ...older, front: { ...older.front, brand: { name: 'Other' } }, complete: true });
    expect(web.front().brand).toEqual({ name: 'Other' });
    web.restore({ ...older, front: { ...older.front, brand: { name: 'Not taken' } } }); // only some dashboards
    expect(web.front().brand).toEqual({ name: 'Other' });
  });

  it('copies a dashboard into its section, and a restore brings the sections its dashboards are in', () => {
    const { web } = setup();
    const a = web.save({ name: 'A', columns: [[]] });
    web.saveFront({ sections: [{ id: 'tests', name: 'Tests' }], placement: { [a.id]: 'tests' } });
    expect(web.duplicate(a.id).dashboard.section).toBe('tests');
    const backup = web.backup([a.id]);
    expect(backup.front.sections).toEqual([{ id: 'tests', name: 'Tests' }]);
    web.saveFront({ sections: [{ id: 'other', name: 'Other' }] });
    web.restore(backup); // not `complete`: the section is added after those here
    expect(web.front().sections).toEqual([{ id: 'other', name: 'Other' }, { id: 'tests', name: 'Tests' }]);
    expect(web.list().find(d => d.id === a.id)!.section).toBe('tests');
    web.restore({ ...backup, complete: true }); // the file's front page as it is
    expect(web.front().sections).toEqual([{ id: 'tests', name: 'Tests' }]);
  });
});

describe('web dashboards: duplicate', () => {
  it('copies a dashboard right after it, with the tile names of its widgets', async () => {
    const { homey, web, tileNames } = setup();
    const a = web.save({ name: 'Hall', theme: 'dark', background: 'ocean', columnWidth: 'fit', columns: [[{ id: 'w1', type: 'lights', deviceIds: ['d1'], settings: { renameTiles: true } }], [{ id: 'w2', type: 'timers' }]] });
    expect(a.columnWidth).toBe('fit');
    const b = web.save({ name: 'Kitchen', columns: [[]] });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Porch');
    const res = await api.postWebDashboardCopy({ homey, params: { id: a.id } });
    expect(res.dashboard.id).not.toBe(a.id);
    expect(res.dashboard).toEqual({ ...a, id: res.dashboard.id, name: 'Hall (copy)' }); // homey.__ is undefined here: the English fallback
    expect(web.list().map(d => d.id)).toEqual([a.id, res.dashboard.id, b.id]);
    expect(res.dashboards).toEqual(web.list());
    expect(tileNames.get(`web-${res.dashboard.id}-w1`).names).toEqual({ d1: 'Porch' });
    expect(homey.api.realtime).toHaveBeenLastCalledWith(TILE_NAMES_EVENT, { instance: `web-${res.dashboard.id}-w1`, names: { d1: 'Porch' } });
    tileNames.set(`web-${res.dashboard.id}-w1`, 'd1', 'Front door'); // the copy's names are its own
    expect(tileNames.get(`web-${a.id}-w1`).names).toEqual({ d1: 'Porch' });
    expect(tileNames.get(`web-${res.dashboard.id}-w2`).names).toEqual({});
  });

  it("names the copy in Homey's language, and refuses an unknown dashboard and a 65th", () => {
    const { homey, web } = setup();
    homey.__ = (key: string, tokens?: Record<string, string>) => (key === 'web.copyName' ? `${tokens!.name} (kopi)` : key === 'web.untitled' ? 'Dashboard' : undefined);
    const a = web.save({ name: '', columns: [[]] });
    expect(web.duplicate(a.id).dashboard.name).toBe('Dashboard (kopi)');
    expect(() => web.duplicate('nope')).toThrow(/No such dashboard/);
    for (let i = web.list().length; i < 64; i++) web.save({ name: `D${i}`, columns: [[]] });
    expect(() => web.duplicate(a.id)).toThrow(/At most 64/);
  });

  it('needs the session while a password is set', async () => {
    const { homey, web } = setup();
    const a = web.save({ name: 'Hall', columns: [[]] });
    await homey.app.webPassword.setPassword('correct horse');
    await expect(api.postWebDashboardCopy({ homey, params: { id: a.id } })).rejects.toThrow(/password required/);
    const { token } = await homey.app.webPassword.login('correct horse');
    await expect(api.postWebDashboardCopy({ homey, query: { session: token }, params: { id: a.id } })).resolves.toHaveProperty('dashboard');
  });
});

describe('web dashboards: Copy to… (one widget)', () => {
  const ids = (d: { columns: { id: string }[][] }) => d.columns.map(c => c.map(w => w.id));

  it('copies a widget to another dashboard at the end of the chosen column, with its tile names and a new id', async () => {
    const { homey, web, tileNames } = setup();
    const a = web.save({ name: 'Hall', columns: [[{ id: 'w1', type: 'lights', title: 'Porch', deviceIds: ['d1'], settings: { groupByZone: true } }]] });
    const b = web.save({ name: 'Kitchen', columns: [[{ id: 'w1', type: 'clock' }], [{ id: 'k2', type: 'clock' }]] });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Front door');
    const res = await api.postWebWidgetCopy({ homey, params: { id: a.id, widget: 'w1' }, body: { to: b.id, column: 1 } });
    expect(res.dashboard.id).toBe(b.id);
    expect(res.widget).not.toBe('w1'); // w1 is taken there
    expect(ids(res.dashboard)).toEqual([['w1'], ['k2', res.widget]]);
    const { id: _id, ...rest } = a.columns[0][0];
    expect(res.dashboard.columns[1][1]).toEqual({ ...rest, id: res.widget });
    expect(res.dashboards).toEqual(web.list());
    expect(web.list().find(d => d.id === a.id)).toEqual(a); // the original stays as it was
    expect(tileNames.get(`web-${b.id}-${res.widget}`).names).toEqual({ d1: 'Front door' });
    tileNames.set(`web-${b.id}-${res.widget}`, 'd1', 'Back door'); // the copy's names are its own
    expect(tileNames.get(`web-${a.id}-w1`).names).toEqual({ d1: 'Front door' });
  });

  it("keeps the widget's id where it's free, and clamps the column (missing: the widget's own, or the last)", () => {
    const { web } = setup();
    const a = web.save({ name: 'A', columns: [[], [], [{ id: 'w', type: 'clock' }]] });
    const b = web.save({ name: 'B', columns: [[{ id: 'x', type: 'clock' }]] });
    const c = web.save({ name: 'C', columns: [[], [], [], []] });
    expect(web.copyWidget(a.id, 'w', b.id, 7)).toMatchObject({ widget: 'w' });
    expect(ids(web.list().find(d => d.id === b.id)!)).toEqual([['x', 'w']]);
    expect(ids(web.copyWidget(a.id, 'w', c.id, undefined).dashboard)).toEqual([[], [], ['w'], []]);
    expect(ids(web.copyWidget(a.id, 'w', c.id, -3).dashboard)[0]).toHaveLength(1);
  });

  it('puts a copy on its own dashboard right after it, with the id the page gave it, and moves a wide widget after it along', () => {
    const { web, tileNames } = setup();
    const a = web.save({ name: 'A', columns: [
      [{ id: 'wide', type: 'cameras', span: 2, at: [2] }, { id: 'v', type: 'clock' }],
      [{ id: 'p', type: 'clock' }, { id: 'w', type: 'clock' }, { id: 'q', type: 'clock' }],
    ] });
    tileNames.set(`web-${a.id}-w`, 'd1', 'Lamp');
    const res = web.copyWidget(a.id, 'w', a.id, 0, 'fresh1');
    expect(res.widget).toBe('fresh1');
    expect(ids(res.dashboard)).toEqual([['wide', 'v'], ['p', 'w', 'fresh1', 'q']]);
    expect(res.dashboard.columns[0][0].at).toEqual([3]); // it sat after w, so it sits after the copy too
    expect(web.copyWidget(a.id, 'p', a.id, 0).dashboard.columns[0][0].at).toEqual([4]);
    expect(tileNames.get(`web-${a.id}-fresh1`).names).toEqual({ d1: 'Lamp' });
    expect(web.copyWidget(a.id, 'w', a.id, 0, 'fresh1').widget).not.toBe('fresh1'); // taken by now
  });

  it("copies a wide widget wide: on its own dashboard with its covers' places, on another under everything it covers", () => {
    const { web } = setup();
    const a = web.save({ name: 'A', columns: [[{ id: 'wide', type: 'cameras', span: 3, at: [1, 0] }], [{ id: 'x', type: 'clock' }], [{ id: 'y', type: 'clock' }]] });
    const b = web.save({ name: 'B', columns: [[{ id: 'm', type: 'clock' }], [{ id: 'n', type: 'clock' }, { id: 'o', type: 'clock' }]] });
    const here = web.copyWidget(a.id, 'wide', a.id, 0, 'w2').dashboard;
    expect(here.columns[0][1]).toMatchObject({ id: 'w2', span: 3, at: [1, 0] });
    const there = web.copyWidget(a.id, 'wide', b.id, 0).dashboard;
    expect(there.columns[0][1]).toMatchObject({ id: 'wide', span: 2, at: [2] }); // two columns there, under n and o
    const last = web.copyWidget(a.id, 'wide', b.id, 1).dashboard;
    expect(last.columns[1][2]).toMatchObject({ id: expect.any(String) });
    expect(last.columns[1][2]).not.toHaveProperty('span'); // the last column: one wide
    expect(last.columns[1][2]).not.toHaveProperty('at');
  });

  it("copies another app's widget with its own two fields", () => {
    const { web } = setup();
    const type = 'homey:app:com.example.garden:plants';
    const a = web.save({ name: 'A', columns: [[{ id: 'g', type, settings: { size: 2 }, trusted: true, scaled: true }]] });
    const b = web.save({ name: 'B', columns: [[]] });
    expect(web.copyWidget(a.id, 'g', b.id, 0).dashboard.columns[0][0]).toEqual({ id: 'g', type, title: '', settings: { size: 2 }, deviceIds: [], trusted: true, scaled: true });
  });

  it('refuses an unknown dashboard or widget and a full dashboard', () => {
    const { web } = setup();
    const a = web.save({ name: 'A', columns: [[{ id: 'w', type: 'clock' }]] });
    const full = web.save({ name: 'Full', columns: Array.from({ length: 6 }, () => Array.from({ length: MAX_WIDGETS / 6 }, () => ({ type: 'clock' }))) });
    expect(full.columns.flat()).toHaveLength(MAX_WIDGETS);
    expect(() => web.copyWidget('nope', 'w', a.id, 0)).toThrow(/No such dashboard/);
    expect(() => web.copyWidget(a.id, 'w', 'nope', 0)).toThrow(/No such dashboard/);
    expect(() => web.copyWidget(a.id, 'nope', a.id, 0)).toThrow(/No such widget/);
    expect(() => web.copyWidget(a.id, 'w', full.id, 0)).toThrow(/At most 120 widgets/);
    expect(web.list().find(d => d.id === full.id)).toEqual(full);
  });

  it('needs the session while a password is set, and the setup says how many widgets fit', async () => {
    const { homey, web } = setup();
    homey.cloud = { getLocalAddress: async () => '192.168.1.20:80', getHomeyId: async () => 'abc123' };
    const a = web.save({ name: 'A', columns: [[{ id: 'w', type: 'clock' }]] });
    await expect(api.getWebSetup({ homey, query: {} })).resolves.toMatchObject({ maxWidgets: MAX_WIDGETS, maxPages: MAX_PAGES });
    await homey.app.webPassword.setPassword('correct horse');
    const call = (query?: Record<string, string>) => api.postWebWidgetCopy({ homey, query, params: { id: a.id, widget: 'w' }, body: { to: a.id } });
    await expect(call()).rejects.toThrow(/password required/);
    const { token } = await homey.app.webPassword.login('correct horse');
    await expect(call({ session: token })).resolves.toHaveProperty('widget');
  });
});

describe('web dashboards: backup and restore', () => {
  it('backs up the dashboards, the front page and their tile names, and restores them as they were', async () => {
    const { homey, web, tileNames } = setup();
    const a = web.save({ name: 'Hall', columns: [[{ id: 'w1', type: 'lights', deviceIds: ['d1'] }]] });
    const b = web.save({
      name: 'Kitchen', background: 'sand', columnWidth: 'narrow',
      columns: [[{ id: 'w1', type: 'timers' }], [{ id: 'w2', type: 'homey:app:com.example.plants:status', scaled: true }]],
    });
    web.saveFront({ order: [b.id, a.id], widgets: false });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Porch');
    tileNames.set('native-widget', 'd1', 'Mine'); // a Homey dashboard widget's: not in the backup
    tileNames.set('web-gone-w1', 'd1', 'Old'); // a deleted web dashboard's: not in it either
    const backup = JSON.parse(JSON.stringify(await api.getWebBackup({ homey })));
    expect(backup).toMatchObject({ format: WEB_BACKUP_FORMAT, version: 1, app: '0.3.0', front: { widgets: false } });
    expect(backup.dashboards.map((d: any) => d.name)).toEqual(['Kitchen', 'Hall']);
    expect(backup.dashboards[0]).toMatchObject({ columnWidth: 'narrow', columns: [[{}], [{ scaled: true }]] });
    expect(backup.tileNames).toEqual({ [`web-${a.id}-w1`]: { d1: 'Porch' } });
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false);

    // Everything changes, then the backup puts it back: its dashboards' old names go, a Homey dashboard's and a dashboard
    // made since stay, with their names.
    web.remove(a.id);
    const later = web.save({ name: 'New', columns: [[{ id: 'w1', type: 'lights' }]] });
    web.saveFront({ widgets: true });
    tileNames.set(`web-${b.id}-w1`, 'x', 'Later');
    tileNames.set(`web-${later.id}-w1`, 'd1', 'Since');
    await expect(api.putWebBackup({ homey, body: { ...backup, complete: true } })).resolves.toEqual({ dashboards: 2, widgets: 3, skipped: 0 });
    expect(web.list().map(d => d.name)).toEqual(['Kitchen', 'New', 'Hall']); // Kitchen in place, Hall added
    expect(web.list().filter(d => d.id !== later.id)).toEqual(backup.dashboards);
    expect(web.front()).toEqual({ widgets: false, sections: [] });
    expect(tileNames.get(`web-${a.id}-w1`).names).toEqual({ d1: 'Porch' });
    expect(tileNames.get(`web-${b.id}-w1`).names).toEqual({});
    expect(tileNames.get(`web-${later.id}-w1`).names).toEqual({ d1: 'Since' });
    expect(tileNames.get('web-gone-w1').names).toEqual({ d1: 'Old' }); // not one of the file's
    expect(tileNames.get('native-widget').names).toEqual({ d1: 'Mine' });
    expect(homey.api.realtime).toHaveBeenCalledWith(TILE_NAMES_EVENT, { instance: `web-${b.id}-w1`, names: {} });
    expect(homey.api.realtime).toHaveBeenCalledWith(TILE_NAMES_EVENT, { instance: `web-${a.id}-w1`, names: { d1: 'Porch' } });
  });

  it('checks a restored dashboard as a saved one, and gives a repeated id a new one without the names', () => {
    const { homey, web, tileNames } = setup();
    const res = web.restore({
      format: WEB_BACKUP_FORMAT,
      version: 1,
      dashboards: [
        { id: 'one', name: 'First', columns: [[{ id: 'w1', type: 'nope' }, { id: 'w2', type: 'timers', settings: { bogus: 1 } }]] },
        { id: 'one', name: 'Second', columns: [[{ id: 'w2', type: 'timers' }]] },
        'not a dashboard',
      ],
      tileNames: JSON.parse('{"web-one-w2": {"a": "  Tea  ", "b": 1}, "native": {"a": "No"}, "__proto__": {"a": "No"}}'),
    });
    expect(res).toEqual({ dashboards: 2, widgets: 2, skipped: 0 });
    const [first, second] = web.list();
    expect(first.id).toBe('one');
    expect(first.columns[0].map(w => w.type)).toEqual(['timers']);
    expect(first.columns[0][0].settings).not.toHaveProperty('bogus');
    expect(second.id).not.toBe('one');
    expect(second.name).toBe('Second');
    expect(web.front()).toEqual({ widgets: true, sections: [] }); // none in the file: the default
    expect(homey.settings.get(TILE_NAMES_SETTING)).toEqual({ 'web-one-w2': { names: { a: 'Tea' }, updatedAt: expect.any(Number) } });
    expect(tileNames.get(`web-${second.id}-w2`).names).toEqual({});
  });

  it('takes the Widget Builder designs its dashboards show along, and an older file leaves them alone', () => {
    const { homey, log, tileNames } = setup();
    const custom = new CustomWidgetService(homey, {} as any, log);
    const web = new WebDashboardService(homey, log, {}, tileNames, custom);
    const shown = custom.save({ name: 'Shown', grid: 12, parts: [{ id: 'h', kind: 'html', html: '<b>\n  Hi</b>', at: { x: 0, y: 0, w: 12, h: 6 } }] });
    custom.save({ name: 'Elsewhere', grid: 12, parts: [] });
    const a = web.save({ name: 'Hall', columns: [[{ id: 'w1', type: 'custom', settings: { design: { id: shown.id, name: 'Shown' } } }]] });
    const file = JSON.parse(JSON.stringify(web.backup([a.id])));
    expect(file.designs.map((d: any) => d.name)).toEqual(['Shown']);
    custom.remove(shown.id);
    const { designs: _, inputs: __, ...older } = file;
    expect(web.restore(older)).toEqual({ dashboards: 1, widgets: 1, skipped: 0, designs: 0, skippedDesigns: 0 });
    expect(custom.get(shown.id)).toBeFalsy();
    expect(web.restore(file)).toEqual({ dashboards: 1, widgets: 1, skipped: 0, designs: 1, skippedDesigns: 0 });
    expect(custom.get(shown.id)!.parts[0].html).toBe('<b>\n  Hi</b>');
  });

  it('refuses a file that is not a backup, and changes nothing', async () => {
    const { homey, web } = setup();
    const a = web.save({ name: 'Hall', columns: [[]] });
    for (const body of [null, {}, { format: 'other', version: 1, dashboards: [] }, { format: WEB_BACKUP_FORMAT, version: 2, dashboards: [] }, { format: WEB_BACKUP_FORMAT, version: 1 }]) {
      await expect(api.putWebBackup({ homey, body })).rejects.toThrow(/Not a Widgetkeeper backup/);
    }
    expect(web.list()).toEqual([a]);
    expect(homey.settings.get(WEB_FRONT_SETTING)).toBe(null);
  });

  it('keeps at most 64: a stored id is still replaced, a new one past them is skipped', async () => {
    const { homey, web } = setup();
    const dashboards = Array.from({ length: 70 }, (_, i) => ({ id: `d${i}`, name: `D${i}`, columns: [[]] }));
    await expect(api.putWebBackup({ homey, body: { format: WEB_BACKUP_FORMAT, version: 1, dashboards } })).resolves.toEqual({ dashboards: 64, widgets: 0, skipped: 6 });
    expect((await api.getWebBackup({ homey })).dashboards).toHaveLength(64);
    expect(web.list()[63].id).toBe('d63');
    const again = [{ id: 'd70', name: 'New', columns: [[]] }, { id: 'd5', name: 'Five', columns: [[]] }];
    await expect(api.putWebBackup({ homey, body: { format: WEB_BACKUP_FORMAT, version: 1, dashboards: again } })).resolves.toEqual({ dashboards: 1, widgets: 0, skipped: 1 });
    expect(web.list()[5].name).toBe('Five');
  });

  it('backs up only the chosen dashboards, with their tile names', async () => {
    const { homey, web, tileNames } = setup();
    const a = web.save({ name: 'Hall', columns: [[{ id: 'w1', type: 'lights' }]] });
    const b = web.save({ name: 'Kitchen', columns: [[{ id: 'w1', type: 'lights' }]] });
    const c = web.save({ name: 'Garden', columns: [[]] });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Porch');
    tileNames.set(`web-${b.id}-w1`, 'd1', 'Hob');
    const backup = await api.getWebBackup({ homey, query: { ids: `${c.id},${a.id},nope` } });
    expect(backup.dashboards.map(d => d.name)).toEqual(['Hall', 'Garden']); // in their stored order
    expect(backup.tileNames).toEqual({ [`web-${a.id}-w1`]: { d1: 'Porch' } });
    expect((await api.getWebBackup({ homey, query: { ids: '' } })).dashboards).toEqual([]);
    expect((await api.getWebBackup({ homey })).dashboards).toHaveLength(3);
  });

  it('restores one dashboard in place and leaves the others, their names and the front page as they are', () => {
    const { homey, web, tileNames } = setup();
    const a = web.save({ name: 'Hall', columns: [[{ id: 'w1', type: 'lights' }]] });
    const b = web.save({ name: 'Kitchen', columns: [[{ id: 'w1', type: 'lights' }]] });
    web.saveFront({ widgets: false });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Porch');
    tileNames.set(`web-${b.id}-w1`, 'd1', 'Hob');
    const backup = web.backup([a.id]);

    web.save({ ...a, name: 'Hall, broken', columns: [[{ id: 'w2', type: 'timers' }]] });
    tileNames.set(`web-${a.id}-w1`, 'd1', 'Wrong');
    tileNames.set(`web-${a.id}-w2`, 'x', 'Gone');
    tileNames.set(`web-${b.id}-w1`, 'd1', 'Oven');
    const realtime = homey.api.realtime as any;
    realtime.mockClear();
    expect(web.restore({ ...backup, front: { widgets: true } })).toEqual({ dashboards: 1, widgets: 1, skipped: 0 });
    expect(web.list().map(d => d.name)).toEqual(['Hall', 'Kitchen']);
    expect(web.list()[0]).toEqual(backup.dashboards[0]);
    expect(web.front()).toEqual({ widgets: false, sections: [] }); // not `complete`
    expect(tileNames.get(`web-${a.id}-w1`).names).toEqual({ d1: 'Porch' });
    expect(tileNames.get(`web-${a.id}-w2`).names).toEqual({});
    expect(tileNames.get(`web-${b.id}-w1`).names).toEqual({ d1: 'Oven' });
    expect(realtime.mock.calls.map((c: any[]) => c[1].instance).sort()).toEqual([`web-${a.id}-w1`, `web-${a.id}-w2`]);

    // A dashboard deleted since comes back at the end.
    web.remove(a.id);
    expect(web.restore(backup)).toEqual({ dashboards: 1, widgets: 1, skipped: 0 });
    expect(web.list().map(d => d.name)).toEqual(['Kitchen', 'Hall']);
  });

  it('is for the web dashboards page: refused while they are off, and needs the session while a password is set', async () => {
    const off = setup({}, false);
    await expect(api.getWebBackup({ homey: off.homey })).rejects.toThrow(/turned off/);
    await expect(api.putWebBackup({ homey: off.homey, body: off.web.backup() })).rejects.toThrow(/turned off/);
    const { homey, web } = setup();
    web.save({ name: 'Hall', columns: [[]] });
    await homey.app.webPassword.setPassword('correct horse');
    await expect(api.getWebBackup({ homey })).rejects.toThrow(/password required/);
    await expect(api.putWebBackup({ homey, body: web.backup() })).rejects.toThrow(/password required/);
    const { token } = await homey.app.webPassword.login('correct horse');
    expect((await api.getWebBackup({ homey, query: { session: token } })).dashboards).toHaveLength(1);
  });
});

describe('web dashboards: turned off', () => {
  it('is off by default: the setup only says so, and every other route refuses', async () => {
    const { homey, web } = setup({}, false);
    web.save({ name: 'Kept', columns: [[]] }); // the dashboards stay while it's off
    const res = await api.getWebSetup({ homey });
    expect(res).toMatchObject({ disabled: true, language: 'en' });
    expect(res).not.toHaveProperty('dashboards');
    expect((res as any).strings.web.off).toBeTruthy();
    await expect(api.postWebCall({ homey, body: { type: 'timers', method: 'GET', path: '/state' } })).rejects.toThrow(/turned off/);
    await expect(api.putWebDashboard({ homey, body: { name: 'x' } })).rejects.toThrow(/turned off/);
    await expect(api.putWebFront({ homey, body: { widgets: false } })).rejects.toThrow(/turned off/);
    await expect(api.getWebDevices({ homey, query: { type: 'lights' } })).rejects.toThrow(/turned off/);
    expect(web.describe()).toMatchObject({ enabled: false, dashboards: 1 });
    homey.settings.set(WEB_ENABLED_SETTING, true);
    expect(web.enabled).toBe(true);
  });

  /** The Homey's own address and id (`homey.cloud`), which the fake Homey lacks. */
  function withCloud(homey: any) {
    homey.cloud = { getLocalAddress: async () => '192.168.1.20:80', getHomeyId: async () => 'abc123' };
    return homey;
  }

  it('refuses the page away from home (?away=1) until remote access is on', async () => {
    const { homey, web } = setup();
    withCloud(homey);
    web.save({ name: 'Kept', columns: [[]] });
    const away = { away: '1' };
    const res = await api.getWebSetup({ homey, query: away });
    expect(res).toMatchObject({ disabled: true, away: true });
    expect(res).not.toHaveProperty('dashboards');
    expect((res as any).strings.web.offAway).toBeTruthy();
    await expect(api.getWebDevices({ homey, query: { type: 'lights', ...away } })).rejects.toThrow(/turned off away from home/);
    await expect(api.postWebLogin({ homey, query: away, body: { password: 'x' } })).rejects.toThrow(/turned off/);
    // At home it works as before, with the limit the page keeps to.
    await expect(api.getWebSetup({ homey, query: {} })).resolves.toMatchObject({ dashboards: expect.any(Array), maxDashboards: MAX_DASHBOARDS });
    expect(web.describe()).toMatchObject({ enabled: true, remote: false });
    homey.settings.set(WEB_REMOTE_SETTING, true);
    await expect(api.getWebSetup({ homey, query: away })).resolves.toHaveProperty('dashboards');
    await expect(api.getWebDevices({ homey, query: { type: 'lights', ...away } })).resolves.toBeTruthy();
  });

  it("gives the settings page both addresses: the home network's and Homey's cloud relay's", async () => {
    const { homey } = setup();
    withCloud(homey);
    const page = `/app/${(homey.manifest as any).id}/settings/dashboard.html`;
    expect(await api.getWebAddress({ homey })).toEqual({
      url: `http://192.168.1.20${page}`,
      remoteUrl: `https://abc123.connect.athom.com${page}`,
    });
  });
});

describe('web dashboards page', () => {
  it("has en.json's strings as its fallback", () => {
    const en = JSON.parse(readFileSync('locales/en.json', 'utf8'));
    const js = readFileSync('settings/dashboard.js', 'utf8').replace(/\r\n/g, '\n');
    const table = js.match(/\n( *)const DEFAULT_STRINGS = (\{[\s\S]*?\n\1\});/);
    expect(table).toBeTruthy();
    const strings = new Function(`return ${table![2]}`)();
    expect(strings).toEqual(en.web);
  });

  it('describes every widget type on the front page', () => {
    const en = JSON.parse(readFileSync('locales/en.json', 'utf8'));
    expect(Object.keys(en.web.about).sort()).toEqual(Object.keys(app.widgets).sort());
  });

  it("loads the kit from where the Homey serves it (a widget's public folder is /app/<appId>/widgets/<id>/)", () => {
    const html = readFileSync('settings/dashboard.html', 'utf8');
    expect(html).toContain('<script src="../widgets/spacer/kit.js"></script>');
    expect(html).toContain('<link rel="stylesheet" href="../widgets/spacer/kit.css">');
    expect(html).not.toContain('/public/');
  });

  it("keeps Keep screen on's silent video a small MP4", () => {
    const js = webPageSource();
    const m = js.match(/const KEEP_AWAKE_VIDEO = 'data:video\/mp4;base64,([A-Za-z0-9+/=]+)';/);
    expect(m).toBeTruthy();
    const mp4 = Buffer.from(m![1], 'base64');
    expect(mp4.subarray(4, 8).toString('latin1')).toBe('ftyp');
    expect(mp4.length).toBeLessThan(4096);
  });

  it('bundles the qrcode-generator version installed, for the settings page\'s screen codes', () => {
    const { version } = JSON.parse(readFileSync('node_modules/qrcode-generator/package.json', 'utf8'));
    expect(readFileSync('settings/qrcode.js', 'utf8').slice(0, 200)).toContain(`qrcode-generator ${version} `);
    expect(readFileSync('settings/index.html', 'utf8')).toContain('<script type="text/javascript" src="qrcode.js"></script>');
  });

  it('bundles the socket.io-client version installed', () => {
    const { version } = JSON.parse(readFileSync('node_modules/socket.io-client/package.json', 'utf8'));
    expect(readFileSync('settings/socket.io.js', 'utf8').slice(0, 200)).toContain(`socket.io-client ${version} `);
  });

  // dev/mock-web-api.js answers the dev pages' /web/setup with its own copy of the editor's sections.
  it("the dev mock's settingSections() agrees with the app's on every widget's settings in every language", () => {
    const mock = new Function(`${readFileSync('dev/mock-web-api.js', 'utf8')}
return mockSettingSections;`)();
    for (const [type, widget] of Object.entries<any>(app.widgets)) {
      for (const lang of ['en', 'nl', 'de', 'fr', 'it', 'sv', 'no', 'es', 'da', 'ru', 'pl', 'ko', 'ar']) {
        expect(mock(widget.settings || [], lang), `${type} (${lang})`).toEqual(settingSections(widget.settings || [], lang));
      }
    }
  });
});

describe('web dashboards: popups (wk-084)', () => {
  it('lists, pictures and answers popups for the page, like its other routes', async () => {
    const { homey } = setup();
    homey.cloud = { getHomeyId: async () => 'homey-id' };
    const asked = homey.app.popups.ask({ target: 'all', text: 'Open the garage?', seconds: 30 });
    await new Promise(r => setTimeout(r, 0));
    const listed = await api.getWebPopups({ homey, query: {} });
    expect(listed.popups.map((p: any) => p.text)).toEqual(['Open the garage?']);
    expect((await api.getWebSetup({ homey, query: {} })).popups!.popups).toHaveLength(1);
    const { id } = listed.popups[0];
    await expect(api.getWebPopupImage({ homey, query: {}, params: { id } })).rejects.toThrow('Not found'); // no picture
    expect(listed.popups[0].buttons).toEqual(['Yes', 'No']);
    expect(await api.postWebPopupAnswer({ homey, query: {}, params: { id }, body: { answer: true } })).toEqual({ ok: true, answer: true, button: 'Yes' });
    await expect(asked).resolves.toEqual({ answer: true, answered: true, button: 'Yes' });
    // Turned off, the page's routes refuse as the rest do.
    const off = setup({}, false);
    await expect(api.getWebPopups({ homey: off.homey, query: {} })).rejects.toThrow(/turned off/);
    await expect(api.postWebPopupAnswer({ homey: off.homey, query: {}, params: { id }, body: { answer: true } })).rejects.toThrow(/turned off/);
  });

  it('lets the prompt page in with the popup token only, web dashboards on or off', async () => {
    const { homey } = setup({}, false);
    await homey.app.popups.show({ target: 'name:hall', text: 'Dinner', seconds: 30 });
    const { id, token } = homey.app.popups.forScreen('hall').popups[0];
    const page = await api.postPopup({ homey, params: { id }, body: { t: token, strings: true } });
    expect(page).toMatchObject({ closed: false, kind: 'message', text: 'Dinner', language: 'en' });
    expect((page as any).strings.yes).toBe('Yes');
    // A poll: how it stands, without the strings.
    const poll = await api.postPopup({ homey, params: { id }, body: { t: token } });
    expect(poll).toMatchObject({ closed: false, text: 'Dinner' });
    expect(poll).not.toHaveProperty('strings');
    await expect(api.postPopup({ homey, params: { id }, body: { t: 'nope' } })).rejects.toThrow('Not found');
    await expect(api.postPopup({ homey, params: { id }, body: {} })).rejects.toThrow('Not found');
    await expect(api.postPopupImage({ homey, params: { id }, body: {} })).rejects.toThrow('Not found');
    await expect(api.postPopupAnswer({ homey, params: { id }, body: { answer: true } })).rejects.toThrow('Not found');
  });

  it('marks exactly the prompt page routes and a screen\'s code public', () => {
    const publicRoutes = Object.entries(app.api).filter(([, r]: [string, any]) => r.public).map(([name]) => name).sort();
    expect(publicRoutes).toEqual(['postPopup', 'postPopupAnswer', 'postPopupImage', 'postWebScreenCode']);
  });
});

describe("web dashboards: a device change needs the page's own key to control devices", () => {
  /** Routes that change something, but neither with the stored key nor on a device (app data, logs, a video stream). */
  const NEUTRAL = new Set([
    'cameras POST /video/offer', 'cameras POST /video/keepalive', 'cameras POST /report', 'cameras POST /snapshot', 'media POST /report',
    'timers POST /start', 'timers POST /action', 'dayssince POST /reset', 'dayssince POST /undo',
    'flowtiles POST /tap', 'custom POST /tap',
    // A read, sent as a POST so the feeds' secret addresses are never in a request's address.
    'calendar POST /events',
  ]);

  // A device change left out of DEVICE_WRITES would let a page whose key may not control devices do it with the app's token.
  it('classifies every route that changes something: the stored key, a device, or neither', () => {
    const unclassified: string[] = [];
    const routes = new Set<string>();
    for (const [id, w] of Object.entries(app.widgets) as [string, any][]) {
      for (const r of Object.values(w.api ?? {}) as { method: string, path: string }[]) {
        const route = `${id} ${r.method} ${r.path}`;
        routes.add(route);
        if (r.method === 'GET' || r.path === '/names' || route === 'stack POST /call' || route === 'custom POST /call') continue;
        if (!routeKeyUse(id, r.method, r.path, { id: '' }) && !DEVICE_WRITES.includes(route) && !NEUTRAL.has(route)) unclassified.push(route);
      }
    }
    expect(unclassified).toEqual([]);
    for (const route of [...DEVICE_WRITES, ...NEUTRAL]) expect(routes).toContain(route);
    expect(pageKeyUse('locks', 'POST', '/open', {})).toBe('devices');
    expect(pageKeyUse('flows', 'POST', '/trigger', {})).toBe('flows');
    expect(pageKeyUse('timers', 'POST', '/start', {})).toBe(null);
    expect(pageKeyUse('stack', 'POST', '/call', { type: 'locks', method: 'POST', path: '/open' })).toBe('devices');
    expect(pageKeyUse('stack', 'POST', '/call', { type: 'media', method: 'POST', path: '/button', body: { id: 'card:x' } })).toBe('cards');
    // A Widget Builder canvas's widget: its own route's, never the Builder's or a stack's own (one level only).
    expect(pageKeyUse('custom', 'POST', '/call', { type: 'locks', method: 'POST', path: '/open' })).toBe('devices');
    expect(pageKeyUse('custom', 'POST', '/call', { type: 'flows', method: 'POST', path: '/trigger' })).toBe('flows');
    expect(pageKeyUse('custom', 'POST', '/call', { type: 'stack', method: 'POST', path: '/call', body: { type: 'locks', method: 'POST', path: '/open' } })).toBe(null);
    // A Keypad press: its Flow, else its source's (a capability is a device change).
    expect(pageKeyUse('keypad', 'POST', '/press', { flow: 'flow:f1', source: 'var:v1' })).toBe('flows');
    expect(pageKeyUse('keypad', 'POST', '/press', { source: 'var:v1', value: 1 })).toBe('variables');
    expect(pageKeyUse('keypad', 'POST', '/press', { flow: '', source: 'cap:d:locked', value: false })).toBe('devices');
    expect(pageKeyUse('keypad', 'POST', '/press', {})).toBe('flows');
    expect(pageKeyUse('custom', 'POST', '/action', { do: 'input', input: 'i1', value: 'now' })).toBe(null);
    expect(pageKeyUse('custom', 'POST', '/action', { do: 'set', slot: 'd1:onoff', value: true })).toBe('devices');
    expect(pageKeyUse('stack', 'POST', '/call', { type: 'custom', method: 'POST', path: '/action', body: { do: 'input' } })).toBe(null);
  });

  it("refuses a device change unless the page's own key may control devices", async () => {
    const { homey } = setup();
    const open = vi.fn(async () => undefined);
    const set = vi.fn(async () => undefined);
    const trigger = vi.fn(async () => undefined);
    homey.app.locks = { open, set };
    homey.app.quickActions = { trigger };
    homey.app.apiKey = new PersonalApiKey(homey, vi.fn());
    keyApis.set('apps-only', { sessions: { getSessionMe: async () => ({ scopes: ['homey.app.control'] }) } });
    keyApis.set('devices', { sessions: { getSessionMe: async () => ({ scopes: ['homey.device.control'] }) } });
    keyApis.set('full', { sessions: { getSessionMe: async () => ({ scopes: ['homey'] }) } });
    const call = (type: string, path: string, body: object, key?: string) =>
      api.postWebCall({ homey, body: { type, method: 'POST', path, body, key } });
    const lock = { deviceId: 'd', capabilityId: 'open_lock' };
    await expect(call('locks', '/open', lock, 'apps-only')).rejects.toThrow(/may not change devices \(keyScope\)/);
    await expect(call('locks', '/open', lock)).rejects.toThrow(/may not change devices \(keyInvalid\)/);
    await expect(call('locks', '/open', lock, 'nope')).rejects.toThrow(/keyInvalid/);
    await expect(call('quickactions', '/trigger', { deviceId: 'd' }, 'apps-only')).rejects.toThrow(/keyScope/);
    // Through a Smart Stack on the page too; a stack inside a stack isn't a route at all.
    await expect(call('stack', '/call', { type: 'locks', method: 'POST', path: '/open', body: lock }, 'apps-only')).rejects.toThrow(/keyScope/);
    await expect(call('stack', '/call', { type: 'stack', method: 'POST', path: '/call', body: { type: 'locks', method: 'POST', path: '/open', body: lock } }, 'apps-only'))
      .rejects.toThrow(/Not a widget route/);
    expect(open).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
    await expect(call('locks', '/open', lock, 'devices')).resolves.toEqual({ ok: true });
    await expect(call('stack', '/call', { type: 'locks', method: 'POST', path: '/set', body: { deviceId: 'd', capabilityId: 'locked', value: false } }, 'full'))
      .resolves.toEqual({ ok: true });
    expect(open).toHaveBeenCalledWith('d', 'open_lock');
    expect(set).toHaveBeenCalledWith('d', 'locked', false);
    for (const k of ['apps-only', 'devices', 'full']) keyApis.delete(k);
  });
});

describe('web dashboards: autocompletes by their own names only', () => {
  it("refuses a setting name that's only an object's property", async () => {
    const listener = vi.fn(async () => [{ name: 'One', id: '1' }]);
    const { homey, web } = setup({ values: { slot1: listener } });
    for (const setting of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      await expect(web.autocomplete('values', setting, 'q', {})).rejects.toThrow(/No autocomplete/);
      await expect(api.postWebAutocomplete({ homey, query: {}, body: { type: 'values', setting, query: 'q' } })).rejects.toThrow(/No autocomplete/);
    }
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('web dashboards: a save made from an older copy (saveEdit)', () => {
  const clock = (id: string, title = '') => ({ id, type: 'clock', title, settings: {}, deviceIds: [] });
  function stored() {
    const s = setup();
    const first = s.web.save({ id: 'd1', name: 'Hall', columns: [[clock('a'), clock('b')], []] });
    return { ...s, first };
  }
  const edit = (d: any, change: (d: any) => void) => { const c = JSON.parse(JSON.stringify(d)); change(c); return c; };
  const ids = (d: any) => d.columns.map((c: any[]) => c.map(w => w.id));

  it('saves one made from the stored copy, or without a revision (a new one, a page from before 1.6.1)', () => {
    const { web, first } = stored();
    const second = web.saveEdit({ ...edit(first, (d) => { d.name = 'Two'; }), rev: revisionOf(first) });
    expect(second).toEqual({ ...first, name: 'Two' });
    expect(web.saveEdit(edit(first, (d) => { d.name = 'Three'; }))).toMatchObject({ id: 'd1', name: 'Three' });
    expect(web.saveEdit({ name: 'New', columns: [[]] })).toMatchObject({ name: 'New' });
    expect(web.list()).toHaveLength(2);
    expect(JSON.stringify(web.list())).not.toContain('rev');
  });

  it('asks for the copy an older one was made from, saving nothing, then keeps both changes', () => {
    const { web, first } = stored();
    const other = web.save(edit(first, (d) => { d.columns[1].push(clock('n')); d.theme = 'dark'; }));
    const mine = { ...edit(first, (d) => { d.columns[0][0].title = 'Mine'; }), rev: revisionOf(first) };
    expect(web.saveEdit(mine)).toEqual({ stale: 'base' });
    expect(web.list()).toEqual([other]);
    const saved = web.saveEdit({ ...mine, base: first }) as any;
    expect(ids(saved)).toEqual([['a', 'b'], ['n']]);
    expect(saved).toMatchObject({ theme: 'dark' });
    expect(saved.columns[0][0].title).toBe('Mine');
    expect(web.list()).toEqual([saved]);
  });

  it('leaves the same thing changed on both to the user: nothing saved until it is sent with force', () => {
    const { web, first } = stored();
    const other = web.save(edit(first, (d) => { d.name = 'Other'; d.columns[1].push(clock('n')); }));
    const mine = { ...edit(first, (d) => { d.name = 'Mine'; }), rev: revisionOf(first), base: first };
    expect(web.saveEdit(mine)).toEqual({ stale: 'conflict', dashboard: other });
    expect(web.list()).toEqual([other]);
    const saved = web.saveEdit({ ...mine, force: true }) as any;
    expect(saved.name).toBe('Mine');
    expect(ids(saved)).toEqual([['a', 'b'], ['n']]); // the rest of the other side's stays
  });

  it("doesn't bring back a deleted dashboard, unless told to", () => {
    const { web, first } = stored();
    web.remove('d1');
    const mine = { ...edit(first, (d) => { d.name = 'Mine'; }), rev: revisionOf(first) };
    expect(web.saveEdit(mine)).toEqual({ stale: 'gone' });
    expect(web.list()).toEqual([]);
    expect(web.saveEdit({ ...mine, force: true })).toMatchObject({ id: 'd1', name: 'Mine' });
  });

  it("doesn't take a setting an app update added for a change of the page's", () => {
    const { web, homey, first } = stored();
    homey.manifest = JSON.parse(JSON.stringify(homey.manifest));
    homey.manifest.widgets.clock.settings.push({ id: 'brandNew', type: 'checkbox', title: { en: 'New' }, value: true });
    // Another browser changed it since; the page's copy doesn't have the setting at all.
    web.save(edit(web.list()[0], (d) => { d.columns[0][1].settings.brandNew = false; }));
    const saved = web.saveEdit({ ...edit(first, (d) => { d.columns[0][0].title = 'Mine'; }), rev: revisionOf(first), base: first }) as any;
    expect(saved.columns[0].map((w: any) => [w.title, w.settings.brandNew])).toEqual([['Mine', true], ['', false]]);
  });

  it('refuses a widget too many instead of dropping the last', () => {
    const { web } = setup();
    const full = web.save({ id: 'full', name: '', columns: [Array.from({ length: 60 }, (_, i) => clock(`a${i}`)), Array.from({ length: 60 }, (_, i) => clock(`b${i}`))] });
    expect(() => web.saveEdit({ ...edit(full, (d) => { d.columns[0].push(clock('more')); }), rev: revisionOf(full) })).toThrow(`At most ${MAX_WIDGETS} widgets`);
    expect(web.list()).toEqual([full]);
  });

  it("gives the revision the page gives (revisionOf in settings/dashboard.js), another for any change", () => {
    const source = webPageSource();
    const start = source.indexOf('function revisionOf(');
    const ofPage = new Function(`${source.slice(start, source.indexOf('\n  }\n', start) + 4)}\nreturn revisionOf;`)();
    const { first } = stored();
    const other = edit(first, (d) => { d.columns[0][0].title = 'Bjørn ☀️'; });
    for (const d of [first, other]) expect(ofPage(JSON.parse(JSON.stringify(d)))).toBe(revisionOf(d));
    expect(revisionOf(first)).not.toBe(revisionOf(other));
  });
});

describe('web dashboards: pages', () => {
  const clock = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'clock', title: '', settings: {}, deviceIds: [], ...extra });
  const ids = (d: any) => d.columns.map((c: any[]) => c.map(w => w.id));

  it('keeps every page\'s columns in one list, and each page\'s count', () => {
    const { web } = setup();
    const d = web.save({ id: 'd', name: 'Tablet', columns: [[clock('a')], [clock('b')], [clock('c')]], pages: [{ id: 'p1', name: ' Home ', columns: 2, extra: 1 }, { id: 'p2', name: '', columns: 1 }] });
    expect(ids(d)).toEqual([['a'], ['b'], ['c']]);
    expect(d.pages).toEqual([{ id: 'p1', name: 'Home', columns: 2 }, { id: 'p2', name: '', columns: 1 }]);
    expect(web.save(d)).toEqual(d);
  });

  it('leaves a dashboard without pages, or with only one, as it always was', () => {
    const { web } = setup();
    const plain = web.save({ id: 'd', name: 'Hall', columns: [[clock('a', { span: 2 })], []] });
    expect(plain).not.toHaveProperty('pages');
    expect(web.save({ ...plain, pages: [{ id: 'p1', name: 'x', columns: 2 }] })).toEqual(plain);
    expect(web.save({ ...plain, pages: 'x' })).toEqual(plain);
    expect(web.save({ id: 'e', name: '', columns: Array.from({ length: 8 }, () => []) }).columns).toHaveLength(6);
  });

  it('takes six columns on each page, losing no widget to counts that do not add up', () => {
    const { web } = setup();
    const columns = Array.from({ length: 16 }, (_, i) => [clock(`w${i}`)]);
    const d = web.save({ id: 'd', name: '', columns, pages: [{ id: 'p', name: '', columns: 8 }, { id: 'p', name: '', columns: 1 }] });
    expect(d.pages!.map(p => p.columns)).toEqual([6, 6]);
    expect(new Set(d.pages!.map(p => p.id)).size).toBe(2);
    expect(ids(d)[5]).toEqual(['w5', 'w6', 'w7']);
    expect(ids(d)[11]).toEqual(['w13', 'w14', 'w15']);
    const short = web.save({ id: 'e', name: '', columns: [[clock('a')]], pages: [{ id: 'p1', name: '', columns: 0 }, { id: '!', name: '', columns: 3 }, { id: 'p3', name: '', columns: 'x' }] });
    expect(ids(short)).toEqual([['a'], [], []]);
    expect(short.pages!.map(p => p.id)).toEqual(['p1', 'page2', 'p3']);
  });

  it('ends a wide widget at its page\'s last column, copied to one too', () => {
    const { web } = setup();
    const d = web.save({ id: 'd', name: '', columns: [[], [clock('a', { span: 3, at: [1, 1] })], [], []], pages: [{ id: 'p1', name: '', columns: 3 }, { id: 'p2', name: '', columns: 1 }] });
    expect(d.columns[1][0].span).toBe(2);
    const from = web.save({ id: 'e', name: '', columns: [[clock('wide', { span: 3 })], [], []] });
    const { dashboard } = web.copyWidget(from.id, 'wide', 'd', 2);
    expect(dashboard.columns[2][0]).not.toHaveProperty('span');
    expect(dashboard.pages).toEqual(d.pages);
  });

  it('adds a dashboard as a page, with its tile names, and leaves that one as it is', async () => {
    const { homey, web, tileNames } = setup();
    const to = web.save({ id: 'to', name: 'Tablet', columns: [[clock('a')], []] });
    const from = web.save({ id: 'from', name: 'Kitchen', columns: [[clock('a'), clock('b')]] });
    await tileNames.set('web-from-a', 'x', 'Lamp');
    const res = await api.postWebDashboardPages({ homey, params: { id: to.id }, body: { from: from.id } });
    expect(res.dashboard.pages).toEqual([{ id: expect.any(String), name: '', columns: 2 }, { id: res.page, name: 'Kitchen', columns: 1 }]);
    const [a, b] = res.dashboard.columns[2];
    expect(a.id).not.toBe('a');
    expect(b.id).toBe('b');
    expect(tileNames.get(`web-to-${a.id}`)).toMatchObject({ names: { x: 'Lamp' } });
    expect(web.list().find(d => d.id === 'from')).toEqual(from);
    // One that has pages gives them all, with their names.
    const more = web.addPages('from', 'to');
    expect(more.dashboard.pages!.map(p => p.name)).toEqual(['', '', 'Kitchen']);
    expect(new Set(more.dashboard.columns.flat().map(w => w.id)).size).toBe(5);
  });

  it('refuses an unknown dashboard, too many pages and too many widgets', () => {
    const { web } = setup();
    web.save({ id: 'd', name: '', columns: [[]] });
    web.save({ id: 'full', name: '', columns: [Array.from({ length: MAX_WIDGETS }, (_, i) => clock(`w${i}`))] });
    web.save({ id: 'one', name: '', columns: [[clock('x')]] });
    expect(() => web.addPages('d', 'no')).toThrow('No such dashboard');
    expect(() => web.addPages('no', 'd')).toThrow('No such dashboard');
    expect(() => web.addPages('full', 'one')).toThrow(`At most ${MAX_WIDGETS} widgets`);
    for (let i = 1; i < MAX_PAGES; i++) web.addPages('one', 'd');
    expect(() => web.addPages('one', 'd')).toThrow(`At most ${MAX_PAGES} pages`);
  });

  it('keeps the pages through a duplicate, a backup and a restore', () => {
    const { web } = setup();
    const d = web.save({ id: 'd', name: 'Tablet', columns: [[clock('a')], [clock('b')]], pages: [{ id: 'p1', name: 'Home', columns: 1 }, { id: 'p2', name: 'Energy', columns: 1 }] });
    expect(web.duplicate('d').dashboard).toMatchObject({ pages: d.pages, columns: d.columns });
    const file = JSON.parse(JSON.stringify(web.backup(['d'])));
    web.remove('d');
    web.restore(file);
    expect(web.list().find(x => x.id === 'd')).toEqual(d);
  });
});
