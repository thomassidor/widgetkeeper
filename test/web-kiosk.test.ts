// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webPageSource } from './helpers/webPage.js';

// Soft kiosk mode: five quick taps (`watchTaps()`, settings/dashboard-screen.js) and `?softkiosk=1` (`applyKiosk()`).
const SOURCE = webPageSource();
function fn(name: string): string {
  const start = SOURCE.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return SOURCE.slice(start, SOURCE.indexOf('\n    }\n', start) + 6);
}

const html = document.documentElement;
beforeEach(() => { vi.useFakeTimers(); location.hash = '#/d/home'; sessionStorage.clear(); });
afterEach(() => { vi.useRealTimers(); document.body.textContent = ''; html.className = ''; });

describe('five quick taps', () => {
  const constants = [...SOURCE.matchAll(/const KIOSK_TAP\w+ = \d+;/g)].map(m => m[0]).join('\n');
  let stop: AbortController;
  beforeEach(() => { stop = new AbortController(); });
  afterEach(() => stop.abort());

  function page() {
    const root = document.createElement('div');
    root.innerHTML = '<main class="wd-grid"><p>Text</p><button><i>+</i></button><div class="tile" style="cursor: pointer"><b>x</b></div></main>';
    document.body.append(root);
    const wd: any = { key: 'k', root, toggleKiosk: vi.fn() };
    const win = new Proxy(window, { get: (w: any, k) => {
      if (k === 'addEventListener') return (type: string, f: any, o: any) => w.addEventListener(type, f, { ...o, signal: stop.signal });
      const v = w[k];
      return typeof v === 'function' ? v.bind(w) : v;
    } });
    new Function('wd', 'win', `${constants}\nlet taps = { n: 0, at: 0, win: null, x: 0, y: 0 };
      ${fn('isControl')}\n${fn('kioskTapsAllowed')}\n${fn('watchTaps')}\nwatchTaps(win);`)(wd, win);
    const tap = (n: number, { on = 'p', ms = 200, x = 50, drag = 0 } = {}) => {
      for (let i = 0; i < n; i++) {
        vi.advanceTimersByTime(ms);
        const at = { bubbles: true, isPrimary: true, clientY: 50 };
        const node = root.querySelector(on)!;
        node.dispatchEvent(new PointerEvent('pointerdown', { ...at, clientX: x }));
        node.dispatchEvent(new PointerEvent('pointerup', { ...at, clientX: x + drag }));
      }
    };
    return { wd, tap };
  }

  it('toggles on the fifth, then counts from the start', () => {
    const { wd, tap } = page();
    tap(4);
    expect(wd.toggleKiosk).not.toHaveBeenCalled();
    tap(1);
    expect(wd.toggleKiosk).toHaveBeenCalledTimes(1);
    tap(4);
    expect(wd.toggleKiosk).toHaveBeenCalledTimes(1);
    tap(1);
    expect(wd.toggleKiosk).toHaveBeenCalledTimes(2);
  });

  it('ignores slow taps, drags, taps in different places and those on controls', () => {
    const { wd, tap } = page();
    tap(10, { ms: 700 });
    tap(10, { drag: 30 });
    for (let i = 0; i < 10; i++) tap(1, { x: i % 2 ? 50 : 300 });
    tap(10, { on: 'i' });
    tap(10, { on: 'b' });
    expect(wd.toggleKiosk).not.toHaveBeenCalled();
  });

  it('not in an editor, under a dialog or with ?kiosk=1', () => {
    const { wd, tap } = page();
    location.hash = '#/d/home/edit';
    tap(5);
    location.hash = '#/d/home';
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    tap(5);
    dialog.remove();
    wd.kioskLocked = true;
    tap(5);
    expect(wd.toggleKiosk).not.toHaveBeenCalled();
  });

  it('watches the widgets\' frames too', () => {
    expect(SOURCE).toMatch(/wd\.watchTaps\(iframe\.contentWindow\)/);
  });
});

describe('the address and the taps', () => {
  function load(search: string) {
    const wd: any = { current: {}, applyNav: vi.fn() };
    const toast = vi.fn();
    const api = new Function('wd', 'location', 'history', 'route', 'toast', 't', `
      const SOFT_KIOSK_STORAGE = 'k'; let softKiosk = null;
      const sessionGet = k => sessionStorage.getItem(k), sessionSet = (k, v) => (v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v));
      ${fn('takeKiosk')}\n${fn('applyKiosk')}\n${fn('toggleKiosk')}\nreturn { applyKiosk, toggleKiosk };`)(wd, new URL(`http://h/d.html${search}`), { replaceState() {} }, vi.fn(), toast, (k: string) => k);
    api.applyKiosk();
    return { ...api, wd, toast };
  }
  const on = () => html.classList.contains('wd-kiosk');

  it('softkiosk=1 starts in it, and the taps leave it', () => {
    const p = load('?softkiosk=1#/d/home');
    expect(on()).toBe(true);
    p.toggleKiosk();
    expect(on()).toBe(false);
    p.applyKiosk(); // the page starting again doesn't bring it back
    expect(on()).toBe(false);
    load('?softkiosk=1#/d/home'); // a reload does
    expect(on()).toBe(true);
  });

  it('the taps go into it and out of it, and a reload stays in it', () => {
    const p = load('#/d/home');
    expect(on()).toBe(false);
    p.toggleKiosk();
    expect(on()).toBe(true);
    expect(p.toast).toHaveBeenCalledWith('kioskOn');
    expect(p.wd.applyNav).toHaveBeenCalled();
    html.className = '';
    const again = load('#/d/home');
    expect(on()).toBe(true);
    again.toggleKiosk();
    load('#/d/home');
    expect(on()).toBe(false);
  });

  it('kiosk=1 can\'t be left', () => {
    const p = load('?kiosk=1&softkiosk=1#/d/home');
    p.toggleKiosk();
    expect(on()).toBe(true);
  });
});
