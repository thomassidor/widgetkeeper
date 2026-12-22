import { afterEach, describe, expect, it, vi } from 'vitest';
import CustomWidgetService, { CUSTOM_DESIGNS_SETTING } from '../lib/CustomWidgetService.js';
import { bindItem, designFeeds, readDesign, readPart } from '../lib/customDesigns.js';
import JsonFeedService, { JSON_FEED_EVENT, JSON_FEED_SECRETS, JSON_FEEDS_SETTING } from '../lib/JsonFeedService.js';
import { feedAddress, itemPath, itemsOf, KEY, MAX_FEED_BYTES, pathOf, pathText, readFeeds, readHeaders, readPath, sampleOf, shownValue, valueAt } from '../lib/jsonFeeds.js';
import Secrets from '../lib/secrets.js';
import { fakeApi, fakeHomey } from './helpers/fakeHomey.js';

const part = (id: string, kind: string, o: Record<string, unknown> = {}) => ({ id, kind, at: { x: 0, y: 0, w: 1, h: 1 }, ...o });

const DATA = {
  current: { temp: 21.5, 'wind speed': 4, raining: false, station: 'Solbakken' },
  forecast: [
    { day: 'Mon', high: 6, low: 1 },
    { day: 'Tue', high: 8, low: 2 },
    { day: 'Wed', high: 5, low: -1 },
  ],
};

