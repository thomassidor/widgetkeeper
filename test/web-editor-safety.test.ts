// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { runFile } from './helpers/loadWidget.js';
import { webPageSource } from './helpers/webPage.js';
import TileNameService from '../lib/TileNameService.js';
import WebDashboardService from '../lib/WebDashboardService.js';

vi.mock('homey-api', () => homeyApiMock);

// What keeps work from being lost in the web dashboards' editor: a new widget Cancel takes away, a second go for
// changed settings, a failed save that stays up and a dashboard delete with an Undo. The parts run with a stand-in `wd`.
function el(tag: string, className?: string | null, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(className: string, text: string | null, onClick: () => void) {
  const b = el('button', className, text ?? '');
  b.addEventListener('click', onClick);
  return b;
}
const layout: any = {};
runFile('settings/dashboard-layout.js', { window: layout });
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function runPart(file: string, wd: Record<string, any>) {
  (window as any).WidgetkeeperWeb = { part: (_name: string, fn: (wd: any) => void) => fn(wd) };
  runFile(file);
  return wd;
}

function base(extra: Record<string, any> = {}) {
  return {
    el, button, t: (s: string) => s, icon: () => el('i'), clone: (v: unknown) => JSON.parse(JSON.stringify(v)),
    frames: new Set(), opts: { mountWidget: () => {} }, appWidget: () => null, about: () => '', preview: () => el('img'),
    CONFIRM_MS: 3000, LAYOUT: { ...layout.WidgetkeeperLayout, spanOf: () => 1 }, saving: Promise.resolve(), toast: vi.fn(), persist: vi.fn(), failed: vi.fn(),
    ...extra,
  } as Record<string, any>;
}

describe('a widget\'s settings', () => {
  beforeEach(() => {
    (window as any).WidgetkeeperKit = { COLORS: [] };
    if (!(globalThis as any).HTMLDialogElement?.prototype.showModal) (globalThis as any).HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  });
  afterEach(() => { document.body.textContent = ''; vi.useRealTimers(); });

  const CLOCK = { type: 'clock', name: 'Clock', settings: [{ id: 'label', type: 'text', title: 'Label', value: '' }], sections: [{ kind: 'plain', ids: ['label'] }], height: 100 };
  function mount(column: any[] = [], def: Record<string, any> = CLOCK, extra: Record<string, any> = {}) {
    const wd = base({
      ...extra,
      typeOf: () => def, types: new Map([[def.type, def]]), foreign: new Map(), foreignState: 'ok',
      current: { dashboard: { columns: [column] } }, syncGrid: vi.fn(), widgetFolder: () => '',
      find: (id: string) => { const i = column.findIndex(w => w.id === id); return i < 0 ? null : { widget: column[i], c: 0, i }; },
      newId: () => 'new1',
    });
    runPart('settings/dashboard-settings.js', wd);
    return { wd, column };
  }
  const open = () => document.querySelector('dialog.wd-settings') as HTMLDialogElement;
  const type = (value: string) => {
    const input = open().querySelectorAll('input')[1];
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const cancelButton = () => open().querySelector('.wd-actions .wd-btn.quiet') as HTMLButtonElement;
  const addClock = (wd: Record<string, any>) => {
    wd.chooseWidget(0);
    (document.querySelector('.wd-type') as HTMLButtonElement).click();
  };

  it('offers no more widgets on a full dashboard, its covers not counted', () => {
    const column = [{ id: 'a' }, { id: 'b' }, { cover: 'a' }];
    const { wd } = mount(column, CLOCK, { maxWidgets: 2 });
    wd.chooseWidget(0);
    expect(document.querySelector('dialog')).toBeNull();
    expect(wd.toast).toHaveBeenCalledWith('tooManyWidgets');
    column.shift();
    wd.chooseWidget(0);
    expect(document.querySelector('dialog')).not.toBeNull();
  });

  it('hands a pick to onPick, offering only what leaveOut lets through (a Widget Builder context)', () => {
    const { wd, column } = mount();
    wd.types.set('spacer', { type: 'spacer', name: 'Spacer', settings: [] });
    const onPick = vi.fn();
    wd.chooseWidget({ onPick, leaveOut: ({ def }: any) => def?.type === 'spacer', newDesign: false });
    const names = [...document.querySelectorAll('.wd-type-name')].map(n => n.textContent);
    expect(names).toEqual(['Clock']);
    (document.querySelector('.wd-type') as HTMLButtonElement).click();
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ widget: expect.objectContaining({ type: 'clock' }), pickDevices: true }));
    expect(column).toEqual([]);
  });

  it('edits a widget that isn\'t on a dashboard through widgetSettings, without the title', () => {
    const { wd, column } = mount();
    const onSave = vi.fn();
    const onClose = vi.fn();
    wd.widgetSettings({ id: 'ctx', type: 'clock', settings: { label: '' }, deviceIds: [] }, { without: ['title'], onSave, onClose });
    const input = open().querySelector('input') as HTMLInputElement;
    input.value = 'Hall';
    input.dispatchEvent(new Event('input'));
    expect(open().textContent).not.toContain('widgetTitle');
    (open().querySelector('.wd-actions .primary') as HTMLButtonElement).click();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ settings: { label: 'Hall' }, deviceIds: [] }));
    expect(onClose).toHaveBeenCalledWith(true);
    expect(wd.persist).not.toHaveBeenCalled();
    expect(column).toEqual([]);
  });

  it("shows Cameras' kept Devices picker only on a widget with saved picks, and never opens it on Add widget", () => {
    const cams = { type: 'cameras', name: 'Cameras', settings: [], sections: [], height: 240, devices: { singular: false, legacy: true } };
    const devicePicker = vi.fn(() => el('section', 'wd-set-devices'));
    const { wd } = mount([], cams, { devicePicker });
    wd.chooseWidget(0);
    (document.querySelector('.wd-type') as HTMLButtonElement).click();
    expect(wd.devicePicker).not.toHaveBeenCalled();
    expect(open().querySelector('.wd-set-devices')).toBeNull();
    document.body.textContent = '';
    wd.widgetSettings({ id: 'old', type: 'cameras', settings: {}, deviceIds: ['c1'] }, { pickDevices: true });
    expect(wd.devicePicker).toHaveBeenCalledWith(cams, expect.anything(), false, expect.any(Function));
  });

  it('saves a new widget only with Save', () => {
    const { wd, column } = mount();
    addClock(wd);
    expect(column).toHaveLength(1);
    expect(wd.persist).not.toHaveBeenCalled();
    (open().querySelector('.wd-actions .primary') as HTMLButtonElement).click();
    expect(wd.persist).toHaveBeenCalledOnce();
    expect(column).toHaveLength(1);
  });

  it('takes a new widget away on Cancel, unsaved', () => {
    const { wd, column } = mount();
    addClock(wd);
    cancelButton().click();
    expect(column).toEqual([]);
    expect(wd.persist).not.toHaveBeenCalled();
  });

  it('closes unchanged settings at once, and leaves the widget', () => {
    const { wd, column } = mount([{ id: 'a', type: 'clock', settings: { label: '' }, deviceIds: [] }]);
    wd.editWidget('a');
    cancelButton().click();
    expect(open()).toBeNull();
    expect(column).toHaveLength(1);
  });

  it.each([
    ['Cancel', () => cancelButton().click()],
    ['✕', () => (open().querySelector('.wd-dialog-head button') as HTMLButtonElement).click()],
    ['Escape', () => open().dispatchEvent(new Event('cancel', { cancelable: true }))],
  ])('asks a second go on %s after a change', (_name, press) => {
    const { wd } = mount([{ id: 'a', type: 'clock', settings: { label: '' }, deviceIds: [] }]);
    wd.editWidget('a');
    type('Kitchen');
    press();
    expect(open()).not.toBeNull();
    expect(cancelButton().textContent).toBe('discardEdits');
    press();
    expect(open()).toBeNull();
    expect(wd.persist).not.toHaveBeenCalled();
  });

  it('counts a change typed back as none, and the second go runs out', () => {
    vi.useFakeTimers();
    const { wd } = mount([{ id: 'a', type: 'clock', settings: { label: '' }, deviceIds: [] }]);
    wd.editWidget('a');
    type('Kitchen');
    cancelButton().click();
    vi.advanceTimersByTime(3001);
    expect(cancelButton().textContent).toBe('cancel');
    cancelButton().click();
    expect(open()).not.toBeNull();
    type('');
    cancelButton().click();
    expect(open()).toBeNull();
  });
});

