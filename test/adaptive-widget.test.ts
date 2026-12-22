// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadWidget } from './helpers/loadWidget.js';

let win: any;
beforeAll(() => { win = loadWidget('adaptive'); });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 2, 7, 30)); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const qa = (capabilityId: string, value: unknown) => ({ capabilityId, value, actionable: true, momentary: false, icon: null });
const dev = (id: string, value = false, cap = 'onoff') => ({ id, name: `Device ${id}`, icon: null, quickAction: qa(cap, value) });
const rank = (id: string, why = 'now', last: number | null = null) => ({ id, why, last });

function widget(options: object = {}, onTrigger: any = vi.fn(async () => {})) {
  const root = document.createElement('div');
  document.body.append(root);
  const w = win.createAdaptiveWidget(root, { onTrigger: (id: string, value: boolean) => onTrigger(id, value), count: 3, ...options });
  const names = () => [...root.querySelectorAll('.ad-tile')].map(b => b.getAttribute('data-device'));
  const line = (id: string) => root.querySelector(`[data-device="${id}"] .ad-line`)!.textContent;
  return { w, root, names, line, onTrigger };
}
const answer = (ids: string[], { pinned = [] as string[], enough = true, devices = null as any[] | null } = {}) => ({
  pinned, enough, state: devices ?? [...pinned, ...ids].map(id => dev(id)), ranked: ids.map(id => rank(id)),
});

describe('adaptiveSlots', () => {
  it('keeps the devices still wanted in their places and refills the others in rank order', () => {
    expect(win.adaptiveSlots([], ['a', 'b', 'c'], 3)).toEqual(['a', 'b', 'c']);
    expect(win.adaptiveSlots(['a', 'b', 'c'], ['c', 'd', 'a'], 3)).toEqual(['a', 'd', 'c']);
    expect(win.adaptiveSlots(['a', 'b'], ['x', 'a', 'y'], 3)).toEqual(['a', 'x', 'y']);
    expect(win.adaptiveSlots(['a', 'b', 'c'], ['b'], 2)).toEqual(['b']);
  });
});

describe('render', () => {
  it('shows the pinned devices first, then the ranked ones, with why', () => {
    const { w, names, line, root } = widget();
    w.setState(answer(['b', 'c', 'd'], { pinned: ['a'] }));
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(line('a')).toBe('Pinned');
    expect(root.querySelectorAll('.ad-new')).toHaveLength(0); // nothing fades in on the first answer
    expect(line('b')).toBe('Usually now');
  });

  it('says the state instead while a device is away from rest', () => {
    const { w, line, root } = widget();
    w.setState({ pinned: [], enough: true, state: [dev('a', true), dev('b', false, 'locked'), dev('c', true, 'locked')], ranked: ['a', 'b', 'c'].map(id => rank(id, 'often')) });
    expect(line('a')).toBe('On');
    expect(line('b')).toBe('Unlocked');
    expect(line('c')).toBe('Often');
    expect(root.querySelector('[data-device="a"]')!.classList.contains('active')).toBe(true);
    expect(root.querySelector('[data-device="c"]')!.classList.contains('active')).toBe(false);
  });

  it('says how long ago a device was used before it has learnt enough', () => {
    const { w, line, root } = widget();
    w.setState({ ...answer(['a'], { enough: false }), ranked: [rank('a', 'recent', Date.now() - 12 * 60e3)] });
    expect(line('a')).toBe('12 min ago');
    expect(root.querySelector('.ad-greeting')).toBeNull();
  });

  it('draws pills with the name and line beside the icon, and can leave the line out', () => {
    const pill = widget({ tileStyle: 'pill' });
    pill.w.setState(answer(['a']));
    expect(pill.root.classList.contains('ad-pill')).toBe(true);
    expect(pill.root.querySelector('[data-device="a"] .ad-text .ad-name')!.textContent).toBe('Device a');
    expect(pill.line('a')).toBe('Usually now');
    const square = widget();
    square.w.setState(answer(['a']));
    expect(square.root.classList.contains('ad-pill')).toBe(false);
    expect(square.root.querySelector('.ad-text')).toBeNull();
    const plain = widget({ details: false });
    plain.w.setState(answer(['a']));
    expect(plain.root.classList.contains('ad-plain')).toBe(true);
    expect(square.root.classList.contains('ad-plain')).toBe(false);
  });

  it('says so when nothing was used yet', () => {
    const { w, root } = widget();
    w.setState(answer([]));
    expect(root.querySelector('.ad-message')!.textContent).toBe('No devices used yet.');
  });
});

describe('calm order', () => {
  it('holds the order for 2 minutes after a touch, then applies the latest', () => {
    const { w, root, names } = widget();
    w.setState(answer(['a', 'b', 'c']));
    root.dispatchEvent(new Event('mousedown'));
    w.setState({ ...answer(['d', 'b', 'c']), state: ['a', 'b', 'c', 'd'].map(id => dev(id)) });
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(w.shownIds()).toEqual(['a', 'b', 'c']);
    vi.advanceTimersByTime(2 * 60e3 + 100);
    expect(names()).toEqual(['d', 'b', 'c']);
    expect(root.querySelector('[data-device="d"]')!.classList.contains('ad-new')).toBe(true);
    expect(root.querySelector('[data-device="b"]')!.classList.contains('ad-new')).toBe(false);
  });

  it('starts over when the learning was reset', () => {
    const { w, root, names } = widget();
    w.setState(answer(['a', 'b', 'c']));
    root.dispatchEvent(new Event('mousedown'));
    w.resetOrder();
    w.setState(answer(['c', 'b', 'a']));
    expect(names()).toEqual(['c', 'b', 'a']);
  });

  it('takes realtime changes only for the devices it shows', () => {
    const { w } = widget();
    w.setState(answer(['a', 'b'], { pinned: ['p'] }));
    expect([w.watches('p'), w.watches('a'), w.watches('x')]).toEqual([true, true, false]);
  });
});

describe('taps', () => {
  it('sets the quick action, and shows the new state at once', async () => {
    const { w, root, line, onTrigger } = widget();
    w.setState(answer(['a']));
    root.querySelector<HTMLButtonElement>('[data-device="a"]')!.click();
    expect(onTrigger).toHaveBeenCalledWith('a', true);
    expect(line('a')).toBe('On');
  });

  it('asks for a second tap with Double press', () => {
    const { w, root, onTrigger } = widget({ press: 'double' });
    w.setState(answer(['a']));
    const b = root.querySelector<HTMLButtonElement>('[data-device="a"]')!;
    b.click();
    expect(onTrigger).not.toHaveBeenCalled();
    expect(b.querySelector('.ad-name')!.textContent).toBe('Tap again');
    b.click();
    expect(onTrigger).toHaveBeenCalledWith('a', true);
  });
});