describe('JSON feed paths', () => {
  it('reads dots, indexes, quoted keys, a leading $ and indexes from the end', () => {
    expect(readPath('current.temp')).toEqual(['current', 'temp']);
    expect(readPath('$.forecast[0].high')).toEqual(['forecast', 0, 'high']);
    expect(readPath('forecast.1.day')).toEqual(['forecast', 1, 'day']);
    expect(readPath('current["wind speed"]')).toEqual(['current', 'wind speed']);
    expect(readPath('forecast[-1]')).toEqual(['forecast', -1]);
    expect(readPath('')).toEqual([]);
    expect(readPath('a[b]')).toBeNull();
    expect(readPath('a[0')).toBeNull();
    expect(readPath('x'.repeat(201))).toBeNull();
  });

  it('writes back keys starting with $, with quotes or a ] as paths that read the same keys', () => {
    const data = { $id: 5, id: 1, 'say "hi"': 2, 'a]b': 3, list: [{ $type: 'x' }] };
    for (const key of ['$id', 'say "hi"', 'a]b']) expect(valueAt(data, pathText([key]))).toBe(data[key as keyof typeof data]);
    expect(pathText(['$id'])).toBe('["$id"]');
    expect(readPath('$id')).toEqual(['$id']);
    expect(readPath('$')).toEqual([]);
    expect(valueAt(data, pathText(['list', 0, '$type']))).toBe('x');
    expect(readPath("a['it\\'s']")).toEqual(['a', "it's"]);
    expect(readPath('a["x"')).toBeNull();
  });

  it('writes a path back the same way, and finds what is there', () => {
    expect(pathOf('$.forecast.0.high')).toBe('forecast[0].high');
    expect(pathOf('current["wind speed"]')).toBe('current["wind speed"]');
    expect(pathText(['a', 'b c', 2])).toBe('a["b c"][2]');
    expect(valueAt(DATA, 'current.temp')).toBe(21.5);
    expect(valueAt(DATA, 'current["wind speed"]')).toBe(4);
    expect(valueAt(DATA, 'forecast[-1].low')).toBe(-1);
    expect(valueAt(DATA, 'forecast[9].low')).toBeUndefined();
    expect(valueAt(DATA, 'current.temp.x')).toBeUndefined();
    expect(valueAt({ a: 1 }, '__proto__')).toBeUndefined();
    expect(valueAt({ a: 1 }, 'constructor')).toBeUndefined();
    expect(valueAt([5, 6], '')).toEqual([5, 6]);
  });

  it("joins a list's item and a path within it", () => {
    expect(itemPath('forecast', 2, 'high')).toBe('forecast[2].high');
    expect(itemPath('', 0, 'name')).toBe('[0].name');
    expect(itemPath('sites', 'a.example.com', '')).toBe('sites["a.example.com"]');
    expect(itemPath('sites', 'plain', '~')).toBe('sites.plain~');
  });

  it("reads a last ~ as the key of what's before it, and an object's entries as items (1.6.0)", () => {
    const data = { sites: { 'a.example.com': 3, b: 0, __proto__: { x: 1 } }, list: ['x', 'y'], '~': 7 };
    expect(readPath('sites.b~')).toEqual(['sites', 'b', KEY]);
    expect(readPath('~')).toEqual([KEY]);
    expect(pathOf('sites["a.example.com"].~')).toBe('sites["a.example.com"]~');
    expect(valueAt(data, 'sites["a.example.com"]~')).toBe('a.example.com');
    expect(valueAt(data, 'list[-1]~')).toBe(1);
    expect(valueAt(data, 'sites.nope~')).toBeUndefined();
    // A key that is ~ itself is quoted.
    expect(pathText(['~'])).toBe('["~"]');
    expect(valueAt(data, '["~"]')).toBe(7);
    expect(itemsOf(data.sites)).toEqual(['a.example.com', 'b']);
    expect(itemsOf(data.list)).toEqual([0, 1]);
    expect(itemsOf(5)).toBeNull();
    expect(itemsOf(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, i])))).toHaveLength(48);
  });

  it('shows numbers, texts and yes/no as they are, a list as its length and an object as nothing', () => {
    expect([shownValue(1.5), shownValue('a'), shownValue(true), shownValue(null), shownValue([1, 2, 3]), shownValue({ a: 1 }), shownValue(NaN)])
      .toEqual([1.5, 'a', true, null, 3, null, null]);
    expect((shownValue('x'.repeat(600)) as string).length).toBe(500);
  });

  it("takes http and https addresses only, the home network's too, and headers HTTP allows", () => {
    expect(feedAddress(' http://192.168.1.20/status.json ')).toBe('http://192.168.1.20/status.json');
    expect(feedAddress('https://api.example.com/x?key=1')).toBe('https://api.example.com/x?key=1');
    expect(feedAddress('file:///etc/passwd')).toBeNull();
    expect(feedAddress('javascript:alert(1)')).toBeNull();
    expect(feedAddress('not an address')).toBeNull();
    expect(readHeaders([['Authorization', 'Bearer x'], { name: 'X-Key', value: 'k' }, ['Bad Name', 'v'], ['X-Split', 'a\r\nb'], ['X-Quote', 'Bearer …']]))
      .toEqual([['Authorization', 'Bearer x'], ['X-Key', 'k']]);
    expect(readFeeds([{ id: 'a', name: 'Weather', every: 5 }, { id: 'b', name: 'weather', every: 7 }, { id: 'a', name: 'Dup' }, { id: '__proto__' }]))
      .toEqual([{ id: 'a', name: 'Weather', every: 5 }, { id: 'b', name: 'b', every: 15 }]);
  });

  it("samples a feed for the builder's tree: lists and objects cut, long texts shortened", () => {
    const big = { list: Array.from({ length: 40 }, (_, i) => i), text: 'y'.repeat(200) };
    const s = sampleOf(big) as any;
    expect(s.list.length).toBe(31);
    expect(s.list[30]).toEqual({ $more: 10 });
    expect(s.text.length).toBe(121);
  });
});

