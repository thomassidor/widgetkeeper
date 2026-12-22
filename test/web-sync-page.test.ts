// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { runFile } from './helpers/loadWidget.js';

const fresh_ = () => ({ id: 'web1', name: 'From Homey' });

// settings/dashboard-sync.js: taking in what a sync changed on the web side (.claude/rules/web-sync.md).
function mount(wd: Record<string, any>) {
  let part: ((wd: any) => void) | undefined;
  (window as any).WidgetkeeperWeb = { part: (_name: string, fn: (wd: any) => void) => { part = fn; } };
  runFile('settings/dashboard-sync.js');
  const fresh = fresh_();
  const page = {
    el: () => document.createElement('div'), button: vi.fn(), confirmButton: vi.fn(), failed: vi.fn(), icon: vi.fn(), t: (s: string) => s, toast: vi.fn(),
    request: vi.fn(async () => ({ dashboards: [fresh], sync: {} })),
    renderDashboard: vi.fn(), renderList: vi.fn(),
    APP_ID: 'app', listeners: new Map<string, Set<(data: any) => void>>(), listenerKey: (uri: string, event: string) => `${uri}\n${event}`,
    saving: Promise.resolve(), dashboards: [] as unknown[], unsaved: () => false, ...wd,
  };
  part!(page);
  const send = (data: unknown) => { for (const f of page.listeners.get('homey:app:app\nwebsync:state')!) f(data); };
  send({ id: 'web1', link: { syncing: true, prefer: 'homey', lastSync: null } });
  return { page, send, fresh };
}
const synced = { id: 'web1', link: { syncing: false, prefer: 'homey', lastSync: { at: 5, ok: true, changes: { web: { updated: 1 } } } } };
const editing = () => ({ current: { dashboard: { id: 'web1' }, editing: true } });

describe('a sync that changed the dashboard on screen', () => {
  it('redraws it', async () => {
    const { page, send, fresh } = mount(editing());
    send(synced);
    await vi.waitFor(() => expect(page.renderDashboard).toHaveBeenCalledWith(fresh, true));
  });

  // The redraw ends them (`syncGrid()`). Left as it was, the drop would save the dashboard from before the sync.
  it.each([['a drag', { drag: { id: 'a' } }], ['a resize', { resizing: { id: 'a' } }]])('redraws it during %s too', async (_what, state) => {
    const { page, send, fresh } = mount({ ...editing(), ...state });
    send(synced);
    await vi.waitFor(() => expect(page.renderDashboard).toHaveBeenCalledWith(fresh, true));
  });

  it("redraws one whose sync began before this page heard of it, once", async () => {
    const { page, send, fresh } = mount(editing());
    send({ id: 'web1', link: { syncing: false, prefer: 'homey', lastSync: { at: 4, ok: true, changes: {} } } });
    send({ id: 'web1', link: { ...synced.link, lastSync: { ...synced.link.lastSync, at: 6 } } });
    await vi.waitFor(() => expect(page.renderDashboard).toHaveBeenCalledWith(fresh, true));
    send({ id: 'web1', link: { ...synced.link, lastSync: { ...synced.link.lastSync, at: 6 }, prefer: 'web' } });
    await new Promise(r => setTimeout(r, 5));
    expect(page.renderDashboard).toHaveBeenCalledTimes(1);
  });

  it('reads again when a save overtook the answer, instead of drawing over it', async () => {
    const answers: ((v: unknown) => void)[] = [];
    const { page, send, fresh } = mount({ ...editing(), request: vi.fn(() => new Promise((r) => { answers.push(r); })) });
    send(synced);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    page.saving = Promise.resolve(); // persist()
    answers[0]({ dashboards: [{ id: 'web1', name: 'Before my edit' }], sync: {} });
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(page.renderDashboard).not.toHaveBeenCalled();
    answers[1]({ dashboards: [fresh], sync: {} });
    await vi.waitFor(() => expect(page.renderDashboard).toHaveBeenCalledWith(fresh, true));
  });

  it('waits while a save failed or a widget has its settings open', async () => {
    vi.useFakeTimers();
    try {
      let unsaved = true;
      const { page, send, fresh } = mount({ ...editing(), unsaved: () => unsaved });
      send(synced);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(page.renderDashboard).not.toHaveBeenCalled();
      unsaved = false;
      const dialog = document.createElement('dialog');
      dialog.className = 'wd-settings';
      document.body.append(dialog);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(page.renderDashboard).not.toHaveBeenCalled();
      dialog.remove();
      await vi.advanceTimersByTimeAsync(3000);
      expect(page.renderDashboard).toHaveBeenCalledWith(fresh, true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves out a dashboard deleted here whose Undo is still on offer', async () => {
    const { page, send, fresh } = mount({ current: null, pendingDelete: { id: 'web2' }, request: vi.fn(async () => ({ dashboards: [fresh_(), { id: 'web2' }], sync: {} })) });
    send(synced);
    await vi.waitFor(() => expect(page.dashboards).toEqual([fresh]));
  });
});

describe("the editor's Sync dialog", () => {
  function open(request: (method: string, path: string, body: any) => Promise<unknown>, link: unknown = null) {
    const el = (tag: string, className?: string | null, text?: string) => {
      const n = document.createElement(tag);
      if (className) n.className = className;
      if (text != null) n.textContent = text;
      return n;
    };
    const body = el('div');
    const button = (className: string, text: string, act: () => void) => { const b = el('button', className, text); b.addEventListener('click', act); return b; };
    const choices: any[] = [];
    const { page } = mount({
      el, button, confirmButton: (c: string, text: string, act: () => void) => button(c, text, act), icon: () => el('i'), request: vi.fn(request), key: 'page-key',
      dialog: () => ({ d: el('dialog'), body }), current: { dashboard: { id: 'web9' }, editing: true },
      choiceGroup: (_label: unknown, _options: unknown, now: string, pick: (id: string) => unknown) => { choices.push({ now, pick }); return el('div'); },
    });
    (page as any).syncLinks = link ? { web9: link } : {};
    (page as any).syncPill({ id: 'web9' }).click();
    return { page, body, choices };
  }

  it("asks for the list with this browser's own key, and says so when that may not", async () => {
    const { page, body } = open(async () => ({ ok: false, reason: 'keyScope', page: true }));
    await vi.waitFor(() => expect(body.querySelector('.wd-sync-key')).not.toBeNull());
    expect(page.request).toHaveBeenCalledWith('POST', '/web/sync/homey', { key: 'page-key' });
    expect(body.querySelector('.wd-sync-key')!.textContent).toMatch(/syncPageKey$/);
    const stored = open(async () => ({ ok: false, reason: 'keyScope' }));
    await vi.waitFor(() => expect(stored.body.querySelector('.wd-sync-key')?.textContent).toMatch(/syncKeyNeeded$/));
  });

  it('goes back to the side the app has when a changed one was not saved', async () => {
    const { page, choices } = open(async (method) => {
      if (method === 'PUT') throw new Error('busy');
      return { ok: true, dashboards: [] };
    }, { homeyId: 'h1', prefer: 'homey', lastSync: null });
    await vi.waitFor(() => expect(choices).toHaveLength(1));
    await choices[0].pick('web');
    expect(page.failed).toHaveBeenCalled();
    expect(choices.map(c => c.now)).toEqual(['homey', 'homey']);
  });
});
