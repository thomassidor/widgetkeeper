import { readFileSync } from 'node:fs';
import { APP_SETTINGS_ROUTES } from '../lib/webAppSettings.js';
import { describe, expect, it } from 'vitest';
import { fakeApi, fakeHomey } from './helpers/fakeHomey.js';
import { spyApp, type ServiceCall } from './helpers/spyApp.js';
import { WEB_APIS } from '../api.js';
import { callWidgetRoute } from '../lib/widgetRoutes.js';
import { widgetAutocompletes } from '../lib/widgetAutocompletes.js';
import { webPageSource } from './helpers/webPage.js';

const manifest = JSON.parse(readFileSync('app.json', 'utf8'));

/** A fake Homey whose app is `spyApp()`'s, with the real manifest's widget routes. */
function setup() {
  const homey = fakeHomey(fakeApi({}));
  homey.manifest = { ...homey.manifest, widgets: manifest.widgets };
  const spies = spyApp();
  homey.app = spies.app;
  const call = (type: string, method: string, path: string, query: Record<string, unknown> = {}, body: unknown = {}) =>
    callWidgetRoute(homey, WEB_APIS, type, method, path, query, body);
  return { homey, call, ...spies };
}

const names = { instance: 'w1', key: 'd1', name: 'Sofa' };
const setName = (type: string): Route => [type, 'POST', '/names', {}, names, [['tileNames.set', ['w1', 'd1', 'Sofa']]]];
/** The app's time format (`lib/timeFormat.ts`), spread into every widget that shows a time: no service call. */
const timeFormat = (type: string): Route => [type, 'GET', '/time-format', {}, {}, []];

type Route = [type: string, method: string, path: string, query: Record<string, string>, body: object, calls: ServiceCall[]];

/**
 * Every widget route: the query or body a widget sends, and the service calls the handler makes of it (query values
 * arrive as strings, ids as comma-separated lists).
 */
