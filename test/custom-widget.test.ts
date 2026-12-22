// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fakeFrame, frameElements } from './helpers/fakeFrame.js';
import { loadMount, loadWidget } from './helpers/loadWidget.js';
import { PART_KINDS, RULE_OPS, percentCap, ruleHolds, typedFractions, typedStep } from '../lib/customDesigns.js';

let win: any;
beforeAll(() => { win = loadWidget('custom'); loadMount('custom'); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

const cap = (o: object = {}) => ({ title: 'T', type: 'number', units: '°C', decimals: 1, min: null, max: null, values: null, icon: null, ...o });
const value = (slot: string, v: unknown, c: object = {}) => {
  const [deviceId, capabilityId] = slot.split(':');
  return { deviceId, capabilityId, name: 'Sensor', capability: cap(c), value: v };
};
const part = (id: string, kind: string, o: object = {}) => ({ id, kind, name: '', at: { x: 0, y: 0, w: 6, h: 3 }, color: null, icon: null, tile: true, rules: [], ...o });
const state = (parts: object[], values: object[] = [], extra: object = {}) => ({
  design: { id: 'd', name: 'D', updatedAt: 1, grid: 12, parts },
  values: Object.fromEntries(values.map((v: any) => [`${v.deviceId}:${v.capabilityId}`, v])),
  variables: {}, flows: {}, histories: {}, inputs: {}, now: Date.now(), ...extra,
});

function widget(s: object, opts: object = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const w = win.createCustomWidget(root, opts);
  w.setState(s);
  const at = (id: string) => root.querySelector<HTMLElement>(`[data-part="${id}"]`)!;
  return { w, root, at };
}

describe("the widget's rules", () => {
  it("are lib/customDesigns.ts' rules", () => {
    const values = [true, false, 0, 1, 25, 25.5, -3, 'open', 'Heat', 'auto', null, '', 'on'];
    const ruleValues = ['25', '25,5', 'open', 'off', 'heat', '0', 'true', 'x'];
    for (const op of RULE_OPS) {
      for (const rv of ruleValues) {
        for (const to of op === 'between' ? ['', '26', '-5', 'x'] : [undefined]) {
          for (const v of values) expect([op, rv, to, v, win.customRuleHolds({ op, value: rv, to }, v)]).toEqual([op, rv, to, v, ruleHolds({ op, value: rv, to, look: 'red' }, v)]);
        }
      }
    }
  });

  it("compare a per cent kept as 0–1 as lib/customDesigns.ts does, and read what's typed for one alike (1.6.1's review)", () => {
    const { percentCap: cap2, typedFractions: fractions, typedStep: step } = win.customPercent;
    const caps = [{ units: '%', min: 0, max: 1 }, { units: '%', max: 1 }, { units: '%', min: 0, max: 100 }, { units: '%', min: -1, max: 1 }, { units: null, max: 1 }, {}, null];
    for (const c of caps) expect([c, cap2(c)]).toEqual([c, percentCap(c)]);
    for (const list of [[10, 80], [0, 1], [0.5, undefined], [1, 50], [-20, 0.5], []]) expect(fractions(list)).toEqual(typedFractions(list as number[]));
    for (const [n, range] of [[5], [1], [0.05], [0.5, [0, 100]], [0.5, [0, 1]]] as [number, number[]?][]) expect(step(n, range)).toBe(typedStep(n, range));
    for (const op of RULE_OPS) for (const rv of ['50', '0,5', '1', '0', '29', '', 'on', 'x']) for (const to of op === 'between' ? ['', '1', '80'] : [undefined]) {
      for (const v of [0, 0.29, 0.5, 0.6, 1, true, null]) {
        expect([op, rv, to, v, win.customRuleHolds({ op, value: rv, to }, v, caps[0])]).toEqual([op, rv, to, v, ruleHolds({ op, value: rv, to, look: 'red' }, v, caps[0])]);
      }
    }
  });

  it('tint a part by the first that holds, or hide it; a Flow input hides it over both, its colour is the own one', () => {
    const rules = [{ op: 'above', value: '25', look: 'red' }, { op: 'below', value: '10', look: 'hide' }];
    const s = state([part('t', 'bar', { src: { slot: 'a:t' }, rules, bind: { color: 'c', shown: 's' } })], [value('a:t', 27)], { inputs: { c: { type: 'color' }, s: { type: 'yesno' } } });
    const { w, at } = widget(s);
    expect(at('t').classList.contains('wb-colored')).toBe(true);
    expect(at('t').dataset.wkColor).toBe('red');
    w.pushValue({ deviceId: 'a', capabilityId: 't', value: 5 });
    expect(at('t').classList.contains('wb-hidden')).toBe(true);
    w.pushValue({ deviceId: 'a', capabilityId: 't', value: 20 });
    expect(at('t').classList.contains('wb-hidden') || at('t').classList.contains('wb-colored')).toBe(false);
    w.pushInput({ input: 'c', entry: { type: 'color', all: { value: '#123456', at: 1 } } });
    expect(at('t').style.getPropertyValue('--wk-c')).toBe('#123456');
    expect(at('t').classList.contains('wb-colored')).toBe(false);
    w.pushInput({ input: 's', entry: { type: 'yesno', all: { value: false, at: 1 } } });
    expect(at('t').classList.contains('wb-hidden')).toBe(true);
    w.pushInput({ input: 's', entry: { type: 'yesno', all: { value: true, at: 1 } } });
    expect(at('t').classList.contains('wb-hidden')).toBe(false);
  });
});

describe('drawing', () => {
  it('puts parts on the grid and in containers, on the fine grid or free-form', () => {
    const { at } = widget(state([
      part('a', 'text', { text: 'Hello', at: { x: 3, y: 6, w: 9, h: 3 } }),
      part('box', 'container', { mode: 'free', at: { x: 0, y: 0, w: 12, h: 6 }, background: { kind: 'color', from: '#223344' }, parts: [
        part('k', 'text', { text: 'In', at: { x: 10, y: 20, w: 30, h: 40 } }),
      ] }),
    ]));
    expect(at('a').style.gridColumn).toBe('4 / span 9');
    expect(at('a').style.gridRow).toBe('7 / span 3');
    expect(at('a').textContent).toBe('Hello');
    expect(at('box').classList.contains('wb-box-free')).toBe(true);
    expect(at('k').style.left).toBe('10%');
    expect(at('k').style.height).toBe('40%');
  });

  it('draws each component on a tile, a pill or no background, and reads an older tile: false as none', () => {
    const { at } = widget(state([
      part('a', 'text', { text: 'Hi', style: undefined }), part('b', 'switch', { style: 'pill' }), part('c', 'switch', { style: 'none' }),
      part('d', 'switch', { tile: false, style: undefined }), part('e', 'switch', { style: undefined }),
    ]));
    expect(['a', 'b', 'c', 'd', 'e'].map(id => [at(id).classList.contains('wb-tile'), at(id).classList.contains('wb-pill')]))
      .toEqual([[false, false], [true, true], [false, false], [false, false], [true, false]]);
  });

  it("shows a device's room in a text, a dash where it's unknown", () => {
    const { at } = widget(state([
      part('t', 'text', { text: '{1}|{2}', refs: [{ slot: 'a:t', show: 'room' }, { slot: 'b:t', show: 'room' }] }),
    ], [{ ...value('a:t', 21), room: 'Kitchen' }, value('b:t', 20)]));
    expect(at('t').textContent).toBe('Kitchen|–');
  });

  it("shows a value and its device's name in texts, a Flow input's value or text over them, and a gone device marked", () => {
    const { at, w } = widget(state([
      part('t', 'text', { text: '{1} in {2}', refs: [{ slot: 'a:t' }, { slot: 'a:t', show: 'name' }] }),
      part('f', 'text', { text: '–', bind: { text: 'n' } }),
      part('g', 'bar', { src: { slot: 'gone:t' } }),
    ], [value('a:t', 21.25), { deviceId: 'gone', capabilityId: 't', missing: true }], { inputs: { n: { type: 'number' } } }));
    expect(at('t').textContent).toBe(`${(21.3).toLocaleString()}°C in Sensor`);
    expect(at('f').textContent).toBe('–');
    w.pushInput({ input: 'n', entry: { type: 'number', all: { value: 42.5, units: 'kr', at: 1 } } });
    expect(at('f').textContent).toBe(`${(42.5).toLocaleString()} kr`);
    // A value gone back: the text's own again.
    w.pushInput({ input: 'n', entry: { type: 'number', all: { value: 1, at: 1, expires: Date.now() - 1 } } });
    expect(at('f').textContent).toBe('–');
    expect(at('g').classList.contains('wk-offline')).toBe(true);
  });

  it('says so for a removed design, an empty one and an answer without one', () => {
    const { w, root } = widget({ missing: true });
    expect(root.querySelector('.wb-message')!.textContent).toBe('This design was removed.');
    w.setState(state([]));
    expect(root.querySelector('.wb-message')!.textContent).toBe('This design has no components yet.');
    w.setState({});
    expect(root.querySelector('.wb-message')!.textContent).toBe('Could not load the design.');
  });

  it("leaves an empty design's message out of the builder's preview", () => {
    const { root } = widget(state([]), { preview: true });
    expect((root.querySelector('.wb-message') as HTMLElement).hidden).toBe(true);
  });
});

describe('controls', () => {
  it('a switch sends the other value and shows it at once; a failure puts it back and says so', async () => {
    const onSet = vi.fn(async () => {});
    const { at, root } = widget(state([part('s', 'switch', { slot: 'a:onoff' })], [value('a:onoff', false, { type: 'boolean', units: null })]), { onSet });
    at('s').click();
    expect(onSet).toHaveBeenCalledWith(expect.objectContaining({ id: 's' }), true);
    expect(at('s').getAttribute('aria-checked')).toBe('true');
    onSet.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'keyScope' }));
    at('s').click();
    await vi.waitFor(() => expect(root.querySelector('.wb-message')!.textContent).toBe('The API key may not do this (Flows or Variables).'));
  });

  it('a stepper sends a burst of taps once, within its range', async () => {
    vi.useFakeTimers();
    const onSet = vi.fn(async () => {});
    const { at } = widget(state([part('st', 'stepper', { slot: 'a:t', step: 0.5, max: 21 })], [value('a:t', 20)]), { onSet });
    const plus = at('st').querySelectorAll('button')[1];
    for (let i = 0; i < 4; i++) plus.click();
    expect(at('st').querySelector('.wb-value')!.textContent).toBe('21°C');
    expect(onSet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(800);
    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'st' }), 21);
  });

  it('a choice lights the current value and sends another', () => {
    const onSet = vi.fn(async () => {});
    const choices = [{ label: 'Auto', value: 'auto' }, { label: 'Heat', value: 'heat' }];
    const { at } = widget(state([part('c', 'choice', { slot: 'a:mode', choices })], [value('a:mode', 'auto', { type: 'enum', units: null })]), { onSet });
    const buttons = [...at('c').querySelectorAll<HTMLElement>('.wb-preset')];
    expect(buttons.map(b => b.classList.contains('active'))).toEqual([true, false]);
    buttons[1].click();
    expect(onSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }), 'heat');
  });

  it("lights a yes/no choice by its words and a number by what it is, as the app sends them (1.6.1's review)", () => {
    const lit = (choices: string[], v: unknown, type: string) => [...widget(state([part('c', 'choice', { slot: 'a:x', choices: choices.map(x => ({ label: x, value: x })) })], [value('a:x', v, { type })])).at('c').querySelectorAll('.active')].map(n => n.textContent);
    expect([lit(['on', 'off', 'maybe'], true, 'boolean'), lit(['Yes', 'No', 'maybe'], false, 'boolean'), lit(['true', 'false'], true, 'boolean')]).toEqual([['on'], ['No'], ['true']]);
    expect([lit(['21', '21.50', ''], 21.5, 'number'), lit(['21', ''], 0, 'number'), lit(['heat', 'auto'], 'heat', 'enum')]).toEqual([['21.50'], [], ['heat']]);
  });

  it("a button calls onButton, and the builder's preview acts on nothing", async () => {
    const onButton = vi.fn(async () => {});
    const onSet = vi.fn(async () => {});
    const s = state([part('b', 'button', { name: 'Ring' }), part('s', 'switch', { slot: 'a:onoff' })], [value('a:onoff', false, { type: 'boolean' })]);
    const live = widget(s, { onButton });
    live.at('b').click();
    expect(onButton).toHaveBeenCalledTimes(1);
    document.body.innerHTML = '';
    const preview = widget(state([part('b', 'button'), part('s', 'switch', { slot: 'a:onoff' })], [value('a:onoff', false, { type: 'boolean' })]), { onButton, onSet, preview: true });
    preview.at('b').click();
    preview.at('s').click();
    expect(onButton).toHaveBeenCalledTimes(1);
    expect(onSet).not.toHaveBeenCalled();
  });
});

describe("a per cent Homey keeps as 0–1 (dim, volume_set; 1.6.1's review)", () => {
  const pct = { units: '%', min: 0, max: 1, decimals: 2 };
  const dims = (a: number, b = 0.8) => [value('l:dim', a, pct), value('m:dim', b, pct)];
  const one = (p: object, values = dims(0.4), extra: object = {}) => widget(state([p], values, extra)).at((p as any).id);
  const dash = (n: HTMLElement) => n.querySelector('.wb-ring-fill')!.getAttribute('stroke-dasharray')!.split(' ').map(Number);

  it("draws a bar, ring, arc and slider as far as it is, whether its range is typed in per cent, as 0–1 or not at all", () => {
    const src = { slot: 'l:dim' };
    for (const range of [{}, { min: 0, max: 100 }, { min: 0, max: 1 }]) {
      expect(one(part('b', 'bar', { src, ...range })).querySelector<HTMLElement>('.wb-level i')!.style.width).toBe('40%');
      const [on, all] = dash(one(part('r', 'ring', { rings: [{ src, color: null, ...range }] })));
      expect(on / all).toBeCloseTo(0.4, 3);
      expect(one(part('s', 'slider', { slot: 'l:dim', ...range })).style.getPropertyValue('--wb-x')).toBe('0.4');
    }
    expect(one(part('b', 'bar', { src, min: 20, max: 60 })).querySelector<HTMLElement>('.wb-level i')!.style.width).toBe('50%');
    const zoned = one(part('b', 'bar', { src, zones: 'rising', yellowAt: 30, redAt: 60 }));
    expect(zoned.querySelector('.wb-level i')!.className).toBe('yellow');
    expect(zoned.querySelector<HTMLElement>('.wb-level')!.style.background).toContain('30.0%');
  });

  it('totals, averages and lists them in per cent, beside a value kept as 0–100 too', () => {
    const text = (calc: object, ref: object = {}, values = dims(0.4)) => widget(state([
      part('c', 'calc', { op: 'avg', inputs: [{ slot: 'l:dim' }, { slot: 'm:dim' }], ...calc }), part('t', 'text', { text: '{1}', refs: [{ part: 'c', ...ref }] }),
    ], values)).at('t').textContent;
    expect(text({})).toBe('60%');
    expect(text({}, { plain: true })).toBe('60');
    expect(text({ decimals: 1 })).toBe('60.0%');
    expect(text({ op: 'max' })).toBe('80%');
    expect(text({ op: 'diff' })).toBe('-40%');
    // A formula reads the 0–1; one with a 100 of its own is in per cent already.
    expect(text({ op: 'formula', formula: '(a+b)/2' })).toBe('60%');
    expect(text({ op: 'formula', formula: '(a+b)/2*100' })).toBe('60%');
    expect(text({}, {}, [value('l:dim', 0.4, pct), value('m:dim', 80, { ...pct, max: 100, decimals: 0 })])).toBe('60%');
    const seg = (o: object = {}) => one(part('s', 'segments', { segments: [{ src: { slot: 'l:dim' }, color: null, label: 'a' }], ...o }));
    expect(seg().querySelector('.wb-value')!.textContent).toBe('40%');
    for (const max of [undefined, 100, 1]) expect(seg({ scale: 'max', max }).querySelector<HTMLElement>('.wb-seg')!.style.width).toBe('40%');
  });

  it("shows it without its units in per cent: in a text, a big one and a chart's header", () => {
    const refs = (o: object = {}) => [{ slot: 'l:dim', ...o }];
    expect(one(part('t', 'text', { text: '{1}', refs: refs({ plain: true }) })).textContent).toBe('40');
    expect(one(part('t', 'text', { text: '{1}', size: 'display', refs: refs() })).textContent).toBe('40%');
    const chart = one(part('c', 'chart', { series: [{ slot: 'l:dim' }], span: '24h', header: true }), dims(0.4), { histories: { '24h\nl:dim': [[1, 0.1], [2, 0.4]] } });
    expect(chart.querySelector('.wb-chart-hval')!.textContent).toBe('40%');
  });

  it('meets a rule, a test and a condition typed in per cent, or as a fraction before', () => {
    const red = (v: string) => one(part('t', 'text', { text: 'x', rules: [{ op: 'above', value: v, look: 'red', of: { slot: 'm:dim' } }] })).dataset.wkColor;
    expect([red('50'), red('90'), red('0.5')]).toEqual(['red', undefined, 'red']);
    const count = widget(state([part('c', 'calc', { op: 'count', inputs: [{ slot: 'l:dim' }, { slot: 'm:dim' }], test: { op: 'above', value: '50' } }), part('t', 'text', { text: '{1}', refs: [{ part: 'c' }] })], dims(0.4)));
    expect(count.at('t').textContent).toBe('1');
    const list = one(part('l', 'repeat', { test: { op: 'above', value: '50' }, itemRules: [{ op: 'below', value: '90', look: 'red' }] }), dims(0.4), { repeats: { l: ['l:dim', 'm:dim'] } });
    expect([...list.querySelectorAll('.wb-rep-value')].map(n => n.textContent)).toEqual(['80%']);
    expect(list.querySelector('.wb-item-colored')).not.toBeNull();
  });

  it('sends what is dragged, stepped or picked, and lights the choice it is at', () => {
    vi.useFakeTimers();
    const drag = (o: object) => {
      const onSet = vi.fn(async () => {});
      const n = widget(state([part('s', 'slider', { slot: 'l:dim', ...o })], dims(0.1)), { onSet }).at('s');
      n.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10, right: 100, bottom: 10 }) as any;
      for (const type of ['pointerdown', 'pointerup']) n.dispatchEvent(new PointerEvent(type, { clientX: 50, pointerType: 'mouse', bubbles: true }));
      return (onSet.mock.calls as any[])[0][1];
    };
    expect([drag({}), drag({ step: 5 }), drag({ max: 40 }), drag({ min: 0, max: 0.4 }), drag({ step: 0.1 })]).toEqual([0.5, 0.5, 0.2, 0.2, 0.5]);
    const step = (o: object) => {
      const onSet = vi.fn(async () => {});
      widget(state([part('s', 'stepper', { slot: 'l:dim', ...o })], dims(0.1)), { onSet }).at('s').querySelectorAll('button')[1].click();
      vi.advanceTimersByTime(1000);
      return (onSet.mock.calls as any[])[0][1];
    };
    expect([step({}), step({ step: 10 }), step({ step: 1 }), step({ step: 0.1 })]).toEqual([0.15, 0.2, 0.11, 0.2]);
    const lit = (values: string[], v: number) => [...one(part('c', 'choice', { slot: 'l:dim', choices: values.map(x => ({ label: x, value: x })) }), dims(v)).querySelectorAll('.active')].map(n => n.textContent);
    expect([lit(['1', '29', '100'], 0.29), lit(['1', '50', '100'], 1), lit(['1', '50', '100'], 0.01), lit(['0', '0.5', '1'], 1)]).toEqual([['29'], ['100'], ['1'], ['1']]);
  });
});

