/*
 * The Widget Builder's built-in ready-mades (`.claude/rules/widgets/custom.md`, *Ready-made*): what the library's
 * Ready-made tab adds, each a free-form container of primitives. Two kinds:
 *   - `TILES`: the tiles that were components of their own until 2026-11-22 (Value, Chart, Gauge …), `tileParts()`.
 *   - `WIDGETS` (2026-11-30, the user's ask: the normal widgets recreated from the components, to ship with the
 *     builder): one per normal widget the components can show, named by that widget (its manifest name, so every
 *     language has it) and listed under its Add widget group. `widgetParts()`.
 * Plain data and functions, no page state, so the tests build every one and read it back through `readDesign()`
 * (test/custom-readymades.test.ts). Loaded before settings/dashboard-builder.js; puts `WidgetkeeperReadyMades` on window.
 */
(function () {
  'use strict';

  /** A box in per cent of the ready-made's free-form container, to one decimal as the app keeps it. */
  const r1 = v => Math.round(v * 10) / 10;
  const at = (x, y, w, h) => ({ x: r1(x), y: r1(y), w: r1(w), h: r1(h) });

  /**
   * The tiles (sizes in guide cells, 64 px; the builder multiplies them). `value`: asks for a device value first,
   * `second` a second one.
   */
  const TILES = [
    { id: 'value', glyph: 'thermometer', w: 2, h: 1, value: true },
    { id: 'value2', glyph: 'thermometer', w: 2, h: 1, value: true, second: true },
    { id: 'chart', glyph: 'chart', w: 2, h: 1, value: true },
    { id: 'gauge', glyph: 'gauge', w: 2, h: 2, value: true },
    { id: 'level', glyph: 'battery', w: 2, h: 1, value: true },
    { id: 'status', glyph: 'shieldcheck', w: 2, h: 1, value: true },
    { id: 'slider', glyph: 'slider', w: 4, h: 1, value: true },
    { id: 'trend', glyph: 'trend', w: 2, h: 1, value: true },
    { id: 'clock', glyph: 'clock', w: 2, h: 1 },
    { id: 'flowvalue', glyph: 'bolt', w: 2, h: 1 },
  ];

  /** A part maker for one ready-made: `base(kind, place, fields)` with a new id from `partId()`. */
  function maker(partId) {
    /** @returns {any} */
    const base = (kind, place, o = {}) => ({ id: partId(), kind, name: '', color: null, icon: null, style: 'none', rules: [], at: place, ...o });
    const value = (slot, place, o = {}) => base('text', place, { text: '{1}', refs: [{ slot }], size: 'small', weight: 'bold', align: 'right', ...o });
    const label = (slot, place, o = {}) => base('text', place, { text: '{1}', refs: [{ slot, show: 'name' }], size: 'small', weight: 'bold', align: 'left', overflow: 'ellipsis', ...o });
    const words = (text, place, o = {}) => base('text', place, { text, size: 'small', weight: 'bold', align: 'left', overflow: 'ellipsis', ...o });
    return { base, value, label, words };
  }

  /**
   * A tile's parts, for `slot` (a device value) where it needs one, with the looks of the normal widgets: Device
   * Values' tile (the icon and the value 14 bold on its top row, the name 14 bold under it, a second value 14 muted at
   * its end), Sparklines' tile, Chart · Gauge's dial (its number 32 bold, the units 17), a 6 px level bar, Light
   * Controls' tile (the icon and name over the bar), Notes' Default text for a Flow's value (`flowName` its label).
   */
  function tileParts(id, slot, second, partId, flowName) {
    const { base, value, label } = maker(partId);
    // Device Values' compact tile: a 20 px row of the icon and the value, then the name's row.
    const low = at(0, 58, 100, 42);
    switch (id) {
      case 'value': return [base('icon', at(0, 0, 14, 42), { slot }), value(slot, at(16, 0, 84, 42)), label(slot, low)];
      case 'value2': return [
        base('icon', at(0, 0, 14, 42), { slot }), value(slot, at(16, 0, 84, 42)), label(slot, at(0, 58, 62, 42)),
        base('text', at(62, 58, 38, 42), { text: '{1}', refs: [{ slot: second || slot }], size: 'small', align: 'right', muted: true, overflow: 'ellipsis' }),
      ];
      case 'chart': return [base('icon', at(0, 0, 14, 42), { slot }), label(slot, at(16, 0, 44, 42)), value(slot, at(60, 0, 40, 42)), base('sparkline', at(0, 50, 100, 50), { slot, span: '24h' })];
      case 'gauge': return [
        base('arc', at(0, 0, 100, 82), { src: { slot } }),
        value(slot, at(0, 32, 100, 28), { size: 'large', weight: undefined, align: 'center' }),
        label(slot, at(0, 82, 100, 18), { align: 'center', weight: undefined }),
      ];
      case 'level': return [label(slot, at(0, 0, 60, 50)), value(slot, at(60, 0, 40, 50)), base('bar', at(0, 60, 100, 40), { src: { slot } })];
      case 'status': return [
        base('shape', at(0, 30, 8, 40), { shape: 'circle', background: { kind: 'none' }, opacity: 100, rules: [{ op: 'is', value: 'on', look: 'green', of: { slot } }] }),
        label(slot, at(12, 0, 88, 100)),
      ];
      // Light Controls' tile: the icon, the name and its value over the bar.
      case 'slider': return [
        base('icon', at(0, 0, 7, 46), { slot }), label(slot, at(9, 0, 66, 46)), value(slot, at(75, 0, 25, 46), { weight: undefined }),
        base('slider', at(0, 50, 100, 50), { slot }),
      ];
      case 'trend': {
        const calc = base('calc', at(86, 0, 14, 25), { inputs: [{ slot }], op: 'change', span: '24h', units: '' });
        const of = { part: calc.id };
        return [
          calc,
          base('icon', at(0, 0, 14, 42), { icon: 'right', rules: [{ op: 'above', value: '0', look: 'same', icon: 'up', of }, { op: 'below', value: '0', look: 'same', icon: 'down', of }] }),
          base('text', at(16, 0, 84, 42), { text: '{1}', refs: [of], size: 'small', weight: 'bold', align: 'right' }),
          base('text', at(0, 58, 100, 42), { text: '{1} · {2}', refs: [{ slot, show: 'name' }, { slot }], size: 'small', weight: 'bold', align: 'left', overflow: 'ellipsis' }),
        ];
      }
      case 'clock': return [base('text', at(0, 0, 100, 100), { text: '{1}', refs: [{ time: 'clock' }], size: 'display', align: 'center' })];
      case 'flowvalue': return [
        base('icon', at(0, 0, 14, 42), { icon: 'bolt' }),
        base('text', at(16, 0, 84, 42), { text: '–', size: 'small', weight: 'bold', align: 'right', ...(slot ? { bind: { text: slot } } : {}) }),
        base('text', low, { text: flowName || '', size: 'small', weight: 'bold', overflow: 'ellipsis' }),
      ];
      default: return [];
    }
  }

  /**
   * The normal widgets, recreated. `ask` is what the builder asks for before adding one:
   *   - `caps`: a device with one of these capabilities (a trailing `_` takes any capability starting with it; a
   *     capability's sub-ids, `measure_temperature.room`, count as it), picked by that value; `number` any number.
   *   - `devices`: several devices with one of `caps` (at most `max`).
   *   - `variable`, `flow`, `image` (a device with a picture), `dashboard` (a web dashboard), `input` (a new Flow
   *     input of that type, named after the widget), `second` (another device value after the first).
   * Sizes in guide cells, as the tiles'. Left out, as they need a service of their own the components have no source
   * for, or a chart type the Chart doesn't draw (the custom note's *Gaps against the normal widgets*): Energy Price
   * Strip, Weather Forecast, Pollen and UV, Insights Heatmap, Timers, Popups, Keypad, Web Page, Chart · Totals,
   * Chart · Scatter, Chart · Daily Profile, Chart · Timeline, Chart · Stacked, and the Widget Builder itself.
   */
  const WIDGETS = [
    // Lights and control
    { id: 'curtains', glyph: 'blinds', w: 4, h: 1, ask: { caps: ['windowcoverings_set'] } },
    { id: 'groupaction', glyph: 'power', w: 4, h: 1, ask: { devices: ['onoff'], max: 6 } },
    { id: 'lightrooms', glyph: 'lamp', w: 4, h: 4 },
    { id: 'lights', glyph: 'bulb', w: 4, h: 1, ask: { caps: ['dim', 'onoff'] } },
    { id: 'media', glyph: 'music', w: 4, h: 2, ask: { caps: ['speaker_playing'] } },
    { id: 'quickactions', glyph: 'power', w: 2, h: 1, ask: { caps: ['onoff'] } },
    // Security and sensors
    { id: 'cameras', glyph: 'camera', w: 4, h: 3, ask: { image: true } },
    { id: 'locks', glyph: 'lock', w: 2, h: 1, ask: { caps: ['locked'] } },
    { id: 'sensoralarms', glyph: 'shieldalert', w: 2, h: 1, ask: { caps: ['alarm_'] } },
    { id: 'sensordots', glyph: 'eye', w: 4, h: 3 },
    // Climate
    { id: 'roomhealth', glyph: 'heartpulse', w: 2, h: 2, ask: { caps: ['measure_temperature', 'measure_humidity', 'measure_co2'] } },
    { id: 'thermostat', glyph: 'thermometer', w: 4, h: 2, ask: { caps: ['target_temperature'] } },
    // Energy: the live power and its day; the prices have no source in the builder.
    { id: 'electricity', glyph: 'bolt', w: 4, h: 2, ask: { caps: ['measure_power'] } },
    // Values
    { id: 'battery', glyph: 'battery', w: 4, h: 4 },
    { id: 'combined', glyph: 'thermometer', w: 4, h: 1, ask: { number: true } },
    { id: 'sparklines', glyph: 'pulse', w: 2, h: 1, ask: { number: true } },
    { id: 'valueboard', glyph: 'gauge', w: 4, h: 2, ask: { number: true } },
    { id: 'valuematrix', glyph: 'list', w: 4, h: 1, ask: { number: true } },
    { id: 'values', glyph: 'thermometer', w: 2, h: 1, ask: { caps: [''] } },
    // Charts
    { id: 'charts', glyph: 'chart', w: 4, h: 2, ask: { number: true } },
    { id: 'compare', glyph: 'list', w: 4, h: 3, ask: { number: true } },
    { id: 'dailyrange', glyph: 'progress', w: 4, h: 1, ask: { number: true } },
    { id: 'gauge', glyph: 'gauge', w: 2, h: 2, ask: { number: true } },
    { id: 'lines', glyph: 'chart', w: 4, h: 2, ask: { number: true, second: true } },
    // Flows and variables
    { id: 'flows', glyph: 'play', w: 4, h: 1, ask: { flow: true } },
    { id: 'flowtiles', glyph: 'bolt', w: 2, h: 1, ask: { input: 'text' } },
    { id: 'variables', glyph: 'variable', w: 4, h: 1, ask: { variable: true } },
    { id: 'varpresets', glyph: 'radio', w: 4, h: 1, ask: { variable: true } },
    // Time and notes
    { id: 'clock', glyph: 'clock', w: 4, h: 2 },
    { id: 'dayssince', glyph: 'calendar', w: 4, h: 1, ask: { input: 'text' } },
    { id: 'textline', glyph: 'type', w: 4, h: 2 },
    // Layout
    { id: 'shortcuts', glyph: 'dashboard', w: 4, h: 1, ask: { dashboard: true } },
    { id: 'spacer', glyph: 'square', w: 4, h: 1 },
    { id: 'stack', glyph: 'stack', w: 4, h: 3, top: true },
  ];

  /** Whether a capability id is one of `caps` (a trailing `_` a prefix; a sub-id counts as its base; `''` any). */
  function capMatches(id, caps) {
    return caps.some(c => c === '' || (c.endsWith('_') ? id.startsWith(c) : id === c || id.startsWith(`${c}.`)));
  }

  /**
   * A widget's ready-made: `{kids, box?, select?}`, the container's own fields in `box` (its style, a tap's actions,
   * rules on a value, a pages container's mode) and the part to select after adding it (`select`, an index into
   * `kids`). `ctx`: `partId()`, `t(key)` (the page's strings), `name` (the widget's name in the page's language),
   * `slot` (the picked value, `<device>:<capability>`), `dev` (its device as `/web/values` lists it: `{id, name, caps}`),
   * `devices` (every device there), `second`, `variable` (`{id, name, type}`), `flow` (`{id, name}`), `image`
   * (`{id, name}`), `dashboard` (`{id, name}`), `input` (a Flow input's id), `group` (devices).
   */
  function widgetParts(id, ctx) {
    const { base, value, label, words } = maker(ctx.partId);
    const slot = ctx.slot || '';
    const dev = ctx.dev || null;
    /** The picked device's value of the first of `caps` it has, or null. */
    const capOf = (...caps) => {
      if (!dev) return null;
      for (const c of caps) {
        const hit = (dev.caps || []).find(x => capMatches(x.id, [c]));
        if (hit) return `${dev.id}:${hit.id}`;
      }
      return null;
    };
    const capInfo = (s) => {
      const i = s ? s.indexOf(':') : -1;
      const d = i > 0 && (ctx.devices || []).find(x => x.id === s.slice(0, i));
      return (d && (d.caps || []).find(c => c.id === s.slice(i + 1))) || null;
    };
    const capTitle = s => (capInfo(s) || {}).title || '';
    const capId = s => (s ? s.slice(s.indexOf(':') + 1) : '');
    const list = (o = {}) => base('repeat', at(0, 16, 100, 84), { style: 'none', itemStyle: 'row', columns: 1, text: '', sort: 'name', ...o });
    const heading = text => words(text, at(0, 0, 100, 14), { size: 'default', weight: 'bold' });
    switch (id) {
      // Device Quick Actions' tile: the device's icon and name over its state, tinted while on.
      case 'quickactions': return { box: { style: 'none' }, kids: [base('switch', at(0, 0, 100, 100), { slot, style: 'tile', deviceIcon: true })] };
      // Locks and Doors: a second tap to change it, orange while unlocked.
      case 'locks': return {
        box: { style: 'none' },
        kids: [base('switch', at(0, 0, 100, 100), { slot, style: 'tile', deviceIcon: true, press: 'confirm', rules: [{ op: 'is', value: 'off', look: 'orange' }] })],
      };
      // Light Controls' tile: a tap switches it, the bar dims it; the icon lights up while it's on.
      case 'lights': {
        const onoff = capOf('onoff');
        const dim = capOf('dim');
        const lit = onoff ? [{ op: 'is', value: 'on', look: 'yellow', of: { slot: onoff } }] : [];
        const kids = [
          base('icon', at(0, 0, 7, 46), { slot: onoff || slot, rules: lit }),
          label(slot, at(9, 0, dim ? 66 : 91, 46)),
        ];
        if (dim) kids.push(value(dim, at(75, 0, 25, 46), { weight: undefined }), base('slider', at(0, 50, 100, 50), { slot: dim, color: 'yellow' }));
        return { kids, box: onoff ? { actions: [{ do: 'set', slot: onoff, value: 'toggle' }], press: 'tap' } : {} };
      }
      // Curtains: the icon, the name and how far it's open over the bar.
      case 'curtains': return {
        kids: [
          base('icon', at(0, 0, 7, 46), { icon: 'blinds' }), label(slot, at(9, 0, 66, 46)), value(slot, at(75, 0, 25, 46), { weight: undefined }),
          base('slider', at(0, 50, 100, 50), { slot }),
        ],
      };
      // Group Quick Action: one full-width tile for several devices, On and Off for all, its icon lit while any is on.
      case 'groupaction': {
        const slots = (ctx.group || []).map(d => `${d.id}:onoff`).slice(0, 6);
        const on = base('calc', at(88, 80, 12, 20), { inputs: slots.map(s => ({ slot: s })), op: 'count', test: { op: 'is', value: 'on' }, units: '' });
        const button = (v, icon, x) => base('button', at(x, 10, 22, 80), {
          name: ctx.t(v === 'true' ? 'valueOn' : 'valueOff'), icon, style: 'tile', actions: slots.map(s => ({ do: 'set', slot: s, value: v })), press: 'tap',
        });
        return {
          kids: [
            on,
            base('icon', at(0, 25, 10, 50), { icon: 'power', rules: [{ op: 'above', value: '0', look: 'yellow', of: { part: on.id } }] }),
            words(ctx.name, at(12, 0, 30, 50)),
            base('text', at(12, 50, 30, 50), { text: `{1} / ${slots.length}`, refs: [{ part: on.id }], size: 'small', muted: true, align: 'left' }),
            button('true', 'power', 52), button('false', 'bulboff', 77),
          ],
        };
      }
      // Lights by Room: every light, a tap switching it, lit ones yellow.
      case 'lightrooms': return {
        box: { style: 'tile' },
        kids: [
          heading(ctx.name),
          list({ capability: 'onoff', itemStyle: 'row', columns: 2, limit: 12, control: true, deviceIcon: true, itemRules: [{ op: 'is', value: 'on', look: 'yellow' }] }),
        ],
      };
      // Media: the album art, the track and artist, play/pause and next, the volume.
      case 'media': {
        const track = capOf('speaker_track');
        const artist = capOf('speaker_artist');
        const next = capOf('speaker_next');
        const volume = capOf('volume_set');
        const kids = [
          base('image', at(0, 0, 34, 100), { image: { kind: 'device', device: dev ? dev.id : '' }, fit: 'cover', refresh: 1, style: 'tile' }),
          track ? base('text', at(38, 0, 62, 22), { text: '{1}', refs: [{ slot: track }], size: 'small', weight: 'bold', overflow: 'ellipsis' }) : label(slot, at(38, 0, 62, 22)),
          base('text', at(38, 22, 62, 20), { text: '{1}', refs: [artist ? { slot: artist } : { slot, show: 'name' }], size: 'small', muted: true, overflow: 'ellipsis' }),
          base('button', at(38, 44, 20, 30), { name: '', icon: 'play', style: 'none', hide: ['name'], actions: [{ do: 'set', slot, value: 'toggle' }], press: 'tap',
            rules: [{ op: 'is', value: 'on', look: 'same', icon: 'pause', of: { slot } }] }),
        ];
        if (next) kids.push(base('button', at(60, 44, 20, 30), { name: '', icon: 'next', style: 'none', hide: ['name'], actions: [{ do: 'set', slot: next, value: 'true' }], press: 'tap' }));
        if (volume) kids.push(base('slider', at(38, 76, 62, 24), { slot: volume }));
        return { kids };
      }
      // Cameras: the camera's picture, read again every minute (live video isn't a component).
      case 'cameras': return {
        kids: [
          base('image', at(0, 0, 100, 86), { image: { kind: 'device', device: (ctx.image && ctx.image.id) || '' }, fit: 'cover', refresh: 1 }),
          words((ctx.image && ctx.image.name) || '', at(0, 87, 100, 13), { weight: 'medium' }),
        ],
      };
      // Sensor Alarms: the sensor's icon, its name over its state in its own words, the tile red while it's on.
      case 'sensoralarms': return {
        box: { style: 'pill', rules: [{ op: 'is', value: 'on', look: 'red', of: { slot } }] },
        kids: [
          base('icon', at(0, 20, 18, 60), { slot }),
          label(slot, at(22, 4, 78, 46)),
          base('text', at(22, 50, 78, 46), { text: '{1}', refs: [{ slot }], size: 'small', muted: true, overflow: 'ellipsis' }),
        ],
      };
      // Activity Dots: the motion sensors, those that see something lit.
      case 'sensordots': return {
        box: { style: 'tile' },
        kids: [
          heading(ctx.name),
          list({ capability: 'alarm_motion', itemStyle: 'tile', columns: 3, limit: 6, itemRules: [{ op: 'is', value: 'on', look: 'blue' }] }),
        ],
      };
      // Room Health: the temperature large, the room under it, then a bar per measure the sensor has (yellow to red
      // outside a comfortable range).
      case 'roomhealth': {
        const temp = capOf('measure_temperature');
        const top = temp || slot;
        const bars = [
          temp && { slot: temp, min: 15, max: 30, zones: 'rising', yellowAt: 25, redAt: 28 },
          capOf('measure_humidity') && { slot: capOf('measure_humidity'), min: 0, max: 100, zones: 'rising', yellowAt: 60, redAt: 70 },
          capOf('measure_co2') && { slot: capOf('measure_co2'), min: 400, max: 2000, zones: 'rising', yellowAt: 1000, redAt: 1400 },
        ].filter(Boolean);
        const w = 100 / Math.max(1, bars.length);
        return {
          kids: [
            base('text', at(0, 0, 100, 34), { text: '{1}', refs: [{ slot: top }], size: 'large', align: 'left' }),
            base('text', at(0, 34, 100, 18), { text: '{1}', refs: [{ slot: top, show: 'room' }], size: 'small', weight: 'bold', overflow: 'ellipsis' }),
            ...bars.flatMap((b, i) => [
              base('icon', at(i * w, 60, Math.min(20, w), 18), { slot: b.slot }),
              base('bar', at(i * w, 84, w - 4, 12), { src: { slot: b.slot }, min: b.min, max: b.max, zones: b.zones, yellowAt: b.yellowAt, redAt: b.redAt, thickness: 6 }),
            ]),
          ],
        };
      }
      // Thermostat Presets: the name and the temperature now, the set temperature with − +, three presets.
      case 'thermostat': {
        const now = capOf('measure_temperature');
        return {
          kids: [
            label(slot, at(0, 0, 60, 22)),
            ...(now ? [value(now, at(60, 0, 40, 22), { weight: undefined, muted: true })] : []),
            base('stepper', at(0, 26, 100, 34), { slot, step: 0.5, hide: ['name'], style: 'none' }),
            base('choice', at(0, 66, 100, 34), { slot, hide: ['name'], style: 'none', choices: [16, 20, 22].map(v => ({ value: String(v), label: `${v}°` })) }),
          ],
        };
      }
      // Electricity Overview, as far as the builder reaches: the power now and the last 24 hours (no prices).
      case 'electricity': return {
        kids: [
          label(slot, at(0, 0, 60, 18)),
          value(slot, at(0, 18, 100, 30), { size: 'display', align: 'left', weight: undefined }),
          base('chart', at(0, 50, 100, 50), { series: [{ slot, color: null }], span: '24h', chartStyle: 'area', axis: true, chartLegend: 'hidden' }),
        ],
      };
      // Batteries: every battery, lowest first, yellow then red as they run down.
      case 'battery': return {
        box: { style: 'tile' },
        kids: [
          heading(ctx.name),
          list({ capability: 'measure_battery', itemStyle: 'tile', columns: 3, limit: 9, sort: 'up', deviceIcon: true, itemRules: [{ op: 'below', value: '15', look: 'red' }, { op: 'below', value: '30', look: 'yellow' }] }),
        ],
      };
      // Combined Value: the picked value's average over every device with it (up to 12), lowest – highest under it.
      case 'combined': {
        const cap = capId(slot);
        const inputs = [slot, ...(ctx.devices || []).filter(d => d.id !== (dev && dev.id) && (d.caps || []).some(c => c.id === cap)).map(d => `${d.id}:${cap}`)]
          .slice(0, 12).map(s => ({ slot: s }));
        const calc = (op, x) => base('calc', at(x, 80, 12, 20), { inputs, op, units: '' });
        const [avg, lo, hi] = [calc('avg', 52), calc('min', 64), calc('max', 76)];
        return {
          kids: [
            avg, lo, hi,
            base('icon', at(0, 0, 7, 46), { slot }),
            words(capTitle(slot), at(9, 0, 51, 46)),
            base('text', at(0, 54, 60, 46), { text: '{1} – {2}', refs: [{ part: lo.id }, { part: hi.id }], size: 'small', muted: true, overflow: 'ellipsis' }),
            base('text', at(60, 0, 40, 100), { text: '{1}', refs: [{ part: avg.id }], size: 'large', align: 'right' }),
          ],
        };
      }
      case 'sparklines': return { kids: tileParts('chart', slot, '', ctx.partId) };
      case 'values': return { kids: tileParts('value', slot, '', ctx.partId) };
      case 'gauge': return { kids: tileParts('gauge', slot, '', ctx.partId).map(p => (p.kind === 'arc' ? { ...p, zones: 'rising', yellowAt: 60, redAt: 80 } : p)) };
      // Value Board: the device's readings (up to six) in a grid of small tiles, its name on top.
      case 'valueboard': {
        const readings = ((dev && dev.caps) || []).filter(c => /^(measure_|meter_|alarm_)/.test(c.id)).slice(0, 6);
        const shown = readings.length ? readings.map(c => `${dev.id}:${c.id}`) : [slot];
        // Room Health's tile with a cell per reading: its icon and value, its name under them.
        const cell = (s, i) => {
          const x = (i % 3) * 34;
          const y = 24 + Math.floor(i / 3) * 38;
          return [
            base('icon', at(x, y, 8, 16), { slot: s }),
            value(s, at(x + 9, y, 23, 16), { align: 'left' }),
            words(capTitle(s), at(x, y + 17, 32, 15), { weight: 'regular', muted: true }),
          ];
        };
        return { kids: [label(slot, at(0, 0, 100, 18), { size: 'default' }), ...shown.flatMap(cell)] };
      }
      // Value Matrix: one row, the device's name against up to three of its numbers, their names over them.
      case 'valuematrix': {
        const nums = ((dev && dev.caps) || []).filter(c => c.type === 'number').slice(0, 3).map(c => `${dev.id}:${c.id}`);
        const shown = nums.length ? nums : [slot];
        const w = 60 / shown.length;
        return {
          kids: [
            label(slot, at(0, 50, 40, 50)),
            ...shown.flatMap((s, i) => [
              words(capTitle(s), at(40 + i * w, 0, w, 46), { weight: 'regular', muted: true, align: 'right' }),
              value(s, at(40 + i * w, 50, w, 50)),
            ]),
          ],
        };
      }
      // Chart · Basic: Charts' header over an area chart of the last 24 hours, with its axes.
      case 'charts': return { kids: [base('chart', at(0, 0, 100, 100), { series: [{ slot, color: null }], span: '24h', chartStyle: 'area', axis: true, header: true, chartLegend: 'above' })] };
      // Chart · Lines: two values as lines (a third can be added).
      case 'lines': return {
        kids: [base('chart', at(0, 0, 100, 100), {
          series: [...new Set([slot, ctx.second || slot])].map(s => ({ slot: s, color: null })), span: '24h', chartStyle: 'line', smooth: true, axis: true, chartLegend: 'above',
        })],
      };
      // Chart · Ranking: every device with this value, highest first.
      case 'compare': return {
        box: { style: 'tile' },
        kids: [heading(capTitle(slot) || ctx.name), list({ capability: capId(slot).split('.')[0], sort: 'down', limit: 8, deviceIcon: true })],
      };
      // Chart · Min/Max: the value now on a bar showing today's lowest to highest.
      case 'dailyrange': return {
        kids: [label(slot, at(0, 0, 60, 46)), value(slot, at(60, 0, 40, 46)), base('bar', at(0, 54, 100, 46), { src: { slot }, rangeSpan: '1d!', thickness: 8 })],
      };
      // Flow Buttons: one Flow's button row.
      case 'flows': return { box: { style: 'none' }, kids: [base('button', at(0, 0, 100, 100), { style: 'tile', ...(ctx.flow ? { flowId: ctx.flow.id } : {}), press: 'tap' })] };
      // Flow Tiles: a tile a Flow writes, through a Flow input of its own.
      case 'flowtiles': return { kids: tileParts('flowvalue', ctx.input || '', '', ctx.partId, ctx.inputName || ctx.name) };
      // Variables: the variable's row.
      case 'variables': return { box: { style: 'none' }, kids: [base('variable', at(0, 0, 100, 100), { style: 'tile', ...(ctx.variable ? { variable: ctx.variable.id } : {}) })] };
      // Variable Presets: buttons setting the variable (Yes and No for a yes/no one; else the values to type in).
      case 'varpresets': {
        const yesNo = ctx.variable && ctx.variable.type === 'boolean';
        return {
          box: { style: 'none' },
          select: 0,
          kids: [base('choice', at(0, 0, 100, 100), {
            style: 'tile', ...(ctx.variable ? { variable: ctx.variable.id } : {}),
            choices: yesNo ? [{ value: 'true', label: ctx.t('builderYes') }, { value: 'false', label: ctx.t('builderNo') }] : [],
          })],
        };
      }
      // Clock: the time large with the date under it.
      case 'clock': return {
        kids: [
          base('text', at(0, 4, 100, 60), { text: '{1}', refs: [{ time: 'clock' }], size: 'display', align: 'center' }),
          base('text', at(0, 66, 100, 30), { text: '{1}', refs: [{ time: 'date' }], size: 'default', align: 'center', muted: true }),
        ],
      };
      // Days Since: how long since a Flow input was last set; a second tap on the tile sets it now.
      case 'dayssince': {
        const input = ctx.input || '';
        return {
          box: input ? { actions: [{ do: 'input', input, value: 'now' }], press: 'confirm' } : {},
          kids: [
            base('icon', at(0, 0, 8, 46), { icon: 'calendar' }),
            words(ctx.inputName || ctx.name, at(10, 0, 90, 46)),
            base('text', at(10, 50, 90, 46), input ? { text: '{1}', refs: [{ since: { input } }], size: 'small', muted: true } : { text: '–', size: 'small', muted: true }),
          ],
        };
      }
      // Notes: a Post-it.
      case 'textline': return { box: { style: 'none' }, select: 0, kids: [base('text', at(0, 0, 100, 100), { text: ctx.t('builderTextDefault'), style: 'postit', color: 'yellow', size: 'large', align: 'left' })] };
      // Dashboard Shortcuts: a button opening a web dashboard.
      case 'shortcuts': return {
        box: { style: 'none' },
        kids: [base('button', at(0, 0, 100, 100), {
          name: (ctx.dashboard && ctx.dashboard.name) || '', icon: 'dashboard', style: 'tile',
          actions: ctx.dashboard ? [{ do: 'dashboard', dashboard: ctx.dashboard.id }] : [], press: 'tap',
        })],
      };
      // Spacer: room and nothing else.
      case 'spacer': return { box: { style: 'none' }, kids: [] };
      // Smart Stack: pages to swipe through by their dots, three to start with.
      case 'stack': return { box: { mode: 'pages', pages: [{ name: '1' }, { name: '2' }, { name: '3' }], nav: 'dots', style: 'tile' }, kids: [] };
      default: return { kids: [] };
    }
  }

  window.WidgetkeeperReadyMades = { TILES, WIDGETS, tileParts, widgetParts, capMatches };
})();