const ROUTES: Route[] = [
  ['cameras', 'GET', '/state', { deviceIds: 'c1,,c2' }, {}, [['cameras.getState', [['c1', 'c2']]]]],
  ['cameras', 'GET', '/snapshot', { deviceId: 'c1' }, {}, [['cameras.getWidgetSnapshot', ['c1']]]],
  ['cameras', 'GET', '/snapshot', { deviceId: 'c1', maxAge: '3600' }, {}, [['cameras.getKeptSnapshot', ['c1', 3600000, undefined]]]],
  ['cameras', 'GET', '/snapshot', { deviceId: 'c1', maxAge: 'Infinity', have: '5' }, {}, [['cameras.getKeptSnapshot', ['c1', Infinity, 5]]]],
  ['cameras', 'GET', '/snapshot', { deviceId: 'c1', saved: '1' }, {}, [['cameras.getKeptFrame', ['c1', undefined]]]],
  ['cameras', 'POST', '/snapshot', {}, { deviceId: 'c1', type: 'image/jpeg', data: 'AQID' }, [['cameras.keepFrame', ['c1', 'image/jpeg', 'AQID']]]],
  ['cameras', 'POST', '/video/offer', {}, { videoId: 'v1', offer: 'v=0' }, [['cameras.offer', ['v1', 'v=0']]]],
  ['cameras', 'POST', '/video/keepalive', {}, { videoId: 'v1', streamId: 'video_v1' }, [['cameras.keepAlive', ['v1', 'video_v1']]]],
  ['cameras', 'POST', '/report', {}, { text: 'played' }, []],
  setName('cameras'),
  ['charts', 'GET', '/state', { charts: 'd1:measure_power~24h~100~200~,d2:measure_temperature~today~50~300~day' }, {},
    [['sparklines.getWindows', [[{ slot: 'd1:measure_power', span: '24h', from: 100, end: 200, unit: null, use: false, window: true }, { slot: 'd2:measure_temperature', span: 'today', from: 50, end: 300, unit: 'day', use: false, window: true }]]]]],
  // A page loaded before 1.2.0 asks for spans.
  ['charts', 'GET', '/state', { charts: 'd1:measure_power~24h,d2:measure_temperature' }, {},
    [['sparklines.getState', [['d1:measure_power'], '24h']], ['sparklines.getState', [['d2:measure_temperature'], undefined]]]],
  ['clock', 'GET', '/clock', { weather: '1' }, {}, [['weather.getForecast', []]]],
  ['curtains', 'GET', '/state', { deviceIds: 'k1' }, {}, [['curtains.getState', [['k1']]]]],
  ['curtains', 'POST', '/set', {}, { deviceId: 'k1', action: 'up', position: 0.5, extra: 1 }, [['curtains.set', ['k1', { action: 'up', position: 0.5 }]]]],
  setName('curtains'),
  ['dayssince', 'GET', '/state', { counters: JSON.stringify([{ name: 'Filter', amber: 30, red: 60, extra: 1 }]) }, {},
    [['daysSince.sync', [[{ name: 'Filter', amber: 30, red: 60 }]]]]],
  ['dayssince', 'POST', '/reset', {}, { name: 'Filter' }, [['daysSince.reset', ['Filter', true]]]],
  ['dayssince', 'POST', '/undo', {}, { name: 'Filter', at: 5 }, [['daysSince.undo', ['Filter', 5]]]],
  ['flowtiles', 'GET', '/state', { board: 'Car' }, {}, [['flowTiles.get', ['Car']]]],
  ['flowtiles', 'POST', '/tap', {}, { board: 'Car', tile: 'Range', extra: 1 }, [['flowTiles.tap', ['Car', 'Range']]]],
  ['custom', 'GET', '/state', { design: 'd1' }, {}, [['custom.getState', ['d1', undefined]]]],
  ['custom', 'POST', '/set', {}, { design: 'd1', part: 'p1', value: true }, [['custom.setValue', ['d1', 'p1', true, undefined, undefined]]]],
  ['custom', 'POST', '/set', {}, { design: 'd1', part: 'r1', value: false, slot: 'dev:onoff' }, [['custom.setValue', ['d1', 'r1', false, 'dev:onoff', undefined]]]],
  ['custom', 'POST', '/action', {}, { design: 'd1', part: 'p1', index: 1, do: 'flow' }, [['custom.runAction', ['d1', 'p1', 1, 'flow', undefined]]]],
  ['custom', 'GET', '/image', { design: 'd1', part: 'p2' }, {}, [['custom.image', ['d1', 'p2', undefined]]]],
  ['custom', 'POST', '/variable', {}, { design: 'd1', part: 'p1', value: 3 }, [['custom.setVariable', ['d1', 'p1', 3, undefined]]]],
  ['custom', 'POST', '/flow', {}, { design: 'd1', part: 'p1' }, [['custom.startFlow', ['d1', 'p1', undefined]]]],
  ['custom', 'GET', '/state', { design: 'd1', device: 'dev' }, {}, [['custom.getState', ['d1', 'dev']]]],
  ['custom', 'POST', '/set', {}, { design: 'd1', part: 'e1/p1', value: true, device: 'dev' }, [['custom.setValue', ['d1', 'e1/p1', true, undefined, 'dev']]]],
  ['custom', 'POST', '/tap', {}, { design: 'd1', part: 'p1', instance: 'web-x-w' }, [['custom.tap', ['d1', 'p1', 'web-x-w', undefined]]]],
  // A canvas's widget (1.5.2): its own route, through the canvas the design names.
  ['custom', 'POST', '/call', {}, { design: 'd1', context: 'c1', type: 'timers', method: 'POST', path: '/start', body: { instance: 'w1', minutes: 5, label: 'Tea' } },
    [['custom.embedFor', ['d1', 'c1']], ['timers.startTimer', ['w1', 5, 'Tea']]]],
  ['electricity', 'GET', '/snapshot', { deviceId: 'm1', costs: '0' }, {}, [['electricity.getSnapshot', ['m1', { costs: false }]]]],
  ['flows', 'GET', '/state', { ids: 'flow:a,advancedflow:b' }, {}, [['flows.getState', [['flow:a', 'advancedflow:b']]]]],
  ['flows', 'POST', '/trigger', {}, { id: 'flow:a' }, [['flows.trigger', ['flow:a']]]],
  ['heatmap', 'GET', '/history', { deviceId: 'd1', capabilityId: 'alarm_motion', days: '14' }, {}, [['heatmap.getHistory', ['d1', 'alarm_motion', 14]]]],
  ['lightrooms', 'GET', '/state', { deviceIds: 'l1' }, {}, [['lights.getState', [['l1']]], ['lights.zoneIcons', [['z1']]]]],
  ['lightrooms', 'POST', '/set', {}, { deviceId: 'l1', dim: 0.5, onoff: true, extra: 1 },
    [['lights.set', ['l1', { dim: 0.5, onoff: true, temperature: undefined, hue: undefined, saturation: undefined }]]]],
  ['lightrooms', 'GET', '/moods', { zones: 'z1,z2' }, {}, [['lights.getMoods', [['z1', 'z2']]]]],
  ['lightrooms', 'POST', '/mood', {}, { id: 'm1' }, [['lights.setMood', ['m1']]]],
  setName('lightrooms'),
  ['lights', 'GET', '/state', { deviceIds: 'l1,l2' }, {}, [['lights.getState', [['l1', 'l2']]]]],
  ['lights', 'POST', '/set', {}, { deviceId: 'l1', temperature: 0.2, hue: 0.5, saturation: 1 },
    [['lights.set', ['l1', { dim: undefined, onoff: undefined, temperature: 0.2, hue: 0.5, saturation: 1 }]]]],
  ['lights', 'GET', '/moods', { zones: 'z1' }, {}, [['lights.getMoods', [['z1']]]]],
  ['lights', 'POST', '/mood', {}, { id: 'm1' }, [['lights.setMood', ['m1']]]],
  ['moods', 'GET', '/state', { zones: 'z1,z2' }, {}, [['lights.moodRooms', [['z1', 'z2']]]]],
  ['moods', 'POST', '/mood', {}, { id: 'm1' }, [['lights.setMood', ['m1']]]],
  setName('lights'),
  ['locks', 'GET', '/state', { deviceIds: 'k1', open: 'button.open' }, {}, [['locks.getState', [['k1'], 'button.open']]]],
  ['locks', 'POST', '/set', {}, { deviceId: 'k1', capabilityId: 'locked', value: true }, [['locks.set', ['k1', 'locked', true]]]],
  ['locks', 'POST', '/open', {}, { deviceId: 'k1', capabilityId: 'button.open' }, [['locks.open', ['k1', 'button.open']]]],
  setName('locks'),
  ['media', 'GET', '/state', { deviceId: 's1', cards: '1' }, {}, [['media.getState', ['s1', { cards: true }]]]],
  ['media', 'GET', '/speakers', {}, {}, [['media.listSpeakers', []]]],
  ['media', 'POST', '/set', {}, { deviceId: 's1', capabilityId: 'volume_set', value: 0.3, maxVolume: 50 }, [['media.set', ['s1', 'volume_set', 0.3, 50]]]],
  ['media', 'POST', '/button', {}, { deviceId: '', id: 'flow:f1' }, [['media.runButton', ['', 'flow:f1']]]],
  ['media', 'GET', '/art', { deviceId: 's1' }, {}, [['media.getArt', ['s1']]]],
  ['media', 'POST', '/report', {}, { text: 'played' }, []],
  ['pollen', 'GET', '/pollen', {}, {}, [['pollen.getPollen', []]]],
  ['popups', 'GET', '/state', { name: 'Hall' }, {}, [['popups.forScreen', ['Hall']]]],
  ['price', 'GET', '/price', { costs: '0', hours: '36' }, {}, [['electricity.getSnapshot', [null, { costs: false, futureHours: 36, wholeDays: true }]]]],
  ['quickactions', 'GET', '/state', { deviceIds: 'q1' }, {}, [['quickActions.getState', [['q1']]]]],
  ['quickactions', 'POST', '/trigger', {}, { deviceId: 'q1', value: true, capabilityId: 'locked' }, [['quickActions.trigger', ['q1', true, 'locked']]]],
  setName('quickactions'),
  ['groupaction', 'GET', '/state', { deviceIds: 'q1,q2' }, {}, [['quickActions.getState', [['q1', 'q2'], { zones: true }]]]],
  ['groupaction', 'POST', '/trigger', {}, { deviceId: 'q1', value: false, capabilityId: 'onoff' }, [['quickActions.trigger', ['q1', false, 'onoff']]]],
  ['adaptive', 'GET', '/state', { deviceIds: 'q1', count: '9', shown: 'q2,q3' }, {}, [['adaptive.getState', [['q1'], 9, ['q2', 'q3']]]]],
  ['adaptive', 'GET', '/state', { count: 'x' }, {}, [['adaptive.getState', [[], 6, []]]]],
  ['adaptive', 'POST', '/trigger', {}, { deviceId: 'q1', value: true, capabilityId: 'onoff' }, [['quickActions.trigger', ['q1', true, 'onoff']]]],
  ['roomhealth', 'GET', '/state', { deviceIds: 'r1,r2' }, {}, [['roomHealth.getState', [['r1', 'r2']]]]],
  setName('roomhealth'),
  ['sensoralarms', 'GET', '/state', { deviceIds: 'a1' }, {}, [['sensorAlarms.getState', [['a1']]]]],
  setName('sensoralarms'),
  ['sensordots', 'GET', '/state', { deviceIds: 'a1,a2' }, {}, [['sensorAlarms.getState', [['a1', 'a2']]]]],
  ['shortcuts', 'GET', '/state', { ids: 'd1,d2', instance: 'web-x-w' }, {}, [['web.shortcuts', [['d1', 'd2'], 'web-x-w']], ['tileNames.get', ['web-x-w']]]],
  setName('shortcuts'),
  ['sparklines', 'GET', '/state', { slots: 'd1:measure_power', span: '24h' }, {}, [['sparklines.getState', [['d1:measure_power'], '24h']]]],
  setName('sparklines'),
  ['stack', 'GET', '/pages', { dashboardId: 'dash1' }, {}, [['stack.getPages', ['dash1']]]],
  ['stack', 'POST', '/call', {}, { type: 'timers', method: 'POST', path: '/start', body: { instance: 'w1', minutes: 5, label: 'Tea' } },
    [['timers.startTimer', ['w1', 5, 'Tea']]]],
  ['textline', 'GET', '/state', { board: 'Kitchen', variable: 'v1' }, {}, [['textLines.get', ['Kitchen']], ['variables.getState', [['v1']]]]],
  ['thermostat', 'GET', '/state', { deviceId: 't1', sensor: 's1:measure_temperature' }, {},
    [['thermostat.getState', ['t1']], ['values.getState', [['s1:measure_temperature']]]]],
  ['thermostat', 'POST', '/apply', {}, { deviceId: 't1', values: [{ capabilityId: 'target_temperature', value: 21 }] },
    [['thermostat.apply', ['t1', [{ capabilityId: 'target_temperature', value: 21 }]]]]],
  ['thermostat', 'POST', '/apply', {}, { deviceId: 't1', values: [{ capabilityId: 'target_temperature', value: 21 }], control: true },
    [['thermostat.apply', ['t1', [{ capabilityId: 'target_temperature', value: 21 }], { control: true }]]]],
  ['timers', 'GET', '/state', { instance: 'w1' }, {}, [['timers.getState', ['w1']]]],
  ['timers', 'POST', '/start', {}, { instance: 'w1', minutes: 5, label: 'Tea' }, [['timers.startTimer', ['w1', 5, 'Tea']]]],
  ['timers', 'POST', '/action', {}, { instance: 'w1', id: 't1', action: 'pause' }, [['timers.act', ['w1', 't1', 'pause']]]],
  ['scatter', 'GET', '/state', { charts: 'd2:measure_temperature~7d~100~200~,d1:measure_power~7d~100~200~' }, {},
    [['sparklines.getWindows', [[{ slot: 'd2:measure_temperature', span: '7d', from: 100, end: 200, unit: null, use: false, window: true }, { slot: 'd1:measure_power', span: '7d', from: 100, end: 200, unit: null, use: false, window: true }]]]]],
  ['typicalday', 'GET', '/state', { charts: 'd1:measure_power~1d!~100~200~day,d1:measure_power~7d~50~200~' }, {},
    [['sparklines.getWindows', [[{ slot: 'd1:measure_power', span: '1d!', from: 100, end: 200, unit: 'day', use: false, window: true }, { slot: 'd1:measure_power', span: '7d', from: 50, end: 200, unit: null, use: false, window: true }]]]]],
  ['dailyrange', 'GET', '/state', { charts: 'd1:measure_temperature~1mo!~100~200~month~fine' }, {},
    [['sparklines.getWindows', [[{ slot: 'd1:measure_temperature', span: '1mo!', from: 100, end: 200, unit: 'month', use: false, fine: true, window: true }]]]]],
  ['compare', 'GET', '/state', { charts: 'a:measure_temperature~1d!~100~200~day,b:measure_temperature~1d!~100~200~day' }, {},
    [['sparklines.getWindows', [[{ slot: 'a:measure_temperature', span: '1d!', from: 100, end: 200, unit: 'day', use: false, window: true }, { slot: 'b:measure_temperature', span: '1d!', from: 100, end: 200, unit: 'day', use: false, window: true }]]]]],
  // The states first: a number's points come from Insights, a boolean's changes from the recording (test/timeline-state.test.ts).
  ['timeline', 'GET', '/state', { slots: 'a:alarm_contact,,b:onoff', from: '100', end: '200', unit: 'day' }, {},
    [['values.getState', [['a:alarm_contact', 'b:onoff'], [], { raw: true }]]]],
  ['stacked', 'GET', '/state', { charts: 'm:measure_power~24h~100~200~,a:measure_power~24h~100~200~' }, {},
    [['sparklines.getWindows', [[{ slot: 'm:measure_power', span: '24h', from: 100, end: 200, unit: null, use: false, window: true }, { slot: 'a:measure_power', span: '24h', from: 100, end: 200, unit: null, use: false, window: true }]]]]],
  ['lines', 'GET', '/state', { charts: 'a:measure_temperature~24h~100~200~,b:measure_temperature~24h~100~200~' }, {},
    [['sparklines.getWindows', [[{ slot: 'a:measure_temperature', span: '24h', from: 100, end: 200, unit: null, use: false, window: true }, { slot: 'b:measure_temperature', span: '24h', from: 100, end: 200, unit: null, use: false, window: true }]]]]],
  ['gauge', 'GET', '/state', { charts: 'a:measure_co2~1d!~100~200~day' }, {},
    [['sparklines.getWindows', [[{ slot: 'a:measure_co2', span: '1d!', from: 100, end: 200, unit: 'day', use: false, window: true }]]]]],
  ['totals', 'GET', '/state', { charts: 'd1:meter_power~thisMonth~100~200~month~use,d1:meter_power~thisMonth~50~100~month~use' }, {},
    [['sparklines.getWindows', [[{ slot: 'd1:meter_power', span: 'thisMonth', from: 100, end: 200, unit: 'month', use: true, window: true }, { slot: 'd1:meter_power', span: 'thisMonth', from: 50, end: 100, unit: 'month', use: true, window: true }]]]]],
  ['valuematrix', 'GET', '/state', { deviceIds: 'a,b', capabilityIds: 'measure_temperature,measure_humidity' }, {},
    [['valueMatrix.getState', [['a', 'b'], ['measure_temperature', 'measure_humidity']]]]],
  setName('valuematrix'),
  ['valueboard', 'GET', '/state', { deviceIds: 'a,b' }, {}, [['valueBoard.getState', [['a', 'b'], 'readings']]]],
  ['valueboard', 'GET', '/state', { deviceIds: 'a', values: 'all' }, {}, [['valueBoard.getState', [['a'], 'all']]]],
  ['values', 'GET', '/state', { slots: 'a:measure_temperature,b:measure_power', seconds: ',measure_humidity' }, {},
    [['values.getState', [['a:measure_temperature', 'b:measure_power'], ['', 'measure_humidity']]]]],
  setName('values'),
  setName('valueboard'),
  ['battery', 'GET', '/state', { deviceIds: 'a,b' }, {}, [['battery.getState', [['a', 'b']]]]],
  setName('battery'),
  ['devicepanel', 'GET', '/state', { deviceIds: 'v1' }, {}, [['devicePanel.getState', [['v1']]]]],
  ['devicepanel', 'POST', '/set', {}, { deviceId: 'v1', capabilityId: 'clean_full', value: true }, [['devicePanel.set', ['v1', 'clean_full', true]]]],
  setName('devicepanel'),
  setName('sensordots'),
  // Every device with the value when none were picked.
  ['combined', 'GET', '/state', { capabilityId: 'measure_temperature', deviceIds: 'a,b' }, {}, [['combined.getState', ['measure_temperature', ['a', 'b']]]]],
  ['combined', 'GET', '/state', { capabilityId: 'measure_power' }, {}, [['combined.getState', ['measure_power', []]]]],
  setName('combined'),
  ['variables', 'GET', '/state', { ids: 'v1,v2' }, {}, [['variables.getState', [['v1', 'v2']]]]],
  ['variables', 'POST', '/set', {}, { id: 'v1', value: true }, [['variables.set', ['v1', true]]]],
  setName('variables'),
  ['varpresets', 'GET', '/state', { id: 'v1' }, {}, [['variables.getState', [['v1']]]]],
  ['keypad', 'GET', '/state', { source: 'cap:d1:homealarm_state', flows: 'flow:f1,,advanced:a2', code: 'c1' }, {},
    [['keypad.getState', ['cap:d1:homealarm_state', ['flow:f1', 'advanced:a2'], 'c1']]]],
  ['keypad', 'POST', '/press', {}, { flow: 'flow:f1', codeId: 'c1', code: '1234' },
    [['keypad.press', [{ flow: 'flow:f1', codeId: 'c1', code: '1234' }]]]],
  ['varpresets', 'POST', '/set', {}, { id: 'v1', value: 3 }, [['variables.set', ['v1', 3]]]],
  ['weather', 'GET', '/forecast', {}, {}, [['weather.getForecast', []]]],
  ['weather', 'GET', '/forecast', { hours: '228' }, {}, [['weather.getForecast', [228]]]],
  ['webpage', 'GET', '/location', {}, {}, []],
  timeFormat('cameras'),
  timeFormat('flowtiles'),
  timeFormat('charts'),
  timeFormat('clock'),
  timeFormat('compare'),
  timeFormat('dailyrange'),
  timeFormat('electricity'),
  timeFormat('gauge'),
  timeFormat('heatmap'),
  timeFormat('lines'),
  timeFormat('locks'),
  timeFormat('pollen'),
  timeFormat('price'),
  timeFormat('scatter'),
  timeFormat('sensordots'),
  timeFormat('stacked'),
  timeFormat('timeline'),
  timeFormat('timers'),
  timeFormat('totals'),
  timeFormat('typicalday'),
  timeFormat('weather'),
  ['calendar', 'POST', '/events', {}, { feeds: ['https://a.example/x'], from: '2026-12-11', to: '2026-12-17', timeZone: 'America/New_York' }, [['calendar.getEvents', [['https://a.example/x'], '2026-12-11', '2026-12-17', 'America/New_York']]]],
  timeFormat('calendar'),
  ['webpage', 'GET', '/check', { url: 'https://x.example/?a=1' }, {}, [['frameCheck.check', ['https://x.example/?a=1']]]],
];