describe('JSON feeds in a design', () => {
  it('reads a feed source wherever a source is picked, and a feed List and Repeater', () => {
    const d = readDesign({
      id: 'd', name: 'D', parts: [
        part('t', 'text', { text: '{1}', refs: [{ feed: 'wx', path: '$.current.temp' }] }),
        part('b', 'bar', { src: { feed: 'wx', path: 'forecast[0].high' }, rules: [{ op: 'above', value: '5', look: 'red', of: { feed: 'wx', path: 'current.temp' } }] }),
        part('l', 'repeat', { feed: 'wx', path: 'forecast', namePath: 'day', valuePath: 'high' }),
        part('e', 'each', { ready: 'r1', feed: 'wx', path: 'forecast', limit: 2 }),
        part('x', 'bar', { src: { feed: 'no good!', path: 'a' } }),
      ],
    })!;
    const [t, b, l, e, x] = d.parts;
    expect(t.refs).toEqual([{ feed: 'wx', path: 'current.temp' }]);
    expect(b.src).toEqual({ feed: 'wx', path: 'forecast[0].high' });
    expect(l).toMatchObject({ feed: 'wx', path: 'forecast', namePath: 'day', valuePath: 'high' });
    expect(e).toMatchObject({ feed: 'wx', path: 'forecast', limit: 2 });
    expect(e.devices).toBeUndefined();
    expect(x.src).toBeUndefined();
    expect([...designFeeds(d)].map(([k, v]) => [k, [...v]])).toEqual([['wx', ['current.temp', 'forecast[0].high']]]);
  });

  it("fills a ready-made's item values in for one item of a list, leaving device values alone", () => {
    const ready = readPart(part('c', 'text', { text: '{1} {2}', refs: [{ feed: '@', path: 'day' }, { slot: '@:measure_temperature' }] }))!;
    expect(bindItem(ready, 'wx', 'forecast', 1).refs).toEqual([{ feed: 'wx', path: 'forecast[1].day' }, { slot: '@:measure_temperature' }]);
  });
});

/** A feed service with one feed and a fetch that answers `body` (a function of the call's number). */
function feedSetup(body: (n: number) => unknown = () => DATA, opts: { status?: number } = {}) {
  const homey = fakeHomey(fakeApi());
  const secrets = Secrets.for(homey);
  let n = 0;
  const fetch = vi.fn(async (_url: string, _init?: any) => {
    n++;
    const b = body(n);
    return new Response(typeof b === 'string' ? b : JSON.stringify(b), { status: opts.status ?? 200 });
  });
  const onChange = vi.fn();
  const feeds = new JsonFeedService(homey, vi.fn(), () => {}, { fetch: fetch as any, onChange, secrets });
  const wx = feeds.save({ name: 'Weather', url: 'https://wx.example.com/now?key=secret', every: 5, headers: [{ name: 'Authorization', value: 'Bearer abc' }] });
  return { homey, secrets, feeds, fetch, onChange, wx };
}

