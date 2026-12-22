// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadWidget } from './helpers/loadWidget.js';

let win: any;
beforeAll(() => { win = loadWidget('sparklines'); });
afterEach(() => { document.body.innerHTML = ''; });

const NOW = Date.parse('2026-10-06T12:00:00Z');
const HOUR = 3600e3;
// Numbers follow the device locale (Danish here: 21,5), so the expected text is formatted the same way.
const dec = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const cap = (extra: object = {}) => ({ title: 'T', type: 'number', units: null, decimals: null, min: null, max: null, values: null, icon: null, ...extra });
/** A temperature over the last 24 hours: 19.4 → 23.1 → 21.5. */
const temp = (extra: object = {}) => ({
  deviceId: 'a', capabilityId: 'measure_temperature', name: 'Stue', capability: cap({ units: '°C', decimals: 1 }), value: 21.5,
  points: [[NOW - 20 * HOUR, 19.4], [NOW - 10 * HOUR, 23.1], [NOW - HOUR, 21.5]],
  ...extra,
});

function widget(slots: any[], extra: object = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  let now = NOW;
  const w = win.createSparklinesWidget(root, { now: () => now, ...extra });
  w.setState(slots);
  const tiles = () => [...root.querySelectorAll<HTMLElement>('.sl-tile')];
  const text = (sel: string) => tiles().map(t => t.querySelector(sel)!.textContent);
  return { w, root, tiles, text, setNow: (t: number) => { now = t; } };
}

describe('windowQuery', () => {
  it('asks for the window it draws: a number of a unit, or whole periods', () => {
    expect(widget([], { span: '40m' }).w.windowQuery()).toBe(`40m~${NOW - 40 * 60e3}~${NOW}~`);
    expect(widget([], {}).w.windowQuery()).toBe(`24h~${NOW - 24 * HOUR}~${NOW}~`);
    const midnight = new Date(NOW).setHours(0, 0, 0, 0);
    expect(widget([], { span: '1d!' }).w.windowQuery()).toBe(`1d!~${midnight}~${NOW}~day`);
    expect(widget([], { span: 'yesterday' }).w.windowQuery()).toBe(`yesterday~${new Date(NOW - 24 * HOUR).setHours(0, 0, 0, 0)}~${midnight}~day`);
  });
});

describe('sparkPath', () => {
  it('maps time to x and the range to y, the highest value at the top', () => {
    const p = win.sparkPath([[0, 10], [50, 20], [100, 15]], 0, 100, 100, 36);
    expect(p.line).toBe('M0 33L50 3L100 18');
    expect(p.area).toBe('M0 33L50 3L100 18L100 36L0 36Z');
    expect(p.dot).toEqual({ x: 100, y: 18 });
    expect([p.min, p.max]).toEqual([10, 20]);
  });

  it('puts a flat series in the middle', () => {
    expect(win.sparkPath([[0, 5], [100, 5]], 0, 100, 100, 36).line).toBe('M0 18L100 18');
  });

  it('leaves out points outside the span, and needs two', () => {
    expect(win.sparkPath([[-10, 99], [0, 1], [100, 2]], 0, 100, 100, 36).max).toBe(2);
    expect(win.sparkPath([[50, 1]], 0, 100, 100, 36)).toBeNull();
    expect(win.sparkPath([], 0, 100, 100, 36)).toBeNull();
  });
});