describe('widget routes: from the request to the service', () => {
  it('has a case for every route in the manifests', () => {
    const want = Object.entries<any>(manifest.widgets).flatMap(([type, w]) => Object.values<any>(w.api ?? {}).map(r => `${type} ${r.method} ${r.path}`));
    const have = new Set(ROUTES.map(([type, method, path]) => `${type} ${method} ${path}`));
    expect(want.filter(r => !have.has(r))).toEqual([]);
  });

  it.each(ROUTES)('%s %s %s', async (type, method, path, query, body, calls) => {
    const { call, calls: made } = setup();
    await call(type, method, path, query, body);
    expect(made).toEqual(calls);
  });

  it('turns the query into what the services take', async () => {
    const { call, calls } = setup();
    await call('electricity', 'GET', '/snapshot', {});
    await call('heatmap', 'GET', '/history', { deviceId: 'd1', capabilityId: 'measure_power' });
    await call('price', 'GET', '/price', {});
    await call('media', 'GET', '/state', { deviceId: 's1' });
    await call('clock', 'GET', '/clock', {});
    await call('textline', 'GET', '/state', { variable: 'none' });
    expect(calls).toEqual([
      ['electricity.getSnapshot', [null, { costs: true }]],
      ['heatmap.getHistory', ['d1', 'measure_power', 7]],
      ['electricity.getSnapshot', [null, { costs: true, futureHours: 24, wholeDays: true }]],
      ['media.getState', ['s1', { cards: false }]],
    ]);
  });

  it.each([
    ['cameras', 'GET', '/snapshot', {}, {}, /deviceId required/],
    ['cameras', 'POST', '/video/offer', {}, { videoId: 'v1' }, /videoId and offer required/],
    ['curtains', 'POST', '/set', {}, { action: 'up' }, /Missing deviceId/],
    ['dayssince', 'GET', '/state', { counters: '{not json' }, {}, /Invalid counters/],
    ['dayssince', 'GET', '/state', { counters: JSON.stringify([{ name: '' }]) }, {}, /Invalid counters/],
    ['flows', 'POST', '/trigger', {}, {}, /Missing id/],
    ['heatmap', 'GET', '/history', { deviceId: 'd1' }, {}, /required/],
    ['lights', 'POST', '/set', {}, { dim: 1 }, /Missing deviceId/],
    ['locks', 'POST', '/open', {}, {}, /Missing deviceId/],
    ['media', 'GET', '/state', {}, {}, /Missing deviceId/],
    ['media', 'POST', '/button', {}, { id: 'flow:f1' }, /Missing deviceId/],
    ['quickactions', 'POST', '/trigger', {}, {}, /Missing deviceId/],
    ['groupaction', 'POST', '/trigger', {}, {}, /Missing deviceId/],
    ['adaptive', 'POST', '/trigger', {}, {}, /Missing deviceId/],
    ['devicepanel', 'POST', '/set', {}, { deviceId: 'v1' }, /Missing capabilityId/],
    ['thermostat', 'POST', '/apply', {}, { deviceId: 't1' }, /Missing values/],
    ['timers', 'GET', '/state', {}, {}, /Missing instance/],
    ['timers', 'POST', '/action', {}, { instance: 'w1', id: 't1', action: 'explode' }, /Unknown action/],
    ['variables', 'POST', '/set', {}, { value: true }, /Missing id/],
    ['varpresets', 'GET', '/state', {}, {}, /Missing id/],
    ['webpage', 'GET', '/check', {}, {}, /Missing address/],
    ['combined', 'GET', '/state', { deviceIds: 'a' }, {}, /Missing capabilityId/],
  ] as const)('%s %s %s refuses a request without what it needs', async (type, method, path, query, body, error) => {
    const { call, calls } = setup();
    await expect(call(type, method, path, query, body)).rejects.toThrow(error);
    expect(calls).toEqual([]);
  });
});

