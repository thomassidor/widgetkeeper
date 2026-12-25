// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runFile } from './helpers/loadWidget.js';

// The web dashboards' front page and its sections (settings/dashboard-front.js), with a stand-in for the page's shared object.
function el(tag: string, className?: string | null, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(className: string, text: string | null, onClick: () => void, label?: string) {
  const b = el('button', className, text ?? '');
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

const layout: any = {};
runFile('settings/dashboard-layout.js', { window: layout });

const KEY = 'widgetkeeper.web.frontFolded';
const DASHBOARDS = [
  { id: 'home', name: 'Home', columns: [[]] },
  { id: 'energy', name: 'Energy', columns: [[]] },
  { id: 'kitchen', name: 'Kitchen', section: 's1', columns: [[]] },
  { id: 'bath', name: 'Bath', section: 's1', columns: [[]] },
];

function mount({ sections = [{ id: 's1', name: 'Rooms' }], dashboards = DASHBOARDS, maxSections = 20, editing = false }: { sections?: any[]; dashboards?: any[]; maxSections?: number; editing?: boolean } = {}) {
  const root = el('div', 'wd');
  document.body.append(root);
  const request = vi.fn(async (_method: string, _path: string, _body?: any) => ({}));
  const wd: Record<string, any> = {
    el, button, root, request, t: (s: string) => s, icon: (name: string) => el('i', `icon-${name}`), newId: () => 'fresh',
    confirmButton: (c: string, _icon: Node, act: () => void, _again: string, label: string) => button(c, '', act, label),
    storageGet: (k: string) => localStorage.getItem(k),
    storageSet: (k: string, v: string | null) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)),
    failed: (err: unknown) => { throw err; }, DRAG_SLOP: 6, EDGE_PX: 0,
    LAYOUT: { ...layout.WidgetkeeperLayout, expand: (c: any) => c, place: (c: any[]) => c.map(() => []), spanOf: () => 1 },
    dashboards, frontPage: { widgets: false, sections }, maxSections, maxDashboards: 64, types: new Map(), saving: Promise.resolve(),
    clearRoot: () => { root.textContent = ''; }, applyTheme() {}, showsDark: () => true, syncIcon: () => null, iconNode: () => null,
    builderPromo: () => null, brand: () => el('h1'), navBlocked: () => false, navButton: () => el('button'), liveNote: () => el('span'), showNav() {},
    bar: (...children: Node[]) => { const b = el('div'); b.append(...children); return b; },
  };
  (window as any).WidgetkeeperWeb = { part: (_name: string, fn: (w: any) => void) => fn(wd) };
  runFile('settings/dashboard-front.js');
  if (editing) location.hash = '#/edit';
  wd.renderList(editing);
  const all = (selector: string) => [...root.querySelectorAll(selector)] as HTMLElement[];
  return { wd, root, request, all };
}

beforeEach(() => { localStorage.clear(); history.replaceState(null, '', '#/'); });
afterEach(() => { document.body.textContent = ''; document.documentElement.className = ''; });