describe('mount', () => {
  it('reads its design on a web dashboard, follows its events, and routes each control', async () => {
    vi.useFakeTimers();
    const { frame, root } = frameElements();
    const Homey = fakeFrame({ design: { id: 'd' } }, { instance: 'web-home-w1', api: async (method: string, path: string) => (path.startsWith('/state')
      ? state([part('s', 'switch', { slot: 'a:onoff' }), part('v', 'variable', { variable: 'v1' })], [value('a:onoff', false, { type: 'boolean' })],
        { variables: { v1: { id: 'v1', name: 'V', type: 'boolean', value: false } } })
      : { ok: true }) });
    win.mountCustomWidget(Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(100);
    expect(Homey.api).toHaveBeenCalledWith('GET', expect.stringMatching(/^\/state\?design=d/));
    root.querySelector<HTMLElement>('[data-part="s"]')!.click();
    root.querySelector<HTMLElement>('[data-part="v"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    // The widget's device goes along, for a design that works with any device.
    expect(Homey.api).toHaveBeenCalledWith('GET', expect.stringMatching(/^\/state\?design=d&device=d1&/));
    expect(Homey.api).toHaveBeenCalledWith('POST', '/set', { design: 'd', part: 's', value: true, device: 'd1' });
    expect(Homey.api).toHaveBeenCalledWith('POST', '/variable', { design: 'd', part: 'v', value: true, device: 'd1' });
    const reads = () => Homey.api.mock.calls.filter((c: any[]) => String(c[1]).startsWith('/state')).length;
    const before = reads();
    Homey.emit('custom:design', { id: 'other' });
    Homey.emit('custom:design', { id: 'd' });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads()).toBe(before + 1);
  });

  it("keeps a realtime value that came while the app's answer was on its way (1.6.1's review)", async () => {
    vi.useFakeTimers();
    const { frame, root } = frameElements();
    const answer = () => state([part('t', 'text', { text: '{1}', refs: [{ slot: 'a:p' }] })], [value('a:p', 100, { units: 'W', decimals: 0 })]);
    let release: (() => void) | null = null;
    let held = false;
    const Homey = fakeFrame({ design: { id: 'd' } }, { instance: 'w1', api: (_m: string, path: string) => (path.startsWith('/state') && held
      ? new Promise((r) => { release = () => r(answer()); }) : Promise.resolve(path.startsWith('/state') ? answer() : {})) });
    win.mountCustomWidget(Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(100);
    expect(root.textContent).toContain('100 W');
    held = true;
    Homey.emit('custom:design', { id: 'd' });
    await vi.advanceTimersByTimeAsync(0);
    Homey.emit('values:state', { deviceId: 'a', capabilityId: 'p', value: 250 });
    expect(root.textContent).toContain('250 W');
    release!();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain('250 W');
    // Only the values of that read: the next one's answer stands.
    held = false;
    Homey.emit('custom:design', { id: 'd' });
    await vi.advanceTimersByTimeAsync(0);
    expect(root.textContent).toContain('100 W');
  });

  it('works on a Homey dashboard too, opening a web dashboard by its whole address', async () => {
    vi.useFakeTimers();
    const { frame, root } = frameElements();
    const Homey = fakeFrame({ design: { id: 'd' } }, { instance: 'w1', api: async (method: string, path: string) => (path.startsWith('/state')
      ? state([part('b', 'button', { actions: [{ do: 'dashboard', dashboard: 'home' }] })])
      : { ok: true }) });
    win.mountCustomWidget(Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(100);
    expect(Homey.api).toHaveBeenCalledWith('GET', expect.stringMatching(/^\/state\?design=d/));
    root.querySelector<HTMLElement>('[data-part="b"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    // The frame is /app/<appId>/widgets/custom/, the web dashboards' page /app/<appId>/settings/dashboard.html.
    const url = new URL(Homey.popup.mock.calls[0][0]);
    expect(url.pathname).toBe(new URL('../../settings/dashboard.html', location.href).pathname);
    expect(url.hash).toBe('#/d/home');
  });

  it("takes a Homey dashboard's device from its Device setting, without a Devices pick", async () => {
    vi.useFakeTimers();
    const { frame, root } = frameElements();
    const Homey = fakeFrame({ design: { id: 'd' }, device: { id: 'lamp', name: 'Lamp' } }, { instance: 'w1', deviceIds: [], api: async () => state([]) });
    win.mountCustomWidget(Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(100);
    expect(Homey.api).toHaveBeenCalledWith('GET', expect.stringMatching(/^\/state\?design=d&device=lamp&/));
  });

  it('opens a web dashboard on a web dashboard by its page', async () => {
    vi.useFakeTimers();
    const { frame, root } = frameElements();
    const Homey = fakeFrame({ design: { id: 'd' } }, { instance: 'web-home-w1', api: async (method: string, path: string) => (path.startsWith('/state')
      ? state([part('b', 'button', { actions: [{ do: 'dashboard', dashboard: 'home' }] })])
      : { ok: true }) });
    win.mountCustomWidget(Homey, { root, frame });
    await vi.advanceTimersByTimeAsync(100);
    root.querySelector<HTMLElement>('[data-part="b"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(Homey.popup).toHaveBeenCalledWith('#/d/home');
  });

  it('opens a web address in a new tab, or on a web dashboard in its own window', async () => {
    vi.useFakeTimers();
    const assign = vi.fn();
    const top = { location: { hash: '#/d/home', assign } };
    const was = Object.getOwnPropertyDescriptor(window, 'top');
    Object.defineProperty(window, 'top', { configurable: true, get: () => top });
    try {
      const actions = [{ do: 'url', url: 'https://dash.example.test/main', same: true }, { do: 'url', url: 'https://x.test/' }];
      const mount = async (instance: string) => {
        const { frame, root } = frameElements();
        const Homey = fakeFrame({ design: { id: 'd' } }, { instance, api: async (method: string, path: string) => (path.startsWith('/state')
          ? state([part('b', 'button', { actions })])
          : { ok: true }) });
        win.mountCustomWidget(Homey, { root, frame });
        await vi.advanceTimersByTimeAsync(100);
        root.querySelector<HTMLElement>('[data-part="b"]')!.click();
        await vi.advanceTimersByTimeAsync(0);
        return Homey;
      };
      // A web dashboard: this window goes there; the other in a new tab, as any address a widget opens.
      let Homey = await mount('web-home-w1');
      expect(assign.mock.calls).toEqual([['https://dash.example.test/main']]);
      expect(Homey.popup.mock.calls).toEqual([['https://x.test/']]);
      // The editor stays put.
      assign.mockClear();
      top.location.hash = '#/d/home/edit';
      Homey = await mount('web-home-w2');
      expect(assign).not.toHaveBeenCalled();
      expect(Homey.popup.mock.calls).toEqual([['https://x.test/']]);
      // The phone app: both in its own browser.
      top.location.hash = '#/d/home';
      Homey = await mount('w1');
      expect(assign).not.toHaveBeenCalled();
      expect(Homey.popup.mock.calls).toEqual([['https://dash.example.test/main'], ['https://x.test/']]);
    } finally {
      if (was) Object.defineProperty(window, 'top', was);
    }
  });

  it('keeps the README in step with the parts', () => {
    const page = readFileSync('docs/widgets/custom.md', 'utf8');
    // Every kind, by its English name, and every ready-made tile.
    const en = JSON.parse(readFileSync('locales/en.json', 'utf8'));
    expect(Object.keys(en.custom.kinds).sort()).toEqual([...PART_KINDS].sort());
    for (const name of Object.values<string>(en.custom.kinds)) expect([name, page.includes(name)]).toEqual([name, true]);
    for (const [key, name] of Object.entries<string>(en.web)) if (key.startsWith('builderReady_')) expect([name, page.includes(name)]).toEqual([name, true]);
  });
});

describe('calculated values, shapes, times and texts with values', () => {
  const num = (slot: string, v: unknown, o: object = {}, c: object = {}) => ({ ...value(slot, v, c), ...o });

  it("reads formulas with a small parser of its own: the inputs a … l, + - * / % ^, brackets and a few functions", () => {
    const f = (src: string, v: object = {}) => { const fn = win.customFormula(src); return fn ? fn(v) : null; };
    expect(f('(a + b) / 2', { a: 20, b: 23 })).toBe(21.5);
    expect(f('max(a, b) − c', { a: 1, b: 4, c: 1.5 })).toBe(2.5);
    expect(f('round(a / 3; 2)', { a: 10 })).toBe(3.33);
    expect(f('-a ^ 2 + 10 % 4', { a: 3 })).toBe(-7); // −(a²), as written in maths
    expect(f('a × 2 ÷ 4', { a: 6 })).toBe(3);
    expect(f('a + b', { a: 1 })).toBeNaN(); // b isn't known
    for (const bad of ['', 'a +', '(a', 'a b', 'm', 'constructor(a)', 'toString(a)', 'a.b', 'alert(1)', '1,5']) expect([bad, win.customFormula(bad)]).toEqual([bad, null]);
  });

  it('sums, averages, picks the lowest or highest (and names it), subtracts, counts and calculates, leaving out unavailable devices', () => {
    const inputs = [{ slot: 'a:t' }, { slot: 'b:t' }, { slot: 'c:t' }];
    const values = [num('a:t', 20, { name: 'Kitchen' }), num('b:t', 23.5, { name: 'Office' }), num('c:t', 30, { name: 'Attic', offline: true })];
    // Read through a text: `{1}` its value, `{2}` its name (the lowest's or highest's input).
    const shown = (o: object) => {
      const { at } = widget(state([part('x', 'calc', { inputs, name: 'Rooms', ...o }), part('t', 'text', { text: '{1}|{2}', refs: [{ part: 'x' }, { part: 'x', show: 'name' }] })], values));
      return at('t').textContent!.split('|');
    };
    expect(shown({ op: 'sum' })[0]).toBe('43.5°C');
    expect(shown({ op: 'avg', decimals: 2 })[0]).toBe('21.75°C');
    expect(shown({ op: 'median', decimals: 2 })[0]).toBe('21.75°C'); // an even count: the middle two's average
    expect(shown({ op: 'max' })).toEqual(['23.5°C', 'Office']);
    expect(shown({ op: 'min' })).toEqual(['20°C', 'Kitchen']);
    expect(shown({ op: 'diff', units: 'K' })[0]).toBe('-3.5 K');
    expect(shown({ op: 'formula', formula: 'a * 2 + c' })[0]).toBe('–'); // c is unavailable
    expect(shown({ op: 'formula', formula: 'a * 2 + b' })[0]).toBe('63.5°C');
    expect(shown({ op: 'count', test: { op: 'above', value: '21' } })[0]).toBe('1');
  });

  it("takes the median of three as the middle one, Combined Value's way", () => {
    const inputs = [{ slot: 'a:t' }, { slot: 'b:t' }, { slot: 'c:t' }];
    const values = [num('a:t', 30), num('b:t', 18), num('c:t', 21)];
    const { at } = widget(state([part('x', 'calc', { inputs, op: 'median' }), part('t', 'text', { text: '{1}', refs: [{ part: 'x' }] })], values));
    expect(at('t').textContent).toBe('21°C');
  });

  it('counts the switches that are on as they change', () => {
    const inputs = [{ slot: 'a:onoff' }, { slot: 'b:onoff' }];
    const values = [num('a:onoff', true, {}, { type: 'boolean', units: null }), num('b:onoff', false, {}, { type: 'boolean', units: null })];
    const { w, at } = widget(state([part('x', 'calc', { inputs, op: 'count', test: { op: 'is', value: 'on' } }), part('t', 'text', { text: '{1} on', refs: [{ part: 'x' }] })], values));
    expect(at('t').textContent).toBe('1 on');
    w.pushValue({ deviceId: 'b', capabilityId: 'onoff', value: true });
    expect(at('t').textContent).toBe('2 on');
  });

  it('leaves a calculated value out on a dashboard (it only feeds others), and shows it faint in the builder', () => {
    const s = () => state([part('x', 'calc', { inputs: [{ slot: 'a:t' }] })], [num('a:t', 1)]);
    const dash = widget(s());
    expect(dash.at('x').classList.contains('wb-source-only')).toBe(true);
    expect(dash.at('x').classList.contains('wb-hidden')).toBe(true);
    expect(dash.root.classList.contains('wb-preview')).toBe(false);
    const builder = widget(s(), { preview: true });
    expect(builder.at('x').classList.contains('wb-hidden')).toBe(false);
    expect(builder.root.classList.contains('wb-preview')).toBe(true);
  });

  it('colours or hides a shape, a text or a container by rules on other values, a calculated one too', () => {
    const calc = part('sum', 'calc', { inputs: [{ slot: 'a:p' }, { slot: 'b:p' }], op: 'sum' });
    const s = state([
      calc,
      part('s', 'shape', { shape: 'circle', rules: [{ op: 'is', value: 'on', look: 'green', of: { slot: 'a:on' } }, { op: 'is', value: 'off', look: 'hide', of: { slot: 'a:on' } }] }),
      part('box', 'container', { mode: 'grid', parts: [], rules: [{ op: 'above', value: '1000', look: 'red', of: { part: 'sum' } }] }),
      part('v', 'bar', { src: { slot: 'a:p' }, rules: [{ op: 'above', value: '1000', look: 'orange', of: { part: 'sum' } }] }),
    ], [num('a:p', 600, {}, { units: 'W' }), num('b:p', 300, {}, { units: 'W' }), num('a:on', true, {}, { type: 'boolean', units: null })]);
    const { w, at } = widget(s);
    expect(at('s').classList.contains('wb-shape-circle')).toBe(true);
    expect(at('s').dataset.wkColor).toBe('green');
    expect(at('s').querySelector<HTMLElement>('.wb-shape-fill')!.style.background).toBe('var(--wk-c)');
    expect(at('box').classList.contains('wb-colored')).toBe(false);
    w.pushValue({ deviceId: 'b', capabilityId: 'p', value: 500 });
    expect(at('box').classList.contains('wb-colored')).toBe(true);
    expect(at('box').dataset.wkColor).toBe('red');
    expect(at('v').dataset.wkColor).toBe('orange');
    w.pushValue({ deviceId: 'a', capabilityId: 'on', value: false });
    expect(at('s').classList.contains('wb-hidden')).toBe(true);
  });

  it('draws a shape at 0 % invisible, and still takes its taps', async () => {
    const calls: string[] = [];
    const { at } = widget(state([
      part('z', 'shape', { shape: 'rect', opacity: 0, background: { kind: 'none' }, actions: [{ do: 'flow', flowId: 'f1' }] }),
    ]), { onAction: async (p: any, _i: number, x: any) => { calls.push(`${p.id}:${x.flowId}`); } });
    expect(at('z').querySelector<HTMLElement>('.wb-shape-fill')!.style.opacity).toBe('0');
    expect(at('z').classList.contains('wb-hidden')).toBe(false);
    at('z').click();
    await vi.waitFor(() => expect(calls).toEqual(['z:f1']));
  });

  it("fills a shape with its own background, else its Style colour, and draws a line's thickness", () => {
    const { at } = widget(state([
      part('g', 'shape', { shape: 'rect', radius: 4, opacity: 50, background: { kind: 'gradient', from: '#112233', to: '#445566', angle: 90 } }),
      part('l', 'shape', { shape: 'line', dir: 'vertical', thickness: 3, color: 'blue', background: { kind: 'none' } }),
    ]));
    const g = at('g').querySelector<HTMLElement>('.wb-shape-fill')!;
    expect(g.style.background).toContain('linear-gradient');
    expect([g.style.borderRadius, g.style.opacity]).toEqual(['4px', '0.5']);
    expect(at('g').classList.contains('wb-tile')).toBe(false);
    const l = at('l');
    expect(l.classList.contains('wb-line-v')).toBe(true);
    expect(l.querySelector<HTMLElement>('.wb-shape-fill')!.style.getPropertyValue('--wb-thick')).toBe('3px');
    expect(l.querySelector<HTMLElement>('.wb-shape-fill')!.style.background).toBe('');
    expect(l.dataset.wkColor).toBe('blue');
  });

  it('fills a text\'s {1} … with its values, the time and calculated ones, – for a missing one; a Flow\'s text replaces it', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 21, 14, 5));
    const s = state([
      part('c', 'calc', { inputs: [{ slot: 'a:t' }, { slot: 'b:t' }], op: 'avg', sourceOnly: true }),
      part('x', 'text', { text: 'Inside {1}, average {2} at {3}. {4} {5} {9}', refs: [{ slot: 'a:t' }, { part: 'c' }, { time: 'clock' }, null, { variable: 'v' }], bind: { text: 'm' } }),
    ], [num('a:t', 21), num('b:t', 23)], { variables: { v: { id: 'v', name: 'Mode', type: 'string', value: 'Away' } }, inputs: { m: { type: 'text' } } });
    const { w, at } = widget(s);
    expect(at('x').textContent).toBe('Inside 21°C, average 22°C at 14:05. – Away {9}');
    vi.advanceTimersByTime(61e3);
    expect(at('x').textContent).toContain('at 14:06');
    w.pushInput({ input: 'm', entry: { type: 'text', all: { value: 'Gone {1}', at: 1 } } });
    expect(at('x').textContent).toBe('Gone {1}');
  });

  it('puts the time (with seconds), the weekday, how long since a value changed and the time until a time of day in a text; minutes since a change is a value for rules', () => {
    vi.useFakeTimers();
    const now = new Date(2026, 10, 21, 21, 30).getTime();
    vi.setSystemTime(now);
    const s = state([
      part('t', 'text', { text: '{1}|{2}|{3}|{4}', refs: [{ time: 'seconds' }, { time: 'weekday' }, { since: 'a:alarm_motion' }, { until: '23:00' }] }),
      part('m', 'calc', { op: 'since', inputs: [{ slot: 'a:alarm_motion' }] }),
      part('dot', 'shape', { rules: [{ op: 'above', value: '30', look: 'orange', of: { part: 'm' } }] }),
    ], [num('a:alarm_motion', false, { name: 'Hall', updatedAt: now - 45 * 60e3 }, { type: 'boolean', units: null })], { language: 'en' });
    const { w, at } = widget(s);
    const parts = () => at('t').textContent!.split('|');
    expect(parts()).toEqual(['21:30:00', 'Saturday', '45 min. ago', 'in 90 min.']);
    expect(at('dot').dataset.wkColor).toBe('orange');
    vi.advanceTimersByTime(1100);
    expect(parts()[0]).toBe('21:30:01');
    w.pushValue({ deviceId: 'a', capabilityId: 'alarm_motion', value: true });
    expect(parts()[2]).toBe('now');
    expect(at('dot').dataset.wkColor).toBeUndefined();
  });

  it('shows how long since a Flow input was set, a device\'s own where it has one, and counts its minutes for rules', () => {
    vi.useFakeTimers();
    const now = new Date(2026, 10, 21, 21, 30).getTime();
    vi.setSystemTime(now);
    const inputs = { w: { type: 'text', perDevice: true, all: { value: '', at: now - 3 * 86400e3 }, devices: { d2: { value: '', at: now - 5 * 60e3 } } } };
    const s = state([
      part('t', 'text', { text: '{1}|{2}|{3}', refs: [{ since: { input: 'w' } }, { since: { input: 'w', device: 'd2' } }, { since: { input: 'gone' } }] }),
      part('m', 'calc', { op: 'since', inputs: [{ input: 'w' }] }),
      part('dot', 'shape', { rules: [{ op: 'above', value: String(2 * 24 * 60), look: 'red', of: { part: 'm' } }] }),
    ], [], { language: 'en', inputs });
    const { w, at } = widget(s);
    expect(at('t').textContent).toBe('3 days ago|5 min. ago|–');
    expect(at('dot').dataset.wkColor).toBe('red');
    // Set again (a button's now, or a Flow).
    w.pushInput({ input: 'w', entry: { ...inputs.w, all: { value: '', at: now } } });
    expect(at('t').textContent!.split('|')[0]).toBe('now');
    expect(at('dot').dataset.wkColor).toBeUndefined();
  });
});

describe('widget states, pages, actions, images, rings and repeaters', () => {
  const num = (slot: string, v: unknown, o: object = {}, c: object = {}) => ({ ...value(slot, v, c), ...o });
  const bool = (slot: string, v: boolean, name: string) => num(slot, v, { name }, { type: 'boolean', units: null });
  afterEach(() => { localStorage.clear(); });

  it("keeps a widget state on this screen, and rules, texts and a pages container follow it", () => {
    const s = () => state([
      part('st', 'state', { stateType: 'choice', initial: 'a', choices: [{ label: 'Alpha', value: 'a' }, { label: 'Beta', value: 'b' }] }),
      part('tg', 'state', { stateType: 'toggle', initial: 'false', name: 'Guests' }),
      part('t', 'text', { text: 'Now {1}', refs: [{ part: 'st' }], rules: [{ op: 'is', value: 'on', look: 'hide', of: { part: 'tg' } }] }),
      part('box', 'container', { mode: 'pages', nav: 'state', pageBy: { part: 'st' }, pages: [{ name: 'A' }, { name: 'B' }], parts: [
        part('p0', 'text', { text: 'zero', page: 0 }), part('p1', 'text', { text: 'one', page: 1 }),
      ] }),
    ]);
    const { at, root } = widget(s(), { storeKey: 'd' });
    expect(at('t').textContent).toBe('Now Alpha');
    expect([at('p0').classList.contains('wb-off-page'), at('p1').classList.contains('wb-off-page')]).toEqual([false, true]);
    root.querySelectorAll<HTMLElement>('[data-part="st"] .wb-preset')[1].click();
    expect(at('t').textContent).toBe('Now Beta');
    expect([at('p0').classList.contains('wb-off-page'), at('p1').classList.contains('wb-off-page')]).toEqual([true, false]);
    at('tg').click();
    expect(at('tg').getAttribute('aria-checked')).toBe('true');
    expect(at('t').classList.contains('wb-hidden')).toBe(true);
    expect([localStorage.getItem('widgetkeeper.custom.d.st'), localStorage.getItem('widgetkeeper.custom.d.tg')]).toEqual(['b', 'true']);
    // Another load on this screen starts where it was left.
    const again = widget(s(), { storeKey: 'd' });
    expect(again.at('t').textContent).toBe('Now Beta');
  });

  it("reads a widget state's start again when Starts on changes (the builder's preview), else keeps it", () => {
    // Each a new version of the design, as the builder's every change (the same one isn't built again).
    let version = 1;
    const s = (initial: string, name = 'Guests') => {
      const next: any = state([part('tg', 'state', { stateType: 'toggle', initial, name })]);
      next.design.updatedAt = version++;
      return next;
    };
    const { w, at } = widget(s('true'));
    expect(at('tg').getAttribute('aria-checked')).toBe('true');
    w.setState(s('true', 'Visitors'));
    expect(at('tg').getAttribute('aria-checked')).toBe('true');
    w.setState(s('false'));
    expect(at('tg').getAttribute('aria-checked')).toBe('false');
  });

  it('pages with tabs or dots, and shows the page the builder is editing', () => {
    const s = state([part('box', 'container', { mode: 'pages', nav: 'tabs', pages: [{ name: 'One' }, { name: '' }], parts: [
      part('p0', 'text', { text: 'zero', page: 0 }), part('p1', 'text', { text: 'one', page: 1 }),
    ] })]);
    const { w, at } = widget(s);
    const tabs = at('box').querySelectorAll<HTMLElement>('.wb-pagebtn');
    expect([...tabs].map(b => b.textContent)).toEqual(['One', '2']);
    tabs[1].click();
    expect(at('p0').classList.contains('wb-off-page')).toBe(true);
    expect(tabs[1].classList.contains('on')).toBe(true);
    w.showPage('box', 0);
    expect(at('p0').classList.contains('wb-off-page')).toBe(false);
  });

  it("runs a button's actions in order: the app's one at a time, a dashboard and a widget state itself; a confirm asks first", async () => {
    const calls: string[] = [];
    const s = state([
      part('st', 'state', { stateType: 'toggle', initial: 'false' }),
      part('b', 'button', { name: 'Night', press: 'confirm', actions: [
        { do: 'set', slot: 'a:onoff', value: 'off' }, { do: 'flow', flowId: 'flow:f' }, { do: 'dashboard', dashboard: 'home' }, { do: 'state', part: 'st', value: 'toggle' },
      ] }),
    ]);
    const { at } = widget(s, {
      onAction: async (_p: unknown, i: number, a: any) => { calls.push(`${i}:${a.do}`); },
      onOpen: (id: string) => calls.push(`open:${id}`),
    });
    at('b').click();
    // Flow Buttons' Tap again: tinted red, its name saying so.
    expect(at('b').classList.contains('confirm')).toBe(true);
    expect(at('b').querySelector('.wb-name')!.textContent).toBe('Tap again');
    expect(calls).toEqual([]);
    at('b').click();
    await vi.waitFor(() => expect(calls).toEqual(['0:set', '1:flow', 'open:home']));
    expect(at('st').getAttribute('aria-checked')).toBe('true');
  });

  it("stops a button's actions at the first that fails, with the key's reason", async () => {
    const calls: number[] = [];
    const s = state([part('b', 'button', { actions: [{ do: 'flow', flowId: 'flow:a' }, { do: 'flow', flowId: 'flow:b' }] })]);
    const { root } = widget(s, { onAction: async (_p: unknown, i: number) => { calls.push(i); throw Object.assign(new Error('x'), { reason: 'noKey' }); } });
    root.querySelector<HTMLElement>('[data-part="b"]')!.click();
    await vi.waitFor(() => expect(root.querySelector('.wb-message')!.textContent).toBe('For this, add an API key in the app settings.'));
    expect(calls).toEqual([0]);
  });

  it('fills each ring between its range, the first one\'s value in the middle', () => {
    const s = state([part('r', 'ring', { name: 'Room', rings: [{ src: { slot: 'a:t' }, min: 10, max: 30 }, { src: { slot: 'a:h' }, color: 'teal' }] })],
      [num('a:t', 20), num('a:h', 50, {}, { units: '%', decimals: 0 })]);
    const { at } = widget(s);
    const arcs = at('r').querySelectorAll('.wb-ring-fill');
    const frac = (i: number, r: number) => Number(arcs[i].getAttribute('stroke-dasharray')!.split(' ')[0]) / (2 * Math.PI * r);
    expect(frac(0, 44)).toBeCloseTo(0.5, 2);
    expect(frac(1, 32)).toBeCloseTo(0.5, 2);
    expect((arcs[1] as SVGElement).style.stroke).toBe('var(--wk-teal, var(--wk-c))');
    expect(at('r').querySelector('.wb-value')!.textContent).toBe('20°C');
  });

  it("lists a repeater's devices whose value holds its test, counts them for others, and switches one with Tap to switch", async () => {
    const sent: unknown[] = [];
    const s = state([
      part('rp', 'repeat', { capability: 'alarm_contact', test: { op: 'is', value: 'on' }, control: true, text: 'All closed' }),
      part('n', 'text', { text: '{1} open', refs: [{ part: 'rp' }] }),
    ], [bool('a:alarm_contact', true, 'Back door'), bool('b:alarm_contact', false, 'Shed'), bool('c:alarm_contact', true, 'Garage')],
    { repeats: { rp: ['a:alarm_contact', 'b:alarm_contact', 'c:alarm_contact'] } });
    const { w, at } = widget(s, { onSet: async (...args: unknown[]) => { sent.push(args.slice(1)); } });
    const names = () => [...at('rp').querySelectorAll('.wb-rep-name')].map(n => n.textContent);
    expect(names()).toEqual(['Back door', 'Garage']);
    expect(at('n').textContent).toBe('2 open');
    w.pushValue({ deviceId: 'b', capabilityId: 'alarm_contact', value: true });
    expect(names()).toEqual(['Back door', 'Shed', 'Garage']);
    at('rp').querySelector<HTMLElement>('[data-slot="c:alarm_contact"]')!.click();
    await vi.waitFor(() => expect(sent).toEqual([[false, 'c:alarm_contact']]));
    for (const id of ['a', 'b', 'c']) w.pushValue({ deviceId: id, capabilityId: 'alarm_contact', value: false });
    expect(names()).toEqual([]);
    expect(at('rp').querySelector('.wb-rep-empty')!.textContent).toBe('All closed');
  });

  it("words a sensor's yes/no as Value Board does: open/closed, motion, alarm/OK; a switch stays on/off (2026-11-26)", () => {
    const s = state([
      part('rp', 'repeat', { capability: 'alarm_contact' }),
      part('m', 'text', { text: '{1} · {2} · {3}', refs: [{ slot: 'm:alarm_motion' }, { slot: 'w:alarm_water' }, { slot: 'l:onoff' }] }),
    ], [bool('a:alarm_contact', true, 'Back door'), bool('b:alarm_contact', false, 'Shed'), bool('m:alarm_motion', false, 'Hall'),
      bool('w:alarm_water', true, 'Sink'), bool('l:onoff', true, 'Lamp')],
    { repeats: { rp: ['a:alarm_contact', 'b:alarm_contact'] } });
    const { at } = widget(s);
    expect([...at('rp').querySelectorAll('.wb-rep-value')].map(n => n.textContent)).toEqual(['Open', 'Closed']);
    expect(at('m').textContent).toBe('No motion · Alarm · On');
  });

  it("shows a picture from the web as it is, and a device's through the app", async () => {
    const { at } = widget(state([
      part('u', 'image', { image: { kind: 'url', url: 'https://x.test/a.jpg' }, fit: 'contain' }),
      part('d', 'image', { image: { kind: 'device', device: 'cam' } }),
      part('n', 'image', {}),
    ]), { onImage: async () => ({ type: 'image/png', data: 'AAAA' }) });
    const img = (id: string) => at(id).querySelector<HTMLImageElement>('.wb-img')!;
    expect([img('u').getAttribute('src'), img('u').style.objectFit]).toEqual(['https://x.test/a.jpg', 'contain']);
    await vi.waitFor(() => expect(img('d').getAttribute('src')).toBe('data:image/png;base64,AAAA'));
    expect(at('n').classList.contains('wb-img-empty')).toBe(true);
  });
});

describe('segmented bars, trends and typing a variable', () => {
  const num = (slot: string, v: unknown, o: object = {}, c: object = {}) => ({ ...value(slot, v, c), ...o });

  it("draws each value's share of their sum, or of a maximum, as a bar or a donut, listed under it", () => {
    const values = [num('a:p', 300, { name: 'Heat pump' }, { units: 'W', decimals: 0 }), num('b:p', 100, { name: 'Oven' }, { units: 'W', decimals: 0 }), num('c:p', -50, { name: 'Solar' }, { units: 'W', decimals: 0 })];
    const segments = [{ src: { slot: 'a:p' }, color: 'orange', label: '' }, { src: { slot: 'b:p' }, color: null, label: 'Cooking' }, { src: { slot: 'c:p' }, color: null, label: '' }];
    const { w, at } = widget(state([
      part('bar', 'segments', { name: 'Power', segments, rules: [{ op: 'above', value: '500', look: 'red' }] }),
      part('max', 'segments', { segments, scale: 'max', max: 800, barStyle: 'donut', legend: false }),
    ], values));
    const widths = [...at('bar').querySelectorAll<HTMLElement>('.wb-seg')].map(x => x.style.width);
    expect(widths).toEqual(['75%', '25%']); // a value below 0 counts as nothing
    expect(at('bar').querySelector('.wb-value')!.textContent).toBe('400 W');
    expect([...at('bar').querySelectorAll('.wb-seg-label')].map(x => x.textContent)).toEqual(['Heat pump', 'Cooking', 'Solar']);
    expect(at('bar').querySelector<HTMLElement>('.wb-seg')!.style.background).toBe('var(--wk-orange, var(--wk-c))');
    const arcs = at('max').querySelectorAll('.wb-seg-arc');
    const len = 2 * Math.PI * 38;
    expect(Number(arcs[0].getAttribute('stroke-dasharray')!.split(' ')[0]) / len).toBeCloseTo(300 / 800, 3);
    expect(Number(arcs[1].getAttribute('stroke-dashoffset')) / len).toBeCloseTo(-300 / 800, 3);
    expect(at('max').querySelector('.wb-seg-legend')).toBeNull();
    w.pushValue({ deviceId: 'b', capabilityId: 'p', value: 300 });
    expect(at('bar').dataset.wkColor).toBe('red');
  });

  it("calculates a value's change over its history (Trend's), or as a percentage; an icon's rules swap its arrow", () => {
    const hist = { '1h\na:t': [[1, 20], [2, 20.5]], '6h\na:t': [[1, 25], [2, 22]] };
    const s = state([
      part('up', 'calc', { op: 'change', inputs: [{ slot: 'a:t' }], span: '1h' }),
      part('down', 'calc', { op: 'change', inputs: [{ slot: 'a:t' }], span: '6h', percent: true }),
      part('none', 'calc', { op: 'change', inputs: [{ slot: 'a:t' }], span: '24h' }),
      part('t', 'text', { text: '{1}|{2}|{3}', refs: [{ part: 'up' }, { part: 'down' }, { part: 'none' }] }),
      part('arrow', 'icon', { icon: 'moon', rules: [{ op: 'above', value: '0', look: 'same', icon: 'sun', of: { part: 'up' } }] }),
    ], [num('a:t', 21.5)], { histories: hist });
    const { w, at } = widget(s);
    expect(at('t').textContent).toBe('+1.5°C|-14%|–');
    const up = at('arrow').querySelector('.wb-icon')!.innerHTML;
    w.pushValue({ deviceId: 'a', capabilityId: 't', value: 20 });
    expect(at('t').textContent!.split('|')[0]).toBe('0°C');
    expect(at('arrow').querySelector('.wb-icon')!.innerHTML).not.toBe(up);
  });

  it('types a text or number variable in its tile: Enter sets it, Escape leaves it, a number that is not one shakes', async () => {
    const sent: unknown[] = [];
    const s = state([part('n', 'variable', { variable: 'v1' }), part('x', 'variable', { variable: 'v2' })], [], {
      variables: { v1: { id: 'v1', name: 'Guests', type: 'number', value: 4 }, v2: { id: 'v2', name: 'Note', type: 'string', value: 'hi' } },
    });
    const { at } = widget(s, { onSet: async (_p: unknown, v: unknown) => { sent.push(v); } });
    const type = (id: string, text: string, key: string) => {
      at(id).click();
      const input = at(id).querySelector<HTMLInputElement>('.wb-input')!;
      expect(input).toBeTruthy();
      input.value = text;
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    type('n', '5,5', 'Enter');
    await vi.waitFor(() => expect(sent).toEqual([5.5]));
    expect(at('n').querySelector('.wb-input')).toBeNull();
    type('x', 'changed', 'Escape');
    type('n', 'lots', 'Enter');
    type('x', 'bye', 'Enter');
    await vi.waitFor(() => expect(sent).toEqual([5.5, 'bye']));
    expect(at('x').querySelector('.wb-value')!.textContent).toBe('bye');
  });
});

describe('parts turned off, taps on any component, icons from values and rules, big text', () => {
  const bool = (slot: string, v: boolean, c: object = {}) => ({ ...value(slot, v, { type: 'boolean', units: null, ...c }), name: 'Front door' });

  it('turns off the parts a design hides', () => {
    const { at } = widget(state([part('lv', 'ring', { rings: [{ src: { slot: 'a:t' } }], hide: ['name', 'value'] })], [value('a:t', 50)]));
    expect([at('lv').classList.contains('wb-no-name'), at('lv').classList.contains('wb-no-value'), at('lv').classList.contains('wb-no-icon')]).toEqual([true, true, false]);
  });

  it("runs a tapped component's actions, but a control inside a tappable container is the control's", async () => {
    const calls: string[] = [];
    const sets: unknown[] = [];
    const s = state([
      part('sh', 'shape', { actions: [{ do: 'flow', flowId: 'flow:a' }] }),
      part('box', 'container', { mode: 'grid', actions: [{ do: 'flow', flowId: 'flow:b' }], parts: [part('sw', 'switch', { slot: 'a:onoff', at: { x: 0, y: 0, w: 6, h: 8 } })] }),
    ], [bool('a:onoff', false)]);
    const { at } = widget(s, { onAction: async (p: any, _i: number, a: any) => { calls.push(`${p.id}:${a.flowId}`); }, onSet: async (_p: unknown, v: unknown) => { sets.push(v); } });
    expect(at('sh').getAttribute('role')).toBe('button');
    at('sh').click();
    await vi.waitFor(() => expect(calls).toEqual(['sh:flow:a']));
    at('sw').click();
    await vi.waitFor(() => expect(sets).toEqual([true]));
    expect(calls).toEqual(['sh:flow:a']);
    at('box').click();
    await vi.waitFor(() => expect(calls).toEqual(['sh:flow:a', 'box:flow:b']));
  });

  it("draws an icon that follows a value with the value's glyph, and a rule's icon while it holds, under a Flow's", () => {
    const s = state([
      part('ic', 'icon', { slot: 'a:locked', icon: null }),
      part('v', 'switch', { slot: 'a:locked', icon: 'lock', rules: [{ op: 'is', value: 'off', look: 'same', icon: 'unlock' }], bind: { icon: 'ic' } }),
    ], [bool('a:locked', true)], { inputs: { ic: { type: 'icon' } } });
    const { w, at } = widget(s);
    expect(at('ic').querySelector('.wb-icon')!.classList.contains('wb-glyph')).toBe(true);
    const lockSvg = at('v').querySelector('.wb-icon')!.innerHTML;
    w.pushValue({ deviceId: 'a', capabilityId: 'locked', value: false });
    expect(at('v').querySelector('.wb-icon')!.innerHTML).not.toBe(lockSvg);
    expect(at('v').classList.contains('wb-colored')).toBe(false); // `same` keeps the colour
    w.pushInput({ input: 'ic', entry: { type: 'icon', all: { value: 'lock', at: 1 } } });
    expect(at('v').querySelector('.wb-icon')!.innerHTML).toBe(lockSvg);
  });

  it('draws a big, bold text', () => {
    const { at } = widget(state([part('t', 'text', { text: '21°', size: 'display', weight: 'bold' })]));
    expect([at('t').classList.contains('wb-size-display'), at('t').classList.contains('wb-weight-bold')]).toEqual([true, true]);
  });
});

describe('the bare data primitives', () => {
  it('draws a sparkline of a history, an arc and a bar of a value within their range, and a slider with nothing but its bar', () => {
    const s = state([
      part('sp', 'sparkline', { slot: 'a:t', span: '24h' }),
      part('ar', 'arc', { src: { slot: 'a:t' }, min: 0, max: 40, thickness: 12 }),
      part('br', 'bar', { src: { slot: 'a:t' }, min: 10, max: 30, thickness: 6 }),
      part('sl', 'slider', { slot: 'a:dim', name: 'Ceiling' }),
    ], [value('a:t', 20), value('a:dim', 0.25, { units: '%', min: 0, max: 1 })], { histories: { '24h\na:t': [[1, 18], [2, 22], [3, 20]] } });
    const { at } = widget(s);
    expect(at('sp').querySelector('.wb-spark-line')!.getAttribute('d')).toMatch(/^M0\.00,/);
    expect([at('sp').classList.contains('wb-tile'), at('ar').classList.contains('wb-tile')]).toEqual([false, false]);
    expect(at('ar').querySelector('.wb-arc-fill')).toBeTruthy();
    expect(at('ar').querySelector<SVGElement>('.wb-arc-fill')!.style.strokeWidth).toBe('12px');
    expect(at('br').querySelector<HTMLElement>('.wb-level i')!.style.width).toBe('50%');
    expect(at('br').querySelector<HTMLElement>('.wb-level')!.style.height).toBe('6px');
    expect(at('sl').style.getPropertyValue('--wb-x')).toBe('0.25');
    expect([at('sl').querySelector('.wb-track .wb-fill'), at('sl').querySelector('.wb-knob')].every(Boolean)).toBe(true);
    expect([at('sl').querySelector('.wb-name'), at('sl').querySelector('.wb-icon'), at('sl').getAttribute('aria-label')]).toEqual([null, null, 'Ceiling']);
  });
});

describe('the settings closing the review\'s gaps (2026-11-22)', () => {
  it("colours a text in its own colour, and a rule's tint as before", () => {
    const { at } = widget(state([
      part('a', 'text', { text: 'Hi', color: 'red', style: 'none' }),
      part('b', 'text', { text: 'Hi', style: 'none', rules: [{ op: 'is', value: 'on', look: 'blue', of: { slot: 'a:onoff' } }] }),
    ], [value('a:onoff', true, { type: 'boolean', units: null })]));
    expect([at('a').classList.contains('wb-has-color'), at('a').classList.contains('wb-colored'), at('a').dataset.wkColor]).toEqual([true, false, 'red']);
    expect(at('b').classList.contains('wb-colored')).toBe(true);
    const css = readFileSync('widgets/custom/public/widget.css', 'utf8');
    expect(css).toContain('.wb-k-text.wb-has-color:not(.wb-colored) .wb-text { color: var(--wk-c); }');
  });

  it('switches a switch with Tap twice only on the second tap', async () => {
    const onSet = vi.fn(async () => {});
    const { at } = widget(state([part('s', 'switch', { slot: 'a:onoff', press: 'confirm' })], [value('a:onoff', false, { type: 'boolean', units: null })]), { onSet });
    at('s').click();
    expect(onSet).not.toHaveBeenCalled();
    expect(at('s').querySelector('.wb-name')!.textContent).toBe('Tap again');
    expect(at('s').classList.contains('confirm')).toBe(true);
    at('s').click();
    expect(onSet).toHaveBeenCalledWith(expect.objectContaining({ id: 's' }), true);
  });

  it("shows a number variable with its own decimals and unit, a slider on one, and keeps a typed number in the range", async () => {
    const sent: unknown[] = [];
    const s = state([
      part('v', 'variable', { variable: 'v1', decimals: 0, units: 'kWh', max: 10 }),
      part('sl', 'slider', { variable: 'v1', min: 0, max: 20 }),
    ], [], { variables: { v1: { id: 'v1', name: 'Use', type: 'number', value: 4.4 } } });
    const { at } = widget(s, { onSet: async (_p: unknown, v: unknown) => { sent.push(v); } });
    expect(at('v').querySelector('.wb-value')!.textContent).toBe('4 kWh');
    expect(Number.parseFloat(at('sl').style.getPropertyValue('--wb-x')) * 100).toBeCloseTo(22);
    at('v').querySelector<HTMLElement>('.wb-value')!.click();
    const input = at('v').querySelector<HTMLInputElement>('.wb-input')!;
    input.value = '50';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(sent).toEqual([10]));
  });

  it('fills a vertical bar from the bottom, grows an icon to its box, and draws a sparkline within its own range', () => {
    const s = state([
      part('b', 'bar', { src: { slot: 'a:t' }, min: 0, max: 40, dir: 'vertical', thickness: 10 }),
      part('i', 'icon', { icon: 'star', grow: true }),
      part('sp', 'sparkline', { slot: 'a:t', span: '24h', min: 0, max: 40 }),
    ], [value('a:t', 20)], { histories: { '24h\na:t': [[1, 20], [2, 20]] } });
    const { at } = widget(s);
    const bar = at('b').querySelector<HTMLElement>('.wb-level')!;
    expect([bar.classList.contains('wb-level-v'), bar.style.width, bar.querySelector('i')!.style.height]).toEqual([true, '10px', '50%']);
    expect(at('i').classList.contains('wb-icon-grow')).toBe(true);
    // A flat 20 between 0 and 40 sits in the middle (y 22 of 40), not at an edge.
    expect(at('sp').querySelector('.wb-spark-line')!.getAttribute('d')).toBe('M0.00,22.00 L100.00,22.00');
  });

  it('reads a web picture again past the cache when it refreshes', () => {
    vi.useFakeTimers();
    const { at } = widget(state([part('u', 'image', { image: { kind: 'url', url: 'https://x.test/a.jpg?s=1' }, refresh: 1 })]));
    const img = at('u').querySelector<HTMLImageElement>('.wb-img')!;
    expect(img.getAttribute('src')).toBe('https://x.test/a.jpg?s=1');
    vi.advanceTimersByTime(60e3);
    expect(img.getAttribute('src')).toMatch(/^https:\/\/x\.test\/a\.jpg\?s=1&wk=\d+$/);
  });

  it('orders a repeater by value and shows at most its limit', () => {
    const bat = (slot: string, v: unknown, name: string) => ({ ...value(slot, v, { units: '%', decimals: 0 }), name });
    const s = state([part('rp', 'repeat', { capability: 'measure_battery', sort: 'up', limit: 2, test: { op: 'between', value: '0', to: '50' } })],
      [bat('a:measure_battery', 40, 'Hall'), bat('b:measure_battery', 9, 'Door'), bat('c:measure_battery', 80, 'Roof'), bat('d:measure_battery', 25, 'Shed')],
      { repeats: { rp: ['a:measure_battery', 'b:measure_battery', 'c:measure_battery', 'd:measure_battery'] } });
    const { at } = widget(s);
    expect([...at('rp').querySelectorAll('.wb-rep-name')].map(n => n.textContent)).toEqual(['Door', 'Shed']);
  });

  it("shows a device's own icon on a switch, an icon and a List's items where asked, a picked icon over it, the glyph without one", () => {
    const url = (n: string) => `data:image/svg+xml;base64,${n}`;
    const sw = (slot: string, v: boolean) => value(slot, v, { type: 'boolean', units: null });
    const { at } = widget(state([
      part('a', 'switch', { slot: 'a:onoff', deviceIcon: true }),
      part('b', 'icon', { slot: 'b:onoff', deviceIcon: true, icon: 'star' }),
      part('c', 'icon', { slot: 'c:onoff', deviceIcon: true }), // no icon sent: the glyph
      part('rp', 'repeat', { capability: 'onoff', deviceIcon: true }),
    ], [sw('a:onoff', true), sw('b:onoff', true), sw('c:onoff', false)], { icons: { a: url('A'), b: url('B') }, repeats: { rp: ['a:onoff', 'c:onoff'] } }));
    const mask = (n: Element | null) => (n as HTMLElement).style.getPropertyValue('--wb-mask');
    expect(mask(at('a').querySelector('.wb-icon'))).toContain(url('A'));
    expect(at('b').querySelector('.wb-svg')).not.toBeNull();
    const glyph = mask(at('c').querySelector('.wb-icon'));
    expect([glyph.length > 0, glyph.includes(url('A')), glyph.includes(url('B'))]).toEqual([true, false, false]);
    const items = [...at('rp').querySelectorAll('.wb-rep-item .wb-icon')].map(mask);
    expect(items[0]).toContain(url('A'));
    expect(items[1]).not.toContain(url('A'));
  });

  it("colours a shape, a text, an icon, a bar or an arc along a value's range, a rule's colour over it", () => {
    const { w, at } = widget(state([
      part('s', 'shape', { colorBy: { src: { slot: 'a:t' }, min: 10, max: 30, stops: ['blue', 'red'] } }),
      part('t', 'text', { text: 'Hi', colorBy: { src: { slot: 'a:t' }, min: 0, max: 40, stops: ['blue', 'green', '#ff0000'] } }),
      part('b', 'bar', { src: { slot: 'b:p' }, colorBy: { stops: ['green', 'red'] } }), // its own value, the capability's range
      part('r', 'shape', { colorBy: { src: { slot: 'a:t' }, stops: ['blue', 'red'] }, rules: [{ op: 'above', value: '25', look: 'purple', of: { slot: 'a:t' } }] }),
      part('n', 'shape', { color: 'teal', colorBy: { src: { slot: 'gone:t' }, stops: ['blue', 'red'] } }),
    ], [value('a:t', 20), value('b:p', 75, { units: '%', min: 50, max: 100 }), { deviceId: 'gone', capabilityId: 't', missing: true }]));
    const c = (id: string) => at(id).style.getPropertyValue('--wk-c');
    expect(c('s')).toBe('color-mix(in oklab, var(--wk-blue-bright) 50%, var(--wk-red-bright))');
    expect(c('t')).toBe('color-mix(in oklab, var(--wk-green-bright) 100%, #ff0000)'); // 20 of 0–40: the middle stop
    expect(c('b')).toBe('color-mix(in oklab, var(--wk-green-bright) 50%, var(--wk-red-bright))');
    expect(at('s').classList.contains('wb-has-color')).toBe(true);
    // No number: its own colour.
    expect([c('n'), at('n').dataset.wkColor]).toEqual(['', 'teal']);
    expect(at('r').style.getPropertyValue('--wk-c')).toBe('color-mix(in oklab, var(--wk-blue-bright) 80%, var(--wk-red-bright))'); // 20 of 0–100
    w.pushValue({ deviceId: 'a', capabilityId: 't', value: 30 });
    expect(c('s')).toBe('color-mix(in oklab, var(--wk-blue-bright) 0%, var(--wk-red-bright))'); // 30: the top
    // Above 25 the rule's purple wins, and the blend lets go.
    expect([at('r').dataset.wkColor, c('r'), at('r').style.getPropertyValue('--wk-c-bright')]).toEqual(['purple', '', '']);
  });

  it("colours each of a list's items by the first item rule that holds on its own value, following it live", () => {
    const bat = (slot: string, v: unknown, name: string) => ({ ...value(slot, v, { units: '%', decimals: 0 }), name });
    const s = state([part('rp', 'repeat', { capability: 'measure_battery', sort: 'up', itemRules: [
      { op: 'below', value: '15', look: 'red' }, { op: 'below', value: '30', look: 'yellow' }, { op: 'above', value: '90', look: '#123456' },
    ] })],
    [bat('a:measure_battery', 9, 'Door'), bat('b:measure_battery', 25, 'Shed'), bat('c:measure_battery', 60, 'Hall'), bat('d:measure_battery', 95, 'Roof')],
    { repeats: { rp: ['a:measure_battery', 'b:measure_battery', 'c:measure_battery', 'd:measure_battery'] } });
    const { w, at } = widget(s);
    const looks = () => [...at('rp').querySelectorAll<HTMLElement>('.wb-rep-item')].map(n => [n.dataset.wkColor ?? n.style.getPropertyValue('--wk-c') ?? '', n.classList.contains('wb-item-colored')]);
    expect(looks()).toEqual([['red', true], ['yellow', true], ['', false], ['#123456', true]]);
    w.pushValue({ deviceId: 'c', capabilityId: 'measure_battery', value: 12 });
    expect(looks()[0]).toEqual(['red', true]); // Hall, now lowest
    expect([...at('rp').querySelectorAll('.wb-rep-name')].map(n => n.textContent)).toEqual(['Door', 'Hall', 'Shed', 'Roof']);
  });

  it("shows a text's value with its own decimals, with or without its unit", () => {
    const { at } = widget(state([part('t', 'text', { text: '{1} | {2}', refs: [{ slot: 'a:t', decimals: 0 }, { slot: 'a:t', decimals: 2, plain: true }] })], [value('a:t', 21.456)]));
    expect(at('t').textContent).toBe('21°C | 21.46');
  });
});

describe('styles, colours, width, charts and Repeaters (2026-11-24)', () => {
  it("takes away the empty design's note once the design has components", () => {
    const { w, root } = widget(state([]));
    const note = root.querySelector<HTMLElement>('.wb-message')!;
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain('no components');
    w.setState({ ...state([part('t', 'text', { text: 'Hi' })]), design: { id: 'd', name: 'D', updatedAt: 2, parts: [part('t', 'text', { text: 'Hi' })] } });
    expect(note.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('.wb-grid')!.hidden).toBe(false);
  });

  it("draws a container's style and background (a palette colour as Muted or Vivid's) and a text colour", () => {
    const { at } = widget(state([
      part('tile', 'container', { style: 'tile', mode: 'grid', background: { kind: 'none' }, parts: [] }),
      part('pill', 'container', { style: 'pill', mode: 'grid', background: { kind: 'color', from: 'teal' }, parts: [] }),
      part('bare', 'container', { style: 'none', mode: 'grid', background: { kind: 'gradient', from: 'blue', to: '#102030', angle: 90 }, parts: [] }),
      part('old', 'container', { mode: 'grid', background: { kind: 'color', from: '#112233' }, parts: [] }),
      part('ink', 'text', { text: 'Hi', textColor: 'red' }),
      part('own', 'switch', { slot: 'a:onoff', textColor: '#123456' }),
    ], [value('a:onoff', true, { type: 'boolean' })]));
    expect(at('tile').classList.contains('wb-tile')).toBe(true);
    expect(at('pill').className).toMatch(/wb-tile.*wb-pill|wb-pill.*wb-tile/);
    expect(at('pill').style.getPropertyValue('--wb-from')).toBe('var(--wk-teal)');
    expect(at('pill').classList.contains('wb-box-bg')).toBe(true);
    expect(at('bare').classList.contains('wb-bare')).toBe(true);
    expect([at('bare').style.getPropertyValue('--wb-from'), at('bare').style.getPropertyValue('--wb-to')]).toEqual(['var(--wk-blue)', '#102030']);
    // A container from before styles: none where it had a background.
    expect(at('old').classList.contains('wb-bare')).toBe(true);
    expect(at('ink').classList.contains('wb-has-ink')).toBe(true);
    expect(at('ink').style.getPropertyValue('--wb-ink')).toBe('var(--wk-red)');
    expect(at('own').style.getPropertyValue('--wb-ink')).toBe('#123456');
  });

  it('stretches a design shown over more columns on its four grid columns', () => {
    const { root } = widget({ ...state([part('t', 'text')]), design: { id: 'd', name: 'D', updatedAt: 1, span: 2, parts: [part('t', 'text')] } });
    expect(root.querySelector<HTMLElement>('.wb-grid')!.style.getPropertyValue('--wb-cols')).toBe('');
  });

  it('draws a chart of its series as lines or bars, with its scale, times and a legend for more than one', () => {
    const now = Date.now();
    const pts = (f: (i: number) => number) => Array.from({ length: 13 }, (_, i) => [now - (12 - i) * 3600e3, f(i)]);
    const histories = { '24h\na:t': pts(i => 20 + i / 4), '24h\nb:t': pts(i => 18 - i / 6) };
    const s = state([part('c', 'chart', { series: [{ slot: 'a:t', color: 'red' }, { slot: 'b:t', color: null }], span: '24h', chartStyle: 'line', axis: true, at: { x: 0, y: 0, w: 12, h: 6 } })],
      [{ ...value('a:t', 23), name: 'Living' }, { ...value('b:t', 16), name: 'Bedroom' }], { histories });
    const { at } = widget(s);
    const c = at('c');
    expect(c.querySelectorAll('.wb-chart-line')).toHaveLength(2);
    // Charts' colours: the bright set; each series' chip.
    expect((c.querySelector('.wb-chart-line') as SVGElement).style.getPropertyValue('--wb-series')).toBe('var(--wk-red-bright)');
    expect([...c.querySelectorAll('.wb-chart-chip')].map(k => k.textContent)).toEqual(['Living', 'Bedroom']);
    expect([...c.querySelectorAll('.wb-chart-y span')].map(x => x.textContent)).toEqual(['23°C', '16°C']);
    expect(c.querySelectorAll('.wb-chart-x span')).toHaveLength(2);
    const bars = widget(state([part('b', 'chart', { series: [{ slot: 'a:t', color: null }], span: '24h', chartStyle: 'bars', axis: false })], [value('a:t', 23)], { histories }));
    expect(bars.at('b').querySelectorAll('.wb-chart-bar').length).toBeGreaterThan(10);
    expect(bars.at('b').classList.contains('wb-chart-axis')).toBe(false);
  });

  it("repeats a ready-made component once per device, each with that device's values, its requests naming the copy and device", async () => {
    const ready = part('box', 'container', { mode: 'free', style: 'tile', at: { x: 0, y: 0, w: 6, h: 3 }, parts: [
      part('sw', 'switch', { slot: '@:onoff', at: { x: 0, y: 0, w: 50, h: 100 } }),
      part('n', 'text', { text: '{1}', refs: [{ slot: '@:onoff', show: 'name' }], at: { x: 50, y: 0, w: 50, h: 100 } }),
    ] });
    const onSet = vi.fn(async () => {});
    const { root } = widget(state([part('e', 'each', { ready: 'r', columns: 2, at: { x: 0, y: 0, w: 12, h: 6 } })],
      [{ ...value('l1:onoff', true, { type: 'boolean' }), name: 'Lamp one' }, { ...value('l2:onoff', false, { type: 'boolean' }), name: 'Lamp two' }],
      { each: { e: { part: ready, devices: ['l1', 'l2'] } } }), { onSet });
    const copies = root.querySelectorAll('.wb-each-item');
    expect(copies).toHaveLength(2);
    // The switch's name and the text, both the copy's device's.
    expect([...copies].map(c => c.textContent)).toEqual(['Lamp oneLamp one', 'Lamp twoLamp two']);
    expect(root.querySelector('[data-part="e/sw"]')!.getAttribute('aria-checked')).toBe('true');
    expect([...root.querySelectorAll('[data-part="e/sw"]')][1].getAttribute('aria-checked')).toBe('false');
    ([...root.querySelectorAll<HTMLElement>('[data-part="e/sw"]')][1]).click();
    await Promise.resolve();
    expect(onSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'e/sw', slot: 'l2:onoff', device: 'l2' }), true);
    // Without a ready-made it says so.
    const none = widget(state([part('e', 'each', { at: { x: 0, y: 0, w: 12, h: 3 } })], [], { each: { e: { part: null, devices: [] } } }));
    expect(none.root.textContent).toContain('ready-made');
  });

  it('draws a linked ready-made once, filling its box, with its device (2026-11-24)', () => {
    const ready = part('sw', 'switch', { slot: '@:onoff', at: { x: 0, y: 0, w: 6, h: 3 } });
    const { root } = widget(state([part('u', 'use', { ready: 'r', at: { x: 0, y: 0, w: 12, h: 6 } })],
      [{ ...value('l1:onoff', true, { type: 'boolean' }), name: 'Lamp one' }],
      { each: { u: { part: ready, devices: ['l1'] } } }));
    expect(root.querySelector('.wb-use .wb-each-list')!.getAttribute('style')).toContain('grid-auto-rows: 1fr');
    expect(root.querySelectorAll('.wb-each-item')).toHaveLength(1);
    expect(root.querySelector('[data-part="u/sw"]')!.getAttribute('aria-checked')).toBe('true');
  });
});

describe("the normal widgets' looks and options (2026-11-24, the user's review of the styles and options)", () => {
  it("draws a button as Flow Buttons' round button and name, only the button where it's narrow", () => {
    const { at } = widget(state([part('b', 'button', { name: 'Night', color: 'green' }), part('n', 'button', { name: 'Go', at: { x: 0, y: 3, w: 3, h: 3 } })]));
    expect([!!at('b').querySelector('.wb-fbtn .wb-icon svg'), at('b').querySelector('.wb-name')!.textContent]).toEqual([true, 'Night']);
    expect([at('n').classList.contains('wb-narrow'), at('n').title]).toEqual([true, 'Go']);
  });

  it("holds a long press's fill and says Hold on a tap, as Quick Actions", async () => {
    vi.useFakeTimers();
    const onSet = vi.fn(async () => {});
    const { at } = widget(state([part('s', 'switch', { slot: 'a:onoff', press: 'long', name: 'Garage' })], [value('a:onoff', false, { type: 'boolean', units: null })]), { onSet });
    at('s').click();
    expect(at('s').querySelector('.wb-name')!.textContent).toBe('Hold');
    await vi.advanceTimersByTimeAsync(1600);
    expect(at('s').querySelector('.wb-name')!.textContent).toBe('Garage');
    expect(onSet).not.toHaveBeenCalled();
  });

  it("lights a switch as a lighter tile, and steps a number variable with − and + within its range, as Variables", async () => {
    vi.useFakeTimers();
    const sent: unknown[] = [];
    const s = state([
      part('sw', 'switch', { slot: 'a:onoff', active: 'lighter' }),
      part('v', 'variable', { variable: 'v1', step: 5, max: 20, at: { x: 0, y: 3, w: 12, h: 3 } }),
    ], [value('a:onoff', true, { type: 'boolean', units: null })], { variables: { v1: { id: 'v1', name: 'Use', type: 'number', value: 10 } } });
    const { at } = widget(s, { onSet: async (_p: unknown, v: unknown) => { sent.push(v); } });
    expect([at('sw').classList.contains('wb-lighter'), at('sw').classList.contains('wb-on')]).toEqual([true, true]);
    expect(at('v').classList.contains('wb-row-layout')).toBe(true);
    const [minus, plus] = [...at('v').querySelectorAll<HTMLElement>('.wb-step')];
    expect([minus.hidden, plus.hidden]).toEqual([false, false]);
    plus.click();
    plus.click();
    expect(at('v').querySelector('.wb-value')!.textContent).toBe('20');
    expect(plus.classList.contains('at-limit')).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(sent).toEqual([20]);
  });

  it("shows a read-only variable's yes/no as a dot and Yes, and does nothing on a tap", () => {
    const onSet = vi.fn(async () => {});
    const s = state([part('v', 'variable', { variable: 'v1', readOnly: true })], [], { variables: { v1: { id: 'v1', name: 'Away', type: 'boolean', value: true } } });
    const { at } = widget(s, { onSet });
    expect([at('v').querySelector<HTMLElement>('.wb-dot')!.hidden, at('v').querySelector<HTMLElement>('.wb-toggle')!.hidden, at('v').querySelector('.wb-value')!.textContent]).toEqual([false, true, 'Yes']);
    at('v').click();
    expect(onSet).not.toHaveBeenCalled();
  });

  it("draws Notes' sizes (the old ones as the nearest), a Big value's units apart, a Post-it and long text", () => {
    const { at } = widget(state([
      part('a', 'text', { text: 'x', size: 'heading' }),
      part('b', 'text', { text: '{1}', refs: [{ slot: 'a:t' }], size: 'display' }),
      part('c', 'text', { text: 'Milk', style: 'postit', color: 'pink' }),
      part('d', 'text', { text: 'A long line', overflow: 'scroll', muted: true }),
    ], [value('a:t', 21.5)]));
    expect(at('a').classList.contains('wb-size-default')).toBe(true);
    expect([at('b').querySelector('.wb-text')!.firstChild!.textContent, at('b').querySelector('.wb-unit')!.textContent]).toEqual(['21.5', '°C']);
    expect([at('c').classList.contains('wb-postit'), !!at('c').querySelector('.wb-note .wb-paper .wb-text'), at('c').dataset.wkColor]).toEqual([true, true, 'pink']);
    expect([at('d').classList.contains('wb-over-scroll'), at('d').classList.contains('wb-muted')]).toEqual([true, true]);
  });

  it("draws an arc's and a bar's Chart · Gauge zones, the value in its level's colour, and the span's range", () => {
    const s = state([
      part('a', 'arc', { src: { slot: 'm:p' }, min: 0, max: 100, zones: 'rising', yellowAt: 50, redAt: 80, rangeSpan: '1d!' }),
      part('b', 'bar', { src: { slot: 'm:p' }, min: 0, max: 100, zones: 'falling', yellowAt: 40, redAt: 20, rangeSpan: '1d!' }),
    ], [value('m:p', 90, { units: 'W' })], { histories: { '1d!\nm:p': [[1, 30], [2, 60]] } });
    const { at } = widget(s);
    expect([...at('a').querySelectorAll('.wb-arc-zone')].map(z => z.getAttribute('class'))).toEqual(['wb-arc-zone green', 'wb-arc-zone yellow', 'wb-arc-zone red']);
    expect(at('a').querySelector('.wb-arc-fill')!.getAttribute('class')).toBe('wb-arc-fill red');
    expect(at('a').querySelector('.wb-arc-range')).toBeTruthy();
    expect(at('b').querySelector('.wb-level i')!.className).toBe('green');
    expect([at('b').querySelector<HTMLElement>('.wb-level-range')!.style.left, at('b').querySelector<HTMLElement>('.wb-level-range')!.style.width]).toEqual(['30%', '30%']);
  });

  it("draws Chart · Basic's areas, values at the top, chips below, a zero scale and below zero in yellow", () => {
    const now = Date.now();
    const histories = { '24h\na:t': Array.from({ length: 6 }, (_, i) => [now - (5 - i) * 3600e3, i - 2]) };
    const s = state([part('c', 'chart', { series: [{ slot: 'a:t', color: null, title: 'Outside' }], span: '24h', chartStyle: 'area', header: true, chartLegend: 'below', negative: true, chartScale: 'zero', smooth: true, at: { x: 0, y: 0, w: 12, h: 9 } })],
      [{ ...value('a:t', -1.5), name: 'Garden' }], { histories });
    const { at } = widget(s);
    const c = at('c');
    expect(c.querySelector('.wb-chart-hval .v')!.classList.contains('export')).toBe(true);
    expect([c.querySelector('.wb-chart-hsub')!.textContent, c.querySelector('.wb-chart-chip')!.textContent]).toEqual(['Outside', 'Outside']);
    expect(c.lastElementChild!.classList.contains('wb-chart-chips')).toBe(true);
    expect(c.querySelectorAll('.wb-chart-area')).toHaveLength(2);
    expect(c.querySelector('.wb-chart-line.export')).toBeTruthy();
  });

  it("fills a container by a value's level, as Device Values' percentages", () => {
    const { at } = widget(state([part('box', 'container', { mode: 'free', style: 'tile', fillBy: { slot: 'b:bat' }, redBelow: 10, yellowBelow: 20, parts: [] })], [value('b:bat', 15, { units: '%', min: 0, max: 100 })]));
    expect([at('box').classList.contains('wb-filled'), at('box').dataset.level, at('box').style.getPropertyValue('--wb-fill')]).toEqual([true, 'yellow', '15%']);
  });

  it("draws a choice as Presets' buttons and a pages container's dots as the Smart Stack's", () => {
    const { at } = widget(state([part('c', 'choice', { slot: 'a:m', choices: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] })], [value('a:m', 'b', { type: 'enum', units: null })]));
    expect(at('c').querySelector<HTMLElement>('.wb-presets')!.style.getPropertyValue('--wb-count')).toBe('2');
    const css = readFileSync('widgets/custom/public/widget.css', 'utf8');
    expect(css).toContain('.wb-nav-dots .wb-pagebtn.on::before { width: 16px;');
  });
});