describe('widget autocompletes: from the setting to the service', () => {
  const settings = {
    device: { id: 'd1' }, variable: { id: 'v1' }, slot3: { id: 'd3:measure_power' }, state: { id: 'var:v1' },
  };

  /** Each listener whose list depends on another setting, and the call it makes. */
  const DEPENDENT: [widget: string, setting: string, call: ServiceCall][] = [
    ['thermostat', 'b2Temp', ['thermostat.listTemperatures', ['d1', 'q']]],
    ['thermostat', 'b3Mode', ['thermostat.listEnumOptions', ['d1', 'q']]],
    ['thermostat', 'b1Extra', ['thermostat.listEnumOptions', ['d1', 'q']]],
    ['heatmap', 'capability', ['heatmap.listCapabilities', ['d1', 'q']]],
    ['values', 'second3', ['values.listSecondValues', ['d3:measure_power', 'q', 3]]],
    ['varpresets', 'value2', ['variables.listPresetValues', ['v1', 'q']]],
    ['keypad', 'value3', ['keypad.listStateValues', ['var:v1', 'q']]],
    ['media', 'button2', ['media.listButtons', ['d1', 'q']]],
    ['textline', 'variable', ['variables.listVariables', ['q', { types: ['string'] }]]],
  ];

  it.each(DEPENDENT)('%s %s reads the setting it depends on', async (widget, setting, expected) => {
    const { app, calls } = spyApp();
    await widgetAutocompletes(app as any)[widget][setting]('q', settings);
    expect(calls).toEqual([expected]);
  });

  it('passes what was typed to its service, one call each', async () => {
    const { app, calls } = spyApp();
    const table = widgetAutocompletes(app as any);
    for (const [widget, listeners] of Object.entries(table)) {
      for (const [setting, listener] of Object.entries(listeners)) {
        calls.length = 0;
        await listener('typed', settings);
        expect([widget, setting, calls.length, calls.some(([, args]) => args.includes('typed'))]).toEqual([widget, setting, 1, true]);
      }
    }
  });
});

