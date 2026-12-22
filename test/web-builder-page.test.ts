// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import api from '../api.js';
import CustomWidgetService, { CUSTOM_DESIGNS_SETTING } from '../lib/CustomWidgetService.js';
import { WEB_ENABLED_SETTING } from '../lib/WebDashboardService.js';
import WebPassword from '../lib/WebPassword.js';
import { runFile } from './helpers/loadWidget.js';

vi.mock('homey-api', () => homeyApiMock);

// The Widget Builder's page (settings/dashboard-builder.js) on the whole web dashboards page, its requests answered by
// the app's own routes.

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const text = (id: string, o: any = {}) => ({ id, kind: 'text', name: '', text: 'hello', at: { x: 0, y: 0, w: 4, h: 3 }, color: null, icon: null, style: 'none', rules: [], ...o });
const box = (id: string, o: any = {}) => text(id, { kind: 'container', name: 'Box', mode: 'grid', background: { kind: 'none' }, parts: [], style: 'tile', at: { x: 0, y: 0, w: 6, h: 9 }, ...o });
const D = (id: string, name: string, o: any = {}) => ({ id, name, updatedAt: 1, grid: 12, parts: [text('t')], ...o });
const pc = (id: string) => ({ id, title: id, type: 'number', units: '%', decimals: 2, min: 0, max: 1, values: null, value: 0.5 });
const DEVICES = [
  { id: 'dev1', name: 'Lamp', caps: [pc('dim'), { id: 'onoff', title: 'On', type: 'boolean', units: null, decimals: null, min: null, max: null, values: null, value: true }] },
  { id: 'dev2', name: 'Heater', caps: [{ id: 'target_temperature', title: 'Target', type: 'number', units: '°C', decimals: 1, min: 5, max: 30, values: null, value: 20 }] },
];

let custom: CustomWidgetService;
let homey: any;
let puts: any[] = [];
let options: any[] = [];
let answer: ((method: string, path: string, body: any) => any) | null = null;

async function open(designs: any[], hash: string) {
  puts = [];
  options = [];
  answer = null;
  homey = fakeHomey(fakeApi({}));
  homey.settings.set(WEB_ENABLED_SETTING, true);
  homey.settings.set(CUSTOM_DESIGNS_SETTING, designs);
  const deps = {
    values: { getState: async (slots: string[]) => slots.map((s) => {
      const [deviceId, capabilityId] = s.split(':');
      const dev = DEVICES.find(d => d.id === deviceId);
      const cap = dev?.caps.find(c => c.id === capabilityId);
      return cap ? { deviceId, capabilityId, name: dev!.name, capability: cap, value: cap.value } : { deviceId, capabilityId, missing: true };
    }) },
    variables: { getState: async () => [] }, flows: { getState: async () => [] }, sparklines: { getState: async () => [] },
  };
  custom = new CustomWidgetService(homey, deps as any, vi.fn());
  homey.app = { web: { enabled: true, remote: false, assertEnabled: vi.fn() }, webPassword: new WebPassword(homey, vi.fn()), custom, log: vi.fn(), debug: vi.fn() };
  localStorage.setItem('widgetkeeper.web.key', 'k');
  (globalThis as any).fetch = (window as any).fetch = async (url: string, init: any = {}) => {
    const path = String(url).replace(/^.*\/api\/app\/[^/]+/, '').split('?')[0];
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    if (method === 'PUT' && path === '/web/designs') { puts.push(body); options.push(init); }
    let out: any = {};
    let status = 200;
    try {
      out = answer?.(method, path, body) ?? await route(method, path, body);
    } catch (err: any) {
      status = 500;
      out = { error: err.message };
    }
    return { ok: status === 200, status, text: async () => JSON.stringify(out) };
  };
  runFile('widgets/spacer/public/kit.js');
  runFile('widgets/spacer/public/icons.js');
  for (const m of readFileSync('settings/dashboard.html', 'utf8').matchAll(/<script src="((?:dashboard|app-settings|qrcode)[^"]*)"/g)) runFile(`settings/${m[1]}`);
  document.body.innerHTML = '<div id="app" class="wd"></div>';
  location.hash = hash;
  (window as any).mountWebDashboards(document.getElementById('app'));
  await wait(150);
}
async function route(method: string, path: string, body: any): Promise<any> {
  if (path === '/web/setup') return { appId: 'com.thomassidor.widgetkeeper', homeyId: 'h', language: 'en', strings: {}, widgets: [], dashboards: [], front: {}, designs: custom.all(), inputs: [], feeds: [], popups: { popups: [], now: 0 }, dim: {} };
  if (path === '/web/designs') return method === 'PUT' ? api.putWebDesign({ homey, body }) : api.getWebDesigns({ homey });
  if (path === '/web/designs/preview') return api.postWebDesignPreview({ homey, body });
  if (path === '/web/values') return DEVICES;
  return {};
}