describe('deleting a dashboard', () => {
  const A = { id: 'a', name: 'A' };
  const B = { id: 'b', name: 'B' };
  function mount(request = vi.fn(async (): Promise<unknown> => ({}))) {
    const toastNode = el('div');
    const wd = base({
      dashboards: [A, B], deleted: new Set<string>(), current: null, route: vi.fn(), request,
      toast: vi.fn(() => toastNode), storageGet: () => null, storageSet: () => {},
    });
    runPart('settings/dashboard-front.js', wd);
    return wd;
  }
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('leaves the list at once and asks the app only when the Undo has run out', async () => {
    const wd = mount();
    const done = vi.fn();
    wd.deleteDashboard('a', done);
    expect(done).toHaveBeenCalledOnce();
    expect(wd.dashboards).toEqual([B]);
    expect(wd.request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(8000);
    expect(wd.request).toHaveBeenCalledWith('DELETE', '/web/dashboards/a', undefined, false);
    expect(wd.deleted.has('a')).toBe(true);
  });

  it('puts it back in its place on Undo, and the app never hears of it', async () => {
    const wd = mount();
    wd.deleteDashboard('a', () => {});
    wd.toast.mock.calls[0][1].run();
    expect(wd.dashboards).toEqual([A, B]);
    expect(wd.route).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(9000);
    expect(wd.request).not.toHaveBeenCalled();
    expect(wd.deleted.has('a')).toBe(false);
  });

  it('sends a waiting delete when the next one comes, or the page goes', async () => {
    const wd = mount();
    wd.deleteDashboard('a', () => {});
    wd.deleteDashboard('b', () => {});
    await flush();
    expect(wd.request).toHaveBeenCalledWith('DELETE', '/web/dashboards/a', undefined, false);
    window.dispatchEvent(new Event('pagehide'));
    await flush();
    expect(wd.request).toHaveBeenCalledWith('DELETE', '/web/dashboards/b', undefined, true);
  });

  it('puts it back when the app\'s delete fails', async () => {
    const wd = mount(vi.fn(async () => { throw new Error('busy'); }));
    wd.deleteDashboard('a', () => {});
    await vi.advanceTimersByTimeAsync(8000);
    expect(wd.dashboards).toEqual([A, B]);
    expect(wd.failed).toHaveBeenCalled();
    expect(wd.deleted.has('a')).toBe(false);
  });
});

describe('persist()', () => {
  const source = webPageSource();
  const start = source.indexOf('function persist(');
  const end = source.indexOf('/**', source.indexOf('function saveProblemText('));
  const rev = source.indexOf('function revisionOf(');
  const revisionOf = `${source.slice(rev, source.indexOf('\n  }\n', rev) + 4)}`;
  const copy = (v: unknown) => JSON.parse(JSON.stringify(v));
  function load(request: (method: string, path: string, body: any) => Promise<unknown>, extra: Record<string, any> = {}) {
    const wd: Record<string, any> = {
      saving: Promise.resolve(), dashboards: [{ id: 'a', columns: [] }], current: { editing: true, dashboard: { id: 'a', columns: [] }, base: { id: 'a', columns: [] } },
      stored: copy, editable: copy, showSaveProblem: vi.fn(), clearSaveProblem: vi.fn(), maxWidgets: 60,
      takeSaved: vi.fn((d: any) => { wd.current.dashboard = copy(d); }),
      ...extra,
    };
    const failed = vi.fn();
    const { persist, saveProblemText } = new Function('wd', 'deleted', 'request', 'failed', 't', `${revisionOf}\n${source.slice(start, end)}\nreturn { persist, saveProblemText };`)(
      wd, new Set(), request, failed, (s: string, x?: { max: number }) => (x ? `${s} ${x.max}` : s));
    return { wd, failed, persist, saveProblemText };
  }

  it('keeps a failed save up while its editor is open', async () => {
    const { wd, failed, persist } = load(async () => { throw new TypeError('offline'); });
    await persist();
    expect(wd.showSaveProblem).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
  });

  it.each([
    ['signed out', { unauthorized: true }, 'turned on'],
    ['the password screen', { handled: true }, 'x'],
    ['turned off', {}, 'Web dashboards are turned off'],
  ])('leaves %s to failed()', async (_name, flags, message) => {
    const { wd, failed, persist } = load(async () => { throw Object.assign(new Error(message), flags); });
    await persist();
    expect(failed).toHaveBeenCalledOnce();
    expect(wd.showSaveProblem).not.toHaveBeenCalled();
  });

  it('clears the problem when a save works', async () => {
    const { wd, persist } = load(async () => ({ id: 'a', columns: [] }));
    await persist();
    expect(wd.clearSaveProblem).toHaveBeenCalledOnce();
  });

  it('gives what a save answers to a delete still waiting, not the list', async () => {
    const pendingDelete: Record<string, any> = { id: 'a', dashboard: { id: 'a', name: 'old' } };
    const saved = { id: 'a', name: 'new' };
    const { wd, persist } = load(async () => saved, { dashboards: [], pendingDelete });
    await persist();
    expect(wd.dashboards).toEqual([]);
    expect(pendingDelete.dashboard).toBe(saved);
  });

  /** The page's saves against the app's own `saveEdit()`, on a dashboard with widgets `x` and `y`. */
  function withApp() {
    const homey = fakeHomey(fakeApi({}));
    homey.manifest = { ...homey.manifest, widgets: JSON.parse(readFileSync('app.json', 'utf8')).widgets };
    const web = new WebDashboardService(homey, vi.fn(), {}, new TileNameService(homey));
    const first = web.save({ id: 'a', name: 'Hall', columns: [[{ id: 'x', type: 'clock', title: 'X' }, { id: 'y', type: 'clock', title: 'Y' }], []] });
    const request = vi.fn(async (_method: string, _path: string, body: any) => copy(web.saveEdit(copy(body))) as unknown);
    const page = load(request, { dashboards: [copy(first)], current: { editing: true, dashboard: copy(first), base: copy(first) } });
    const elsewhere = (change: (d: any) => void) => { const d = copy(web.list()[0]); change(d); web.save(d); };
    const titles = (d: any) => d.columns.flat().map((w: any) => w.title);
    return { ...page, web, request, elsewhere, titles, here: () => page.wd.current.dashboard };
  }
  const added = (id: string) => ({ id, type: 'clock', title: id.toUpperCase(), settings: {}, deviceIds: [] });

  it('sends quick successive saves in order, each from the one before, without a second question', async () => {
    const { persist, web, request, titles, here } = withApp();
    for (const title of ['1', '2', '3']) { here().columns[0][0].title = title; persist(); }
    await persist();
    expect(titles(web.list()[0])).toEqual(['3', 'Y']);
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls.every(c => typeof c[2].rev === 'string' && !c[2].base)).toBe(true);
  });

  it("keeps what another browser added when this one saves from an older copy, and shows it", async () => {
    const { wd, persist, web, elsewhere, titles, here } = withApp();
    elsewhere((d) => { d.columns[1].push(added('n')); });
    here().columns[0][0].title = 'Mine';
    await persist();
    expect(titles(web.list()[0])).toEqual(['Mine', 'Y', 'N']);
    expect(titles(here())).toEqual(['Mine', 'Y', 'N']);
    expect(wd.showSaveProblem).not.toHaveBeenCalled();
    // Taken away here next: gone in the app too.
    here().columns[1] = [];
    await persist();
    expect(titles(web.list()[0])).toEqual(['Mine', 'Y']);
  });

  it("keeps it too when more is edited here while that save is under way", async () => {
    const { persist, web, elsewhere, titles, here } = withApp();
    elsewhere((d) => { d.columns[1].push(added('n')); });
    here().columns[0][0].title = 'Mine';
    const first = persist();
    here().columns[0][1].title = 'Too';
    await first;
    await persist();
    expect(titles(web.list()[0])).toEqual(['Mine', 'Too', 'N']);
    expect(titles(here())).toEqual(['Mine', 'Too', 'N']);
  });

  it("puts a widget back with Undo without taking away what came from elsewhere", async () => {
    const { persist, web, elsewhere, titles, here } = withApp();
    const before = copy(here().columns);
    elsewhere((d) => { d.columns[1].push(added('n')); });
    here().columns[0].splice(0, 1);
    await persist();
    expect(titles(web.list()[0])).toEqual(['Y', 'N']);
    here().columns = before;
    await persist({ undo: true });
    expect(titles(web.list()[0])).toEqual(['X', 'Y', 'N']);
    expect(titles(here())).toEqual(['X', 'Y', 'N']);
  });

  it('stops at the same thing changed elsewhere, and saves it when told to anyway', async () => {
    const { wd, persist, web, elsewhere, titles, here, saveProblemText } = withApp();
    elsewhere((d) => { d.columns[0][0].title = 'Theirs'; });
    here().columns[0][0].title = 'Mine';
    await persist();
    const err = wd.showSaveProblem.mock.calls[0][0];
    expect(err).toMatchObject({ stale: 'conflict', stored: { id: 'a' } });
    expect(titles(err.stored)).toEqual(['Theirs', 'Y']);
    expect(saveProblemText(err)).toBe('saveConflict');
    expect(titles(web.list()[0])).toEqual(['Theirs', 'Y']);
    expect(titles(here())).toEqual(['Mine', 'Y']);
    await persist({ force: true });
    expect(titles(web.list()[0])).toEqual(['Mine', 'Y']);
  });

  it("says a dashboard deleted elsewhere is gone instead of bringing it back, and when one is too full", async () => {
    const { wd, persist, web, saveProblemText } = withApp();
    web.remove('a');
    await persist();
    expect(web.list()).toEqual([]);
    expect(saveProblemText(wd.showSaveProblem.mock.calls[0][0])).toBe('saveGone');
    expect(saveProblemText(new Error('At most 60 widgets'))).toBe('tooManyWidgets 60');
    expect(saveProblemText(new TypeError('offline'))).toBe('saveFailed');
  });
});

