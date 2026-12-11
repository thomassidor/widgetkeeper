// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEB_DASHBOARDS_EVENT, watchWebDashboards } from '../lib/WebDashboardService.js';
import { fakeApi, fakeHomey } from './helpers/fakeHomey.js';
import { runFile } from './helpers/loadWidget.js';

// A dashboard changed in one browser shows in the others at once (.claude/rules/web-dashboards.md).
beforeEach(() => { vi.useFakeTimers(); location.hash = ''; });
afterEach(() => { vi.useRealTimers(); });

describe('the app', () => {
  it('tells the open pages once, after a burst of writes', () => {
    const homey = fakeHomey(fakeApi({}));
    watchWebDashboards(homey);
    homey.settings.set('webDashboards', []);
    homey.settings.set('webFront', {});
    homey.settings.set('webDashboards', []);
    expect(homey.api.realtime).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(homey.api.realtime).toHaveBeenCalledTimes(1);
    expect(homey.api.realtime).toHaveBeenCalledWith(WEB_DASHBOARDS_EVENT, {});
    homey.settings.set('webDim', {});
    vi.advanceTimersByTime(1000);
    expect(homey.api.realtime).toHaveBeenCalledTimes(1);
  });
});

const A = { id: 'a', name: 'Kitchen', columns: [[]] };
const B = { id: 'b', name: 'Hall', columns: [[]] };
const FRONT = { widgets: true, sections: [] };

/** The page's realtime part with a stand-in for the rest; `answer` is what `/web/setup` says. */
function page(extra: Record<string, any> = {}) {
  const answer: Record<string, any> = { dashboards: [A, B], front: FRONT, codes: [], sync: {} };
  const wd: Record<string, any> = {
    APP_ID: 'app', root: document.createElement('div'), listeners: new Map(), saving: Promise.resolve(), live: true,
    setup: { codes: [], appVersion: '1' }, dashboards: [A, B], frontPage: FRONT, current: null,
    request: vi.fn(async () => structuredClone(answer)), route: vi.fn(), loadSetup: vi.fn(), updateDashboard: vi.fn(), ...extra,
  };
  (window as any).WidgetkeeperWeb = { part: (_: string, fn: (w: any) => void) => fn(wd) };
  runFile('settings/dashboard-realtime.js');
  const send = async (ms = 0) => {
    for (const fn of wd.listeners.get('homey:app:app\nwebdashboards:state')) fn({});
    await vi.advanceTimersByTimeAsync(ms);
  };
  return { wd, answer, send };
}

describe('an open page', () => {
  it('updates the dashboard on screen in place', async () => {
    const { wd, answer, send } = page({ current: { dashboard: A, editing: false } });
    answer.dashboards = [{ ...A, name: 'Kitchen 2' }, B];
    await send();
    expect(wd.updateDashboard).toHaveBeenCalledWith(answer.dashboards[0], true);
    expect(wd.route).not.toHaveBeenCalled();
    expect(wd.setup.appVersion).toBe('1'); // the version the page started with, which checkVersion() compares
  });

  it('leaves the widgets alone when only another dashboard changed, and does nothing when none did', async () => {
    const { wd, answer, send } = page({ current: { dashboard: A, editing: false } });
    await send();
    expect(wd.updateDashboard).not.toHaveBeenCalled();
    answer.dashboards = [A, { ...B, name: 'Hall 2' }];
    await send();
    expect(wd.updateDashboard).toHaveBeenCalledWith(A, false);
  });

  it('redraws the front page, and a dashboard that was deleted', async () => {
    const { wd, answer, send } = page();
    answer.dashboards = [B];
    await send();
    expect(wd.route).toHaveBeenCalledTimes(1);
    const gone = page({ current: { dashboard: A, editing: false } });
    gone.answer.dashboards = [B];
    await gone.send();
    expect(gone.wd.route).toHaveBeenCalledTimes(1);
  });

  it('waits while its own editor is open', async () => {
    const { wd, answer, send } = page({ current: { dashboard: A, editing: true } });
    answer.dashboards = [{ ...A, name: 'Elsewhere' }, B];
    await send(10_000);
    expect(wd.request.mock.calls.filter((c: any[]) => c[1] === '/web/setup')).toEqual([]);
    wd.current = { dashboard: A, editing: false };
    await vi.advanceTimersByTimeAsync(3000);
    expect(wd.updateDashboard).toHaveBeenCalledTimes(1);
  });

  it('drops an answer that a save here overtook, and reads again', async () => {
    const { wd, answer, send } = page({ current: { dashboard: A, editing: false } });
    answer.dashboards = [{ ...A, name: 'New' }, B];
    wd.request.mockImplementationOnce(async () => { wd.saving = Promise.resolve(); return { dashboards: [], front: FRONT }; });
    await send();
    expect(wd.route).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(wd.updateDashboard).toHaveBeenCalledWith(answer.dashboards[0], true);
  });

  it('keeps a dashboard deleted here gone while its Undo is on offer', async () => {
    const { wd, send } = page({ dashboards: [B], pendingDelete: { id: 'a' } });
    await send();
    expect(wd.dashboards).toEqual([B]);
    expect(wd.route).not.toHaveBeenCalled();
  });

  it('tries again after a failed read', async () => {
    const { wd, answer, send } = page({ current: { dashboard: A, editing: false } });
    answer.dashboards = [B, A];
    wd.request.mockRejectedValueOnce(new Error('busy'));
    await send();
    expect(wd.updateDashboard).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(wd.updateDashboard).toHaveBeenCalledWith(A, false);
  });
});
