// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadWidget } from './helpers/loadWidget.js';

let win: any;
beforeAll(() => { win = loadWidget('devicepanel'); });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const vacuum = (more: object = {}) => ({
  id: 'vac', name: 'Vacuum', icon: null, quickAction: 'clean_full',
  actions: [
    { id: 'clean_full', title: 'Clean all rooms', icon: null, value: false, toggle: false },
    { id: 'dock', title: 'Docked', icon: null, value: false, toggle: false },
    { id: 'onoff', title: 'Power', icon: null, value: false, toggle: true },
  ],
  pickers: [
    { id: 'clean_mode', title: 'Clean mode', icon: null, value: '1', values: [{ id: '0', title: 'vacuum only' }, { id: '1', title: 'vacuum & mop' }, { id: '2', title: 'mop only' }] },
    { id: 'suction_power', title: 'Vacuum intensity', icon: null, value: '104', values: ['101', '102', '103', '104'].map(id => ({ id, title: `p${id}` })) },
  ],
  status: [
    { id: 'battery_charging_state', value: 'idle', units: null, values: [{ id: 'idle', title: 'Idle' }] },
    { id: 'measure_battery', value: 99.6, units: '%' },
  ],
  alarms: [{ id: 'alarm_problem', title: 'Problem Alarm', value: true }, { id: 'alarm_stuck', title: 'Stuck Alarm', value: false }],
  ...more,
});

function widget(state: any[] | null, opts: object = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const onSet = vi.fn(async () => ({ ok: true }));
  const w = win.createDevicePanelWidget(root, { onSet, ...opts });
  if (state) w.setState(state);
  const btns = () => [...root.querySelectorAll<HTMLElement>('.dp-btn')];
  const btn = (id: string) => root.querySelector<HTMLElement>(`.dp-btn[data-cap="${id}"]`)!;
  const text = (sel: string) => root.querySelector(sel)?.textContent ?? null;
  return { w, root, onSet, btns, btn, text };
}