describe('fewer columns', () => {
  const source = webPageSource();
  const start = source.indexOf('function setColumns(n)');
  const end = source.indexOf('/**', start);
  function load(columns: any[][]) {
    const wd: Record<string, any> = { current: { dashboard: { columns } }, withUndo: vi.fn((_m: string, change: () => void) => change()) };
    const persist = vi.fn();
    const setColumns = new Function('wd', 'persist', 'syncGrid', `${source.slice(start, end)}\nreturn setColumns;`)(wd, persist, vi.fn());
    return { wd, persist, setColumns };
  }

  it('offers Undo when the last column has widgets, which move to the one before', () => {
    const { wd, persist, setColumns } = load([[{ id: 'a' }], [{ id: 'b' }]]);
    setColumns(1);
    expect(wd.withUndo).toHaveBeenCalledWith('columnRemoved', expect.any(Function));
    expect(wd.current.dashboard.columns).toEqual([[{ id: 'a' }, { id: 'b' }]]);
    expect(persist).toHaveBeenCalledOnce();
  });

  it('offers none for an empty column or for more columns', () => {
    for (const [columns, n] of [[[[{ id: 'a' }], []], 1], [[[{ id: 'a' }]], 2]] as [any[][], number][]) {
      const { wd, persist, setColumns } = load(columns);
      setColumns(n);
      expect(wd.withUndo).not.toHaveBeenCalled();
      expect(persist).toHaveBeenCalledOnce();
      expect(wd.current.dashboard.columns).toHaveLength(n);
    }
  });
});