const stored = (id: string) => JSON.parse(JSON.stringify(custom.get(id) ?? null));
const click = (n: Element | undefined | null) => { if (!n) throw new Error('Nothing to click'); n.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
const button = (label: string, root: ParentNode = document) => [...root.querySelectorAll('button, a')].find(x => x.textContent!.trim() === label);
const nameField = () => document.querySelector<HTMLInputElement>('.wdb-name')!;
const put = (field: HTMLInputElement, value: string) => { field.value = value; field.dispatchEvent(new Event('change', { bubbles: true })); };
const alerts = () => [...document.querySelectorAll('.wd-toast')].map(x => x.firstChild!.textContent);
const alertBar = () => document.querySelector('.wd-toast[role="alert"]')!;
/** Selects a component by its name in Layers. */
async function pick(name: string) {
  click(button('Layers'));
  click([...document.querySelectorAll('.wdb-layer-pick')].find(x => x.textContent!.includes(name)));
  await wait(20);
}
/** A setting's field in the inspector, by its label. */
const field = (label: string) => {
  const row = [...document.querySelectorAll('.wdb-insp .wdb-row')].find(r => r.querySelector('.wdb-label')?.textContent === label);
  return row?.querySelector<HTMLInputElement>('input, select')!;
};
/** A tool of the ribbon's tab shown, or a menu's. */
async function tool(label: string) {
  click([...document.querySelectorAll('button')].find(x => `${x.textContent} ${x.title}`.includes(label)));
  await wait(20);
}
const key = (k: string, o: any = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'addEventListener');
  vi.spyOn(document, 'addEventListener');
  (window as any).IntersectionObserver ??= class { observe() {} disconnect() {} unobserve() {} };
  (window as any).ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} };
});

// One page at a time: the last test's no longer listens.
afterEach(() => {
  for (const target of [window, document]) for (const args of vi.mocked(target.addEventListener).mock.calls) (target.removeEventListener as any)(...args);
  vi.restoreAllMocks();
});

