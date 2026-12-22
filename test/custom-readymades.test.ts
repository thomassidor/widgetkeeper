import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readDesign } from '../lib/customDesigns.js';
import { runFile } from './helpers/loadWidget.js';

// settings/dashboard-readymades.js as the page loads it: the Widget Builder's built-in ready-mades.
const win: any = {};
runFile('settings/dashboard-readymades.js', { window: win });
const { TILES, WIDGETS, tileParts, widgetParts, capMatches } = win.WidgetkeeperReadyMades;

const EN = JSON.parse(readFileSync('locales/en.json', 'utf8'));
let n = 0;
const partId = () => `p${String(++n).padStart(7, '0')}`;
const cap = (id: string, type = 'number', title = id) => ({ id, type, title });
/** A made-up house with every capability the ready-mades ask for, as `/web/values` lists it. */
const DEVICES = [
  { id: 'lamp', name: 'Lamp', caps: [cap('onoff', 'boolean'), cap('dim')] },
  { id: 'lamp2', name: 'Lamp 2', caps: [cap('onoff', 'boolean')] },
  { id: 'blind', name: 'Blind', caps: [cap('windowcoverings_set')] },
  { id: 'sonos', name: 'Sonos', caps: [cap('speaker_playing', 'boolean'), cap('speaker_next', 'boolean'), cap('speaker_track', 'string'), cap('speaker_artist', 'string'), cap('volume_set')] },
  { id: 'lock', name: 'Front door', caps: [cap('locked', 'boolean')] },
  { id: 'pir', name: 'Hall', caps: [cap('alarm_motion', 'boolean'), cap('measure_battery')] },
  { id: 'air', name: 'Air', caps: [cap('measure_temperature'), cap('measure_humidity'), cap('measure_co2'), cap('measure_battery')] },
  { id: 'trv', name: 'Radiator', caps: [cap('target_temperature'), cap('measure_temperature')] },
  { id: 'meter', name: 'Meter', caps: [cap('measure_power'), cap('meter_power')] },
];
/** What the builder asks for each widget's `ask`, answered from the house. */
function contextFor(r: any) {
  const ask = r.ask || {};
  const ctx: any = { partId, t: (k: string) => `[${k}]`, w: (ns: string, k: string) => (EN as any)[ns]?.[k] ?? '', name: r.id, devices: DEVICES };
  if (ask.caps || ask.number) {
    const dev = DEVICES.find(d => d.caps.some(c => (ask.number ? c.type === 'number' : capMatches(c.id, ask.caps))))!;
    const c = dev.caps.find(x => (ask.number ? x.type === 'number' : capMatches(x.id, ask.caps)))!;
    Object.assign(ctx, { dev, slot: `${dev.id}:${c.id}` });
    if (ask.second) ctx.second = 'meter:meter_power';
  }
  if (ask.devices) ctx.group = DEVICES.filter(d => d.caps.some(c => capMatches(c.id, ask.devices))).map(d => ({ ...d, caps: d.caps.map((c, i) => ({ ...c, value: 50 - i })) }));
  if (ask.variable) ctx.variable = { id: 'var1', name: 'Mode', type: 'boolean' };
  if (ask.flow) ctx.flow = { id: 'flow:abc', name: 'Good night' };
  if (ask.image) ctx.image = { id: 'cam', name: 'Garden' };
  if (ask.dashboard) ctx.dashboard = { id: 'home', name: 'Home' };
  if (ask.input) Object.assign(ctx, { input: 'in000001', inputName: 'Plants' });
  return ctx;
}
/** The container the builder adds a ready-made in (settings/dashboard-builder.js' placeKids()). */
const boxOf = (kids: any[], own: any = {}) => ({
  id: partId(), kind: 'container', name: 'Ready', color: null, icon: null, style: 'tile', rules: [],
  mode: 'free', background: { kind: 'none' }, parts: kids, at: { x: 0, y: 0, w: 12, h: 6 }, ...own,
});
/** The design read back as the app keeps it. */
const readBack = (box: any) => readDesign({ id: 'd', name: 'D', grid: 12, parts: [box] })!.parts[0];