describe('folding a section', () => {
  it('hides its cards, says how many there are and keeps it in this browser', () => {
    const { wd, root, request, all } = mount();
    const fold = () => all('.wd-group-fold')[0];
    const grid = () => root.querySelector('.wd-dashboards[data-section="s1"]') as HTMLElement;
    const count = () => root.querySelector('.wd-group-count') as HTMLElement;
    expect([grid().hidden, count().hidden, fold().getAttribute('aria-expanded')]).toEqual([false, true, 'true']);
    fold().click();
    expect([grid().hidden, count().hidden, fold().getAttribute('aria-expanded')]).toEqual([true, false, 'false']);
    expect(count().textContent).toBe('2');
    expect(localStorage.getItem(KEY)).toBe('["s1"]');
    wd.renderList();
    expect(grid().hidden).toBe(true);
    fold().click();
    expect(grid().hidden).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('shows every section open in edit mode', () => {
    localStorage.setItem(KEY, '["s1"]');
    const { all } = mount({ editing: true });
    expect(all('.wd-dashboards').map(g => g.hidden)).toEqual([false, false]);
  });

  it('reads a damaged choice as none, and drops sections that are gone', () => {
    for (const bad of ['not json', '5', '{}', 'null']) {
      localStorage.setItem(KEY, bad);
      const { all } = mount();
      expect(all('.wd-dashboards').some(g => g.hidden)).toBe(false);
    }
    document.body.textContent = '';
    localStorage.setItem(KEY, '["gone"]');
    mount().all('.wd-group-fold')[0].click();
    expect(localStorage.getItem(KEY)).toBe('["s1"]');
  });
});

describe('Add section', () => {
  it('is on the front page, and opens edit mode with the new name to type over', () => {
    const { wd, root, request, all } = mount({ sections: [] });
    expect(all('.wd-group-add')).toHaveLength(1);
    all('.wd-group-add')[0].click();
    expect(location.hash).toBe('#/edit');
    wd.renderList(true); // as the page's route does
    expect(wd.frontPage.sections).toEqual([{ id: 'fresh', name: 'newSection' }]);
    expect(document.activeElement).toBe(root.querySelector('.wd-group-name[data-section="fresh"]'));
    return wd.saving.then(() => expect(request).toHaveBeenCalledWith('PUT', '/web/front', { sections: [{ id: 'fresh', name: 'newSection' }] }));
  });

  it('is at the top and the bottom of edit mode, whose hint says what sections are for while there are none', () => {
    const none = mount({ sections: [], editing: true });
    expect(none.all('.wd-group-add')).toHaveLength(2);
    expect(none.root.querySelector('.wd-section-titles p')?.textContent).toBe('arrangeHintNone');
    expect(mount({ editing: true }).root.querySelector('.wd-section-titles p')?.textContent).toBe('arrangeHint');
  });

  it('isn\'t on the front page in kiosk mode, without dashboards or at the most sections', () => {
    expect(mount({ dashboards: [] }).all('.wd-group-add')).toHaveLength(0);
    expect(mount({ maxSections: 1 }).all('.wd-group-add')).toHaveLength(0);
    document.documentElement.classList.add('wd-kiosk');
    expect(mount().all('.wd-group-add')).toHaveLength(0);
  });
});

describe('dragging a card', () => {
  const press = (node: Element, pointerType: string) => {
    const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType, button: 0, clientX: 10, clientY: 10 });
    node.dispatchEvent(down);
    node.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType, clientX: 10, clientY: 60 }));
  };

  it('takes a mouse anywhere on it, but a finger only on its grip, so a swipe scrolls', () => {
    for (const [where, pointerType, lifts] of [['.wd-dash-art', 'mouse', true], ['.wd-dash-art', 'touch', false], ['.wd-dash-grip', 'touch', true]] as const) {
      const { all } = mount({ editing: true });
      press(all(where)[0], pointerType);
      expect(all('.wd-dash.lifted').length > 0, `${pointerType} on ${where}`).toBe(lifts);
      document.body.textContent = '';
    }
  });

  it('keeps a card in its own group with `within` (the Widget Builder home), also over a card of another', () => {
    for (const within of [false, true]) {
      const { wd } = mount();
      const page = el('div');
      page.innerHTML = '<div class="wd-dashboards" data-section="a"><div class="wd-dash" data-id="x"></div></div><div class="wd-dashboards" data-section="b"><div class="wd-dash" data-id="y"></div></div>';
      document.body.append(page);
      const [x, y] = [...page.querySelectorAll<HTMLElement>('.wd-dash')];
      const box = (top: number) => () => ({ left: 0, right: 100, top, bottom: top + 40 }) as DOMRect;
      x.getBoundingClientRect = box(0);
      y.getBoundingClientRect = box(50);
      wd.arrangeCards(page, { within, save: () => {} });
      press(x, 'mouse');
      expect(x.parentElement!.dataset.section).toBe(within ? 'a' : 'b');
      document.body.textContent = '';
    }
  });
});