describe("a container's fill at its strength (2026-11-24, the user: like the normal tiles)", () => {
  it('draws a palette colour as the normal tiles (Standard), half or full, and a colour of its own solid', () => {
    const box = (id: string, background: object) => part(id, 'container', { mode: 'grid', style: 'tile', background, parts: [] });
    const { at } = widget(state([
      box('w', { kind: 'color', from: 'blue' }), box('h', { kind: 'color', from: 'blue', dim: 'half' }),
      box('f', { kind: 'gradient', from: 'red', to: 'orange', angle: 90, dim: 'full' }), box('x', { kind: 'color', from: '#2d4c7a' }),
    ]));
    expect(['w', 'h', 'f', 'x'].map(id => [...at(id).classList].filter(c => /^wb-(dim|bg)-/.test(c)).join(' '))).toEqual(['wb-dim-widget', 'wb-dim-half', 'wb-dim-full', 'wb-dim-widget wb-bg-hex']);
    expect([at('w').style.getPropertyValue('--wb-from'), at('w').style.getPropertyValue('--wb-on'), at('f').style.getPropertyValue('--wb-to-bright'), at('f').style.getPropertyValue('--wb-angle')])
      .toEqual(['var(--wk-blue)', 'var(--wk-on-blue)', 'var(--wk-orange-bright)', '90deg']);
    expect(at('x').style.getPropertyValue('--wb-on')).toBe('#FFFFFF');
    const css = readFileSync('widgets/custom/public/widget.css', 'utf8');
    expect(css).toContain('.wb.wk-deep .wb-box-bg.wb-dim-widget, .wb-box-bg.wb-dim-widget.wb-bg-hex { --wb-mix: 100%;');
  });
});