describe('JsonFeedService', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('keeps the address and headers in the secrets file, not the app settings, and never answers a header value', () => {
    const { homey, secrets, feeds, wx } = feedSetup();
    expect(homey.settings.get(JSON_FEEDS_SETTING)).toEqual([{ id: wx.id, name: 'Weather', every: 5 }]);
    expect(JSON.stringify(homey.settings.get(JSON_FEEDS_SETTING))).not.toContain('secret');
    expect(secrets.get(JSON_FEED_SECRETS)).toEqual({ [wx.id]: { url: 'https://wx.example.com/now?key=secret', headers: [['Authorization', 'Bearer abc']] } });
    const [s] = feeds.summary();
    expect(s).toMatchObject({ id: wx.id, name: 'Weather', url: 'https://wx.example.com/now?key=secret', headers: ['Authorization'] });
    expect(JSON.stringify(feeds.summary())).not.toContain('Bearer');
    expect(JSON.stringify(feeds.describe())).not.toContain('secret');
  });

  it('keeps a header whose value is left out, and refuses a bad address, a taken name and too many', () => {
    const { secrets, feeds, wx } = feedSetup();
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://wx.example.com/now?key=secret', headers: [{ name: 'authorization' }, { name: 'X-New', value: '1' }] });
    expect((secrets.get(JSON_FEED_SECRETS) as any)[wx.id].headers).toEqual([['authorization', 'Bearer abc'], ['X-New', '1']]);
    expect(() => feeds.save({ name: 'X', url: 'ftp://x' })).toThrow(expect.objectContaining({ reason: 'address' }));
    expect(() => feeds.save({ name: 'weather', url: 'https://x.test' })).toThrow(expect.objectContaining({ reason: 'taken' }));
    for (let i = 0; i < 19; i++) feeds.save({ name: `F${i}`, url: 'https://x.test' });
    expect(() => feeds.save({ name: 'One more', url: 'https://x.test' })).toThrow(expect.objectContaining({ reason: 'full' }));
    expect(feeds.remove(wx.id)).toBe(true);
    expect((secrets.get(JSON_FEED_SECRETS) as any)[wx.id]).toBeUndefined();
  });

  it('reads once for everyone while fresh, sends the headers, and gives the values of the paths asked', async () => {
    const { feeds, fetch, wx } = feedSetup();
    const wanted = new Map([[wx.id, new Set(['current.temp', 'forecast', 'current'])]]);
    const [a, b] = await Promise.all([feeds.values(wanted), feeds.values(wanted)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer abc' });
    expect(a[wx.id].values).toEqual({ 'current.temp': 21.5, forecast: 3, current: null });
    expect(b).toEqual(a);
    await feeds.values(wanted);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await feeds.count(wx.id, 'forecast')).toBe(3);
  });

  it('reads again after its interval, and says so once something changed: realtime and the trigger', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { homey, feeds, fetch, onChange, wx } = feedSetup(n => (n < 3 ? DATA : { ...DATA, current: { temp: 22 } }));
    await feeds.data(wx.id);
    vi.setSystemTime(Date.now() + 5 * 60e3 + 1);
    await feeds.data(wx.id);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();
    await feeds.refresh(wx.id);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(homey.api.realtime).toHaveBeenCalledWith(JSON_FEED_EVENT, { feed: wx.id });
    expect(onChange).toHaveBeenCalledWith({ feed: 'Weather' }, { feed: wx.id });
  });

  it('keeps the last good read when one fails, and says why one never read fails', async () => {
    const { feeds, wx } = feedSetup(n => (n === 1 ? DATA : 'not json'));
    await feeds.data(wx.id);
    const v = await feeds.values(new Map([[wx.id, new Set(['current.temp'])]]));
    expect(v[wx.id]).toMatchObject({ values: { 'current.temp': 21.5 } });
    // The Flow card's read fails as the camera card's does, though the last good read stays; so does *Read now*.
    await expect(feeds.refresh(wx.id)).rejects.toThrow('Not JSON');
    expect(await feeds.sample(wx.id)).toMatchObject({ ok: true, error: 'json', data: { current: { temp: 21.5 } } });
    const after = await feeds.values(new Map([[wx.id, new Set(['current.temp'])]]));
    expect(after[wx.id]).toMatchObject({ error: 'json', values: { 'current.temp': 21.5 } });

    const bad = feedSetup(() => 'x', { status: 401 });
    const answer = await bad.feeds.values(new Map([[bad.wx.id, new Set(['a'])]]));
    expect(answer[bad.wx.id]).toEqual({ at: null, error: 'status', values: { a: null } });
    expect(await bad.feeds.sample(bad.wx.id)).toEqual({ ok: false, reason: 'status' });
  });

  it('tells the widgets when a feed that failed first is read at last, without a Flow: nothing changed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { homey, feeds, onChange, wx } = feedSetup(n => (n === 1 ? 'oops' : DATA));
    await expect(feeds.data(wx.id)).rejects.toThrow('Not JSON');
    vi.setSystemTime(Date.now() + 5 * 60e3 + 1);
    await feeds.data(wx.id);
    expect(homey.api.realtime.mock.calls).toEqual([[JSON_FEED_EVENT, { feed: wx.id }]]);
    vi.setSystemTime(Date.now() + 5 * 60e3 + 1);
    await feeds.data(wx.id);
    expect(homey.api.realtime).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(await feeds.sample(wx.id)).not.toHaveProperty('error');
  });

  it("never sends a kept header's value to another site: its name stays, to be given again (1.6.1's review)", async () => {
    const { secrets, feeds, fetch, wx } = feedSetup();
    const kept = () => (secrets.get(JSON_FEED_SECRETS) as any)[wx.id].headers;
    // The same site: kept, also when http becomes https.
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://wx.example.com/other' });
    expect(kept()).toEqual([['Authorization', 'Bearer abc']]);
    expect(feeds.summary()[0]).not.toHaveProperty('blank');
    // Another one, with the headers left out or named without a value.
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://other.example/', headers: [{ name: 'Authorization' }, { name: 'X-New', value: '1' }] });
    expect(kept()).toEqual([['Authorization', ''], ['X-New', '1']]);
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://third.example/' });
    expect(feeds.summary()[0]).toMatchObject({ headers: ['Authorization', 'X-New'], blank: ['Authorization', 'X-New'] });
    await feeds.data(wx.id);
    expect(fetch.mock.calls[0][0]).toBe('https://third.example/');
    expect(Object.keys(fetch.mock.calls[0][1].headers)).toEqual(['User-Agent', 'Accept']);
    // And back: gone is gone. Given again, it's sent.
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://wx.example.com/now' });
    expect(kept()).toEqual([['Authorization', ''], ['X-New', '']]);
    feeds.save({ id: wx.id, name: 'Weather', url: 'https://wx.example.com/now', headers: [{ name: 'Authorization', value: 'Bearer new' }] });
    await feeds.data(wx.id);
    expect(fetch.mock.calls[1][1].headers).toMatchObject({ Authorization: 'Bearer new' });
  });

  it('refuses a feed over its size, and never puts the address in an error', async () => {
    const big = feedSetup(() => `"${'x'.repeat(MAX_FEED_BYTES)}"`);
    expect(await big.feeds.sample(big.wx.id)).toEqual({ ok: false, reason: 'large' });
    const homey = fakeHomey(fakeApi());
    const log = vi.fn();
    const feeds = new JsonFeedService(homey, log, () => {}, { fetch: (async () => { throw new TypeError('fetch failed https://wx.example.com/now?key=secret'); }) as any, secrets: Secrets.for(homey) });
    const f = feeds.save({ name: 'W', url: 'https://wx.example.com/now?key=secret' });
    expect(await feeds.sample(f.id)).toEqual({ ok: false, reason: 'fetch' });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
    expect(JSON.stringify(feeds.describe())).not.toContain('secret');
  });
});

