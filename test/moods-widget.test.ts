// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadWidget } from './helpers/loadWidget.js';

let win: any;
beforeAll(() => { win = loadWidget('moods'); });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const rooms = () => [
  { zone: { id: 'liv', name: 'Living room' }, moods: [
    { id: 'bright', name: 'Bright', colors: [{ temperature: 0.2 }] },
    { id: 'movie', name: 'Movie night', colors: [{ hue: 0.7, saturation: 0.8 }, { hue: 0.05, saturation: 0.8 }] },
    { id: 'off', name: 'All off', colors: [] },
  ] },
  { zone: { id: 'kit', name: 'Kitchen' }, moods: [{ id: 'cook', name: 'Cooking', colors: [{ temperature: 0.1 }] }] },
];

function widget(opts: object = {}, state: any = rooms()) {
  const root = document.createElement('div');
  document.body.append(root);
  const w = win.createMoodsWidget(root, opts);
  if (state) w.setState(state);
  const cards = () => [...root.querySelectorAll<HTMLElement>('.mo-card, .mo-row')];
  const pills = () => [...root.querySelectorAll<HTMLElement>('.mo-pill')];
  const pill = (name: string) => pills().find(p => p.textContent === name)!;
  const message = () => root.querySelector<HTMLElement>('.mo-message')!;
  return { w, root, cards, pills, pill, message };
}

describe('Moods widget', () => {
  it('draws a card per room with its name, how many Moods and a pill per Mood with a dot of its colours', () => {
    const { cards, pills, root } = widget();
    expect(cards().map(c => c.querySelector('.mo-room')!.textContent)).toEqual(['Living room', 'Kitchen']);
    expect(cards().map(c => c.querySelector('.mo-count')!.textContent)).toEqual(['3 Moods', '1 Mood']);
    expect(pills().map(p => p.textContent)).toEqual(['Bright', 'Movie night', 'All off', 'Cooking']);
    const dots = [...root.querySelectorAll<HTMLElement>('.mo-dot')];
    expect(dots[1].style.getPropertyValue('--mo-swatch')).toMatch(/^linear-gradient/);
    expect(dots[2].classList.contains('none')).toBe(true);
    expect(root.classList.contains('compact')).toBe(false);
  });

  it('compact: a row per room without the count', () => {
    const { root, cards } = widget({ layout: 'rows' });
    expect(root.classList.contains('compact')).toBe(true);
    expect(cards().every(c => c.classList.contains('mo-row'))).toBe(true);
    expect(root.querySelector('.mo-count')).toBeNull();
  });

  it('starts a tapped Mood, vibrates, and shows a check for a moment', async () => {
    const onMood = vi.fn(async () => {});
    const onHaptic = vi.fn();
    const { pill } = widget({ onMood, onHaptic });
    pill('Bright').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(onMood).toHaveBeenCalledWith('bright');
    expect(onHaptic).toHaveBeenCalledTimes(1);
    expect(pill('Bright').classList.contains('done')).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(pill('Bright').classList.contains('done')).toBe(false);
  });

  it("says why a Mood didn't start, the API key's reason or its name, and shakes it", async () => {
    const onMood = vi.fn(async (id: string) => { throw Object.assign(new Error('x'), { reason: id === 'bright' ? 'noKey' : undefined }); });
    const { pill, message } = widget({ onMood });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    pill('Bright').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(message().textContent).toBe('To start Moods, add an API key in the app settings.');
    expect(pill('Bright').classList.contains('shake')).toBe(true);
    pill('Cooking').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(message().textContent).toBe('Could not start Cooking.');
    // Transient: the rooms stay.
    expect(pill('Cooking').classList.contains('done')).toBe(false);
  });

  it('ignores a second tap while the first is on its way', async () => {
    let finish!: () => void;
    const onMood = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    const { pill } = widget({ onMood });
    pill('Bright').click();
    pill('Bright').click();
    expect(onMood).toHaveBeenCalledTimes(1);
    expect(pill('Bright').classList.contains('busy')).toBe(true);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(pill('Bright').classList.contains('busy')).toBe(false);
  });

  it('keeps pills across a refresh, drops gone rooms and Moods, and says when there are none', () => {
    const { w, pill, cards, message } = widget();
    const before = pill('Bright');
    const next = rooms();
    next[0].moods = next[0].moods.slice(0, 1);
    w.setState([next[0]]);
    expect(pill('Bright')).toBe(before);
    expect(cards()).toHaveLength(1);
    expect(message().style.display).toBe('none');
    w.setState([]);
    expect(message().textContent).toBe('No Moods in these rooms.');
  });
});