describe("the Widget Builder's page: saving (1.6.1's review)", () => {
  it('saves a change made just before another design is opened', async () => {
    await open([D('a', 'A'), D('b', 'B')], '#/builder/a');
    put(nameField(), 'A2');
    location.hash = '#/builder/b';
    await wait(200);
    expect(nameField().value).toBe('B');
    expect(stored('a').name).toBe('A2');
    expect(stored('b').name).toBe('B');
  });

  it('saves changes made one right after the other, each over the last', async () => {
    await open([D('a', 'A')], '#/builder/a');
    put(nameField(), 'A2');
    await wait(520);
    put(nameField(), 'A3');
    await wait(700);
    expect(puts.map(p => p.name)).toEqual(['A2', 'A3']);
    expect(stored('a').name).toBe('A3');
    expect(alerts()).toEqual([]);
  });

  it("stays on Done when the change can't be saved, with Try again and Discard", async () => {
    await open([D('a', 'A')], '#/builder/a');
    answer = (method, path) => { if (method === 'PUT' && path === '/web/designs') throw new Error('busy'); };
    put(nameField(), 'A2');
    click(button('Done'));
    await wait(100);
    expect(location.hash).toBe('#/builder/a');
    expect(alerts()).toEqual(['Not saved']);
    // Done again tries again, and stays while it fails.
    click(button('Done'));
    await wait(100);
    expect(location.hash).toBe('#/builder/a');
    expect(puts).toHaveLength(2);
    answer = null;
    click(button('Try again', alertBar()));
    await wait(100);
    expect(stored('a').name).toBe('A2');
    expect(alertBar()).toBeNull();
    click(button('Done'));
    await wait(100);
    expect(location.hash).toBe('#/builder');
  });

  it('gives a change up on Discard, showing the design as stored', async () => {
    await open([D('a', 'A')], '#/builder/a');
    answer = (method, path) => { if (method === 'PUT' && path === '/web/designs') throw new Error('busy'); };
    put(nameField(), 'A2');
    await wait(700);
    click(button('Discard', alertBar()));
    await wait(50);
    expect(nameField().value).toBe('A');
    expect(alerts()).toEqual([]);
    expect(stored('a').name).toBe('A');
  });

  it('reads a design again as it opens: another browser may have changed it since the page loaded', async () => {
    await open([D('a', 'A')], '#/builder');
    custom.save({ ...stored('a'), parts: [text('t'), text('new')] });
    location.hash = '#/builder/a';
    await wait(200);
    put(nameField(), 'A2');
    await wait(700);
    expect(stored('a')).toMatchObject({ name: 'A2', parts: [{ id: 't' }, { id: 'new' }] });
  });

  it("doesn't write over a design changed elsewhere while it's open: load the newer one, or save a copy", async () => {
    await open([D('a', 'A')], '#/builder/a');
    custom.save({ ...stored('a'), name: 'Elsewhere' });
    put(nameField(), 'Mine');
    await wait(700);
    expect(stored('a').name).toBe('Elsewhere');
    expect(alerts()).toEqual(['This design was changed or deleted somewhere else.']);
    expect(nameField().value).toBe('Mine');
    click(button('Save as a copy', alertBar()));
    await wait(200);
    expect(custom.all().map(d => d.name)).toEqual(['Elsewhere', 'Mine (copy)']);
    expect(nameField().value).toBe('Mine (copy)');
    // And the other way out.
    location.hash = '#/builder/a';
    await wait(200);
    custom.save({ ...stored('a'), name: 'Elsewhere 2' });
    put(nameField(), 'Mine 2');
    await wait(700);
    click(button('Load the newer one', alertBar()));
    await wait(100);
    expect(nameField().value).toBe('Elsewhere 2');
    put(nameField(), 'Mine 3');
    await wait(700);
    expect(stored('a').name).toBe('Mine 3');
  });

  it('sends a change as the tab is closed, in a request that outlives it', async () => {
    await open([D('a', 'A')], '#/builder/a');
    put(nameField(), 'A2');
    window.dispatchEvent(new Event('pagehide'));
    expect(options.map(o => o.keepalive)).toEqual([true]);
    await wait(700);
    expect(stored('a').name).toBe('A2');
    expect(puts).toHaveLength(1);
  });
});