describe('Flow inputs (2026-11-25)', () => {
  it('reads an input as a value in texts and rules, and ignores one the design doesn\'t read', () => {
    const s = state([
      part('t', 'text', { text: 'Bins: {1}', refs: [{ input: 'bins' }] }),
      part('dot', 'shape', { rules: [{ op: 'is', value: 'yes', look: 'red', of: { input: 'due' } }] }),
    ], [], { inputs: { bins: { type: 'text', all: { value: 'Tuesday', at: 1 } }, due: { type: 'yesno' } } });
    const { w, at } = widget(s);
    expect(at('t').textContent).toBe('Bins: Tuesday');
    expect(at('dot').classList.contains('wb-colored')).toBe(false);
    w.pushInput({ input: 'due', entry: { type: 'yesno', all: { value: true, at: 1 } } });
    expect(at('dot').classList.contains('wb-colored')).toBe(true);
    w.pushInput({ input: 'other', entry: { type: 'text', all: { value: 'x', at: 1 } } });
    expect(at('t').textContent).toBe('Bins: Tuesday');
  });

  it("shows a per-device input's own value for the widget's device, else the shared one", () => {
    const inputs = { note: { type: 'text', perDevice: true, all: { value: 'Shared', at: 1 }, devices: { kitchen: { value: 'Kitchen', at: 1 } } } };
    const parts = [part('t', 'text', { text: '–', bind: { text: 'note' } })];
    expect(widget(state(parts, [], { inputs, device: 'kitchen' })).at('t').textContent).toBe('Kitchen');
    expect(widget(state(parts, [], { inputs, device: 'hall' })).at('t').textContent).toBe('Shared');
    // An input that isn't per device ignores the devices'.
    expect(widget(state(parts, [], { inputs: { note: { ...inputs.note, perDevice: undefined } }, device: 'kitchen' })).at('t').textContent).toBe('Shared');
  });

  it("gives a Repeater's copies their own device's value of an input they read", () => {
    const ready = part('r', 'text', { text: '{1}', refs: [{ input: 'note' }] });
    const s = state([part('rep', 'each', { at: { x: 0, y: 0, w: 12, h: 6 } })], [], {
      each: { rep: { part: ready, devices: ['a', 'b'] } },
      inputs: { note: { type: 'text', perDevice: true, all: { value: 'All', at: 1 }, devices: { b: { value: 'Bee', at: 1 } } } },
    });
    const { root } = widget(s);
    expect([...root.querySelectorAll('.wb-each-item')].map(n => n.textContent)).toEqual(['All', 'Bee']);
  });

  it("sets a text colour, a container's fill and a pages container's page from inputs, a tap still turning it", () => {
    const s = state([
      part('t', 'text', { text: 'Hi', textColor: 'blue', bind: { textColor: 'ink' } }),
      part('box', 'container', { mode: 'pages', pages: [{ name: 'Home' }, { name: 'Away' }], nav: 'tabs', at: { x: 0, y: 3, w: 12, h: 6 }, bind: { fill: 'fill', page: 'page' }, parts: [
        part('p1', 'text', { text: 'One', page: 0 }), part('p2', 'text', { text: 'Two', page: 1 }),
      ] }),
    ], [], { inputs: { ink: { type: 'color' }, fill: { type: 'color' }, page: { type: 'text' } } });
    const { w, at, root } = widget(s);
    expect(at('t').style.getPropertyValue('--wb-ink')).toBe('var(--wk-blue)');
    w.pushInput({ input: 'ink', entry: { type: 'color', all: { value: '#ff0000', at: 1 } } });
    expect(at('t').style.getPropertyValue('--wb-ink')).toBe('#ff0000');
    expect(at('box').classList.contains('wb-box-bg')).toBe(false);
    w.pushInput({ input: 'fill', entry: { type: 'color', all: { value: 'green', at: 1 } } });
    expect(at('box').classList.contains('wb-box-bg')).toBe(true);
    expect(at('p2').classList.contains('wb-off-page')).toBe(true);
    w.pushInput({ input: 'page', entry: { type: 'text', all: { value: 'away', at: 1 } } });
    expect([at('p1').classList.contains('wb-off-page'), at('p2').classList.contains('wb-off-page')]).toEqual([true, false]);
    // A tap on the first tab still turns it back; the same value again doesn't turn it.
    (root.querySelector('.wb-pagebtn') as HTMLElement).click();
    expect(at('p1').classList.contains('wb-off-page')).toBe(false);
    w.pushInput({ input: 'page', entry: { type: 'text', all: { value: 'away', at: 1 } } });
    expect(at('p1').classList.contains('wb-off-page')).toBe(false);
    // A new value turns it again: page 2.
    w.pushInput({ input: 'page', entry: { type: 'text', all: { value: '2', at: 2 } } });
    expect(at('p1').classList.contains('wb-off-page')).toBe(true);
  });

  it('runs a Set a Flow input action through the app', async () => {
    const calls: string[] = [];
    const s = state([part('b', 'button', { actions: [{ do: 'input', input: 'away', value: 'toggle' }] })], [], { inputs: { away: { type: 'yesno' } } });
    const { at } = widget(s, { onAction: async (p: any, i: number, a: any) => { calls.push(`${p.id}:${i}:${a.do}`); } });
    (at('b').querySelector('.wb-fbtn') as HTMLElement || at('b')).click();
    await vi.waitFor(() => expect(calls).toEqual(['b:0:input']));
  });
});

