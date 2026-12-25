// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey as fakeAppHomey } from './helpers/fakeHomey.js';
import { fakeFrame, frameElements, mountName } from './helpers/fakeFrame.js';
import { loadMount, loadWidget, type WidgetName } from './helpers/loadWidget.js';
import { spyApp } from './helpers/spyApp.js';
import { WEB_APIS } from '../api.js';
import { callWidgetRoute } from '../lib/widgetRoutes.js';

// Each widget's mount.js wires it to a Homey: index.html with the frame's own, the Smart Stack with a stand-in.
const WIDGETS = readdirSync('widgets', { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name !== 'stack').map(d => d.name as WidgetName);

const manifest = JSON.parse(readFileSync('app.json', 'utf8'));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

describe('widget mount.js', () => {
  it.each(WIDGETS)('%s: index.html mounts it with the body and its classes', (id) => {
    const html = readFileSync(`widgets/${id}/public/index.html`, 'utf8');
    expect(html).toContain('<script src="mount.js"></script>');
    expect(html).toContain(`WidgetkeeperKit.followPage(${mountName(id)}(Homey, { root: document.getElementById('root'), frame: document.body }));`);
    const win = loadMount(id);
    expect(win[mountName(id)].frameClass).toBe(html.match(/<body class="([^"]+)">/)![1]);
  });

  it.each(WIDGETS)('%s: mounts into any element and tells Homey it is ready', async (id) => {
    const win = loadWidget(id);
    loadMount(id);
    const { frame, root } = frameElements();
    // Every API call fails, so every widget takes its error path.
    const Homey = fakeFrame({ device: { id: 'd1' }, slot1: { id: 'd1:measure_temperature' }, flow1: { id: 'flow:f1' } });
    expect(() => win[mountName(id)](Homey, { root, frame })).not.toThrow();
    await vi.advanceTimersByTimeAsync(2000);
    expect(Homey.ready).toHaveBeenCalledTimes(1);
    expect(root.childElementCount).toBeGreaterThan(0);
  });

  // The ones CLAUDE.md lists under *Reading again* as without it (Smart Stack's and web dashboards' visits aside).
  const NO_RETRY = ['spacer', 'webpage', 'clock', 'dayssince', 'popups', 'textline'];
  it.each(WIDGETS.filter(id => !NO_RETRY.includes(id)))('%s: tries a failed first read again soon', async (id) => {
    const win = loadWidget(id);
    loadMount(id);
    const { frame, root } = frameElements();
    const Homey = fakeFrame(SETTINGS, { instance: id === 'shortcuts' ? 'web-a-b' : 'w1' });
    win[mountName(id)](Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(2000);
    const reads = () => Homey.api.mock.calls.filter(c => c[1] !== '/time-format' && c[1] !== '/report').length;
    const first = reads();
    expect(first).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(6e3);
    expect(reads()).toBeGreaterThan(first);
  });

  // A Smart Stack keeps every page mounted: the ones that redraw or poll on a timer stop it while another page shows.
  it.each(['cameras', 'charts', 'electricity', 'media', 'sparklines', 'timers', 'totals', 'scatter', 'typicalday', 'dailyrange', 'compare', 'timeline', 'stacked', 'lines', 'gauge'] as WidgetName[])("%s: answers the Smart Stack's setVisible", async (id) => {
    const win = loadWidget(id);
    loadMount(id);
    const root = document.createElement('div');
    document.body.append(root);
    const page = win[mountName(id)](fakeFrame({ device: { id: 'd1' }, slot1: { id: 'd1:measure_temperature' } }), { root, frame: root });
    await vi.advanceTimersByTimeAsync(0);
    expect(typeof page?.setVisible).toBe('function');
    expect(() => { page.setVisible(false); page.setVisible(true); }).not.toThrow();
  });
});

/**
 * Settings that give every widget something to ask for: a device, a slot, a chart, a flow, a variable, a counter, a
 * dashboard, a board … (each widget reads only its own).
 */
const SETTINGS = {
  device: { id: 'd1', name: 'Device' },
  capability: { id: 'measure_temperature', name: 'Temperature' },
  sensor: { id: 'd2:measure_temperature', name: 'Sensor' },
  slot1: { id: 'd1:measure_temperature', name: 'Device · Temperature' },
  second1: { id: 'measure_humidity', name: 'Humidity' },
  chart1: { id: 'd1:measure_power', name: 'Device · Power' },
  slot: { id: 'd1:meter_power', name: 'Device · Energy' },
  xValue: { id: 'd2:measure_temperature', name: 'Outside · Temperature' },
  yValue: { id: 'd1:measure_power', name: 'Device · Power' },
  flow1: { id: 'flow:f1', name: 'Movie' },
  variable: { id: 'v1', name: 'Guests' },
  counter1: { id: 'Filter', name: 'Filter' },
  dashboard: { id: 'dash1', name: 'Hall' },
  dashboard1: { id: 'dash1', name: 'Hall' },
  col1: { id: 'measure_temperature', name: 'Temperature' },
  board: 'Kitchen',
  source: 'variable',
  name: 'Hall',
  showWeather: true,
  url: 'https://example.com/',
  feed1: 'https://example.com/family.ics',
  design: { id: 'design1', name: 'Living room' },
};

/** The widget that only works on a web dashboard. */
const WEB_ONLY = ['shortcuts'];

/** Widgets that make no request of their own here: the Spacer has no API, Web Page asks only for an address with a location in it. */
const NO_REQUESTS = ['spacer', 'webpage'];

describe('widget mount.js: its requests reach its own routes', () => {
  it.each(WIDGETS.filter(id => !NO_REQUESTS.includes(id)))('%s', async (id) => {
    const win = loadWidget(id);
    loadMount(id);
    const { frame, root } = frameElements();
    // Dashboard Shortcuts only works on a web dashboard, whose widget instances are `web-<dashboard>-<widget>`.
    const Homey = fakeFrame(SETTINGS, { deviceIds: ['d1'], instance: WEB_ONLY.includes(id) ? 'web-dash1-w1' : 'w1' });
    win[mountName(id)](Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(2000);
    const requests = Homey.api.mock.calls as unknown as [string, string, unknown?][];
    expect(requests.length).toBeGreaterThan(0);

    const routes = Object.values<any>(manifest.widgets[id].api ?? {}).map(r => `${r.method} ${r.path}`);
    const homey = fakeAppHomey(fakeApi({}));
    homey.manifest = { ...homey.manifest, widgets: manifest.widgets };
    const { app, calls } = spyApp();
    homey.app = app;
    for (const [method, path, body] of requests) {
      const [pathname, qs] = path.split('?');
      expect([id, `${method} ${pathname}`, routes.includes(`${method} ${pathname}`)]).toEqual([id, `${method} ${pathname}`, true]);
      // The route takes what the widget sends: its handler runs through to the services without a missing argument.
      const query = Object.fromEntries(new URLSearchParams(qs ?? ''));
      await callWidgetRoute(homey, WEB_APIS, id, method, pathname, query, body ?? {});
    }
    expect(calls.length).toBeGreaterThan(0);
    // A device widget asks about the devices it was given.
    if (manifest.widgets[id].devices) expect([id, JSON.stringify(calls).includes('"d1"')]).toEqual([id, true]);
  });
});

/**
 * The widgets that show device names (or Flow names: Flow Buttons; or only room names: Moods). The names come with their reads, so these read
 * again when the setting changes.
 */
const DEVICE_NAMES: WidgetName[] = [
  'cameras', 'charts', 'curtains', 'adaptive', 'flows', 'groupaction', 'heatmap', 'keypad', 'lightrooms', 'lights', 'locks', 'media', 'moods', 'quickactions', 'roomhealth',
  'sensoralarms', 'sensordots', 'sparklines', 'thermostat', 'totals', 'scatter', 'typicalday', 'dailyrange', 'compare', 'timeline', 'stacked', 'lines', 'gauge', 'valuematrix', 'valueboard', 'battery', 'devicepanel', 'values', 'combined', 'custom',
];

describe('widget mount.js: the device names setting', () => {
  it.each(WIDGETS)('%s', async (id) => {
    const win = loadWidget(id);
    loadMount(id);
    const { frame, root } = frameElements();
    const Homey = fakeFrame(SETTINGS, { deviceIds: ['d1'], instance: WEB_ONLY.includes(id) ? 'web-dash1-w1' : 'w1' });
    win[mountName(id)](Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(2000);
    const before = Homey.api.mock.calls.length;
    Homey.emit('devicenames:state', { mode: 'before', separator: '|' });
    await vi.advanceTimersByTimeAsync(0);
    expect([id, Homey.api.mock.calls.length > before]).toEqual([id, DEVICE_NAMES.includes(id)]);
  });
});

describe('widget mount.js: a quick action changed in Homey since the tile was drawn', () => {
  const device = (capabilityId: string, value: boolean) => ({ id: 'd1', name: 'Door', icon: null, zone: null, quickAction: { capabilityId, value, actionable: true, momentary: false, icon: null } });

  it.each([['quickactions', '.qa-tile'], ['groupaction', '.ga-tile'], ['adaptive', '.ad-tile']] as const)('%s sends the capability shown; refused, it reads again and says so', async (id, tile) => {
    const win = loadWidget(id);
    loadMount(id);
    const { frame, root } = frameElements();
    let now = device('locked', false);
    const Homey = fakeFrame({}, { api: async (method, path) => {
      if (path === '/trigger') return { ok: false, reason: 'changed' };
      if (method === 'GET' && path.startsWith('/state')) return { state: [now], tileNames: {}, pinned: ['d1'], ranked: [], enough: true };
      throw new Error('offline');
    } });
    win[mountName(id)](Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(2000);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    now = device('onoff', false);
    const reads = () => Homey.api.mock.calls.filter(([method, path]) => method === 'GET' && path.startsWith('/state')).length;
    const before = reads();
    root.querySelector<HTMLElement>(tile)!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.api).toHaveBeenCalledWith('POST', '/trigger', { deviceId: 'd1', value: true, capabilityId: 'locked' });
    expect(reads()).toBe(before + 1);
    expect(root.textContent).toContain('Could not change Door.'); // the message, after the new read
    root.querySelector<HTMLElement>(tile)!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.api).toHaveBeenLastCalledWith('GET', expect.stringContaining('/state'));
    expect(Homey.api).toHaveBeenCalledWith('POST', '/trigger', { deviceId: 'd1', value: true, capabilityId: 'onoff' });
  });
});