describe('render', () => {
  it('shows one tile per slot in order, with the value, the name and the min/max', () => {
    const { text } = widget([temp(), temp({ deviceId: 'b', name: 'Køkken' })]);
    expect(text('.sl-name')).toEqual(['Stue', 'Køkken']);
    expect(text('.sl-value')).toEqual([`${dec(21.5)}°C`, `${dec(21.5)}°C`]);
    expect(text('.sl-max')).toEqual([`↑${dec(23.1)}`, `↑${dec(23.1)}`]);
    expect(text('.sl-min')).toEqual([`↓${dec(19.4)}`, `↓${dec(19.4)}`]);
  });

  it('runs the line on to now at the current value', () => {
    const { tiles } = widget([temp({ value: 30 })]);
    expect(tiles()[0].querySelector('.sl-max')!.textContent).toBe('↑30');
    expect(tiles()[0].querySelector('.sl-dot')!.getAttribute('cx')).toBe('100');
  });

  it("rounds the high and low (averages) to three digits, not the meter's two decimals; the value on top stays", () => {
    const meter = temp({ capabilityId: 'measure_power', capability: cap({ units: 'W', decimals: 2 }), value: 1589.25,
      points: [[NOW - 20 * HOUR, 1304.48], [NOW - 10 * HOUR, 12273.24], [NOW - HOUR, 1589.25]] });
    const { text } = widget([meter]);
    expect(text('.sl-value')).toEqual([`${(1589.25).toLocaleString()} W`]);
    expect(text('.sl-max')).toEqual([`↑${(12273).toLocaleString()}`]);
    expect(text('.sl-min')).toEqual([`↓${(1304).toLocaleString()}`]);
  });

  it("rounds the value, the high and the low to the tile's Decimals setting, by position", () => {
    const fixed = (n: number, d: number) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
    const { text } = widget([temp(), temp()], { decimals: ['0', '2'] });
    expect(text('.sl-value')).toEqual(['22°C', `${fixed(21.5, 2)}°C`]);
    expect(text('.sl-max')).toEqual(['↑23', `↑${fixed(23.1, 2)}`]);
    expect(text('.sl-min')).toEqual(['↓19', `↓${fixed(19.4, 2)}`]);
  });

  it('uses the span: older points are left out', () => {
    const { text } = widget([temp()], { span: '6h' });
    // Only the last point and the current value are in the last 6 hours.
    expect(text('.sl-max')).toEqual([`↑${dec(21.5)}`]);
  });

  it('shows an empty chart without a history', () => {
    const { tiles, text } = widget([temp({ points: [] })]);
    expect(text('.sl-max')).toEqual(['']);
    expect(tiles()[0].querySelector('.sl-line')!.getAttribute('d')).toBe('');
    expect((tiles()[0].querySelector('.sl-dot') as any).style.display).toBe('none');
  });

  it('scales a 0–1 percentage to 0–100', () => {
    const dim = temp({ capabilityId: 'dim', capability: cap({ units: '%', min: 0, max: 1, decimals: 2 }), value: 0.5, points: [[NOW - HOUR, 0.2], [NOW - 1000, 0.5]] });
    const { text } = widget([dim]);
    expect(text('.sl-value')).toEqual(['50%']);
    expect(text('.sl-max')).toEqual(['↑50']);
    expect(text('.sl-min')).toEqual(['↓20']);
  });

  it('marks a missing slot unavailable', () => {
    const { tiles, text } = widget([{ deviceId: 'x', capabilityId: 'measure_power', missing: true }], { t: () => undefined });
    expect(text('.sl-name')).toEqual(['Unavailable']);
    expect(tiles()[0].classList.contains('missing')).toBe(true);
  });

  it("uses the capability's own icon, but always the glyph for batteries", () => {
    const icon = 'data:image/svg+xml;base64,QUJD';
    const battery = (extra: object) => temp({ capabilityId: 'measure_battery', capability: cap({ units: '%', ...extra }), value: 80 });
    const { tiles } = widget([temp({ capability: cap({ icon }) }), battery({ icon }), battery({})]);
    const mask = (t: HTMLElement) => (t.querySelector('.sl-icon') as HTMLElement).style.getPropertyValue('--sl-mask');
    expect(mask(tiles()[0])).toBe(`url("${icon}")`);
    expect(mask(tiles()[1])).not.toBe(`url("${icon}")`);
    expect(mask(tiles()[1])).toBe(mask(tiles()[2]));
  });

  it('uses 2 columns unless the setting says 1', () => {
    expect(widget([temp()]).root.dataset.columns).toBe('2');
    expect(widget([temp()], { columns: '1' }).root.dataset.columns).toBe('1');
    expect(widget([temp()], { columns: 'bogus' }).root.dataset.columns).toBe('2');
  });
});

describe('today and yesterday', () => {
  // NOW is 14:00 in Copenhagen: today began 14 hours ago.
  it('draws today over the whole day, the line up to now', () => {
    const { tiles, text } = widget([temp()], { span: 'today' });
    expect(text('.sl-max')).toEqual([`↑${dec(23.1)}`]); // not yesterday's 19.4
    expect(text('.sl-min')).toEqual([`↓${dec(21.5)}`]);
    expect(Number(tiles()[0].querySelector('.sl-dot')!.getAttribute('cx'))).toBeCloseTo(100 * 14 / 24, 1);
  });

  it('draws yesterday up to midnight, without the value now or live values', () => {
    const points = [[NOW - 30 * HOUR, 18], [NOW - 20 * HOUR, 19.4], [NOW - HOUR, 21.5]];
    const { w, tiles, text, setNow } = widget([temp({ points, value: 30 })], { span: 'yesterday' });
    expect(text('.sl-max')).toEqual([`↑${dec(19.4)}`]);
    expect(Number(tiles()[0].querySelector('.sl-dot')!.getAttribute('cx'))).toBeCloseTo(100 * 18 / 24, 1);
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 50 });
    expect(text('.sl-value')).toEqual(['50°C']); // the tile's value is still the value now
    expect(text('.sl-max')).toEqual([`↑${dec(19.4)}`]);
  });
});