describe("the 1.4.2 review's fixes", () => {
  const power = (slot: string, v: number) => value(slot, v, { units: 'W', decimals: 0 });
  // A ready-made tile: a sum of the copy's own device's power, a text showing it, and a state with a switch for it.
  const tile = () => part('box', 'container', { mode: 'free', at: { x: 0, y: 0, w: 12, h: 6 }, parts: [
    part('sum', 'calc', { op: 'sum', inputs: [{ slot: '@:measure_power' }] }),
    part('t', 'text', { text: 'P {1}', refs: [{ part: 'sum' }], at: { x: 0, y: 0, w: 100, h: 50 } }),
    part('st', 'state', { stateType: 'toggle', initial: 'false', at: { x: 0, y: 50, w: 100, h: 50 } }),
    part('on', 'text', { text: '{1}', refs: [{ part: 'st' }], at: { x: 0, y: 50, w: 100, h: 50 } }),
  ] });

  it('reads the calculated values and widget states inside a linked ready-made', () => {
    const { root } = widget(state([part('u', 'use', { ready: 'r', at: { x: 0, y: 0, w: 12, h: 6 } })],
      [power('l1:measure_power', 40)], { each: { u: { part: tile(), devices: ['l1'] } } }));
    expect(root.querySelector('[data-part="u/t"]')!.textContent).toBe('P 40 W');
  });

  it("keeps each Repeater copy's calculated values, states and Lists its own", () => {
    const list = part('ls', 'repeat', { capability: 'onoff', at: { x: 0, y: 0, w: 100, h: 100 } });
    const ready: any = tile();
    ready.parts.push(list);
    const { w, root } = widget(state([part('rep', 'each', { ready: 'r', at: { x: 0, y: 0, w: 12, h: 12 } })],
      [power('l1:measure_power', 40), power('l2:measure_power', 7), { ...value('k:onoff', true, { type: 'boolean' }), name: 'Kettle' }],
      { each: { rep: { part: ready, devices: ['l1', 'l2'] } }, repeats: { 'rep/ls': ['k:onoff'] } }));
    const items = [...root.querySelectorAll('.wb-each-item')];
    expect(items.map(n => n.querySelector('[data-part="rep/t"]')!.textContent)).toEqual(['P 40 W', 'P 7 W']);
    expect(items.map(n => n.querySelectorAll('[data-part="rep/ls"] .wb-rep-item').length)).toEqual([1, 1]);
    // One copy's state switches on its own.
    (items[1].querySelector('[data-part="rep/st"]') as HTMLElement).click();
    expect(items.map(n => n.querySelector('[data-part="rep/on"]')!.textContent)).toEqual(['Off', 'On']);
    // A new value reaches its own copy only.
    w.pushValue({ deviceId: 'l1', capabilityId: 'measure_power', value: 41 });
    expect(items.map(n => n.querySelector('[data-part="rep/t"]')!.textContent)).toEqual(['P 41 W', 'P 7 W']);
  });

  it('vibrates as a tap lands, not once Homey has answered', () => {
    const onHaptic = vi.fn();
    const never = () => new Promise(() => {});
    const { at } = widget(state([
      part('s', 'switch', { slot: 'a:onoff' }),
      part('b', 'button', { name: 'Go', actions: [{ do: 'flow', flowId: 'f' }], at: { x: 0, y: 3, w: 6, h: 3 } }),
    ], [value('a:onoff', false, { type: 'boolean', units: null })]), { onHaptic, onSet: never, onAction: never });
    at('s').click();
    expect(onHaptic).toHaveBeenCalledTimes(1);
    at('b').click();
    expect(onHaptic).toHaveBeenCalledTimes(2);
  });

  it("vibrates on each − / + tap of a stepper, not when its burst is sent", async () => {
    vi.useFakeTimers();
    const onHaptic = vi.fn();
    const onSet = vi.fn(async () => {});
    const { at } = widget(state([part('st', 'stepper', { slot: 'a:target_temperature', step: 1 })], [value('a:target_temperature', 20)]), { onHaptic, onSet });
    const [minus, plus] = [...at('st').querySelectorAll<HTMLElement>('.wb-step')];
    plus.click();
    plus.click();
    expect(onHaptic).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(800);
    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onHaptic).toHaveBeenCalledTimes(2);
    expect(minus).toBeTruthy();
  });

  it("stops a Repeater copy's picture refresh when its copies are built again", async () => {
    vi.useFakeTimers();
    const onImage = vi.fn(async () => ({ type: 'image/png', data: 'AAAA' }));
    const cam = part('img', 'image', { image: { kind: 'device', device: '@' }, refresh: 1 });
    const s = (devices: string[]) => state([part('rep', 'each', { ready: 'r', at: { x: 0, y: 0, w: 12, h: 12 } })], [], { each: { rep: { part: cam, devices } } });
    const { w } = widget(s(['c1', 'c2']), { onImage });
    w.setState(s(['c2', 'c1'])); // sorted by value: the order changed
    onImage.mockClear();
    await vi.advanceTimersByTimeAsync(60e3 + 10);
    expect(onImage).toHaveBeenCalledTimes(2); // the two copies shown, not four
  });

  it('draws only what changes with the clock on its tick, and keeps a chart whose history is the same', async () => {
    vi.useFakeTimers();
    const hist = [[Date.now() - 3600e3, 1], [Date.now(), 2]];
    const { w, at } = widget(state([
      part('clock', 'text', { text: '{1}', refs: [{ time: 'seconds' }] }),
      part('c', 'chart', { series: [{ slot: 'a:measure_power' }], span: '24h', at: { x: 0, y: 3, w: 12, h: 6 } }),
      part('sp', 'sparkline', { slot: 'a:measure_power', span: '24h', at: { x: 0, y: 9, w: 12, h: 3 } }),
    ], [power('a:measure_power', 2), power('b:measure_power', 5)], { histories: { '24h\na:measure_power': hist } }));
    const chart = at('c').querySelector('.wb-chart-svg');
    const spark = at('sp').querySelector('svg');
    const before = at('clock').textContent;
    await vi.advanceTimersByTimeAsync(1100);
    expect(at('clock').textContent).not.toBe(before);
    w.pushValue({ deviceId: 'b', capabilityId: 'measure_power', value: 6 }); // another value: everything updates
    expect([at('c').querySelector('.wb-chart-svg'), at('sp').querySelector('svg')]).toEqual([chart, spark]);
  });

  it("reads the same yes/no words as lib/customDesigns.ts", async () => {
    const { YES_WORDS, NO_WORDS } = await import('../lib/customDesigns.js');
    expect(win.customYesNoWords).toEqual([[...YES_WORDS], [...NO_WORDS]]);
  });
});