describe("the Widget Builder's page: editing (1.6.1's review)", () => {
  it('keeps what a linked Default shows when it is made standard, as a copy with its own device', async () => {
    await open([D('a', 'A', { parts: [], show: { design: 'b', device: 'dev1' }, contexts: [] }), D('b', 'B', { parts: [text('s', { kind: 'switch', slot: '@:onoff' })] })], '#/builder/a');
    click(button('Design'));
    await tool('Make it standard');
    click(document.querySelector('button.armed'));
    await wait(700);
    expect(stored('a')).toMatchObject({ parts: [{ kind: 'switch', slot: 'dev1:onoff' }] });
    expect(stored('a')).not.toHaveProperty('contexts');
  });

  it('makes a tall component larger with Shift and an arrow', async () => {
    await open([D('a', 'A', { parts: [box('c')] })], '#/builder/a');
    await pick('Box');
    key('ArrowRight', { shiftKey: true });
    await wait(700);
    expect(stored('a').parts[0].at).toEqual({ x: 0, y: 0, w: 7, h: 9 });
  });

  it("detaches a linked ready-made with its own device's values", async () => {
    const use = text('u', { kind: 'use', ready: 'r', device: 'dev1', text: undefined, at: { x: 2, y: 1, w: 4, h: 3 } });
    await open([D('a', 'A', { parts: [use] }), D('r', 'Tile', { ready: true, parts: [text('s', { kind: 'switch', slot: '@:onoff' })] })], '#/builder/a');
    await pick('Tile');
    click(button('Detach'));
    await wait(700);
    expect(stored('a').parts[0]).toMatchObject({ kind: 'switch', slot: 'dev1:onoff', at: { x: 2, y: 1, w: 4, h: 3 } });
  });

  it("refuses a component over the app's limit, saying so", async () => {
    const many = Array.from({ length: 79 }, (_, i) => text(`t${i}`));
    await open([D('a', 'A', { parts: many })], '#/builder/a');
    const add = () => click(document.querySelector('.wdb-lib .wdb-comp'));
    add();
    await wait(20);
    expect(alerts()).toEqual([]);
    add();
    await wait(700);
    expect(alerts()).toEqual(['At most 80 components']);
    expect(puts.at(-1).parts).toHaveLength(80);
  });

  it('shares every canvas whole, without Trust; an import takes none either', async () => {
    const plants = { type: 'homey:app:com.example.garden:plants', settings: { zone: 'back' }, deviceIds: ['p1'], trusted: true };
    const contexts = [{ id: 'm1', name: 'Garden', match: 'any', conds: [], stay: 0, parts: [], show: { widget: plants } }];
    const pages = box('c', { mode: 'pages', pages: [{ name: '1' }, { name: '2' }], nav: 'tabs', parts: [text('u', { kind: 'use', ready: 'r', device: 'dev1', page: 1 })] });
    await open([
      D('a', 'A', { parts: [pages], contexts, enter: 'zoom', highlight: 'glow', highlightColor: 'red' }),
      D('r', 'Tile', { ready: true, parts: [text('s', { kind: 'switch', slot: '@:onoff' })] }),
    ], '#/builder/a');
    click(button('Design'));
    await tool('Export');
    const code = document.querySelector<HTMLTextAreaElement>('dialog textarea')!.value;
    const shared = JSON.parse(code);
    expect(shared).toMatchObject({ enter: 'zoom', highlight: 'glow', highlightColor: 'red', parts: [{ parts: [{ kind: 'switch', slot: 'dev1:onoff', page: 1 }] }] });
    expect(shared.contexts[0].show.widget).toEqual({ ...plants, trusted: undefined });
    expect(code).not.toContain('trusted');
    document.querySelector('dialog')!.remove();
    // One shared from 1.6.0 still carries it.
    await tool('Import');
    document.querySelector<HTMLTextAreaElement>('dialog textarea')!.value = JSON.stringify({ ...shared, name: 'Theirs', show: { widget: plants }, contexts });
    click(document.querySelector('dialog .wd-btn.primary'));
    await wait(200);
    expect(puts).toHaveLength(1);
    expect(JSON.stringify(custom.all().find(d => d.name === 'Theirs'))).toContain('homey:app:com.example.garden:plants');
    expect(JSON.stringify(custom.all().find(d => d.name === 'Theirs'))).not.toContain('trusted');
  });

  it('refuses to import a design the app would keep only a part of', async () => {
    await open([D('a', 'A')], '#/builder/a');
    click(button('Design'));
    await tool('Import');
    document.querySelector<HTMLTextAreaElement>('dialog textarea')!.value = JSON.stringify({ widgetkeeper: 'design', name: 'Big', grid: 12, parts: Array.from({ length: 81 }, (_, i) => text(`t${i}`)) });
    click(document.querySelector('dialog .wd-btn.primary'));
    await wait(50);
    expect(puts).toEqual([]);
    expect(alerts()).toEqual(['At most 80 components']);
  });

  it("replaces a device everywhere, a linked design's and a canvas's widget's too", async () => {
    const contexts = [{ id: 'm1', name: 'Heat', match: 'any', conds: [{ of: { slot: 'dev1:onoff' }, op: 'is', value: 'on' }], stay: 0, parts: [], show: { widget: { type: 'lights', settings: {}, deviceIds: ['dev1', 'x'] } } }];
    await open([D('a', 'A', { parts: [], show: { design: 'b', device: 'dev1' }, contexts }), D('b', 'B')], '#/builder/a');
    click(button('Design'));
    answer = (method, path) => (path === '/web/devices' ? DEVICES.map(d => ({ id: d.id, name: d.name })) : undefined);
    await tool('Replace device');
    const line = [...document.querySelectorAll('.wdb-replace-line')].find(x => x.textContent!.startsWith('Lamp'))!;
    expect(line.textContent).toContain('× 3');
    click(line.querySelector('button'));
    await wait(50);
    click([...document.querySelectorAll('dialog button')].reverse().find(x => x.textContent!.includes('Heater')));
    await wait(20);
    const ok = [...document.querySelectorAll('dialog .wd-btn.primary')].at(-1);
    if (ok) click(ok);
    await wait(700);
    expect(stored('a')).toMatchObject({ show: { design: 'b', device: 'dev2' }, contexts: [{ conds: [{ of: { slot: 'dev2:onoff' } }], show: { widget: { deviceIds: ['dev2', 'x'] } } }] });
  });

  it("finds the list a ready-made's items come from when its Repeater is in a context", async () => {
    const each = text('e', { kind: 'each', ready: 'r', feed: 'bins', path: 'list' });
    const contexts = [{ id: 'm1', name: 'Bins', match: 'any', conds: [], stay: 0, parts: [each] }];
    await open([D('r', 'Bin', { ready: true, parts: [text('i', { kind: 'bar', name: 'Left', src: { feed: '@', path: 'days' } })] }), D('a', 'A', { contexts })], '#/builder/r');
    await pick('Left');
    const sample = vi.fn(() => ({ ok: true, sample: { list: [{ days: 3 }] } }));
    answer = (method, path) => (path === '/web/feeds/bins/sample' ? sample() : undefined);
    click(document.querySelector('.wdb-feedsource .wdb-pathfield button'));
    await wait(20);
    expect(sample).toHaveBeenCalled();
  });

  it("drags a library entry by touch only by its icon, so a swipe on the list scrolls", async () => {
    await open([D('a', 'A')], '#/builder/a');
    const entry = document.querySelector<HTMLElement>('.wdb-lib .wdb-comp')!;
    entry.setPointerCapture = () => {};
    const press = (node: Element, pointerType: string) => {
      for (const [type, y] of [['pointerdown', 0], ['pointermove', 40]] as const) node.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientY: y }), { pointerId: 1, pointerType }));
      const dragged = !!document.querySelector('.wdb-ghost');
      entry.dispatchEvent(Object.assign(new MouseEvent('pointercancel'), { pointerId: 1 }));
      return dragged;
    };
    expect([press(entry.querySelector('span')!, 'touch'), press(entry.querySelector('.wdb-comp-icon')!, 'touch'), press(entry.querySelector('span')!, 'mouse')]).toEqual([false, true, true]);
  });
});