describe('Device Panel', () => {
  it('draws the device, its state line and a button per action in order, the quick action marked', () => {
    const { btns, text, btn } = widget([vacuum()]);
    expect(text('.dp-name')).toBe('Vacuum');
    expect(text('.dp-state')).toBe('Idle · 100 %');
    expect(btns().map(b => b.querySelector('.dp-label')!.textContent)).toEqual(['Clean all rooms', 'Docked', 'Power']);
    expect(btn('clean_full').classList.contains('main')).toBe(true);
    expect(btn('dock').classList.contains('main')).toBe(false);
  });

  it('presses a button with true and flashes it, never leaving it lit', async () => {
    const haptic = vi.fn();
    const { btn, onSet } = widget([vacuum({ actions: [{ id: 'dock', title: 'Docked', icon: null, value: true, toggle: false }] })], { onHaptic: haptic });
    // A value of true (as many drivers leave it) doesn't light it.
    expect(btn('dock').classList.contains('flash')).toBe(false);
    btn('dock').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(onSet).toHaveBeenCalledWith('vac', 'dock', true);
    expect(haptic).toHaveBeenCalled();
    expect(btn('dock').classList.contains('flash')).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(btn('dock').classList.contains('flash')).toBe(false);
  });

  it('switches an on/off, lit while on, the value hoped for until the device says it', async () => {
    const { w, btn, onSet } = widget([vacuum()]);
    expect(btn('onoff').classList.contains('on')).toBe(false);
    btn('onoff').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(onSet).toHaveBeenCalledWith('vac', 'onoff', true);
    expect(btn('onoff').classList.contains('on')).toBe(true);
    expect(btn('onoff').getAttribute('aria-pressed')).toBe('true');
    w.pushChange({ deviceId: 'vac', capabilityId: 'onoff', value: true });
    await vi.advanceTimersByTimeAsync(11000);
    expect(btn('onoff').classList.contains('on')).toBe(true);
    w.pushChange({ deviceId: 'vac', capabilityId: 'onoff', value: false });
    expect(btn('onoff').classList.contains('on')).toBe(false);
  });

  it('says what failed, and drops what it hoped for', async () => {
    const { root, btn } = widget([vacuum()], { onSet: vi.fn(async () => { throw new Error('nope'); }) });
    btn('onoff').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector('.dp-message')!.textContent).toBe('Could not change Power.');
    expect(btn('onoff').classList.contains('on')).toBe(false);
  });

  it('shows the alarms that are on, without the word Alarm, and none with showAlarms off', () => {
    expect(widget([vacuum()]).text('.dp-warn')).toBe('Problem');
    document.body.innerHTML = '';
    expect(widget([vacuum()], { showAlarms: false }).text('.dp-warn')).toBeNull();
    document.body.innerHTML = '';
    const { w, text } = widget([vacuum()]);
    w.pushChange({ deviceId: 'vac', capabilityId: 'alarm_stuck', value: true });
    expect(text('.dp-warn')).toBe('Problem · Stuck');
  });

  it('shows the lists only with showPickers: up to three choices side by side, more in a list', async () => {
    expect(widget([vacuum()]).root.querySelector('.dp-pickers')).toBeNull();
    document.body.innerHTML = '';
    const { root, onSet } = widget([vacuum()], { showPickers: true });
    const seg = [...root.querySelectorAll<HTMLElement>('.dp-pk[data-cap="clean_mode"] .dp-seg-b')];
    expect(seg.map(s => s.textContent)).toEqual(['Vacuum only', 'Vacuum & mop', 'Mop only']);
    expect(seg[1].classList.contains('on')).toBe(true);
    seg[2].click();
    await vi.advanceTimersByTimeAsync(0);
    expect(onSet).toHaveBeenCalledWith('vac', 'clean_mode', '2');
    expect(root.querySelector('.dp-pk[data-cap="clean_mode"] .dp-seg-b.on')!.textContent).toBe('Mop only');
    const select = root.querySelector<HTMLSelectElement>('.dp-pk[data-cap="suction_power"] select')!;
    expect(select.value).toBe('104');
    expect(root.querySelector('.dp-pk[data-cap="suction_power"] .dp-sel-text')!.textContent).toBe('P104');
    select.value = '101';
    select.dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onSet).toHaveBeenLastCalledWith('vac', 'suction_power', '101');
  });

  it('follows realtime changes of the state line and a list', () => {
    const { w, text, root } = widget([vacuum()], { showPickers: true });
    w.pushChange({ deviceId: 'vac', capabilityId: 'measure_battery', value: 42 });
    expect(text('.dp-state')).toBe('Idle · 42 %');
    w.pushChange({ deviceId: 'vac', capabilityId: 'clean_mode', value: '0' });
    expect(root.querySelector('.dp-seg-b.on')!.textContent).toBe('Vacuum only');
    // Another device's change is left alone.
    w.pushChange({ deviceId: 'other', capabilityId: 'measure_battery', value: 1 });
    expect(text('.dp-state')).toBe('Idle · 42 %');
  });

  it('marks an unavailable device, and says so for a missing one', () => {
    const { root, text } = widget([vacuum({ offline: true })]);
    expect(root.querySelector('.dp-card')!.classList.contains('wk-offline')).toBe(true);
    expect(text('.dp-state')).toBe('Unavailable');
    document.body.innerHTML = '';
    const gone = widget([{ id: 'vac', missing: true }]);
    expect(gone.text('.dp-name')).toBe('Unavailable');
    expect(gone.btns()).toHaveLength(0);
  });

  it('says when the device has nothing to press', () => {
    const { text } = widget([vacuum({ actions: [], pickers: [] })]);
    expect(text('.dp-message')).toBe('This device has no buttons or options.');
  });

  it('uses typed names, and in rename mode a field for the device and each button', () => {
    const { w, root, btn, text } = widget([vacuum()]);
    w.setNames({ vac: 'Robot', 'vac:dock': 'Dock' });
    expect(text('.dp-name')).toBe('Robot');
    expect(btn('dock').querySelector('.dp-label')!.textContent).toBe('Dock');
    document.body.innerHTML = '';
    const r = widget([vacuum()], { renameTiles: true });
    const keys = [...r.root.querySelectorAll<HTMLElement>('.dp-rename-row')].map(x => x.dataset.rename);
    expect(keys).toEqual(['vac', 'vac:clean_full', 'vac:dock', 'vac:onoff']);
    expect(r.btns()).toHaveLength(0);
    expect(root).toBeTruthy();
  });

  it('lays out 4 buttons per row by default, else 3 or 5', () => {
    expect(widget(null).root.dataset.columns).toBe('4');
    expect(widget(null, { columns: '5' }).root.dataset.columns).toBe('5');
    expect(widget(null, { columns: '7' }).root.dataset.columns).toBe('4');
  });
});