describe('Contexts (1.5.0)', () => {
  const tile = (id: string, y = 0, h = 3) => part(id, 'text', { text: id, at: { x: 0, y, w: 6, h } });
  const context = (id: string, conds: object[], o: object = {}) => ({ id, name: id, match: 'any', conds, stay: 0, parts: [tile(`${id}-t`)], ...o });
  const on = (slot: string) => ({ of: { slot }, op: 'is', value: 'on' });
  let saved = 1;
  const cxState = (contexts: object[], vals: Record<string, boolean>, o: object = {}) => {
    const s: any = state([tile('own', 0, 6)], Object.entries(vals).map(([k, v]) => value(k, v, { type: 'boolean', units: null })));
    // A changed design comes with a new updatedAt (the widget keeps what it built for the same one).
    Object.assign(s.design, { contexts, updatedAt: ++saved }, o);
    return s;
  };
  const shown = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.wb-grid:not(.wb-off)')].map(g => g.dataset.canvas);

  it("shows Default until a Context's trigger holds, then the highest one; with stack the two highest", () => {
    const ms = [context('tv', [on('tv:onoff')]), context('door', [on('door:alarm_contact')])];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': false, 'door:alarm_contact': false }));
    expect(shown(root)).toEqual(['']);
    w.setState(cxState(ms, { 'tv:onoff': true, 'door:alarm_contact': true }));
    expect(shown(root)).toEqual(['tv']);
    w.setState(cxState(ms, { 'tv:onoff': true, 'door:alarm_contact': true }, { several: 'stack' }));
    expect(shown(root)).toEqual(['tv', 'door']);
    expect(w.contexts().shown).toEqual(['tv', 'door']);
  });

  it("plays a canvas's way in and highlight when it comes on, not on the first draw, and the builder's preview only with animate (1.6.0)", () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')], { enter: 'zoom', highlight: 'ripple' }), context('door', [on('door:alarm_contact')])];
    const vals = (tv: boolean, door = false) => ({ 'tv:onoff': tv, 'door:alarm_contact': door });
    const { w, root } = widget(cxState(ms, vals(true), { enter: 'slide', highlight: 'pulse' }));
    const canvas = (id: string) => root.querySelector<HTMLElement>(`[data-canvas="${id}"]`)!;
    // The first draw: nothing plays.
    expect(canvas('tv').className).not.toMatch(/wb-in-|wb-enter/);
    expect(root.querySelector('.wb-fx')).toBeNull();
    // Default comes back: its own (the design's) slide and pulse.
    w.setState(cxState(ms, vals(false), { enter: 'slide', highlight: 'pulse' }));
    expect(canvas('').classList.contains('wb-in-slide')).toBe(true);
    expect(canvas('').querySelector('.wb-fx-pulse')).not.toBeNull();
    // The TV's: zoom, then three rings once it's in.
    w.setState(cxState(ms, vals(true), { enter: 'slide', highlight: 'pulse' }));
    expect(canvas('tv').classList.contains('wb-in-zoom')).toBe(true);
    const fx = canvas('tv').querySelector<HTMLElement>('.wb-fx-ripple')!;
    expect(fx.querySelectorAll('span')).toHaveLength(3);
    expect(fx.style.animationDelay).toBe('800ms');
    expect(canvas('tv').style.position).toBe('relative');
    // Gone once played.
    vi.advanceTimersByTime(4000);
    expect(canvas('tv').querySelector('.wb-fx')).toBeNull();
    expect(canvas('tv').style.position).toBe('');
    // A context without its own: the fade, no highlight.
    w.setState(cxState(ms, vals(false, true), { enter: 'slide', highlight: 'pulse' }));
    expect(canvas('door').classList.contains('wb-enter')).toBe(true);
    expect(canvas('door').querySelector('.wb-fx')).toBeNull();
    // Played again on the builder's ask.
    canvas('door').classList.remove('wb-enter');
    w.playCanvas('door');
    expect(canvas('door').classList.contains('wb-enter')).toBe(true);
    // The builder's preview plays nothing, unless asked to.
    const quiet = widget(cxState(ms, vals(false)), { preview: true });
    quiet.w.setState(cxState(ms, vals(true)));
    expect(quiet.root.querySelector('[data-canvas="tv"]')!.className).not.toMatch(/wb-in-/);
    const live = widget(cxState(ms, vals(false)), { preview: true, animate: true });
    live.w.setState(cxState(ms, vals(true)));
    expect(live.root.querySelector('[data-canvas="tv"]')!.classList.contains('wb-in-zoom')).toBe(true);
  });

  it("keeps a glow on a canvas for as long as it shows, in the highlight's colour, from the first draw too (1.6.0)", () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')], { highlight: 'glow', highlightColor: 'purple' })];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': true }));
    const glow = () => root.querySelector<HTMLElement>('[data-canvas="tv"] > .wb-fx-glow');
    expect(glow()).not.toBeNull();
    expect(glow()!.style.getPropertyValue('--wb-fx')).toBe('var(--wk-purple-bright)');
    vi.advanceTimersByTime(60_000);
    w.setState(cxState(ms, { 'tv:onoff': true }));
    expect(root.querySelectorAll('[data-canvas="tv"] > .wb-fx')).toHaveLength(1);
    // Gone with its canvas, and with a change of colour drawn again in the new one.
    w.setState(cxState(ms, { 'tv:onoff': false }));
    expect(glow()).toBeNull();
    const red = [context('tv', [on('tv:onoff')], { highlight: 'glow', highlightColor: 'red' })];
    w.setState(cxState(red, { 'tv:onoff': true }));
    expect(glow()!.style.getPropertyValue('--wb-fx')).toBe('var(--wk-red-bright)');
    // Not in the builder's small widgets; once on the editor's Play.
    const small = widget(cxState(ms, { 'tv:onoff': true }), { preview: true });
    expect(small.root.querySelector('.wb-fx')).toBeNull();
    small.w.playCanvas('tv');
    expect(small.root.querySelector('.wb-fx-glow')).not.toBeNull();
    vi.advanceTimersByTime(7000);
    expect(small.root.querySelector('.wb-fx')).toBeNull();
  });

  it("mounts a canvas's widget once it first shows, keeps it across a design change, and tells it when it's off screen (1.5.2)", async () => {
    const embed = { type: 'media', settings: { a: 1 }, deviceIds: ['sp1'] };
    const ms = [context('tv', [on('tv:onoff')], { parts: [], show: { widget: embed } })];
    const mounted: any[] = [];
    const visible: boolean[] = [];
    const onEmbed = vi.fn((root: HTMLElement, host: HTMLElement, canvas: string, e: object) => {
      mounted.push([canvas, e]);
      root.textContent = 'media';
      return { setVisible: (v: boolean) => visible.push(v) };
    });
    const { w, root } = widget(cxState(ms, { 'tv:onoff': false }), { onEmbed });
    // Not mounted while its canvas isn't shown.
    expect(onEmbed).not.toHaveBeenCalled();
    w.setState(cxState(ms, { 'tv:onoff': true }));
    expect(shown(root)).toEqual(['tv']);
    expect(mounted).toEqual([['tv', embed]]);
    await Promise.resolve(); await Promise.resolve();
    expect(root.querySelector('[data-canvas="tv"] .wb-embed')!.textContent).toBe('media');
    // The same widget after a change elsewhere in the design: kept, not mounted again.
    w.setState(cxState(ms, { 'tv:onoff': true }));
    expect(onEmbed).toHaveBeenCalledTimes(1);
    w.setState(cxState(ms, { 'tv:onoff': false }));
    expect(visible.at(-1)).toBe(false);
    // Without onEmbed (the builder's small widgets), the type's picture stands in.
    const { root: small } = widget(cxState(ms, { 'tv:onoff': true }), { embedPreview: (type: string) => `/p/${type}.png` });
    await Promise.resolve(); await Promise.resolve();
    expect(small.querySelector('.wb-embed img')!.getAttribute('src')).toBe('/p/media.png');
    // Or a promise of one (the builder cuts the picture to the widget first).
    const { root: cut } = widget(cxState(ms, { 'tv:onoff': true }), { embedPreview: async (type: string) => `data:${type}` });
    await Promise.resolve(); await Promise.resolve();
    expect(cut.querySelector('.wb-embed img')!.getAttribute('src')).toBe('data:media');
  });

  it("lets go of a canvas's widget once the design stops showing it: its events and requests reach nothing (1.5.2 review)", async () => {
    vi.useFakeTimers();
    const name = 'mountClockWidget';
    const was = (win as any)[name];
    let inner: any = null;
    const heard = vi.fn();
    (win as any)[name] = (H: any) => {
      inner = H;
      H.on('clock:tick', heard);
      void H.api('GET', '/time-format');
      return {};
    };
    try {
      const embed = { type: 'clock', settings: {}, deviceIds: [] };
      let showing = true;
      const design = () => cxState([context('tv', [on('tv:onoff')], { parts: [], ...(showing ? { show: { widget: embed } } : {}) })], { 'tv:onoff': true });
      const { frame, root } = frameElements();
      const Homey = fakeFrame({ design: { id: 'd' } }, { instance: 'web-home-w1', api: async (method: string, path: string) => (path.startsWith('/state') ? design() : { ok: true }) });
      win.mountCustomWidget(Homey, { root, frame });
      await vi.advanceTimersByTimeAsync(100);
      const calls = () => Homey.api.mock.calls.filter((c: any[]) => c[1] === '/call').length;
      expect(calls()).toBe(1);
      Homey.emit('clock:tick', 1);
      expect(heard).toHaveBeenCalledTimes(1);
      // The design changes: that context shows parts of its own now.
      showing = false;
      Homey.emit('custom:design', { id: 'd' });
      await vi.advanceTimersByTimeAsync(100);
      Homey.emit('clock:tick', 2);
      let answered = false;
      inner.api('GET', '/time-format').then(() => { answered = true; }, () => { answered = true; });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(heard).toHaveBeenCalledTimes(1);
      expect(calls()).toBe(1);
      expect(answered).toBe(false);
    } finally {
      (win as any)[name] = was;
    }
  });

  it("lets go of a canvas's widget that was still loading, or tells it it's off screen, once it's there (1.6.1's review)", async () => {
    const ms = [context('tv', [on('tv:onoff')], { parts: [], show: { widget: { type: 'media', settings: {}, deviceIds: [] } } })];
    for (const [next, want] of [
      [cxState(ms, { 'tv:onoff': false }), [[false], 0]],
      [cxState([context('tv', [on('tv:onoff')])], { 'tv:onoff': true }), [[false], 1]],
      [{ missing: true }, [[false], 1]],
    ] as [object, unknown][]) {
      let loaded!: (ctl: object) => void;
      const visible: boolean[] = [];
      const dispose = vi.fn();
      const { w } = widget(cxState(ms, { 'tv:onoff': true }), { onEmbed: () => new Promise((r) => { loaded = r; }) });
      w.setState(next);
      loaded({ setVisible: (v: boolean) => visible.push(v), dispose });
      await Promise.resolve(); await Promise.resolve();
      expect([visible, dispose.mock.calls.length]).toEqual(want);
    }
  });

  it("stops a removed or emptied design's pictures and lets go of its widgets (1.6.1's review)", async () => {
    vi.useFakeTimers();
    const picture = part('i', 'image', { image: { kind: 'device', device: 'c' }, refresh: 1, fit: 'cover' });
    const embed = { widget: { type: 'clock', settings: {}, deviceIds: [] } };
    for (const next of [{ missing: true }, cxState([], {}, { parts: [] })]) {
      const onImage = vi.fn(async () => ({ data: 'x' }));
      const dispose = vi.fn();
      const { w } = widget(cxState([context('tv', [on('tv:onoff')], { parts: [], show: embed })], { 'tv:onoff': true }, { parts: [picture] }), { onImage, onEmbed: () => ({ dispose }) });
      await vi.advanceTimersByTimeAsync(0);
      expect([onImage.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 0]);
      w.setState(next);
      await vi.advanceTimersByTimeAsync(5 * 60e3);
      expect([onImage.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 1]);
    }
  });

  it("skips a context showing another app's widget where the page can't run one, and says so on Default (1.5.2)", async () => {
    const garden = { type: 'homey:app:com.example.garden:plants', settings: {}, deviceIds: [] };
    const ms = [context('tv', [on('tv:onoff')], { parts: [], show: { widget: garden } })];
    const onEmbed = vi.fn(() => ({}));
    // A Homey dashboard: its trigger holds, yet Default shows.
    const { root } = widget(cxState(ms, { 'tv:onoff': true }), { onEmbed });
    expect(shown(root)).not.toContain('tv');
    expect(onEmbed).not.toHaveBeenCalled();
    // Default showing one says it's for web dashboards, without mounting it.
    const { root: plain } = widget(cxState(ms, { 'tv:onoff': false }, { show: { widget: garden } }), { onEmbed });
    expect(plain.querySelector('.wb-embed-note')!.textContent).toBe('This widget only shows on web dashboards, not in the Homey app.');
    expect(onEmbed).not.toHaveBeenCalled();
    // A web dashboard (`foreign`): it shows, mounted as the app's own.
    const { root: web } = widget(cxState(ms, { 'tv:onoff': true }), { onEmbed, foreign: true });
    expect(shown(web)).toEqual(['tv']);
    expect(onEmbed).toHaveBeenCalledTimes(1);
    // Dashboard Shortcuts the same, though it's the app's own; Web Page shows anywhere.
    const one = (type: string) => [context('tv', [on('tv:onoff')], { parts: [], show: { widget: { type, settings: {}, deviceIds: [] } } })];
    expect(shown(widget(cxState(one('shortcuts'), { 'tv:onoff': true }), { onEmbed }).root)).not.toContain('tv');
    expect(shown(widget(cxState(one('shortcuts'), { 'tv:onoff': true }), { onEmbed, foreign: true }).root)).toEqual(['tv']);
    expect(shown(widget(cxState(one('webpage'), { 'tv:onoff': true }), { onEmbed }).root)).toEqual(['tv']);
  });

  it('takes Homey variables as triggers (yes/no, number, text) and follows their changes live', () => {
    const ms = [
      context('guests', [{ of: { variable: 'v1' }, op: 'is', value: 'on' }]),
      context('many', [{ of: { variable: 'v2' }, op: 'above', value: '3' }]),
      context('away', [{ of: { variable: 'v3' }, op: 'is', value: 'away' }]),
    ];
    const s = cxState(ms, {});
    s.variables = {
      v1: { id: 'v1', name: 'Guests', type: 'boolean', value: false },
      v2: { id: 'v2', name: 'Count', type: 'number', value: 3 },
      v3: { id: 'v3', name: 'Mode', type: 'string', value: 'Home' },
    };
    const { w, root } = widget(s);
    expect(shown(root)).toEqual(['']);
    w.pushVariable({ id: 'v3', value: 'Away' });
    expect(shown(root)).toEqual(['away']);
    w.pushVariable({ id: 'v2', value: 4 });
    expect(shown(root)).toEqual(['many']);
    w.pushVariable({ id: 'v1', value: true });
    expect(shown(root)).toEqual(['guests']);
  });

  it('puts the two highest side by side with side, and one alone, Default or an edited canvas at the full width', () => {
    const ms = [context('tv', [on('tv:onoff')]), context('door', [on('door:alarm_contact')]), context('c', [on('tv:onoff')])];
    const side = (tv: boolean, door: boolean) => cxState(ms, { 'tv:onoff': tv, 'door:alarm_contact': door }, { several: 'side' });
    const { w, root } = widget(side(true, true));
    const row = () => root.querySelector('.wb-canvases')!.classList.contains('wb-side');
    expect(shown(root)).toEqual(['tv', 'door']);
    expect(row()).toBe(true);
    w.showCanvas('tv');
    expect([shown(root), row()]).toEqual([['tv'], false]);
    w.showCanvas(null);
    expect(row()).toBe(true);
    w.setState(side(false, true));
    expect([shown(root), row()]).toEqual([['door'], false]);
    w.setState(side(false, false));
    expect([shown(root), row()]).toEqual([[''], false]);
    w.setState(cxState(ms, { 'tv:onoff': true, 'door:alarm_contact': true }, { several: 'stack' }));
    expect(row()).toBe(false);
  });

  it('holds on any or all conditions, and never on an unavailable device or a Context without conditions', () => {
    const conds = [on('a:onoff'), on('b:onoff')];
    const both = (match: string, a: boolean, b: boolean) => cxState([context('m', conds, { match })], { 'a:onoff': a, 'b:onoff': b });
    const { w, root } = widget(both('any', true, false));
    expect(shown(root)).toEqual(['m']);
    w.setState(both('all', true, false));
    expect(shown(root)).toEqual(['']);
    w.setState(both('all', true, true));
    expect(shown(root)).toEqual(['m']);
    const off = both('any', true, false);
    off.values['a:onoff'].offline = true;
    w.setState(off);
    expect(shown(root)).toEqual(['']);
    w.setState(cxState([context('m', [])], {}));
    expect(shown(root)).toEqual(['']);
    const message = root.querySelector<HTMLElement>('.wb-message');
    expect(!message || message.hidden === true).toBe(true);
  });

  it('stays its time after the trigger stops, then gives way', () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')], { stay: 60 })];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': true }));
    expect(shown(root)).toEqual(['tv']);
    w.setState(cxState(ms, { 'tv:onoff': false }));
    expect(shown(root)).toEqual(['tv']);
    expect(w.contexts().list[0]).toMatchObject({ holds: false, on: true });
    vi.advanceTimersByTime(59e3);
    expect(shown(root)).toEqual(['tv']);
    vi.advanceTimersByTime(2e3);
    expect(shown(root)).toEqual(['']);
  });

  it("goes on with a stay another preview's widget had running (the builder's holdContexts)", () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')], { stay: 60 })];
    const first = widget(cxState(ms, { 'tv:onoff': true }));
    first.w.setState(cxState(ms, { 'tv:onoff': false }));
    vi.advanceTimersByTime(20e3);
    const { at } = first.w.contexts().list[0];
    expect(typeof at).toBe('number');
    // A new widget that never saw the trigger hold: Default, until it's told when it last did.
    const { w, root } = widget(cxState(ms, { 'tv:onoff': false }));
    expect(shown(root)).toEqual(['']);
    expect(w.contexts().list[0].at).toBeUndefined();
    w.holdContexts({ tv: at, gone: at, bad: 'x' });
    expect(shown(root)).toEqual(['tv']);
    expect(Math.round(w.contexts().list[0].left / 1000)).toBe(40);
    vi.advanceTimersByTime(41e3);
    expect(shown(root)).toEqual(['']);
  });

  it("shows or leaves out a context switched by hand, without a stay (the builder's tryContexts)", () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')], { stay: 60 }), context('door', [on('door:onoff')], { stay: 60 })];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': true, 'door:onoff': false }));
    expect(shown(root)).toEqual(['tv']);
    w.tryContexts({ tv: false, door: true });
    expect(shown(root)).toEqual(['door']);
    expect(w.contexts().list.map((m: any) => m.on)).toEqual([false, true]);
    w.tryContexts({ tv: false });
    expect(shown(root)).toEqual(['']);
    w.tryContexts({});
    expect(shown(root)).toEqual(['tv']);
  });

  describe('shows for a set time from when its trigger starts (showFor, 1.6.0)', () => {
    const ms = (o: object = {}) => [context('win', [on('win:alarm_contact')], { showFor: 10, stay: 60, ...o })];
    const push = (w: any, value: boolean, deviceId = 'win') => w.pushValue({ deviceId, capabilityId: 'alarm_contact', value });
    const held = (contexts: object[], vals: Record<string, boolean>, ago: Record<string, number> = {}, offline: string[] = []) => {
      const s = cxState(contexts, vals);
      for (const [k, ms] of Object.entries(ago)) s.values[k].updatedAt = Date.now() - ms;
      for (const k of offline) s.values[k].offline = true;
      return s;
    };
    const W = 'win:alarm_contact';

    it('gives way after it while the trigger still holds, and shows again only when it starts again', () => {
      vi.useFakeTimers();
      const { w, root } = widget(cxState(ms(), { [W]: false }));
      expect(shown(root)).toEqual(['']);
      push(w, true);
      expect(shown(root)).toEqual(['win']);
      expect(w.contexts().list[0]).toMatchObject({ holds: true, on: true, timed: true, left: 10e3 });
      vi.advanceTimersByTime(9e3);
      push(w, true);
      expect(shown(root)).toEqual(['win']);
      vi.advanceTimersByTime(1100);
      expect(shown(root)).toEqual(['']);
      expect(w.contexts().list[0]).toMatchObject({ holds: true, on: false, left: 0 });
      vi.advanceTimersByTime(60e3);
      push(w, false);
      expect(shown(root)).toEqual(['']); // no stay of its own
      push(w, true);
      expect(shown(root)).toEqual(['win']);
    });

    it('shows the whole time when the trigger stops sooner', () => {
      vi.useFakeTimers();
      const { w, root } = widget(cxState(ms(), { [W]: false }));
      push(w, true);
      vi.advanceTimersByTime(1e3);
      push(w, false);
      vi.advanceTimersByTime(8e3);
      expect(shown(root)).toEqual(['win']);
      vi.advanceTimersByTime(1100);
      expect(shown(root)).toEqual(['']);
    });

    it('opened later, shows only the rest of its time', () => {
      vi.useFakeTimers();
      expect(shown(widget(held(ms(), { [W]: true }, { [W]: 3600e3 })).root)).toEqual(['']);
      expect(shown(widget(held(ms(), { [W]: true })).root)).toEqual(['']); // no time known
      const { root } = widget(held(ms(), { [W]: true }, { [W]: 4e3 }));
      expect(shown(root)).toEqual(['win']);
      vi.advanceTimersByTime(6100);
      expect(shown(root)).toEqual(['']);
      // A number is reported again and again while it's above: its time says nothing.
      const s = cxState([context('hot', [{ of: { slot: 't:measure_temperature' }, op: 'above', value: '20' }], { showFor: 10 })], {});
      s.values['t:measure_temperature'] = { ...value('t:measure_temperature', 25), updatedAt: Date.now() - 1e3 };
      expect(shown(widget(s).root)).toEqual(['']);
    });

    it('heard of late (a page that was hidden), counts from when it changed', () => {
      vi.useFakeTimers();
      const { w, root } = widget(cxState(ms(), { [W]: false }));
      w.setState(held(ms(), { [W]: true }, { [W]: 120e3 }));
      expect(shown(root)).toEqual(['']);
      w.setState(cxState(ms(), { [W]: false }));
      w.setState(held(ms(), { [W]: true }, { [W]: 3e3 }));
      expect(shown(root)).toEqual(['win']);
    });

    it("isn't set off by a device that was unavailable and comes back as it was", () => {
      vi.useFakeTimers();
      const { w, root } = widget(cxState(ms(), { [W]: false }));
      push(w, true);
      vi.advanceTimersByTime(11e3);
      w.setState(held(ms(), { [W]: true }, {}, [W]));
      w.setState(held(ms(), { [W]: true }, { [W]: 1e3 }));
      expect(shown(root)).toEqual(['']);
      push(w, false);
      push(w, true);
      expect(shown(root)).toEqual(['win']);
    });

    it("shows each time one of any starts, also while another can't be read (1.6.1's review)", () => {
      vi.useFakeTimers();
      const any = [context('win', [on(W), on('dead:onoff'), { of: { input: 'alert' }, op: 'is', value: 'yes' }], { showFor: 10 })];
      const s: any = held(any, { [W]: false, 'dead:onoff': true }, { [W]: 3600e3 }, ['dead:onoff']);
      s.inputs = { alert: { type: 'yesno' } };
      const { w, root } = widget(s);
      const seen: unknown[] = [];
      for (let i = 0; i < 3; i++) {
        push(w, true); seen.push(shown(root)); vi.advanceTimersByTime(60e3);
        push(w, false); seen.push(shown(root)); vi.advanceTimersByTime(60e3);
      }
      expect(seen).toEqual([['win'], [''], ['win'], [''], ['win'], ['']]);
    });

    it('with all of several conditions, starts with the last of them', () => {
      vi.useFakeTimers();
      const both = [context('win', [on(W), on('door:alarm_contact')], { showFor: 10, match: 'all' })];
      const { w, root } = widget(held(both, { [W]: true, 'door:alarm_contact': false }, { [W]: 3600e3 }));
      expect(shown(root)).toEqual(['']);
      push(w, true, 'door');
      expect(shown(root)).toEqual(['win']);
    });

    it("gives way to the next context that's met, and a touch keeps it", () => {
      vi.useFakeTimers();
      const two = [...ms(), context('tv', [on('tv:onoff')])];
      const { w, root } = widget(cxState(two, { [W]: false, 'tv:onoff': true }));
      push(w, true);
      expect(shown(root)).toEqual(['win']);
      vi.advanceTimersByTime(8e3);
      root.dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(8e3);
      expect(shown(root)).toEqual(['win']);
      vi.advanceTimersByTime(2100);
      expect(shown(root)).toEqual(['tv']);
    });

    it("in the builder, a value tried starts it now, and the next preview's widget goes on with it", () => {
      vi.useFakeTimers();
      const open = held(ms(), { [W]: true }, { [W]: 3600e3 });
      const first = widget(held(ms(), { [W]: false }, { [W]: 3600e3 }), { preview: true });
      first.w.setState(open);
      expect(shown(first.root)).toEqual(['win']);
      vi.advanceTimersByTime(4e3);
      const { w, root } = widget(open, { preview: true });
      w.holdContexts({ win: first.w.contexts().list[0].at });
      expect(shown(root)).toEqual(['win']);
      expect(w.contexts().list[0].left).toBe(6e3);
    });
  });

  it('keeps what shows for 10 s after a touch', () => {
    vi.useFakeTimers();
    const ms = [context('tv', [on('tv:onoff')])];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': true }));
    root.dispatchEvent(new Event('pointerdown'));
    w.setState(cxState(ms, { 'tv:onoff': false }));
    expect(shown(root)).toEqual(['tv']);
    vi.advanceTimersByTime(10.1e3);
    expect(shown(root)).toEqual(['']);
  });

  it("shows the builder's pick whatever the triggers say, and lets them choose again with null", () => {
    const ms = [context('tv', [on('tv:onoff')])];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': false }), { preview: true });
    w.showCanvas('tv');
    expect(shown(root)).toEqual(['tv']);
    // What the bar marks Now is still the triggers'.
    expect(w.contexts().shown).toEqual(['']);
    w.showCanvas('');
    expect(shown(root)).toEqual(['']);
    w.showCanvas(null);
    expect(shown(root)).toEqual(['']);
  });

  it("builds only the builder's pick when it's picked first, its triggers still read, and the others when they're asked for", () => {
    const ms = [context('tv', [on('tv:onoff')], { parts: [tile('a', 0, 3)] }), context('door', [on('door:onoff')], { parts: [tile('b', 0, 3)] })];
    const root = document.createElement('div');
    document.body.append(root);
    const w = win.createCustomWidget(root, { preview: true });
    const built = () => [...root.querySelectorAll<HTMLElement>('.wb-canvases [data-part]')].map(n => n.dataset.part);
    w.showCanvas('door');
    w.setState(cxState(ms, { 'tv:onoff': true, 'door:onoff': false }));
    expect(built()).toEqual(['b']);
    expect(shown(root)).toEqual(['door']);
    expect(w.contexts().shown).toEqual(['tv']);
    w.showCanvas('tv');
    expect(built()).toEqual(['a']);
    w.showCanvas(null);
    expect(built()).toEqual(expect.arrayContaining(['a', 'b']));
    expect(shown(root)).toEqual(['tv']);
  });

  it('is as tall as the tallest canvas unless it fits what it shows', () => {
    const ms = [context('tv', [on('tv:onoff')], { parts: [tile('big', 0, 10)] })];
    const { w, root } = widget(cxState(ms, { 'tv:onoff': false }));
    const box = root.querySelector<HTMLElement>('.wb-canvases')!;
    expect(box.style.minHeight).toBe(`${10 * 16 + 9 * 8}px`);
    w.setState(cxState(ms, { 'tv:onoff': false }, { height: 'fit' }));
    expect(box.style.minHeight).toBe('');
  });

  it('reports no height when it fits and an empty Default shows', () => {
    const heights: number[] = [];
    const s = cxState([context('tv', [on('tv:onoff')])], { 'tv:onoff': false }, { height: 'fit' });
    s.design.parts = [];
    widget(s, { onHeight: (h: number) => heights.push(h) });
    expect(heights.at(-1)).toBe(0);
  });

  it('tells its height again when a context comes back after nothing showed', () => {
    const heights: number[] = [];
    const root = document.createElement('div');
    root.getBoundingClientRect = () => ({ height: shown(root).includes('tv') ? 64 : 0 }) as DOMRect;
    const w = win.createCustomWidget(root, { onHeight: (h: number) => heights.push(h) });
    const s = cxState([context('tv', [on('tv:onoff')])], { 'tv:onoff': true }, { height: 'fit' });
    s.design.parts = [];
    w.setState(s);
    for (const v of [false, true]) w.pushValue({ deviceId: 'tv', capabilityId: 'onoff', value: v });
    expect(heights).toEqual([64, 0, 64]);
  });

  it('stays from when its trigger stops, however long nothing was drawn before', () => {
    vi.useFakeTimers();
    const { w, root } = widget(cxState([context('tv', [on('tv:onoff')], { stay: 60 })], { 'tv:onoff': true }));
    vi.advanceTimersByTime(4 * 60e3);
    w.pushValue({ deviceId: 'tv', capabilityId: 'onoff', value: false });
    expect(shown(root)).toEqual(['tv']);
    vi.advanceTimersByTime(59e3);
    expect(shown(root)).toEqual(['tv']);
    vi.advanceTimersByTime(2e3);
    expect(shown(root)).toEqual(['']);
  });

  it('follows a trigger that reads a time since as the minutes pass', () => {
    vi.useFakeTimers();
    const s = cxState([context('m', [{ of: { part: 'c' }, op: 'above', value: '2' }])], { 'door:alarm_contact': true });
    s.design.parts.push(part('c', 'calc', { op: 'since', inputs: [{ slot: 'door:alarm_contact' }] }));
    s.values['door:alarm_contact'].updatedAt = Date.now();
    const { root } = widget(s);
    expect(shown(root)).toEqual(['']);
    vi.advanceTimersByTime(4.5 * 60e3);
    expect(shown(root)).toEqual(['m']);
  });

  it('keeps room for the two tallest contexts when two show above each other', () => {
    const ms = [6, 3, 6].map((h, i) => context(`c${i}`, [on('tv:onoff')], { parts: [tile(`p${i}`, 0, h)] }));
    const { root } = widget(cxState(ms, { 'tv:onoff': false }, { several: 'stack' }));
    expect(root.querySelector<HTMLElement>('.wb-canvases')!.style.minHeight).toBe(`${136 + 8 + 136}px`);
  });

  it('says an empty design is empty on every read, also one emptied after it was drawn', () => {
    const { w, root } = widget(state([tile('a')]));
    const empty = () => { const s: any = state([]); s.design.updatedAt = 2; return s; };
    for (let i = 0; i < 3; i++) {
      w.setState(empty());
      expect(root.querySelector<HTMLElement>('.wb-message')!.hidden).toBe(false);
      expect(root.querySelector<HTMLElement>('.wb-canvases')!.hidden).toBe(true);
    }
  });
});

