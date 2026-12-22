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
   * The normal widgets, recreated as one of their tiles or rows (2026-11-30: the user found the first, generic
   * versions "way off"; each was then laid against the widget's screenshot, `docs/screenshots/<id>.png`, or its
   * Looks): the tile's size on the top grid (`w` of 12 columns, `h` in 16 px rows), its layout, its sizes of type and
   * its own words (`ctx.w(namespace, key)`, the app's locale the page has). `ask` is what the builder asks for first:
   *   - `caps`: a device with one of these capabilities (a trailing `_` takes any starting with it; a sub-id,
   *     `measure_temperature.room`, counts as its base; `''` any), picked by that value; `number` any number.
   *   - `devices`: several devices with one of `caps` (at most `max`).
   *   - `variable`, `flow`, `image` (a device with a picture), `dashboard` (a web dashboard), `input` (a new Flow
   *     input of that type, named after the widget), `second` (another device value after the first).
   * Left out, as the components can't come close (the custom note's *Gaps against the normal widgets*): the Energy
   * Price Strip and the Electricity Overview (no prices), Weather Forecast, Pollen and UV, Insights Heatmap, Timers,
   * Popups, Keypad, Web Page, Lights by Room (a room's lights as one, with its Moods), Chart · Totals, Scatter, Daily
   * Profile, Timeline, Stacked and Min/Max (charts the Chart doesn't draw), and the Widget Builder itself.
   */
  const WIDGETS = [
    // Lights and control
    { id: 'curtains', glyph: 'blinds', w: 6, h: 4, ask: { caps: ['windowcoverings_set'] } },
    { id: 'groupaction', glyph: 'power', w: 12, h: 3, ask: { devices: ['onoff'], max: 6 } },
    { id: 'lights', glyph: 'bulb', w: 6, h: 4, ask: { caps: ['dim', 'onoff'] } },
    { id: 'media', glyph: 'music', w: 12, h: 6, ask: { caps: ['speaker_playing'] } },
    { id: 'quickactions', glyph: 'power', w: 4, h: 3, ask: { caps: ['onoff'] } },
    // Security and sensors
    { id: 'cameras', glyph: 'camera', w: 6, h: 4, ask: { image: true } },
    { id: 'locks', glyph: 'lock', w: 12, h: 3, ask: { caps: ['locked'] } },
    { id: 'sensoralarms', glyph: 'shieldalert', w: 6, h: 3, ask: { caps: ['alarm_'] } },
    { id: 'sensordots', glyph: 'eye', w: 12, h: 4, ask: { devices: ['alarm_motion', 'alarm_contact', 'alarm_presence', 'alarm_vibration'], max: 7 } },
    // Climate
    { id: 'roomhealth', glyph: 'heartpulse', w: 4, h: 5, ask: { caps: ['measure_temperature', 'measure_humidity', 'measure_co2'] } },
    { id: 'thermostat', glyph: 'thermometer', w: 12, h: 6, ask: { caps: ['target_temperature'] } },
    // Values
    { id: 'battery', glyph: 'battery', w: 12, h: 10, ask: { devices: ['measure_battery'], max: 12 } },
    { id: 'combined', glyph: 'thermometer', w: 12, h: 3, ask: { number: true } },
    { id: 'sparklines', glyph: 'pulse', w: 6, h: 5, ask: { number: true } },
    { id: 'valueboard', glyph: 'gauge', w: 12, h: 7, ask: { number: true } },
    { id: 'valuematrix', glyph: 'list', w: 12, h: 4, ask: { number: true } },
    { id: 'values', glyph: 'thermometer', w: 4, h: 3, ask: { caps: [''] } },
    // Charts
    { id: 'charts', glyph: 'chart', w: 12, h: 9, ask: { number: true } },
    { id: 'compare', glyph: 'list', w: 12, h: 10, ask: { number: true } },
    { id: 'gauge', glyph: 'gauge', w: 12, h: 5, ask: { number: true } },
    { id: 'lines', glyph: 'chart', w: 12, h: 9, ask: { number: true, second: true } },
    // Flows and variables
    { id: 'flows', glyph: 'play', w: 6, h: 3, ask: { flow: true } },
    { id: 'flowtiles', glyph: 'bolt', w: 6, h: 3, ask: { input: 'text' } },
    { id: 'variables', glyph: 'variable', w: 12, h: 2, ask: { variable: true } },
    { id: 'varpresets', glyph: 'radio', w: 12, h: 6, ask: { variable: true } },
    // Time and notes
    { id: 'clock', glyph: 'clock', w: 12, h: 3 },
    { id: 'dayssince', glyph: 'calendar', w: 12, h: 3, ask: { input: 'text' } },
    { id: 'textline', glyph: 'type', w: 12, h: 7 },
    // Layout
    { id: 'shortcuts', glyph: 'dashboard', w: 6, h: 3, ask: { dashboard: true } },
    { id: 'spacer', glyph: 'square', w: 12, h: 2 },
    { id: 'stack', glyph: 'stack', w: 12, h: 6, top: true },
  ];

  /** Whether a capability id is one of `caps` (a trailing `_` a prefix; a sub-id counts as its base; `''` any). */
  function capMatches(id, caps) {
    return caps.some(c => c === '' || (c.endsWith('_') ? id.startsWith(c) : id === c || id.startsWith(`${c}.`)));
  }

  /** A ready-made container's inner height in px for `h` top-grid rows (16 px rows, 8 px gaps, 10 px padding). */
  const inner = h => h * 16 + (h - 1) * 8 - 20;
  /** The top-grid rows a container needs to hold `px` inside. */
  const rowsFor = (px) => { let h = 1; while (inner(h) < px) h++; return h; };

  /** A widget's string with its `__tokens__` filled (`{1}` for a value the design fills in). */
  const fill = (text, tokens) => Object.entries(tokens).reduce((s, [k, v]) => s.split(`__${k}__`).join(v), text || '');

  /**
   * A widget's ready-made: `{kids, box?, select?, h?}` (`h`: its own height in top-grid rows, where it depends on what's in it), the container's own fields in `box` (its style, a tap's actions,
   * rules on a value, a pages container's mode) and the part to select after adding it (`select`, an index into
   * `kids`). `ctx`: `partId()`, `scale` (the app's temperature unit), `t(key)` (the page's strings), `w(namespace, key)` (the app's, e.g. `locks.locked`),
   * `name` (the widget's name in the page's language), `slot` (the picked value, `<device>:<capability>`), `dev` (its
   * device as `/web/values` lists it: `{id, name, caps}`), `devices` (every device there), `second`, `variable`
   * (`{id, name, type}`), `flow` (`{id, name}`), `image` (`{id, name}`), `dashboard` (`{id, name}`), `input` (a Flow
   * input's id), `group` (devices).
   */
  function widgetParts(id, ctx) {
    const { base, value, label, words } = maker(ctx.partId);
    const w = (ns, key) => (ctx.w && ctx.w(ns, key)) || '';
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
    // What's typed in a design is read in the unit it's shown in: a temperature in the app's (`ctx.scale`, `c` or `f`),
    // a per cent Homey keeps as 0–1 in per cent.
    const fahrenheit = ctx.scale === 'f';
    /** A value's units, lowest and highest as its components show them. */
    const shownCap = (s) => {
      const c = capInfo(s) || {};
      if (c.units === '%' && c.max === 1 && (c.min == null || c.min === 0)) return { units: '%', min: 0, max: 100 };
      const own = /^(?:°\s?|)(?:C|F)$/.test(c.units || '') ? c.units.slice(-1) : '';
      if (!own || !ctx.scale || (own === 'F') === fahrenheit) return { units: c.units, min: c.min, max: c.max };
      const to = n => (Number.isFinite(n) ? Math.round(fahrenheit ? n * 1.8 + 32 : (n - 32) / 1.8) : n);
      return { units: fahrenheit ? '°F' : '°C', min: to(c.min), max: to(c.max) };
    };
    /** Every device with the picked value's capability, the picked one first (up to `max`). */
    const sameValue = (max) => {
      const cap = capId(slot);
      return [slot, ...(ctx.devices || []).filter(d => d.id !== (dev && dev.id) && (d.caps || []).some(c => c.id === cap)).map(d => `${d.id}:${cap}`)].slice(0, max);
    };
    const hideIf = (op, v, of) => ({ op, value: String(v), look: 'hide', ...(of ? { of } : {}) });
    const white = { kind: 'color', from: '#ffffff' };
    /** The comfortable range Room Health and Value Matrix colour by, for the measures they know. */
    const rangeRules = (s) => {
      const c = capId(s).split('.')[0];
      if (c === 'measure_temperature') return [{ op: 'below', value: fahrenheit ? '64' : '18', look: 'orange' }, { op: 'above', value: fahrenheit ? '75' : '24', look: 'orange' }];
      if (c === 'measure_humidity') return [{ op: 'below', value: '30', look: 'orange' }, { op: 'above', value: '60', look: 'orange' }];
      if (c === 'measure_co2') return [{ op: 'above', value: '1400', look: 'red' }, { op: 'above', value: '1000', look: 'orange' }];
      return [];
    };
    switch (id) {
      // Device Quick Actions' tile: the device's icon top left, the action's top right, the name under them; a tap
      // switches it, and it's tinted while on.
      case 'quickactions': return {
        box: { rules: [{ op: 'is', value: 'on', look: 'blue', of: { slot } }], actions: [{ do: 'set', slot, value: 'toggle' }], press: 'tap' },
        kids: [
          base('icon', at(0, 0, 26, 52), { slot, deviceIcon: true, color: 'grey' }),
          base('icon', at(74, 0, 26, 52), { icon: 'power', color: 'grey' }),
          label(slot, at(0, 56, 100, 44)),
        ],
      };
      // Locks and Doors' row: the device's icon, its name over Locked (green) or Unlocked (red), Lock while unlocked.
      case 'locks': {
        const of = { slot };
        return {
          kids: [
            base('icon', at(0, 25, 7, 50), { slot, deviceIcon: true, color: 'grey' }),
            label(slot, at(10, 4, 62, 46)),
            words(w('locks', 'locked'), at(10, 50, 62, 46), { weight: 'regular', textColor: 'green', rules: [hideIf('is', 'off', of)] }),
            words(w('locks', 'unlocked'), at(10, 50, 62, 46), { weight: 'regular', textColor: 'red', rules: [hideIf('is', 'on', of)] }),
            words(w('locks', 'lock'), at(76, 18, 24, 64), {
              style: 'pill', align: 'center', weight: 'medium', size: 'default', rules: [hideIf('is', 'on', of)], actions: [{ do: 'set', slot, value: 'true' }], press: 'tap',
            }),
          ],
        };
      }
      // Light Controls' tile: the device's icon, the name, the dim bar; a tap switches it, warm while on.
      case 'lights': {
        const onoff = capOf('onoff') || slot;
        const dim = capOf('dim');
        return {
          box: { rules: [{ op: 'is', value: 'on', look: 'orange', of: { slot: onoff } }], actions: [{ do: 'set', slot: onoff, value: 'toggle' }], press: 'tap' },
          kids: [
            base('icon', at(0, 0, 12, 28), { slot: onoff, deviceIcon: true, color: 'grey' }),
            label(onoff, at(0, 38, 100, 30)),
            ...(dim ? [base('slider', at(0, 70, 100, 30), { slot: dim, color: 'yellow' })] : []),
          ],
        };
      }
      // Curtains' tile: the icon, Open or Close top right, the name over how far it's open, the bar; tinted while open.
      case 'curtains': {
        const pill = (text, v, hide) => words(text, at(56, 0, 44, 30), {
          style: 'pill', align: 'center', weight: 'medium', rules: [hide], actions: [{ do: 'set', slot, value: v }], press: 'tap',
        });
        return {
          box: { rules: [{ op: 'above', value: '0', look: 'blue', of: { slot } }] },
          kids: [
            base('icon', at(0, 0, 16, 30), { icon: 'blinds', color: 'grey' }),
            pill(w('curtains', 'open'), '100', hideIf('above', '0', { slot })),
            pill(w('curtains', 'close'), '0', hideIf('is', '0', { slot })),
            label(slot, at(0, 34, 100, 24)),
            base('text', at(0, 56, 100, 20), { text: fill(w('curtains', 'percentOpen'), { percent: '{1}' }).replace('{1}%', '{1}'), refs: [{ slot }], size: 'small', muted: true, overflow: 'ellipsis' }),
            base('slider', at(0, 76, 100, 24), { slot }),
          ],
        };
      }
      // Group Quick Action: the room's name over how many are on, Homey's toggle for them all; tinted while any is on.
      case 'groupaction': {
        const slots = (ctx.group || []).map(d => `${d.id}:onoff`).slice(0, 6);
        const n = slots.length;
        const on = base('calc', at(44, 80, 10, 20), { inputs: slots.map(s => ({ slot: s })), op: 'count', test: { op: 'is', value: 'on' }, units: '' });
        const of = { part: on.id };
        const sub = (text, rules) => base('text', at(10, 50, 70, 50), { text, refs: [of], size: 'small', muted: true, overflow: 'ellipsis', rules });
        const set = v => slots.map(s => ({ do: 'set', slot: s, value: v }));
        // The toggle as Variables' (40 × 24, a white 20 px knob), drawn twice: on (blue, knob right) and off.
        const toggle = (lit) => {
          const show = lit ? hideIf('is', '0', of) : hideIf('above', '0', of);
          const act = { actions: set(lit ? 'false' : 'true'), press: 'tap' };
          return [
            base('shape', at(87, 23, 13, 54), { shape: 'rect', radius: 12, opacity: 100, background: { kind: 'color', from: lit ? 'blue' : 'grey' }, rules: [show], ...act }),
            base('shape', at(lit ? 93.5 : 87.6, 27.5, 5.9, 45), { shape: 'circle', opacity: 100, background: white, rules: [show], ...act }),
          ];
        };
        const first = slots[0] || slot;
        return {
          box: { rules: [{ op: 'above', value: '0', look: 'blue', of }] },
          kids: [
            on,
            base('icon', at(0, 14, 7, 72), { slot: first, deviceIcon: true, color: 'grey' }),
            base('text', at(10, 0, 70, 50), { text: '{1}', refs: [{ slot: first, show: 'room' }], size: 'default', weight: 'bold', overflow: 'ellipsis' }),
            sub(w('groupaction', 'allOn'), [hideIf('below', n, of)]),
            sub(w('groupaction', 'allOff'), [hideIf('above', '0', of)]),
            sub(fill(w('groupaction', 'someOn'), { n: '{1}', total: String(n) }), [hideIf('is', '0', of), hideIf('is', n, of)]),
            ...toggle(true), ...toggle(false),
          ],
        };
      }
      // Media: the album art, the room, the track over the artist, play or pause and next, the volume.
      case 'media': {
        const track = capOf('speaker_track');
        const artist = capOf('speaker_artist');
        const next = capOf('speaker_next');
        const volume = capOf('volume_set');
        const round = (o, x, color) => base('button', at(x, 60, 14, 40), { name: '', style: 'none', hide: ['name'], color, press: 'tap', ...o });
        return {
          kids: [
            base('image', at(0, 0, 19, 55), { image: { kind: 'device', device: dev ? dev.id : '' }, fit: 'cover', refresh: 1, style: 'tile' }),
            base('text', at(23, 0, 77, 15), { text: '{1}', refs: [{ slot, show: 'room' }], size: 'small', muted: true, overflow: 'ellipsis' }),
            track ? base('text', at(23, 14, 77, 19), { text: '{1}', refs: [{ slot: track }], size: 'default', weight: 'bold', overflow: 'ellipsis' }) : label(slot, at(23, 14, 77, 19), { size: 'default' }),
            base('text', at(23, 33, 77, 15), { text: '{1}', refs: [artist ? { slot: artist } : { slot, show: 'name' }], size: 'small', muted: true, overflow: 'ellipsis' }),
            round({ icon: 'play', actions: [{ do: 'set', slot, value: 'toggle' }], rules: [{ op: 'is', value: 'on', look: 'same', icon: 'pause', of: { slot } }] }, 0, 'blue'),
            ...(next ? [round({ icon: 'next', actions: [{ do: 'set', slot: next, value: 'true' }] }, 15, 'grey')] : []),
            ...(volume ? [base('icon', at(52, 66, 7, 28), { icon: 'volume', color: 'grey' }), base('slider', at(60, 62, 40, 36), { slot: volume })] : []),
          ],
        };
      }
      // Cameras' tile: the picture to the edges, read again every minute, the camera's name over it in white.
      case 'cameras': return {
        box: { style: 'none' },
        kids: [
          base('image', at(0, 0, 100, 100), { image: { kind: 'device', device: (ctx.image && ctx.image.id) || '' }, fit: 'cover', refresh: 1, style: 'tile' }),
          words((ctx.image && ctx.image.name) || '', at(5, 70, 90, 22), { textColor: '#ffffff' }),
        ],
      };
      // Sensor Alarms' tile: the device's icon, the name over No alarm, or the alarm in red on a red tile.
      case 'sensoralarms': {
        const of = { slot };
        return {
          box: { rules: [{ op: 'is', value: 'on', look: 'red', of }] },
          kids: [
            base('icon', at(0, 14, 18, 72), { slot, deviceIcon: true, color: 'grey' }),
            label(slot, at(22, 4, 78, 46)),
            words(w('sensoralarms', 'noAlarm'), at(22, 50, 78, 50), { weight: 'regular', muted: true, rules: [hideIf('is', 'on', of)] }),
            words(capTitle(slot), at(22, 50, 78, 50), { weight: 'regular', textColor: 'red', rules: [hideIf('is', 'off', of)] }),
          ],
        };
      }
      // Activity Dots: the room's name over a dot per sensor, grey while idle, blue while it detects something.
      case 'sensordots': {
        const sensors = (ctx.group || []).slice(0, 7).map((d) => {
          const c = (d.caps || []).find(x => capMatches(x.id, ['alarm_motion', 'alarm_contact', 'alarm_presence', 'alarm_vibration']));
          return c ? `${d.id}:${c.id}` : null;
        }).filter(Boolean);
        const step = 100 / 7;
        return {
          kids: [
            base('text', at(0, 0, 100, 34), { text: '{1}', refs: [{ slot: sensors[0] || slot, show: 'room' }], size: 'small', weight: 'bold', overflow: 'ellipsis' }),
            ...sensors.map((s, i) => base('shape', at(i * step, 52, step, 24), {
              shape: 'circle', opacity: 100, background: { kind: 'none' }, rules: [{ op: 'is', value: 'on', look: 'blue', of: { slot: s } }],
            })),
          ],
        };
      }
      // Room Health's cell: the temperature large, the room's name, an icon per measure, orange or red outside its range.
      case 'roomhealth': {
        const top = capOf('measure_temperature') || slot;
        const marks = ['measure_temperature', 'measure_humidity', 'measure_co2'].map(c => capOf(c)).filter(Boolean);
        return {
          kids: [
            base('text', at(0, 0, 100, 34), { text: '{1}', refs: [{ slot: top, decimals: 1 }], size: 'large', align: 'left', rules: rangeRules(top).map(r => ({ ...r, of: { slot: top } })) }),
            base('text', at(0, 36, 100, 24), { text: '{1}', refs: [{ slot: top, show: 'room' }], size: 'default', weight: 'regular', muted: true, overflow: 'ellipsis' }),
            ...marks.map((s, i) => base('icon', at(i * 20, 72, 16, 22), { slot: s, color: 'grey', rules: rangeRules(s) })),
          ],
        };
      }
      // Thermostat Presets: the device's icon and name, then three presets as large buttons.
      case 'thermostat': return {
        select: 2,
        kids: [
          base('icon', at(0, 0, 8, 32), { slot, deviceIcon: true, color: 'grey' }),
          label(slot, at(11, 0, 89, 32), { size: 'default' }),
          base('choice', at(0, 42, 100, 58), { slot, hide: ['name'], style: 'none', choices: (fahrenheit ? [64, 70, 74] : [18, 21, 23]).map(v => ({ value: String(v), label: `${v}°` })) }),
        ],
      };
      // Batteries: the picked devices' cells, three to a row, lowest first (as they are now): the level coloured by how
      // low it is, a battery in the same colour, the name under them, the low ones tinted; the count of low and fine.
      case 'battery': {
        const level = d => ((d.caps || []).find(c => capMatches(c.id, ['measure_battery'])) || {});
        const cells = (ctx.group || []).filter(d => level(d).id)
          .sort((a, b) => (Number.isFinite(level(a).value) ? level(a).value : 101) - (Number.isFinite(level(b).value) ? level(b).value : 101))
          .slice(0, 12).map(d => `${d.id}:${level(d).id}`);
        const looks = [{ op: 'below', value: '10', look: 'red' }, { op: 'below', value: '20', look: 'yellow' }, { op: 'above', value: '-1', look: 'green' }];
        // In px: the title's line 28, then rows of 56 (Batteries' cells).
        const h = rowsFor(28 + Math.ceil(Math.max(cells.length, 1) / 3) * 56);
        const y = px => (px * 100) / inner(h);
        const low = base('calc', at(64, 0, 12, y(20)), { inputs: cells.map(c => ({ slot: c })), op: 'count', test: { op: 'below', value: '20' }, units: '' });
        const fine = base('calc', at(76, 0, 12, y(20)), { inputs: cells.map(c => ({ slot: c })), op: 'count', test: { op: 'above', value: '19' }, units: '' });
        const cell = (c, i) => {
          const x = (i % 3) * (100 / 3);
          const top = 28 + Math.floor(i / 3) * 56;
          const of = { slot: c };
          return [
            base('shape', at(x, y(top), 100 / 3, y(56)), { shape: 'rect', radius: 0, opacity: 22, background: { kind: 'none' }, rules: [{ ...looks[0], of }, { ...looks[1], of }, hideIf('above', '19', of)] }),
            base('text', at(x + 3, y(top + 8), 20, y(22)), { text: '{1}', refs: [{ slot: c }], size: 'default', weight: 'bold', rules: looks.map(r => ({ ...r, of })) }),
            base('icon', at(x + 22, y(top + 8), 8, y(22)), { slot: c, rules: looks }),
            base('text', at(x + 3, y(top + 32), 28, y(18)), { text: '{1}', refs: [{ slot: c, show: 'name' }], size: 'small', muted: true, overflow: 'ellipsis' }),
          ];
        };
        return {
          h,
          kids: [
            low, fine,
            words(w('battery', 'title'), at(0, 0, 50, y(22))),
            base('text', at(50, 0, 50, y(22)), { text: fill(w('battery', 'summary'), { low: '{1}', fine: '{2}' }), refs: [{ part: low.id }, { part: fine.id }], size: 'small', muted: true, align: 'right' }),
            ...cells.flatMap(cell),
          ],
        };
      }
      // Combined Value: the icon and the value's name over lowest – highest, the average large at the right, over every
      // device with the picked value (up to 12).
      case 'combined': {
        const inputs = sameValue(12).map(s => ({ slot: s }));
        const calc = (op, x) => base('calc', at(x, 80, 12, 20), { inputs, op, units: '' });
        const [avg, lo, hi] = [calc('avg', 40), calc('min', 52), calc('max', 64)];
        return {
          kids: [
            avg, lo, hi,
            base('icon', at(0, 0, 6, 46), { slot, color: 'grey' }),
            words(capTitle(slot), at(8, 0, 50, 50), { size: 'default', weight: 'bold' }),
            base('text', at(8, 50, 50, 50), { text: '{1}–{2}', refs: [{ part: lo.id }, { part: hi.id }], size: 'small', muted: true, overflow: 'ellipsis' }),
            base('text', at(55, 0, 45, 100), { text: '{1}', refs: [{ part: avg.id }], size: 'display', align: 'right' }),
          ],
        };
      }
      // Sparklines' tile: the icon and the value, the line, the name.
      case 'sparklines': return {
        kids: [
          base('icon', at(0, 0, 14, 24), { slot, color: 'grey' }), value(slot, at(16, 0, 84, 24)),
          base('sparkline', at(0, 28, 100, 46), { slot, span: '24h' }),
          label(slot, at(0, 78, 100, 22)),
        ],
      };
      // Device Values' tile: the icon and the value on the top row, the name under them.
      case 'values': return { kids: [base('icon', at(0, 0, 26, 52), { slot, color: 'grey' }), value(slot, at(28, 0, 72, 52)), label(slot, at(0, 56, 100, 44))] };
      // Value Board: the room's name, then a cell per reading of the device (up to six): its icon and value, the
      // device's name under them.
      case 'valueboard': {
        const readings = ((dev && dev.caps) || []).filter(c => /^(measure_|meter_|alarm_)/.test(c.id)).slice(0, 6);
        const shown = readings.length ? readings.map(c => `${dev.id}:${c.id}`) : [slot];
        // In px: the room's name 24, then rows of cells 48 (the value's line 24, the name 18), as tall as they need.
        const h = rowsFor(30 + Math.ceil(shown.length / 3) * 48);
        const y = px => (px * 100) / inner(h);
        const cell = (s, i) => {
          const x = (i % 3) * 34;
          const top = 30 + Math.floor(i / 3) * 48;
          return [
            base('icon', at(x, y(top), 8, y(22)), { slot: s, color: 'grey' }),
            value(s, at(x + 9, y(top), 24, y(22)), { align: 'left', size: 'default', weight: 'bold' }),
            base('text', at(x, y(top + 22), 32, y(18)), { text: '{1}', refs: [{ slot: s, show: 'name' }], size: 'small', muted: true, overflow: 'ellipsis' }),
          ];
        };
        return { h, kids: [base('text', at(0, 0, 100, y(24)), { text: '{1}', refs: [{ slot, show: 'room' }], size: 'default', weight: 'bold', overflow: 'ellipsis' }), ...shown.flatMap(cell)] };
      }
      // Value Matrix: the units over each column, the device's name, its values on cells tinted by a comfortable range.
      case 'valuematrix': {
        const nums = ((dev && dev.caps) || []).filter(c => c.type === 'number').slice(0, 4).map(c => `${dev.id}:${c.id}`);
        const shown = nums.length ? nums : [slot];
        const col = 64 / 4;
        return {
          kids: [
            label(slot, at(0, 40, 36, 60), { size: 'default', weight: 'regular' }),
            ...shown.flatMap((s, i) => [
              words(shownCap(s).units || capTitle(s), at(36 + i * col, 0, col, 34), { weight: 'regular', muted: true, align: 'center' }),
              base('text', at(37 + i * col, 40, col - 2, 60), {
                text: '{1}', refs: [{ slot: s, plain: true }], size: 'default', weight: 'bold', align: 'center', style: 'tile',
                rules: [...rangeRules(s), { op: 'below', value: '1000000000', look: 'green' }].map(r => ({ ...r, of: { slot: s } })),
              }),
            ]),
          ],
        };
      }
      // Chart · Basic: its header of the values now, the legend's chip, an area chart of the last 24 hours with axes.
      case 'charts': return { kids: [base('chart', at(0, 0, 100, 100), { series: [{ slot, color: null }], span: '24h', chartStyle: 'area', axis: true, header: true, chartLegend: 'above' })] };
      // Chart · Lines: the same over two values as lines.
      case 'lines': return {
        kids: [base('chart', at(0, 0, 100, 100), {
          series: [...new Set([slot, ctx.second || slot])].map(s => ({ slot: s, color: null })), span: '24h', chartStyle: 'line', smooth: true, axis: true, header: true, chartLegend: 'above',
        })],
      };
      // Chart · Gauge (its default, the bar): the value large, the bar with today's range under it, its ends.
      case 'gauge': {
        const c = shownCap(slot);
        const range = Number.isFinite(c.min) && Number.isFinite(c.max) ? { min: c.min, max: c.max } : {};
        return {
          kids: [
            base('text', at(0, 0, 100, 34), { text: '{1}', refs: [{ slot }], size: 'display', align: 'left' }),
            words(capTitle(slot), at(50, 6, 50, 24), { weight: 'regular', muted: true, align: 'right' }),
            base('bar', at(0, 42, 100, 26), { src: { slot }, thickness: 12, rangeSpan: '1d!', ...range }),
            ...(range.min !== undefined ? [
              words(String(range.min), at(0, 74, 30, 22), { weight: 'regular', muted: true }),
              words(String(range.max), at(70, 74, 30, 22), { weight: 'regular', muted: true, align: 'right' }),
            ] : []),
          ],
        };
      }
      // Chart · Ranking: the highest and the lowest large with their names, then a row per device with the value (up
      // to six): the name, the bar with today's range, the value.
      case 'compare': {
        const rows = sameValue(6);
        const inputs = rows.map(s => ({ slot: s }));
        const hi = base('calc', at(76, 0, 12, 10), { inputs, op: 'max', units: '' });
        const lo = base('calc', at(88, 0, 12, 10), { inputs, op: 'min', units: '' });
        // In px: the two heads 48, then a row of 26 per device (Chart · Ranking's), as tall as they need.
        const h = rowsFor(58 + rows.length * 26);
        const y = px => (px * 100) / inner(h);
        const head = (calc, x, key, color) => [
          base('text', at(x, 0, 48, y(28)), { text: '{1}', refs: [{ part: calc.id }], size: 'large', align: 'left', ...(color ? { textColor: color } : {}) }),
          base('text', at(x, y(28), 48, y(20)), { text: `${w('compare', key)} · {1}`, refs: [{ part: calc.id, show: 'name' }], size: 'small', muted: true, overflow: 'ellipsis' }),
        ];
        const row = i => at(0, y(58 + i * 26), 0, y(26));
        return {
          h,
          kids: [
            hi, lo, ...head(hi, 0, 'highest', 'blue'), ...head(lo, 52, 'lowest', null),
            ...rows.flatMap((s, i) => [
              base('text', { ...row(i), w: 30 }, { text: '{1}', refs: [{ slot: s, show: 'name' }], size: 'small', weight: 'regular', overflow: 'ellipsis' }),
              base('bar', { ...row(i), x: 32, w: 50 }, { src: { slot: s }, thickness: 6, rangeSpan: '1d!' }),
              value(s, { ...row(i), x: 84, w: 16 }, { weight: 'regular' }),
            ]),
          ],
        };
      }
      // Flow Buttons' row: the Flow's round button and its name.
      case 'flows': return { box: { style: 'none' }, kids: [base('button', at(0, 0, 100, 100), { style: 'tile', ...(ctx.flow ? { flowId: ctx.flow.id } : {}), press: 'tap' })] };
      // Flow Tiles' tile: Device Values' tile a Flow writes, through a Flow input of its own.
      case 'flowtiles': return { kids: tileParts('flowvalue', ctx.input || '', '', ctx.partId, ctx.inputName || ctx.name).map(p => (p.kind === 'icon' ? { ...p, color: 'grey' } : p)) };
      // Variables' row.
      case 'variables': return { box: { style: 'none' }, kids: [base('variable', at(0, 0, 100, 100), { style: 'tile', ...(ctx.variable ? { variable: ctx.variable.id } : {}) })] };
      // Variable Presets: the icon and the variable's name, then its values as large buttons (Yes and No for a yes/no
      // variable; else selected, to type the values in).
      case 'varpresets': {
        const yesNo = ctx.variable && ctx.variable.type === 'boolean';
        return {
          select: 2,
          kids: [
            base('icon', at(0, 0, 8, 32), { icon: 'home', color: 'grey' }),
            words((ctx.variable && ctx.variable.name) || '', at(11, 0, 89, 32), { size: 'default' }),
            base('choice', at(0, 42, 100, 58), {
              style: 'none', hide: ['name'], ...(ctx.variable ? { variable: ctx.variable.id } : {}),
              choices: yesNo ? [{ value: 'true', label: w('varpresets', 'yes') }, { value: 'false', label: w('varpresets', 'no') }] : [],
            }),
          ],
        };
      }
      // Clock: the time large at the left, the date under it.
      case 'clock': return {
        kids: [
          base('text', at(0, 0, 100, 62), { text: '{1}', refs: [{ time: 'clock' }], size: 'display', align: 'left' }),
          base('text', at(0, 62, 100, 38), { text: '{1}', refs: [{ time: 'date' }], size: 'small', muted: true, align: 'left' }),
        ],
      };
      // Days Since's row: the icon, the name and the time since a Flow input was set; the bar fills over a week;
      // a second tap on the row starts it again.
      case 'dayssince': {
        const input = ctx.input || '';
        const since = base('calc', at(88, 70, 12, 30), { inputs: input ? [{ input }] : [], op: 'since', units: '' });
        return {
          box: input ? { actions: [{ do: 'input', input, value: 'now' }], press: 'confirm' } : {},
          kids: [
            since,
            base('icon', at(0, 0, 7, 46), { icon: 'leaf', color: 'grey' }),
            words(ctx.inputName || ctx.name, at(9, 0, 61, 46), { size: 'default', weight: 'bold' }),
            base('text', at(70, 0, 30, 46), input ? { text: '{1}', refs: [{ since: { input } }], size: 'default', weight: 'bold', align: 'right' } : { text: '–', size: 'default', align: 'right' }),
            base('bar', at(9, 60, 91, 24), { src: { part: since.id }, min: 0, max: 10080, thickness: 6, color: 'blue' }),
          ],
        };
      }
      // Notes: a Post-it.
      case 'textline': return { box: { style: 'none' }, select: 0, kids: [base('text', at(0, 0, 100, 100), { text: ctx.t('builderTextDefault'), style: 'postit', color: 'yellow', size: 'large', align: 'left' })] };
      // Dashboard Shortcuts: a round pill with the icon in a coloured circle and the dashboard's name.
      case 'shortcuts': return {
        box: { style: 'none' },
        kids: [base('button', at(0, 0, 100, 100), {
          name: (ctx.dashboard && ctx.dashboard.name) || '', icon: 'home', color: 'purple', style: 'pill',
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