describe("the Widget Builder's page: a per cent Homey keeps as 0–1 (1.6.1's review)", () => {
  const choices = (...values: string[]) => values.map(v => ({ label: v, value: v }));
  const values = () => [...document.querySelectorAll<HTMLInputElement>('.wdb-choice .wdb-unit input')].map(x => x.value);

  it('is typed and shown in per cent, designs from before read as the fractions they hold', async () => {
    await open([D('a', 'A', { parts: [text('c', { kind: 'choice', name: 'Level', slot: 'dev1:dim', choices: choices('0', '0.5', '1') })] })], '#/builder/a');
    await pick('Level');
    expect(values()).toEqual(['0', '50', '100']);
    put(document.querySelectorAll<HTMLInputElement>('.wdb-choice .wdb-unit input')[1], '40');
    await wait(700);
    expect(stored('a').parts[0].choices.map((c: any) => c.value)).toEqual(['0', '40', '100']);
    expect(values()).toEqual(['0', '40', '100']);
    // What's left keeps what it means: 1 % alone would read as 100 %.
    put(document.querySelectorAll<HTMLInputElement>('.wdb-choice .wdb-unit input')[0], '1');
    await wait(20);
    for (let i = 0; i < 2; i++) { click(document.querySelectorAll('.wdb-choice')[1].querySelector('button')); await wait(20); }
    await wait(700);
    expect(values()).toEqual(['1']);
    expect(stored('a').parts[0].choices.map((c: any) => c.value)).toEqual(['0.01']);
  });

  it('keeps a range and its step in per cent together', async () => {
    await open([D('a', 'A', { parts: [text('s', { kind: 'stepper', name: 'Level', slot: 'dev1:dim', min: 0.1, max: 1, step: 0.05 })] })], '#/builder/a');
    await pick('Level');
    expect(['Minimum', 'Maximum', 'Step size'].map(l => field(l)?.value)).toEqual(['10', '100', '5']);
    expect(field('Step size').parentElement!.textContent).toBe('%');
    put(field('Minimum'), '20');
    await wait(700);
    expect(stored('a').parts[0]).toMatchObject({ min: 20, max: 100, step: 5 });
    put(field('Step size'), '1');
    await wait(700);
    expect(stored('a').parts[0].step).toBe(1);
    expect(field('Step size').value).toBe('1');
  });

  it("leaves another value's numbers as they are", async () => {
    await open([D('a', 'A', { parts: [text('s', { kind: 'stepper', name: 'Heat', slot: 'dev2:target_temperature', min: 1, step: 0.5 })] })], '#/builder/a');
    await pick('Heat');
    expect([field('Minimum').value, field('Step size').value]).toEqual(['1', '0.5']);
    expect(document.querySelector('.wdb-unit')).toBeNull();
  });
});
