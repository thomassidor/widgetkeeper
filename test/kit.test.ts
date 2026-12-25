// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runFile } from './helpers/loadWidget.js';

// The kit's taps, message line and device loop (widgets/spacer/public/kit.js), which the widgets used to copy.
runFile('widgets/spacer/public/kit.js');
const kit = (window as any).WidgetkeeperKit;

function touch(node: Element, type: string, x = 0, y = 0) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { changedTouches: [{ clientX: x, clientY: y }] });
  node.dispatchEvent(e);
  return e;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

describe('onTap()', () => {
  it('a touch that ends where it started is a tap, and the click after it is ignored', () => {
    const node = document.createElement('div');
    const fn = vi.fn();
    kit.onTap(node, fn);
    touch(node, 'touchstart', 5, 5);
    expect(node.classList.contains('pressing')).toBe(true);
    const end = touch(node, 'touchend', 5, 5);
    expect(end.defaultPrevented).toBe(true);
    expect(node.classList.contains('pressing')).toBe(false);
    node.click();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(800);
    node.click(); // a mouse
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('a drag is no tap, and the click a browser sends after it is ignored', () => {
    const node = document.createElement('div');
    const fn = vi.fn();
    kit.onTap(node, fn);
    touch(node, 'touchstart', 0, 0);
    touch(node, 'touchmove', 0, 11);
    expect(node.classList.contains('pressing')).toBe(false);
    touch(node, 'touchend', 0, 11);
    node.click();
    expect(fn).not.toHaveBeenCalled();
  });

  /** Two fingers as browsers send them: `touches` holds every finger down, each with the element it landed on. */
  function fingers() {
    const down = new Map<number, Element>();
    return (id: number, node: Element, type: string) => {
      if (type === 'touchstart') down.set(id, node); else if (type === 'touchend') down.delete(id);
      const point = (identifier: number, target: Element) => ({ identifier, target, clientX: identifier * 40, clientY: 0 });
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { changedTouches: [point(id, node)], touches: [...down].map(([i, n]) => point(i, n)) });
      node.dispatchEvent(e);
    };
  }

  it('a second finger on it ends the first one\'s tap and is none itself', () => {
    const node = document.createElement('div');
    const icon = node.appendChild(document.createElement('span'));
    const fn = vi.fn();
    kit.onTap(node, fn);
    const finger = fingers();
    finger(1, node, 'touchstart');
    finger(2, icon, 'touchstart');
    expect(node.classList.contains('pressing')).toBe(false);
    finger(1, node, 'touchend');
    finger(3, icon, 'touchstart'); // the second is still down
    finger(3, icon, 'touchend');
    finger(2, icon, 'touchend');
    expect(fn).not.toHaveBeenCalled();
    finger(1, node, 'touchstart');
    finger(1, node, 'touchend');
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a finger elsewhere, or one whose end never came, doesn\'t count', () => {
    const [node, other] = [document.createElement('div'), document.createElement('div')];
    const fn = vi.fn();
    kit.onTap(node, fn);
    const finger = fingers();
    finger(1, other, 'touchstart');
    finger(2, node, 'touchstart');
    finger(2, node, 'touchend');
    expect(fn).toHaveBeenCalledTimes(1);
    const lost = fingers();
    lost(3, node, 'touchstart'); // its element was redrawn: no touchend here
    finger(4, node, 'touchstart');
    finger(4, node, 'touchend');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('a shared guard ignores a click on another node right after a touch', () => {
    const guard = kit.touchGuard();
    const [a, b] = [document.createElement('div'), document.createElement('div')];
    const fn = vi.fn();
    kit.onTap(a, fn, { guard });
    kit.onTap(b, fn, { guard });
    touch(a, 'touchstart');
    touch(a, 'touchmove', 0, 20);
    touch(a, 'touchend', 0, 20);
    b.click();
    expect(fn).not.toHaveBeenCalled();
    guard.touched(); // a bar's touch
    vi.advanceTimersByTime(799);
    b.click();
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    b.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('Enter and Space tap it unless `keys` is off', () => {
    const [a, b] = [document.createElement('div'), document.createElement('div')];
    const fa = vi.fn();
    const fb = vi.fn();
    kit.onTap(a, fa);
    kit.onTap(b, fb, { keys: false });
    for (const key of ['Enter', ' ', 'a']) {
      a.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      b.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    expect(fa).toHaveBeenCalledTimes(2);
    expect(fb).not.toHaveBeenCalled();
  });

  it('a key held down taps once', () => {
    const node = document.createElement('div');
    const fn = vi.fn();
    kit.onTap(node, fn);
    for (let i = 0; i < 5; i++) {
      const e = new KeyboardEvent('keydown', { key: ' ', repeat: i > 0, bubbles: true, cancelable: true });
      node.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true); // or the page would scroll
    }
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('`stop` keeps a button\'s tap from reaching the row around it', () => {
    const row = document.createElement('div');
    const button = document.createElement('span');
    row.append(button);
    const onRow = vi.fn();
    const onButton = vi.fn();
    kit.onTap(row, onRow);
    kit.onTap(button, onButton, { stop: true });
    touch(button, 'touchstart');
    touch(button, 'touchend');
    vi.advanceTimersByTime(1000);
    button.click();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onButton).toHaveBeenCalledTimes(3);
    expect(onRow).not.toHaveBeenCalled();
    expect(row.classList.contains('pressing')).toBe(false);
  });

  describe('hold', () => {
    const mouse = (node: Element, type: string) => node.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));
    const key = (node: Element, type: string, k = 'Enter', repeat = false) => {
      const e = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: k, repeat });
      node.dispatchEvent(e);
      return e;
    };
    function held(when = () => true) {
      const node = document.createElement('button');
      const fn = vi.fn();
      const hold = { ms: 600, when, act: vi.fn(), start: vi.fn(), done: vi.fn() };
      kit.onTap(node, fn, { keys: false, hold });
      return { node, fn, hold };
    }

    it('a touch held still acts once; the touch and click after it are no tap', () => {
      const { node, fn, hold } = held();
      touch(node, 'touchstart', 5, 5);
      expect(node.classList.contains('holding')).toBe(true);
      expect(hold.start).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(599);
      expect(hold.act).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(hold.act).toHaveBeenCalledOnce();
      expect(node.classList.contains('holding')).toBe(false);
      vi.advanceTimersByTime(1000);
      expect(hold.done).not.toHaveBeenCalled(); // the finger is still down: Homey's haptic would throw
      touch(node, 'touchend', 5, 5);
      expect(hold.done).not.toHaveBeenCalled(); // a tick later, once Homey has seen the touch end
      vi.advanceTimersByTime(0);
      expect(hold.done).toHaveBeenCalledOnce();
      node.click();
      expect(fn).not.toHaveBeenCalled();
    });

    it('two fingers never hold, however they come down', () => {
      const { node, fn, hold } = held();
      const finger = fingers();
      finger(1, node, 'touchstart');
      vi.advanceTimersByTime(80);
      finger(2, node, 'touchstart');
      expect(node.classList.contains('holding')).toBe(false);
      vi.advanceTimersByTime(80);
      finger(1, node, 'touchend');
      finger(2, node, 'touchend');
      vi.advanceTimersByTime(2000);
      expect(hold.act).not.toHaveBeenCalled();
      expect(fn).not.toHaveBeenCalled();
    });

    it('let go sooner, a touch is a tap; a drag or a cancel is neither', () => {
      const { node, fn, hold } = held();
      touch(node, 'touchstart', 5, 5);
      vi.advanceTimersByTime(300);
      touch(node, 'touchend', 5, 5);
      expect(fn).toHaveBeenCalledOnce();
      touch(node, 'touchstart', 0, 0);
      touch(node, 'touchmove', 0, 11);
      expect(node.classList.contains('holding')).toBe(false);
      touch(node, 'touchstart', 0, 0);
      touch(node, 'touchcancel', 0, 0);
      vi.advanceTimersByTime(1000);
      expect(hold.act).not.toHaveBeenCalled();
      expect(hold.done).not.toHaveBeenCalled();
      expect(fn).toHaveBeenCalledOnce();
    });

    it('the mouse: a click is a tap, a held button acts and its click is skipped', () => {
      const { node, fn, hold } = held();
      node.click();
      expect(fn).toHaveBeenCalledOnce();
      mouse(node, 'mousedown');
      vi.advanceTimersByTime(300);
      mouse(node, 'mouseup');
      node.click();
      expect(fn).toHaveBeenCalledTimes(2);
      mouse(node, 'mousedown');
      vi.advanceTimersByTime(600);
      mouse(node, 'mouseup');
      node.click();
      expect(hold.act).toHaveBeenCalledOnce();
      expect(fn).toHaveBeenCalledTimes(2);
      mouse(node, 'mousedown');
      mouse(node, 'mouseleave');
      vi.advanceTimersByTime(1000);
      expect(hold.act).toHaveBeenCalledOnce();
      expect(hold.done).not.toHaveBeenCalled(); // no touch, no haptic
    });

    it('the mouse right after a touch is the browser’s, not a hold', () => {
      const { node, hold } = held();
      touch(node, 'touchstart', 0, 0);
      touch(node, 'touchmove', 0, 20);
      touch(node, 'touchend', 0, 20);
      mouse(node, 'mousedown');
      vi.advanceTimersByTime(1000);
      expect(hold.act).not.toHaveBeenCalled();
    });

    it('Enter and Space hold too, keeping back their click; a short press is a tap', () => {
      const { node, fn, hold } = held();
      expect(key(node, 'keydown').defaultPrevented).toBe(true);
      key(node, 'keydown', 'Enter', true);
      vi.advanceTimersByTime(600);
      expect(hold.act).toHaveBeenCalledOnce();
      expect(key(node, 'keyup').defaultPrevented).toBe(true);
      expect(fn).not.toHaveBeenCalled();
      key(node, 'keydown', ' ');
      expect(key(node, 'keyup', ' ').defaultPrevented).toBe(true);
      expect(fn).toHaveBeenCalledOnce();
    });

    it('while when() says no, it is a plain tap: the button clicks on its keys itself', () => {
      const { node, fn, hold } = held(() => false);
      touch(node, 'touchstart', 5, 5);
      expect(node.classList.contains('holding')).toBe(false);
      vi.advanceTimersByTime(1000);
      touch(node, 'touchend', 5, 5);
      expect(fn).toHaveBeenCalledOnce();
      expect(key(node, 'keydown').defaultPrevented).toBe(false);
      const menu = new Event('contextmenu', { cancelable: true });
      node.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(false);
      expect(hold.act).not.toHaveBeenCalled();
      expect(hold.start).not.toHaveBeenCalled();
    });

    it('prevents the long-press menu', () => {
      const { node } = held();
      const menu = new Event('contextmenu', { cancelable: true });
      node.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(true);
    });
  });
});

describe('messageLine()', () => {
  it('a transient message goes by itself; a lasting one clears the content', () => {
    const render = vi.fn();
    const clear = vi.fn();
    const message = kit.messageLine(render, { clear, ms: 6000 });
    message.set('Could not save.', true);
    expect(message.text).toBe('Could not save.');
    expect(clear).not.toHaveBeenCalled();
    vi.advanceTimersByTime(6000);
    expect(message.text).toBe(null);
    expect(render).toHaveBeenCalledTimes(2);
    message.set('Could not load.');
    expect(clear).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60e3);
    expect(message.text).toBe('Could not load.');
  });

  it('a new message replaces a transient one and its timer', () => {
    const message = kit.messageLine(() => {});
    message.set('one', true);
    vi.advanceTimersByTime(7000);
    message.set('two', true);
    vi.advanceTimersByTime(7000);
    expect(message.text).toBe('two');
  });

  it('reset() drops it; with `lastingOnly` a transient one runs out by itself', () => {
    const message = kit.messageLine(() => {});
    message.set('passing', true);
    message.reset({ lastingOnly: true });
    expect(message.text).toBe('passing');
    message.reset();
    expect(message.text).toBe(null);
    message.set('lasting');
    message.reset({ lastingOnly: true });
    expect(message.text).toBe(null);
  });
});

describe('wireDeviceState()', () => {
  function setup(opts: object = {}, ids: string[] = ['a', 'b c']) {
    const handlers: Record<string, (data: any) => void> = {};
    const Homey = {
      api: vi.fn(async () => [{ id: 'a' }]),
      on: vi.fn((event: string, fn: (data: any) => void) => { handlers[event] = fn; }),
      getDeviceIds: () => ids,
    };
    const link = { ready: vi.fn(async () => {}), perfParam: vi.fn(() => '&perf=1') };
    const widget = { t: (key: string) => key, setState: vi.fn(), setMessage: vi.fn(), pushChange: vi.fn() };
    const devices = kit.wireDeviceState(Homey, link, widget, opts);
    return { Homey, link, widget, handlers, devices };
  }

  it('reads /state with the devices now and every 5 min, and passes on their realtime changes', async () => {
    const onState = vi.fn();
    const { Homey, link, widget, handlers, devices } = setup({ event: 'x:state', query: () => '&open=lock', onState });
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.api).toHaveBeenCalledWith('GET', '/state?deviceIds=a,b%20c&open=lock&perf=1');
    expect(widget.setState).toHaveBeenCalledWith([{ id: 'a' }]);
    expect(onState).toHaveBeenCalledWith([{ id: 'a' }]);
    expect(link.ready).toHaveBeenCalledWith({ fonts: true });
    expect(devices.ids()).toEqual(['a', 'b c']);
    expect(devices.loaded()).toBe(true);
    await vi.advanceTimersByTimeAsync(5 * 60e3);
    expect(Homey.api).toHaveBeenCalledTimes(2);
    handlers['x:state']({ deviceId: 'a', capabilityId: 'onoff', value: true });
    handlers['x:state']({ deviceId: 'z', capabilityId: 'onoff', value: true });
    expect(widget.pushChange).toHaveBeenCalledTimes(1);
  });

  it('takes `picks` instead of the devices, without repeats', async () => {
    const { Homey, devices } = setup({ picks: ['x', 'b c', 'x'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.api).toHaveBeenCalledWith('GET', '/state?deviceIds=x,b%20c&perf=1');
    expect(devices.ids()).toEqual(['x', 'b c']);
  });

  it('keeps the devices with no `picks`', async () => {
    const { Homey, devices } = setup({ picks: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.api).toHaveBeenCalledWith('GET', '/state?deviceIds=a,b%20c&perf=1');
    expect(devices.ids()).toEqual(['a', 'b c']);
  });

  it('adds `more` after the picks or the devices, a repeat left out (Cameras\' Always live)', async () => {
    const withPicks = setup({ picks: ['x'], more: ['x', 'y'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(withPicks.devices.ids()).toEqual(['x', 'y']);
    const without = setup({ more: ['a', 'y'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(without.devices.ids()).toEqual(['a', 'b c', 'y']);
  });

  it('reads through the tile names when given, and `watches` adds devices to the realtime filter', async () => {
    const tileNames = { state: vi.fn(async () => []) };
    const { Homey, widget, handlers } = setup({ event: 'x:state', tileNames, watches: (id: string) => id === 'member' });
    await vi.advanceTimersByTimeAsync(0);
    expect(tileNames.state).toHaveBeenCalledWith('/state?deviceIds=a,b%20c&perf=1');
    expect(Homey.api).not.toHaveBeenCalled();
    handlers['x:state']({ deviceId: 'member' });
    expect(widget.pushChange).toHaveBeenCalledTimes(1);
  });

  it('an older /state that answers after a newer one is dropped, its failure too', async () => {
    const { Homey, widget, handlers } = setup();
    const answers: Array<{ resolve: (v: any) => void, reject: (e: any) => void }> = [];
    Homey.api.mockImplementation(() => new Promise((resolve, reject) => { answers.push({ resolve, reject }); }));
    await vi.advanceTimersByTimeAsync(0); // the first load, still waiting
    handlers['devicenames:state']({}); // a second one meanwhile
    expect(answers).toHaveLength(2);
    answers[1].resolve([{ id: 'a', name: 'new' }]);
    await vi.advanceTimersByTimeAsync(0);
    answers[0].resolve([{ id: 'a', name: 'old' }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(widget.setState).toHaveBeenCalledTimes(1);
    expect(widget.setState).toHaveBeenCalledWith([{ id: 'a', name: 'new' }]);
    // A stale failure doesn't say error over the newer answer either.
    handlers['devicenames:state']({});
    handlers['devicenames:state']({});
    answers[3].resolve([{ id: 'a', name: 'newest' }]);
    answers[2].reject(new Error('slow'));
    await vi.advanceTimersByTimeAsync(0);
    expect(widget.setMessage).not.toHaveBeenCalled();
    expect(widget.setState).toHaveBeenLastCalledWith([{ id: 'a', name: 'newest' }]);
  });

  it('`setState` takes an answer the widget wants in another shape', async () => {
    const setState = vi.fn();
    const onState = vi.fn();
    const { widget } = setup({ setState, onState });
    await vi.advanceTimersByTimeAsync(0);
    expect(setState).toHaveBeenCalledWith([{ id: 'a' }]);
    expect(widget.setState).not.toHaveBeenCalled();
    expect(onState).toHaveBeenCalledWith([{ id: 'a' }]);
  });

  it('says what to pick without devices, or what `need()` says is missing', async () => {
    const none = setup({}, []);
    const columns = setup({ need: () => 'selectColumns' });
    await vi.advanceTimersByTimeAsync(0);
    expect(none.widget.setMessage).toHaveBeenCalledWith('selectDevices');
    expect(columns.widget.setMessage).toHaveBeenCalledWith('selectColumns');
    expect(none.Homey.api).not.toHaveBeenCalled();
    expect(columns.Homey.api).not.toHaveBeenCalled();
    expect(none.link.ready).toHaveBeenCalled();
  });

  it('a failed first load replaces the tiles; a failed refresh keeps them with a passing message', async () => {
    const { Homey, widget } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Homey.api.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(0);
    expect(widget.setMessage).toHaveBeenLastCalledWith('error', false);
    await vi.advanceTimersByTimeAsync(5e3); // tried again soon
    expect(widget.setState).toHaveBeenCalledTimes(1);
    Homey.api.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(5 * 60e3);
    expect(widget.setMessage).toHaveBeenLastCalledWith('error', true);
  });
});

describe('wireDeviceState() with devicesOptional', () => {
  it('asks without devices, and only need() holds it back', async () => {
    let value: string | null = null;
    const Homey = { api: vi.fn(async () => ({})), on: vi.fn(), getDeviceIds: () => [] };
    const link = { ready: vi.fn(async () => {}), perfParam: () => '' };
    const widget = { t: (key: string) => key, setState: vi.fn(), setMessage: vi.fn(), pushChange: vi.fn() };
    const state = kit.wireDeviceState(Homey, link, widget, { devicesOptional: true, need: () => (value ? null : 'selectValue'), query: () => `&v=${value}` });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.ids()).toEqual([]);
    expect(widget.setMessage).toHaveBeenCalledWith('selectValue');
    expect(Homey.api).not.toHaveBeenCalled();
    value = 'x';
    await vi.advanceTimersByTimeAsync(5 * 60e3);
    expect(Homey.api).toHaveBeenCalledWith('GET', '/state?deviceIds=&v=x');
  });
});

describe('wireHaptic()', () => {
  it('survives Homey refusing it (no touch just before), and a Homey without it', () => {
    const hapticFeedback = vi.fn(() => { throw new Error('no touch'); });
    kit.wireHaptic({ hapticFeedback })();
    expect(hapticFeedback).toHaveBeenCalledTimes(1);
    expect(() => kit.wireHaptic({})()).not.toThrow();
  });

  it('vibrates for every call, or with `together` once for those 300 ms apart or less', () => {
    const hapticFeedback = vi.fn();
    const each = kit.wireHaptic({ hapticFeedback });
    each(); each();
    expect(hapticFeedback).toHaveBeenCalledTimes(2);
    hapticFeedback.mockClear();
    vi.advanceTimersByTime(1000);
    const together = kit.wireHaptic({ hapticFeedback }, { together: true });
    together(); together();
    vi.advanceTimersByTime(299);
    together();
    expect(hapticFeedback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    together();
    expect(hapticFeedback).toHaveBeenCalledTimes(2);
  });
});

describe('pressGuard()', () => {
  it('Double: the first tap asks for 3 s, the second goes through; another value asks again', () => {
    const render = vi.fn();
    const guard = kit.pressGuard({ render });
    expect(guard.ask('a', true)).toBe(true);
    expect(guard.asking('a')).toBe(true);
    expect(guard.askedFrom('a')).toBe(true);
    expect(guard.ask('a', true)).toBe(false);
    expect(guard.asking('a')).toBe(false);
    expect(guard.ask('a', true)).toBe(true);
    expect(guard.ask('a', false)).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(guard.asking('a')).toBe(false);
    expect(render).toHaveBeenCalledTimes(4);
    expect(guard.ask('b')).toBe(true);
    guard.drop('b');
    expect(guard.asking('b')).toBe(false);
  });

  it('Long: a short tap says Hold for 1.5 s, a hold takes that away and vibrates at its end', () => {
    const render = vi.fn();
    const onHaptic = vi.fn();
    const guard = kit.pressGuard({ render, onHaptic });
    guard.hint('a');
    vi.advanceTimersByTime(1499);
    expect(guard.hinting('a')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(guard.hinting('a')).toBe(false);
    const act = vi.fn();
    const when = () => true;
    const hold = guard.hold('a', when, act);
    expect(hold).toMatchObject({ ms: guard.holdMs, when, act });
    guard.hint('a');
    hold.start();
    expect(guard.hinting('a')).toBe(false);
    hold.done();
    expect(onHaptic).toHaveBeenCalledTimes(1);
  });
});

describe('wireRefresh()', () => {
  const { wireRefresh, markOffline } = (window as any).WidgetkeeperKit;
  let hidden = false;
  const setHidden = (v: boolean) => {
    hidden = v;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('reads at its interval, and not at all with none', () => {
    const load = vi.fn();
    wireRefresh(load, 60e3);
    const own = vi.fn();
    wireRefresh(own, null);
    vi.advanceTimersByTime(120e3);
    expect(load).toHaveBeenCalledTimes(2);
    expect(own).not.toHaveBeenCalled();
  });

  it('reads when the page is back after 30 s hidden, not after less', () => {
    const load = vi.fn();
    wireRefresh(load, null);
    setHidden(true);
    vi.advanceTimersByTime(29e3);
    setHidden(false);
    expect(load).not.toHaveBeenCalled();
    setHidden(true);
    vi.advanceTimersByTime(30e3);
    setHidden(false);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries a failed read again after 5, 15 and 30 s, then leaves it to the refresh, which starts the count over', () => {
    const refresh = wireRefresh(() => { refresh.failed(); load(); }, 300e3);
    const load = vi.fn();
    refresh.failed();
    vi.advanceTimersByTime(4999);
    expect(load).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15e3);
    expect(load).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30e3);
    expect(load).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(250e3 - 1);
    expect(load).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1); // the refresh, 300 s in
    expect(load).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(5e3);
    expect(load).toHaveBeenCalledTimes(5);
  });

  it('starts the count over with restart(), for a mount with its own timer', () => {
    const load = vi.fn();
    const refresh = wireRefresh(load, null);
    for (let i = 0; i < 4; i++) { refresh.failed(); vi.advanceTimersByTime(30e3); }
    expect(load).toHaveBeenCalledTimes(3);
    refresh.restart();
    refresh.failed();
    vi.advanceTimersByTime(5e3);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('reads when a page opened in the background is first shown', () => {
    hidden = true;
    const load = vi.fn();
    wireRefresh(load, null);
    vi.advanceTimersByTime(240e3);
    setHidden(false);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('leaves the page being back to a mount that reads then itself', () => {
    const load = vi.fn();
    wireRefresh(load, null, { resume: false });
    setHidden(true);
    vi.advanceTimersByTime(240e3);
    setHidden(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('asks once while a try is waiting', () => {
    const load = vi.fn();
    const refresh = wireRefresh(load, null);
    refresh.failed();
    refresh.failed();
    vi.advanceTimersByTime(60e3);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('markOffline() dims a tile and marks it once, and takes it all back', () => {
    const tile = document.createElement('div');
    markOffline(tile, true, 'Unavailable');
    markOffline(tile, true, 'Unavailable');
    expect(tile.classList.contains('wk-offline')).toBe(true);
    expect(tile.querySelectorAll('.wk-offline-badge')).toHaveLength(1);
    expect(tile.querySelector('.wk-offline-badge')!.getAttribute('aria-label')).toBe('Unavailable');
    markOffline(tile, false, 'Unavailable');
    expect(tile.className).toBe('');
    expect(tile.children).toHaveLength(0);
    markOffline(tile, true);
    expect(tile.classList.contains('wk-offline')).toBe(true);
    expect(tile.children).toHaveLength(0);
  });
});

describe('wireLoad()', () => {
  const { wireLoad } = (window as any).WidgetkeeperKit;
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  const widgetOf = () => ({ t: (key: string) => key, setMessage: vi.fn() });

  it('shows what empty() names instead of reading, then ready', async () => {
    const widget = widgetOf();
    const read = vi.fn();
    const ready = vi.fn();
    await wireLoad(read, { widget, ready, every: null, empty: () => 'selectSlots' }).load();
    expect(read).not.toHaveBeenCalled();
    expect(widget.setMessage).toHaveBeenCalledWith('selectSlots');
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('a failed first load is a lasting error, a failed refresh a passing one, and both are tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const widget = widgetOf();
    let fail = true;
    const read = vi.fn(async () => { if (fail) throw new Error('busy'); });
    const reading = wireLoad(read, { widget, every: null });
    await reading.load();
    expect(widget.setMessage).toHaveBeenLastCalledWith('error', false);
    expect(reading.loaded).toBe(false);
    fail = false;
    await vi.advanceTimersByTimeAsync(5e3);
    expect(read).toHaveBeenCalledTimes(2);
    expect(reading.loaded).toBe(true);
    fail = true;
    await reading.load();
    expect(widget.setMessage).toHaveBeenLastCalledWith('error', true);
  });

  it('shows only the latest read: a slower older answer or failure draws nothing (1.5.x review)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const widget = widgetOf();
    const answers: { resolve: (v: unknown) => void, reject: (e: unknown) => void }[] = [];
    const read = vi.fn(() => new Promise((resolve, reject) => { answers.push({ resolve, reject }); }));
    const show = vi.fn();
    const ready = vi.fn();
    const reading = wireLoad(read, { widget, show, ready, every: null });
    const first = reading.load();
    const second = reading.load();
    answers[1].resolve('new');
    await second;
    answers[0].resolve('old');
    await first;
    expect(show.mock.calls).toEqual([['new']]);
    expect(ready).toHaveBeenCalledTimes(1);
    // An older failure neither shows the error nor retries.
    const third = reading.load();
    const fourth = reading.load();
    answers[3].resolve('newer');
    await fourth;
    answers[2].reject(new Error('slow'));
    await third;
    expect(widget.setMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60e3);
    expect(read).toHaveBeenCalledTimes(4);
    expect(show.mock.calls.at(-1)).toEqual(['newer']);
  });

  it('show() answering false counts as not loaded', async () => {
    const reading = wireLoad(async () => ({ missing: true }), { widget: widgetOf(), show: () => false, every: null });
    await reading.load();
    expect(reading.loaded).toBe(false);
  });

  it('a read answering false counts as not loaded', async () => {
    const reading = wireLoad(async () => false, { widget: widgetOf(), every: null });
    await reading.load();
    expect(reading.loaded).toBe(false);
  });
});

describe("followPage() (a web dashboard's page)", () => {
  it('tells the widget when its page goes and comes back, once each', () => {
    const { followPage, pageShown } = (window as any).WidgetkeeperKit;
    const frame = document.createElement('iframe');
    const own = Object.getOwnPropertyDescriptor(window, 'frameElement');
    Object.defineProperty(window, 'frameElement', { configurable: true, value: frame });
    try {
      const setVisible = vi.fn();
      followPage({ setVisible });
      pageShown();
      expect(setVisible).not.toHaveBeenCalled(); // shown from the start
      frame.dataset.wkHidden = '1';
      pageShown();
      pageShown();
      delete frame.dataset.wkHidden;
      pageShown();
      expect(setVisible.mock.calls).toEqual([[false], [true]]);
      followPage(undefined); // most mounts return nothing
      frame.dataset.wkHidden = '1';
      expect(pageShown).not.toThrow();
    } finally {
      if (own) Object.defineProperty(window, 'frameElement', own); else delete (window as any).frameElement;
    }
  });
});

describe('undoTextZoom()', () => {
  /** A WebView that zooms all text by `zoom` (Android's font scale), with Homey's tokens on the body. */
  function zoomed(zoom: number) {
    document.body.style.setProperty('--homey-font-size-default', 'calc(1.1 * 17px)');
    document.body.style.setProperty('--homey-line-height-default', '24px');
    const real = window.getComputedStyle.bind(window);
    return vi.spyOn(window, 'getComputedStyle').mockImplementation((node: Element) => {
      const style = real(node);
      if ((node as HTMLElement).style?.fontSize === '100px') return { ...style, fontSize: `${100 * zoom}px` } as CSSStyleDeclaration;
      return style;
    });
  }
  afterEach(() => { vi.restoreAllMocks(); document.body.removeAttribute('style'); });

  it("divides Homey's text tokens by the WebView's zoom, so token text is zoomed once like native text", () => {
    zoomed(1.1);
    kit.undoTextZoom();
    expect(document.body.style.getPropertyValue('--homey-font-size-default')).toBe('calc((calc(1.1 * 17px)) / 1.1)');
    expect(document.body.style.getPropertyValue('--homey-line-height-default')).toBe('calc((24px) / 1.1)');
    expect(document.body.style.getPropertyValue('--homey-font-size-small')).toBe(''); // a token Homey didn't set stays unset
    expect(document.body.querySelector('span')).toBeNull(); // the probe is gone
  });

  it('leaves the tokens alone without a zoom (iOS, a browser)', () => {
    zoomed(1.005);
    kit.undoTextZoom();
    expect(document.body.style.getPropertyValue('--homey-font-size-default')).toBe('calc(1.1 * 17px)');
  });
});

describe('wireFrame()', () => {
  function setup() {
    const Homey = { ready: vi.fn(), setHeight: vi.fn() };
    const frame = document.createElement('div');
    vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({ height: 99.2 } as DOMRect);
    return { Homey, link: kit.wireFrame(Homey, frame) };
  }

  it('is ready once, after what it waits for, at most maxMs; the height goes on only once ready', async () => {
    const { Homey, link } = setup();
    link.setHeight();
    expect(Homey.setHeight).not.toHaveBeenCalled();
    const before = vi.fn();
    void link.ready({ waitFor: () => [new Promise(() => {})], maxMs: 500, before });
    void link.ready();
    await vi.advanceTimersByTimeAsync(499);
    expect(Homey.ready).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(before).toHaveBeenCalledTimes(1);
    expect(Homey.ready).toHaveBeenCalledTimes(1);
    expect(Homey.ready).toHaveBeenCalledWith({ height: 100 });
    link.setHeight();
    expect(Homey.setHeight).toHaveBeenCalledWith(100);
  });

  it('is ready as soon as what it waits for is', async () => {
    const { Homey, link } = setup();
    let done!: () => void;
    void link.ready({ waitFor: () => [new Promise<void>((r) => { done = r; })], maxMs: 5000 });
    await vi.advanceTimersByTimeAsync(10);
    done();
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.ready).toHaveBeenCalledTimes(1);
  });

  it('sends the load marks on the first request only', () => {
    const { link } = setup();
    expect(link.perfParam('?')).toMatch(/^\?perf=\d+,-?\d+,\d+,\d+$/);
    expect(link.perfParam()).toBe('');
  });
});

describe('getDeviceIds() and wireTileNames()', () => {
  it('always gives a list of devices', async () => {
    await expect(kit.getDeviceIds({ getDeviceIds: () => ['a'] })).resolves.toEqual(['a']);
    await expect(kit.getDeviceIds({ getDeviceIds: async () => ['b'] })).resolves.toEqual(['b']);
    await expect(kit.getDeviceIds({ getDeviceIds: async () => { throw new Error('no'); } })).resolves.toEqual([]);
    await expect(kit.getDeviceIds({ getDeviceIds: () => 'a' })).resolves.toEqual([]);
    await expect(kit.getDeviceIds({})).resolves.toEqual([]);
  });

  it("keeps a widget's names under `default` when its instance can't be read", async () => {
    for (const getWidgetInstanceId of [() => { throw new Error('no'); }, async () => { throw new Error('no'); }, () => '', undefined]) {
      const Homey = { api: vi.fn(async () => ({ state: 1, tileNames: { a: 'A' } })), on: vi.fn(), getWidgetInstanceId };
      const setNames = vi.fn();
      const tileNames = kit.wireTileNames(Homey, setNames);
      await expect(tileNames.state('/state?ids=a')).resolves.toBe(1);
      expect(Homey.api).toHaveBeenCalledWith('GET', '/state?ids=a&instance=default');
      expect(setNames).toHaveBeenCalledWith({ a: 'A' });
      await tileNames.rename('a', 'B');
      expect(Homey.api).toHaveBeenLastCalledWith('POST', '/names', { instance: 'default', key: 'a', name: 'B' });
    }
  });

  it("takes only its own instance's realtime names, and a /state without them as it is", async () => {
    const handlers: Record<string, (data: any) => void> = {};
    const Homey = { api: vi.fn(async () => [1, 2]), on: (event: string, fn: any) => { handlers[event] = fn; }, getWidgetInstanceId: () => 'w1' };
    const setNames = vi.fn();
    const tileNames = kit.wireTileNames(Homey, setNames);
    await expect(tileNames.state('/state?ids=a')).resolves.toEqual([1, 2]); // an app without tile names
    handlers['tilenames:state']({ instance: 'w2', names: { a: 'X' } });
    handlers['tilenames:state']({ instance: 'w1', names: { a: 'Y' } });
    expect(setNames.mock.calls).toEqual([[{ a: 'Y' }]]);
  });
});

describe('formatNumber()', () => {
  // In the system locale, as the kit writes it.
  const n = (v: number, d: number) => v.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d });
  const meter = { units: 'W', decimals: 2, min: null, max: null };

  it("keeps a reported value to the capability's decimals", () => {
    expect(kit.formatNumber(meter, 1304.48)).toBe(n(1304.48, 2));
    expect(kit.formatNumber({ units: '°C', decimals: null }, 21.56)).toBe(n(21.6, 1));
    expect(kit.formatNumber({ units: '%', min: 0, max: 1, decimals: 2 }, 0.456)).toBe('46');
  });

  it('rounds an averaged one to three significant digits, never past those decimals', () => {
    expect(kit.formatNumber(meter, 1304.48, true)).toBe(n(1304, 0));
    expect(kit.formatNumber(meter, 345.67, true)).toBe('346');
    expect(kit.formatNumber(meter, -12.345, true)).toBe(n(-12.3, 1));
    expect(kit.formatNumber({ units: '°C', decimals: 1 }, 22.53, true)).toBe(n(22.5, 1));
    expect(kit.formatNumber({ units: 'm³', decimals: 3 }, 0.1374, true)).toBe(n(0.137, 3));
    expect(kit.formatNumber({ units: 'm³', decimals: 3 }, 0.01234, true)).toBe(n(0.012, 3));
    expect(kit.formatNumber(meter, 0, true)).toBe('0');
  });
});

describe('a negative number that rounds to zero', () => {
  it('shows without a minus', () => {
    expect(kit.formatValue({ units: '°C', decimals: 1 }, -0.04)).toBe('0°C');
    expect(kit.formatValue({ units: 'W', digits: 0 }, -0.3)).toBe('0 W');
    expect(kit.formatValue({ units: 'W', digits: 0 }, -0)).toBe('0 W');
    expect(kit.formatNumber({ units: '°C', decimals: 1 }, -0.05)).toBe((-0.1).toLocaleString());
    expect(kit.noMinusZero(-0.5, 0)).toBe(-0.5);
    expect(kit.noMinusZero(-3, 2)).toBe(-3);
  });
});

describe('wireBar()', () => {
  it('leaves the right and middle mouse buttons alone', () => {
    const bar = document.createElement('div');
    bar.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    const commit = vi.fn();
    kit.wireBar(bar, { id: 'a', drags: new Map(), guard: kit.touchGuard(), render: () => {}, commit });
    const press = (button: number) => {
      for (const type of ['pointerdown', 'pointerup']) {
        bar.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerType: 'mouse', button, clientX: 20, pointerId: 1 }));
      }
    };
    press(2);
    press(1);
    expect(commit).not.toHaveBeenCalled();
    press(0);
    expect(commit).toHaveBeenCalledWith('a', 0.2);
  });
});

describe('formatSince()', () => {
  it('says the time today, the weekday and time this week, else the date', () => {
    const now = new Date(2026, 9, 24, 15, 0).getTime();
    const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime();
    expect(kit.formatSince(at(24, 9, 5), now, 'en', 'en-GB', '24')).toBe('9:05');
    expect(kit.formatSince(at(23, 21, 30), now, 'en', 'en-GB', '24')).toBe('Fri 21:30');
    expect(kit.formatSince(at(18, 8), now, 'en', 'en-GB', '24')).toBe('Sun 8:00');
    expect(kit.formatSince(at(17, 23, 59), now, 'en', 'en-GB', '24')).toBe('Oct 17');
    expect(kit.formatSince(at(17, 23, 59), now, 'da', 'da-DK', '24')).toBe('17. okt.');
    // A language Intl doesn't know falls back to the screen's, without throwing.
    expect(() => kit.formatSince(at(17, 23), now, 'not a tag!', 'en-GB', '24')).not.toThrow();
  });
});

describe('slotId()', () => {
  it("is a device value setting's id, as the app's parseSlot() reads it, or null", () => {
    expect(kit.slotId({ id: 'dev:measure_power', name: 'Meter · Power' })).toBe('dev:measure_power');
    expect([undefined, null, '', 'dev:x', {}, { id: '' }, { id: 'dev' }, { id: 'dev:' }, { id: ':cap' }, { id: 7 }].map(kit.slotId))
      .toEqual([null, null, null, null, null, null, null, null, null, null]);
  });
});

describe('optimistic()', () => {
  const dev = (id: string, caps: Record<string, unknown>) => ({ id, caps: Object.fromEntries(Object.entries(caps).map(([k, value]) => [k, { value }])) });

  it('shows a value hoped for until it runs out, then renders once', () => {
    const render = vi.fn();
    const values = kit.optimistic(render);
    const d = dev('a', { onoff: false, dim: 0.2 });
    values.hope([d], { onoff: true, light_hue: 0.5 }); // light_hue isn't the device's: left out
    expect(values.shown(d, 'onoff')).toBe(true);
    expect(values.shown(d, 'light_hue')).toBeNull();
    vi.advanceTimersByTime(10e3 + 50);
    expect(render).toHaveBeenCalledTimes(1);
    expect(values.shown(d, 'onoff')).toBe(false);
  });

  it('drops a value on a matching report (confirm) or on drop(), and set() schedules no render', () => {
    const render = vi.fn();
    const values = kit.optimistic(render, 1000);
    const d = dev('a', { dim: 0.2, onoff: false });
    values.set('a', 'dim', 0.8);
    values.set('a', 'onoff', true);
    values.confirm('a', 'dim', 0.5); // not what was hoped for: kept
    expect(values.shown(d, 'dim')).toBe(0.8);
    values.confirm('a', 'dim', 0.8);
    expect(values.shown(d, 'dim')).toBe(0.2);
    values.drop('a', ['onoff']);
    expect(values.shown(d, 'onoff')).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(render).not.toHaveBeenCalled();
  });
});

describe('roomTiles()', () => {
  const usable = (d: any) => !d.missing;
  const extra = (d: any) => ({ icon: d.icon });
  const devices = [
    { id: 'a', name: 'A', icon: 'ia', zone: { id: 'z1', name: 'Kitchen' } },
    { id: 'x', missing: true },
    { id: 'b', name: 'B', icon: 'ib', zone: { id: 'z2', name: 'Hall' } },
    { id: 'c', name: 'C', icon: 'ic', zone: { id: 'z1', name: 'Kitchen' } },
    { id: 'd', name: 'D', icon: 'id', zone: null },
  ];

  it('is a tile per device, a missing one as missing', () => {
    expect(kit.roomTiles(devices, { byZone: false, usable, extra }).map((t: any) => [t.id, t.missing ? 'missing' : t.members.length]))
      .toEqual([['a', 1], ['x', 'missing'], ['b', 1], ['c', 1], ['d', 1]]);
  });

  it('with byZone, a room of two or more where its first is, named and drawn from its first', () => {
    const tiles = kit.roomTiles(devices, { byZone: true, usable, extra });
    expect(tiles.map((t: any) => t.id)).toEqual(['zone:z1', 'x', 'b', 'd']);
    expect(tiles[0]).toMatchObject({ name: 'Kitchen', icon: 'ia' });
    expect(tiles[0].members.map((d: any) => d.id)).toEqual(['a', 'c']);
  });
});

describe('lights.model()', () => {
  const light = (id: string, caps: Record<string, unknown>, extra = {}) =>
    ({ id, ...extra, caps: Object.fromEntries(Object.entries(caps).map(([k, value]) => [k, { value, setable: true }])) });

  it("a room's brightness counts its lit lights that dim (the highest with roomLevel max), on/off ones only without them", () => {
    const lights = [light('a', { onoff: true, dim: 0.3 }), light('b', { onoff: true }), light('c', { onoff: false, dim: 0.9 })];
    expect(kit.lights.model({ render() {} }).itemBrightness({ members: lights })).toBeCloseTo(0.3);
    const max = kit.lights.model({ render() {}, roomLevel: 'max' });
    expect(max.itemBrightness({ members: [light('a', { onoff: true, dim: 0.3 }), light('d', { onoff: true, dim: 0.6 })] })).toBeCloseTo(0.6);
    expect(max.itemBrightness({ members: [light('b', { onoff: true })] })).toBe(1);
  });

  it("a tap back on restores a light without onoff to its last brightness; a report into a group's light is applied", () => {
    const model = kit.lights.model({ render() {} });
    const dimOnly = light('a', { dim: 0.4 });
    const group = light('g', { onoff: true }, { groupLights: [light('m', { onoff: false })] });
    model.took([dimOnly, group]);
    model.hopeOnOff({ members: [dimOnly] }, false);
    expect(model.shown(dimOnly, 'dim')).toBe(0);
    model.hopeOnOff({ members: [dimOnly] }, true);
    expect(model.shown(dimOnly, 'dim')).toBe(0.4);
    expect(model.apply([dimOnly, group], { deviceId: 'm', capabilityId: 'onoff', value: true })).toBe(true);
    expect(model.apply([dimOnly, group], { deviceId: 'zzz', capabilityId: 'onoff', value: true })).toBe(false);
    expect(model.colorsOf([group])).toHaveLength(1); // the group's lit light, not the group itself
  });
});

describe('loadWidgets()', () => {
  it("asks again only for a widget whose files didn't all come, the shared ones too, and says which", async () => {
    const w = window as any;
    let broken = ['../electricity/chart.js'];
    const asked: string[] = [];
    vi.spyOn(document.head, 'appendChild').mockImplementation((node: any) => {
      const file = node.getAttribute('src') ?? node.getAttribute('href');
      asked.push(file);
      const came = !broken.includes(file);
      if (came && file.endsWith('/mount.js')) w[kit.WIDGET_MOUNTS[file.split('/')[1]]] = () => {};
      queueMicrotask(() => (came ? node.onload() : node.onerror()));
      return node;
    });
    const files = (type: string) => ['widget.css', 'widget.js', 'mount.js'].map(f => `../${type}/${f}`);
    const chart = ['../electricity/chart.css', '../electricity/chart.js'];
    expect(await kit.loadWidgets(['timers', 'gauge'])).toEqual(['gauge']);
    expect(asked.splice(0)).toEqual([...files('timers'), ...chart, ...files('gauge')]);
    // gauge/widget.js ran without the chart module it reads as it runs, so it's run again after it.
    broken = [];
    expect(await kit.loadWidgets(['timers', 'gauge'])).toEqual([]);
    expect(asked.splice(0)).toEqual([...chart, ...files('gauge')]);
    expect(await kit.loadWidgets(['timers', 'gauge', 'lines'])).toEqual([]);
    expect(asked).toEqual(files('lines'));
    vi.restoreAllMocks();
    for (const type of ['timers', 'gauge', 'lines']) delete w[kit.WIDGET_MOUNTS[type]];
  });
});
