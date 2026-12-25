// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { runFile } from './helpers/loadWidget.js';
import TileNameService from '../lib/TileNameService.js';
import WebDashboardService from '../lib/WebDashboardService.js';

vi.mock('homey-api', () => homeyApiMock);

// A web dashboard's pages (settings/dashboard-pages.js) on the whole web dashboards page, saved by the app's own service.

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const clock = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'clock', title: '', settings: {}, deviceIds: [], ...extra });
const THREE = {
  id: 'hall', name: 'Hall', columns: [[clock('a')], [clock('b')], [clock('c')], [clock('d')]],
  pages: [{ id: 'p1', name: 'Home', columns: 2 }, { id: 'p2', name: 'Energy', columns: 1 }, { id: 'p3', name: '', columns: 1 }],
};

let web: WebDashboardService;
const app = () => document.getElementById('app')!;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const tabs = () => all('.wd-page-tab');
const tab = (name: string) => tabs().find(x => x.textContent === name)!;
const shown = () => tabs().find(x => x.classList.contains('on'))?.textContent;
const grids = () => all('.wd-grid');
const grid = () => all('.wd-grid:not(.off)')[0];
/** The widgets on a grid by their frames' instances. */
const widgets = (g: ParentNode) => [...g.querySelectorAll('iframe')].map(f => /widgetInstanceId=web-[a-z]+-(\w+)/.exec(f.getAttribute('src') || '')?.[1]);
const labelled = (label: string, within = '') => all(`${within} button`).find(x => (x.getAttribute('aria-label') || x.textContent) === label)!;
/** The bin beside the page's name, tapped twice. */
const removePage = () => { const bin = document.querySelector<HTMLElement>('.wd-page-tools .wd-bar-delete')!; bin.click(); bin.click(); };
const stored = (id = 'hall') => JSON.parse(JSON.stringify(web.list().find(d => d.id === id)));

async function open(dashboards: any[], hash: string) {
  const homey: any = fakeHomey(fakeApi({}));
  homey.manifest = JSON.parse(readFileSync('app.json', 'utf8'));
  web = new WebDashboardService(homey, vi.fn(), {}, new TileNameService(homey));
  for (const d of dashboards) web.save(d);
  localStorage.setItem('widgetkeeper.web.key', 'k');
  (globalThis as any).fetch = (window as any).fetch = async (url: string, init: any = {}) => {
    const path = String(url).replace(/^.*\/api\/app\/[^/]+/, '').split('?')[0];
    const body = init.body ? JSON.parse(init.body) : undefined;
    let out: any = {};
    let status = 200;
    try {
      const copy = /^\/web\/dashboards\/(\w+)\/pages$/.exec(path);
      if (path === '/web/setup') {
        out = { appId: 'com.thomassidor.widgetkeeper', homeyId: 'h', language: 'en', strings: {}, widgets: web.widgetTypes('en'), dashboards: web.list(), front: {}, designs: [], inputs: [], feeds: [], popups: { popups: [], now: 0 }, dim: {}, maxPages: 10, maxWidgets: 120 };
      } else if (path === '/web/dashboards' && init.method === 'PUT') out = web.saveEdit(body);
      else if (copy) out = await web.addPages(copy[1], body.from);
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
  (window as any).mountWebDashboards(app());
  await wait(100);
}

/** A finger from one place to another on `node`; `ms` how long it takes. */
async function swipe(node: Element, from: [number, number], to: [number, number], ms = 0) {
  const touch = (type: string, touches: any[], changed: any[]) => {
    const e: any = new Event(type, { bubbles: true });
    e.touches = touches;
    e.changedTouches = changed;
    node.dispatchEvent(e);
  };
  const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY });
  touch('touchstart', [at(from)], [at(from)]);
  if (ms) await wait(ms);
  touch('touchmove', [at(to)], [at(to)]);
  touch('touchend', [], [at(to)]);
}

beforeEach(() => {
  localStorage.clear();
  (window as any).happyDOM.settings.handleDisabledFileLoadingAsSuccess = true; // the frames stay empty
  vi.spyOn(window, 'addEventListener');
  vi.spyOn(document, 'addEventListener');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  (window as any).IntersectionObserver ??= class { observe() {} disconnect() {} unobserve() {} };
  (window as any).ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} };
  if (!(globalThis as any).HTMLDialogElement?.prototype.showModal) (globalThis as any).HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