describe('the pages call routes that exist', () => {
  const routes = Object.values<any>(manifest.api).map(r => `${r.method} ${r.path.replace(/:\w+/g, '*')}`);
  /** A path as written in a page: `${…}` parts are any value. */
  const route = (method: string, path: string) => `${method} ${path.replace(/\$\{[^}]*\}/g, '*')}`;

  it('the web dashboards page (`request()`)', () => {
    const js = webPageSource();
    const used = [...js.matchAll(/\brequest\('(GET|POST|PUT|DELETE)', [`'](\/[^`'?]*)/g)].map(m => route(m[1], m[2]));
    expect(used.length).toBeGreaterThanOrEqual(15);
    expect(used.filter(r => !routes.includes(r))).toEqual([]);
  });

  it("the app settings page's cards (`Homey.api()`), which the web dashboards may call through `/web/app-settings`", () => {
    const html = readFileSync('settings/app-settings.js', 'utf8');
    // A path built with a template (`/keypad-codes/${id}`) counts a plain `${…}` as any value, as on the web page; one
    // that adds a query (`/diagnostics${device ? `?…` : ''}`) ends the path.
    const used = [...html.matchAll(/Homey\.api\('(GET|POST|PUT|DELETE)', [`'](\/(?:[^`'?$]|\$\{[^}`'?]*\})*)/g)].map(m => route(m[1], m[2]));
    expect(used.length).toBeGreaterThanOrEqual(6);
    expect(used.filter(r => !routes.includes(r))).toEqual([]);
    // Every one of them, and nothing else, is in the web dashboards' table, each to the manifest's handler.
    const table = APP_SETTINGS_ROUTES.map(([method, path]) => route(method, path.replace(/:\w+/g, '${id}')));
    expect([...new Set(used)].sort()).toEqual([...table].sort());
    for (const [method, path, handler] of APP_SETTINGS_ROUTES) expect(manifest.api[handler]).toEqual({ method, path });
  });

  it("the popup prompt page (`call()`, POST /popup/:id…)", () => {
    const js = readFileSync('settings/popup.js', 'utf8');
    expect(js).toContain('`/api/app/${appId}/popup/${encodeURIComponent(id)}${path}`');
    const used = [...js.matchAll(/\bcall\('([^']*)'/g)].map(m => `POST /popup/*${m[1]}`);
    expect([...new Set(used)].sort()).toEqual(['POST /popup/*', 'POST /popup/*/answer', 'POST /popup/*/image']);
    expect(used.filter(r => !routes.includes(r))).toEqual([]);
  });
});