describe('weeks, months and years (wk-104)', () => {
  // NOW is Tuesday 6 October 2026, 14:00 in Copenhagen.
  const at = (s: string) => new Date(s).getTime();

  it('draws this month over the whole month, the line up to now', () => {
    const points = [[at('2026-09-20T12:00:00'), 10], [at('2026-10-02T12:00:00'), 23.1], [NOW - HOUR, 21.5]];
    const { tiles, text } = widget([temp({ points })], { span: 'thisMonth' });
    expect(text('.sl-min')).toEqual([`↓${dec(21.5)}`]); // not September's 10
    const from = at('2026-10-01T00:00:00'), to = at('2026-11-01T00:00:00');
    expect(Number(tiles()[0].querySelector('.sl-dot')!.getAttribute('cx'))).toBeCloseTo(100 * (NOW - from) / (to - from), 1);
  });

  it('draws last week Monday to Sunday, without the value now or live values', () => {
    const points = [[at('2026-09-28T12:00:00'), 18], [at('2026-10-02T12:00:00'), 19.4], [at('2026-10-05T12:00:00'), 30]];
    const { w, tiles, text, setNow } = widget([temp({ points, value: 40 })], { span: 'lastWeek' });
    expect(text('.sl-max')).toEqual([`↑${dec(19.4)}`]);
    expect(Number(tiles()[0].querySelector('.sl-dot')!.getAttribute('cx'))).toBeCloseTo(100 * 4.5 / 7, 1);
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 50 });
    expect(text('.sl-max')).toEqual([`↑${dec(19.4)}`]);
  });

  it('keeps live values off a month or year, the line still running on to the value now', () => {
    const points = [[at('2026-01-20T12:00:00'), 18], [at('2026-09-20T12:00:00'), 21.5]];
    // The app sends the step of the log it read: Homey's 6-hour averages for a year.
    const { w, text, setNow } = widget([temp({ points, step: 6 * 3600e3 })], { span: 'thisYear' });
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 25 });
    expect(text('.sl-max')).toEqual(['↑25']);
    setNow(NOW + 120e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 20 });
    expect(text('.sl-max')).toEqual([`↑${dec(21.5)}`]); // the 25 wasn't kept
  });
});

describe('live values', () => {
  it('draws nothing while a Smart Stack shows another page, and catches up when back', () => {
    const { w, text, setNow } = widget([temp()]);
    w.setVisible(false);
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 25 });
    expect(text('.sl-value')).toEqual([`${dec(21.5)}°C`]);
    w.setVisible(true);
    expect(text('.sl-value')).toEqual([`${dec(25)}°C`]);
    expect(text('.sl-max')).toEqual(['↑25']);
  });

  it('adds a point, moves the min/max and keeps the same SVG nodes', () => {
    const { w, tiles, text, setNow } = widget([temp()]);
    const line = tiles()[0].querySelector('.sl-line');
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 25 });
    expect(text('.sl-value')).toEqual([`${dec(25)}°C`]);
    expect(text('.sl-max')).toEqual(['↑25']);
    expect(tiles()[0].querySelector('.sl-line')).toBe(line);
  });

  it("doesn't keep live points in the old units when the app's temperature unit changes", () => {
    const { w, text, setNow } = widget([temp()]);
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 21 });
    w.setState([temp({ capability: cap({ units: '°F', decimals: 1 }), value: 70, points: [[NOW - 10 * HOUR, 72], [NOW - HOUR, 70]] })]);
    expect([text('.sl-min')[0], text('.sl-max')[0]]).toEqual(['↓70', '↑72']);
  });

  it('keeps live points newer than a refreshed (cached) history', () => {
    const { w, text, setNow } = widget([temp()]);
    setNow(NOW + 60e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 18 });
    setNow(NOW + 120e3);
    w.pushChange({ deviceId: 'a', capabilityId: 'measure_temperature', value: 21.5 });
    w.setState([temp()]);
    expect(text('.sl-min')).toEqual(['↓18']);
  });
});

describe('the colour setting (1.3.0)', () => {
  it('sets the palette colour on the root; none (placed before the setting) leaves Homey\'s blue', () => {
    expect(widget([], { color: 'purple' }).root.dataset.wkColor).toBe('purple');
    expect(widget([]).root.dataset.wkColor).toBeUndefined();
    expect(widget([], { color: 'nope' }).root.dataset.wkColor).toBeUndefined();
  });
});

describe('smooth (1.3.0)', () => {
  it('rounds off the line, keeping the real lowest and highest and the last point', () => {
    const pts: [number, number][] = [[0, 0], [1, 10], [2, 0], [3, 10], [4, 5]];
    const plain = win.sparkPath(pts, 0, 4, 100, 36);
    const smooth = win.sparkPath(pts, 0, 4, 100, 36, true);
    expect(smooth.line).not.toBe(plain.line);
    expect([smooth.min, smooth.max]).toEqual([0, 10]);
    expect(smooth.dot).toEqual(plain.dot);
  });
});