describe("the Widget Builder's /state with JSON feeds", () => {
  function setup(parts: unknown[]) {
    const { homey, feeds, wx } = feedSetup();
    const designs = [
      { id: 'd', name: 'D', parts: parts.map(p => JSON.parse(JSON.stringify(p).replaceAll('"WX"', JSON.stringify(wx.id)))) },
      { id: 'r1', name: 'Day', ready: true, parts: [part('c', 'text', { text: '{1}: {2}', refs: [{ feed: '@', path: 'day' }, { feed: '@', path: 'high' }] })] },
    ];
    homey.settings.set(CUSTOM_DESIGNS_SETTING, designs);
    const deps = {
      values: { getState: vi.fn(async () => []) },
      variables: { getState: vi.fn(async () => []) },
      flows: { getState: vi.fn(async () => []) },
      sparklines: { getState: vi.fn(async () => []) },
      feeds,
    };
    const service = new CustomWidgetService(homey, deps as any, vi.fn());
    return { service, wx };
  }

  it("sends the feed values a design reads, a feed List's items and a Repeater's copies per item", async () => {
    const { service, wx } = setup([
      part('t', 'text', { text: '{1}', refs: [{ feed: 'WX', path: 'current.temp' }] }),
      part('l', 'repeat', { feed: 'WX', path: 'forecast', namePath: 'day', valuePath: 'low', test: { op: 'above', value: '0' } }),
      part('e', 'each', { ready: 'r1', feed: 'WX', path: 'forecast', limit: 2 }),
    ]);
    const s: any = await service.getState('d');
    expect(s.feedIds).toEqual([wx.id]);
    expect(s.feedItems.l).toEqual([{ name: 'Mon', value: 1 }, { name: 'Tue', value: 2 }, { name: 'Wed', value: -1 }]);
    expect(s.each.e.devices).toEqual(['#0', '#1']);
    expect(s.feeds[wx.id].values).toEqual({ 'current.temp': 21.5, 'forecast[0].day': 'Mon', 'forecast[0].high': 6, 'forecast[1].day': 'Tue', 'forecast[1].high': 8 });
  });

  it("repeats and lists an object's entries by key, and a copy's tap names the item it shows (1.6.0)", async () => {
    const { service, wx } = setup([
      part('l', 'repeat', { feed: 'WX', path: 'current', namePath: '~', valuePath: '' }),
      part('e', 'each', { ready: 'r1', feed: 'WX', path: 'current', limit: 2 }),
    ]);
    const s: any = await service.getState('d');
    expect(s.feedItems.l).toEqual([{ name: 'temp', value: 21.5 }, { name: 'wind speed', value: 4 }, { name: 'raining', value: false }, { name: 'station', value: 'Solbakken' }]);
    expect(s.each.e).toMatchObject({ devices: ['#0', '#1'], keys: ['temp', 'wind speed'] });
    expect(Object.keys(s.feeds[wx.id].values)).toEqual(['current.temp.day', 'current.temp.high', 'current["wind speed"].day', 'current["wind speed"].high']);
  });

  it("doesn't wait for a feed that doesn't answer, and tells the widgets once it does (1.6.1's review)", async () => {
    vi.useFakeTimers();
    const homey = fakeHomey(fakeApi());
    let answer!: (r: Response) => void;
    const feeds = new JsonFeedService(homey, vi.fn(), () => {}, { fetch: (() => new Promise((r) => { answer = r; })) as any, secrets: Secrets.for(homey) });
    const wx = feeds.save({ name: 'W', url: 'https://x.test', every: 5 });
    homey.settings.set(CUSTOM_DESIGNS_SETTING, [{ id: 'd', name: 'D', grid: 12, parts: [part('t', 'text', { text: '{1}{2}', refs: [{ feed: wx.id, path: 'a' }, { slot: 'x:onoff' }] })] }]);
    const service = new CustomWidgetService(homey as any, { feeds, values: { getState: async () => [] }, variables: {}, flows: {}, sparklines: {} } as any, vi.fn());
    const first = service.getState('d');
    await vi.advanceTimersByTimeAsync(2000);
    expect(await first).toMatchObject({ feeds: { [wx.id]: { values: { a: null } } } });
    // The next one doesn't wait at all while that read is still on its way.
    await service.getState('d');
    expect(homey.api.realtime).not.toHaveBeenCalledWith(JSON_FEED_EVENT, expect.anything());
    answer(new Response('{"a":1}'));
    await vi.advanceTimersByTimeAsync(0);
    expect(homey.api.realtime).toHaveBeenCalledWith(JSON_FEED_EVENT, { feed: wx.id });
    expect(await service.getState('d')).toMatchObject({ feeds: { [wx.id]: { values: { a: 1 } } } });
  });

  it('sends nothing of feeds to a design without one', async () => {
    const { service } = setup([part('t', 'text', { text: 'Hi' })]);
    const s: any = await service.getState('d');
    expect([s.feeds, s.feedItems, s.feedIds]).toEqual([undefined, undefined, undefined]);
  });
});