describe('HTML (1.5.1)', () => {
  const frameOf = (node: HTMLElement) => node.querySelector('iframe')!;
  afterEach(() => document.documentElement.classList.remove('homey-dark-mode'));

  it('draws the snippet in a frame that allows nothing, after a policy without scripts', () => {
    const { at } = widget(state([part('h', 'html', { html: '<script>bad()</script><b>Hi</b>', style: 'none', name: 'Fun' })]));
    const f = frameOf(at('h'));
    expect(f.getAttribute('sandbox')).toBe('');
    expect(f.getAttribute('referrerpolicy')).toBe('no-referrer');
    const doc = f.srcdoc;
    const policy = /Content-Security-Policy" content="([^"]+)"/.exec(doc)!;
    expect(policy[1]).toContain("default-src 'none'");
    expect(policy[1]).not.toContain('script-src');
    expect(doc.indexOf('<b>Hi</b>')).toBeGreaterThan(policy.index);
    expect(at('h').querySelector('script, b')).toBeNull(); // nothing of it in the widget's own page
    expect(win.customHtmlDoc('', { dark: true, ink: 'red}</style><script>', font: 'x' })).not.toContain('<script');
  });

  it('keeps its page through values and refreshes (its animations go on), and draws it again for dark mode', async () => {
    const s = () => state([part('h', 'html', { html: '<b>Hi</b>', rules: [{ op: 'is', value: 'on', look: 'hide', of: { slot: 'a:onoff' } }] })], [value('a:onoff', false, { type: 'boolean', units: null })]);
    const { w, at } = widget(s());
    const f = frameOf(at('h'));
    const set = vi.spyOn(f, 'srcdoc', 'set');
    w.setState(s());
    w.pushValue({ deviceId: 'a', capabilityId: 'onoff', value: true });
    expect(at('h').classList.contains('wb-hidden')).toBe(true);
    expect(frameOf(at('h'))).toBe(f);
    expect(set).not.toHaveBeenCalled();
    document.documentElement.classList.add('homey-dark-mode');
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(set.mock.calls[0][0]).toContain('<html class="dark">');
  });

  it('does what a tap says, and without a snippet shows only in the builder', async () => {
    const onAction = vi.fn(async () => {});
    const { at } = widget(state([part('h', 'html', { html: 'x', press: 'tap', actions: [{ do: 'set', slot: 'a:onoff', value: 'toggle' }] }), part('e', 'html', { html: '' })]), { onAction });
    at('h').click();
    await vi.waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect(at('e').childElementCount).toBe(0);
    document.body.innerHTML = '';
    expect(widget(state([part('e', 'html', { html: '' })]), { preview: true }).at('e').textContent).toBe('HTML');
  });
});

describe('JSON feeds (2026-12-15)', () => {
  const feeds = (values: object, extra: object = {}) => ({ wx: { at: 1, values, ...extra } });

  it("joins an item's path as lib/jsonFeeds.ts does", async () => {
    const { itemPath } = await import('../lib/jsonFeeds.js');
    for (const [list, i, within] of [['forecast', 2, 'high'], ['', 0, 'name'], ['a.b', 1, ''], ['x', 3, '[0].y'], ['x', 0, '["a b"]'],
      // An object's item by its key, and `~` (its key) within it (1.6.0).
      ['sites', 'a.example.com', ''], ['sites', 'a.example.com', '~'], ['sites', 'plain', 'n'], ['', 'plain', '~'], ['', 'a b', '[0]'], ['s', '$k', 'x']] as const) {
      expect(win.customFeedItemPath(list, i, within)).toBe(itemPath(list, i, within));
    }
  });

  it("shows a feed's value in a text, a rule reads it, and one never read is missing", () => {
    const s = state([
      part('t', 'text', { text: 'Now {1}°', refs: [{ feed: 'wx', path: 'current.temp' }], rules: [{ op: 'above', value: '20', look: 'red', of: { feed: 'wx', path: 'current.temp' } }] }),
      part('s', 'text', { text: '{1}', refs: [{ feed: 'wx', path: 'current.station' }] }),
    ], [], { feeds: feeds({ 'current.temp': 21.5, 'current.station': 'Solbakken' }), feedIds: ['wx'] });
    const { w, at } = widget(s);
    expect(at('t').textContent).toContain('Now 21.5°');
    expect(at('t').classList.contains('wb-colored')).toBe(true);
    expect(at('s').textContent).toBe('Solbakken');
    expect([w.readsFeed('wx'), w.readsFeed('other')]).toEqual([true, false]);
    w.setState(state(s.design.parts, [], { feeds: { wx: { at: null, error: 'fetch', values: {} } } }));
    expect(at('t').textContent).toContain('Now –°');
  });

  it("lists a feed's items with their names and values, filtered by its test, without a device's glyph", () => {
    const s = state([part('l', 'repeat', { feed: 'wx', path: 'forecast', test: { op: 'above', value: '0' } })], [], {
      feedItems: { l: [{ name: 'Mon', value: 1 }, { name: 'Tue', value: 2 }, { name: 'Wed', value: -1 }] },
    });
    const { at } = widget(s);
    const rows = [...at('l').querySelectorAll('.wb-rep-item')];
    expect(rows.map(r => [r.querySelector('.wb-rep-name')!.textContent, r.querySelector('.wb-rep-value')!.textContent])).toEqual([['Mon', '1'], ['Tue', '2']]);
    expect(at('l').querySelector('.wb-glyph')).toBeNull();
  });

  it("repeats a ready-made once per item, each reading its own item's values", () => {
    const ready = part('c', 'text', { text: '{1}: {2}', refs: [{ feed: '@', path: 'day' }, { feed: '@', path: 'high' }] });
    const s = state([part('e', 'each', { feed: 'wx', path: 'forecast', at: { x: 0, y: 0, w: 12, h: 6 } })], [], {
      each: { e: { part: ready, devices: ['#0', '#1'] } },
      feeds: feeds({ 'forecast[0].day': 'Mon', 'forecast[0].high': 6, 'forecast[1].day': 'Tue', 'forecast[1].high': 8 }),
    });
    const { at } = widget(s);
    expect([...at('e').querySelectorAll('.wb-each-item')].map(x => x.textContent)).toEqual(['Mon: 6', 'Tue: 8']);
  });

  it("repeats a ready-made once per entry of an object, its key without an ending (1.6.0, the user's ask)", () => {
    const ready = part('c', 'text', { text: '{1}: {2}', refs: [{ feed: '@', path: '~', strip: '.example.com' }, { feed: '@', path: '' }] });
    const s = state([part('e', 'each', { feed: 'wx', path: 'sites', at: { x: 0, y: 0, w: 12, h: 6 } })], [], {
      each: { e: { part: ready, devices: ['#0', '#1'], keys: ['art.example.com', 'example.com'] } },
      feeds: feeds({ 'sites["art.example.com"]~': 'art.example.com', 'sites["art.example.com"]': 3, 'sites["example.com"]~': 'example.com', 'sites["example.com"]': 0 }),
    });
    const { at } = widget(s);
    // An ending is cut only where there's more before it: example.com stays whole.
    expect([...at('e').querySelectorAll('.wb-each-item')].map(x => x.textContent)).toEqual(['art: 3', 'example.com: 0']);
  });
});