// One page at a time: the last test's no longer listens.
afterEach(() => {
  for (const target of [window, document]) for (const args of vi.mocked(target.addEventListener).mock.calls) (target.removeEventListener as any)(...args);
  vi.restoreAllMocks();
});

describe('a dashboard with pages, viewed', () => {
  it('shows its first page with a tab for each, one without a name numbered', async () => {
    await open([THREE], '#/d/hall');
    expect(tabs().map(x => x.textContent)).toEqual(['Home', 'Energy', 'Page 3']);
    expect(shown()).toBe('Home');
    expect(grids()).toHaveLength(1);
    expect(widgets(grid())).toEqual(['a', 'b']);
  });

  it('switches without redrawing: every widget keeps its frame and its place in the document', async () => {
    await open([THREE], '#/d/hall');
    const first = grid();
    const frames = [...first.querySelectorAll('iframe')];
    const moved = vi.fn();
    const watch = new MutationObserver(moved);
    watch.observe(first, { childList: true, subtree: true });
    tab('Energy').click();
    expect([shown(), widgets(grid()), location.hash]).toEqual(['Energy', ['c'], '#/d/hall/p/p2']);
    expect(first.classList.contains('off')).toBe(true);
    expect(frames.map(f => f.dataset.wkHidden)).toEqual(['1', '1']);
    tab('Home').click();
    await wait(0);
    expect([shown(), location.hash]).toEqual(['Home', '#/d/hall']);
    expect(grid()).toBe(first);
    expect([...first.querySelectorAll('iframe')]).toEqual(frames);
    expect(frames.map(f => f.dataset.wkHidden)).toEqual([undefined, undefined]);
    expect(moved).not.toHaveBeenCalled();
    watch.disconnect();
  });

  it('opens on the page its address names, and follows the address to another', async () => {
    await open([THREE], '#/d/hall/p/p2');
    expect([shown(), widgets(grid())]).toEqual(['Energy', ['c']]);
    const energy = grid();
    location.hash = '#/d/hall/p/p3';
    await wait(30);
    expect([shown(), widgets(grid())]).toEqual(['Page 3', ['d']]);
    expect(document.contains(energy)).toBe(true);
    location.hash = '#/d/hall/p/gone';
    await wait(30);
    expect([shown(), location.hash]).toEqual(['Home', '#/d/hall']);
  });

  it('goes to the next and previous page with a sideways swipe only', async () => {
    await open([THREE], '#/d/hall');
    await swipe(grid(), [300, 100], [100, 120]);
    expect(shown()).toBe('Energy');
    await swipe(grid(), [100, 100], [300, 100]);
    expect(shown()).toBe('Home');
    await swipe(grid(), [100, 100], [300, 100]); // before the first
    await swipe(grid(), [300, 100], [260, 100]); // too short
    await swipe(grid(), [300, 100], [200, 300]); // a scroll
    const slider = document.createElement('div');
    slider.style.touchAction = 'none';
    grid().append(slider);
    await swipe(slider, [300, 100], [100, 100]);
    expect(shown()).toBe('Home');
  });

  it('draws the other pages ahead, hidden, one after another', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open([THREE], '#/d/hall');
      expect(grids()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(4100);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c']]);
      await vi.advanceTimersByTimeAsync(2600);
      expect(grids().map(widgets)).toEqual([['a', 'b'], ['c'], ['d']]);
      expect([shown(), grids().filter(g => !g.classList.contains('off')).length]).toEqual(['Home', 1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has no tabs, and no page in its address, for a dashboard without pages', async () => {
    await open([{ id: 'hall', name: 'Hall', columns: [[clock('a')], []] }], '#/d/hall');
    expect([tabs().length, grids().length, location.hash]).toEqual([0, 1, '#/d/hall']);
    await swipe(grid(), [300, 100], [100, 100]);
    expect(widgets(grid())).toEqual(['a']);
  });
});

describe("a dashboard's pages in the editor", () => {
  it('gives a dashboard a second page, keeping the widgets it had, and takes it away again', async () => {
    await open([{ id: 'hall', name: 'Hall', columns: [[clock('a')], []] }], '#/d/hall/edit');
    const before = stored();
    const frame = grid().querySelector('iframe');
    expect(all('.wd-page-name')).toHaveLength(0);
    labelled('Add page').click();
    labelled('Add page', 'dialog').click();
    await wait(30);
    expect(tabs().map(x => x.textContent)).toEqual(['Page 1', 'Page 2']);
    expect(shown()).toBe('Page 2');
    expect(stored().pages.map((p: any) => p.columns)).toEqual([2, 3]);
    expect(document.contains(frame)).toBe(true);
    removePage();
    await wait(30);
    expect(stored()).toEqual(before);
    expect(tabs()).toHaveLength(0);
    expect(grid().querySelector('iframe')).toBe(frame);
  });

  it('names and orders the pages, without a frame loading again', async () => {
    await open([THREE], '#/d/hall/edit');
    const frame = grid().querySelector('iframe');
    const name = document.querySelector<HTMLInputElement>('.wd-page-name')!;
    name.value = ' Living ';
    name.dispatchEvent(new Event('change'));
    expect(shown()).toBe('Living');
    labelled('Move the page right').click();
    await wait(30);
    expect(tabs().map(x => x.textContent)).toEqual(['Energy', 'Living', 'Page 3']);
    expect(shown()).toBe('Living');
    expect(grid().querySelector('iframe')).toBe(frame);
    expect(stored().pages).toEqual([{ id: 'p2', name: 'Energy', columns: 1 }, { id: 'p1', name: 'Living', columns: 2 }, { id: 'p3', name: '', columns: 1 }]);
    expect(stored().columns.map((c: any[]) => c.map(w => w.id))).toEqual([['c'], ['a'], ['b'], ['d']]);
  });

  it('puts a removed page back with Undo', async () => {
    await open([THREE], '#/d/hall/edit');
    const before = stored();
    tab('Energy').click();
    removePage();
    await wait(30);
    expect(tabs().map(x => x.textContent)).toEqual(['Home', 'Page 2']); // numbered by its place
    expect(stored().columns.flat().map((w: any) => w.id)).toEqual(['a', 'b', 'd']);
    labelled('Undo').click();
    await wait(30);
    expect(tabs().map(x => x.textContent)).toEqual(['Home', 'Energy', 'Page 3']);
    expect(stored()).toEqual(before);
  });

  it('moves a widget to another page, a wide one within its columns', async () => {
    await open([{ ...THREE, columns: [[clock('a', { span: 2 })], [clock('b')], [clock('c')], [clock('d')]] }], '#/d/hall/edit');
    (grid().querySelector('.wd-tool-page') as HTMLElement).click();
    all('.wd-page-list button').find(x => x.textContent === 'Energy')!.click();
    await wait(30);
    expect(stored().columns.map((c: any[]) => c.map(w => w.id))).toEqual([[], ['b'], ['c', 'a'], ['d']]);
    expect(stored().columns[2][1]).not.toHaveProperty('span');
    expect(widgets(grid())).toEqual(['b']);
    labelled('Undo').click();
    await wait(30);
    expect(stored().columns[0][0]).toMatchObject({ id: 'a', span: 2 });
  });

  it('adds another dashboard as a page, that one staying as it is', async () => {
    await open([THREE, { id: 'kitchen', name: 'Kitchen', columns: [[clock('k')]] }], '#/d/hall/edit');
    const kitchen = stored('kitchen');
    labelled('Add page').click();
    const pick = all('dialog .wd-backup-item').find(x => x.textContent!.includes('Kitchen'))!.querySelector('input')!;
    pick.checked = true;
    pick.dispatchEvent(new Event('change'));
    labelled('Add page', 'dialog').click();
    await wait(50);
    expect(shown()).toBe('Kitchen');
    expect(widgets(grid())).toHaveLength(1);
    expect(stored().pages.map((p: any) => p.name)).toEqual(['Home', 'Energy', '', 'Kitchen']);
    expect(stored('kitchen')).toEqual(kitchen);
  });
});