describe('Widget Builder: built-in ready-mades', () => {
  it('builds every tile, kept whole by the design reader', () => {
    for (const r of TILES) {
      const box = boxOf(tileParts(r.id, r.value ? 'air:measure_temperature' : r.id === 'flowvalue' ? 'in000001' : '', 'air:measure_humidity', partId, 'Flow value'));
      expect(readBack(box), r.id).toMatchObject(JSON.parse(JSON.stringify(box)));
    }
  });

  it('builds every normal widget recreated, kept whole by the design reader', () => {
    for (const r of WIDGETS) {
      const made = widgetParts(r.id, contextFor(r));
      const box = boxOf(made.kids, made.box);
      if (made.h !== undefined) expect(made.h, r.id).toBeGreaterThan(1);
      const read = readBack(box);
      expect(read, r.id).toMatchObject(JSON.parse(JSON.stringify(box)));
      if (r.id !== 'spacer' && r.id !== 'stack') expect(made.kids.length, r.id).toBeGreaterThan(0);
    }
  });

  it('has one for each normal widget but those needing a source or chart type of their own', () => {
    const made = WIDGETS.map((r: any) => r.id).sort();
    expect(new Set(made).size).toBe(made.length);
    const left = ['adaptive', 'calendar', 'custom', 'dailyrange', 'devicepanel', 'electricity', 'lightrooms', 'heatmap', 'keypad', 'moods', 'popups', 'pollen', 'price', 'scatter', 'stacked', 'timeline', 'timers', 'totals', 'typicalday', 'weather', 'webpage'];
    const all = readdirSync('widgets').filter(id => existsSync(`widgets/${id}/widget.compose.json`)).sort();
    expect([...made, ...left].sort()).toEqual(all);
  });

  it('fills a widget from the picked device, in the widget\'s own words', () => {
    const plain = widgetParts('lights', { ...contextFor({ ask: {} }), dev: DEVICES[1], slot: 'lamp2:onoff' });
    expect(plain.kids.map((k: any) => k.kind)).toEqual(['icon', 'text']);
    expect(plain.box.actions).toEqual([{ do: 'set', slot: 'lamp2:onoff', value: 'toggle' }]);
    const combined = widgetParts('combined', { ...contextFor({ ask: {} }), dev: DEVICES[6], slot: 'air:measure_battery' });
    expect(combined.kids[0].inputs).toEqual([{ slot: 'air:measure_battery' }, { slot: 'pir:measure_battery' }]);
    const room = widgetParts('roomhealth', { ...contextFor({ ask: {} }), dev: DEVICES[7], slot: 'trv:measure_temperature' });
    expect(room.kids.filter((k: any) => k.kind === 'icon')).toHaveLength(1);
    const lock = widgetParts('locks', { ...contextFor({ ask: {} }), dev: DEVICES[4], slot: 'lock:locked' });
    expect(lock.kids.map((k: any) => k.text).filter((x: string) => x && !x.includes('{'))).toEqual(['Locked', 'Unlocked', 'Lock']);
    const group = widgetParts('groupaction', { ...contextFor({ ask: {} }), group: DEVICES.slice(0, 2) });
    expect(group.kids.map((k: any) => k.text)).toContain('{1} of 2 on');
  });

  it('types its numbers in the unit shown: °F, and per cent for a value Homey keeps as 0–1', () => {
    const caps = [
      { ...cap('target_temperature'), units: '°C', min: 5, max: 30 }, { ...cap('measure_temperature'), units: '°C', min: -10, max: 40 },
      { ...cap('dim'), units: '%', min: 0, max: 1 }, { ...cap('windowcoverings_set'), units: '%', min: 0, max: 1 },
    ];
    const dev = { id: 'x', name: 'X', caps };
    const made = (id: string, capability: string, scale?: string) => widgetParts(id, { ...contextFor({ ask: {} }), devices: [dev], dev, slot: `x:${capability}`, scale });
    const choices = (scale?: string) => made('thermostat', 'target_temperature', scale).kids.find((k: any) => k.kind === 'choice').choices.map((c: any) => `${c.value} ${c.label}`);
    expect(choices('f')).toEqual(['64 64°', '70 70°', '74 74°']);
    expect(choices('c')).toEqual(['18 18°', '21 21°', '23 23°']);
    expect(choices()).toEqual(choices('c'));
    const comfort = (scale: string) => made('roomhealth', 'measure_temperature', scale).kids.flatMap((k: any) => k.rules).filter((r: any) => r.look === 'orange').map((r: any) => `${r.op} ${r.value}`);
    expect(new Set(comfort('f'))).toEqual(new Set(['below 64', 'above 75']));
    expect(new Set(comfort('c'))).toEqual(new Set(['below 18', 'above 24']));
    const texts = (m: any) => m.kids.filter((k: any) => k.kind === 'text').map((k: any) => k.text);
    expect(texts(made('valuematrix', 'measure_temperature', 'f'))).toContain('°F');
    const gauge = (capability: string, scale: string) => {
      const { kids } = made('gauge', capability, scale);
      const bar = kids.find((k: any) => k.kind === 'bar');
      return [bar.min, bar.max, ...texts({ kids }).slice(-2)];
    };
    expect(gauge('dim', 'c')).toEqual([0, 100, '0', '100']);
    expect(gauge('measure_temperature', 'f')).toEqual([14, 104, '14', '104']);
    expect(gauge('measure_temperature', 'c')).toEqual([-10, 40, '-10', '40']);
    expect(made('curtains', 'windowcoverings_set', 'c').kids.flatMap((k: any) => k.actions || []).map((a: any) => a.value)).toEqual(['100', '0']);
  });

  it('matches capabilities by id, sub-id and prefix', () => {
    expect(capMatches('measure_temperature.room', ['measure_temperature'])).toBe(true);
    expect(capMatches('measure_temperature_x', ['measure_temperature'])).toBe(false);
    expect(capMatches('alarm_contact', ['alarm_'])).toBe(true);
    expect(capMatches('anything', [''])).toBe(true);
  });
});
