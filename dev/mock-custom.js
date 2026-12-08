// The Widget Builder's made-up designs (the house Solbakken) for the dev pages, screenshots and Looks:
// `mockCustomState(scene)` is a `/state` answer as lib/CustomWidgetService.ts gives it. Scenes: living (the default, the
// README screenshot), container (a gradient container on the fine grid), free (free-form over a picture-like gradient,
// with a Flow input's message), rules (colours and a hidden part by rules), controls (stepper, choice, variables), blocks
// (a text with values, calculated values, a clock, the time since motion, and shapes coloured by another value), more
// (a widget state picking a pages container's page, a ring and a picture on it, a repeater of open doors, a button's
// actions and a yes/no state), split (a segmented bar and a donut of the power, trends over the day), bare (built-in
// components with their parts turned off, a big text, an icon following a lock, a tappable circle).
(function () {
  const NOW = Date.now();
  const HOUR = 3600e3;
  const cap = (title, type, units, decimals, extra = {}) => ({ title, type, units, decimals, min: null, max: null, values: null, icon: null, ...extra });
  // Each device's room, as `/state` sends it for a text showing the room (`show: 'room'`).
  const ROOMS = {
    air: 'Living room', lamp: 'Living room', ceiling: 'Living room', lr: 'Living room', hall: 'Hall', lock: 'Hall', bell: 'Hall',
    garage: 'Garage', garagelight: 'Garage', charger: 'Garage', window: 'Bedroom', heat: 'Bedroom', bed: 'Bedroom', bedair: 'Bedroom',
    oven: 'Kitchen', washer: 'Utility room', heatpump: 'Utility room', porch: 'Garden', tank: 'Garden',
  };
  const slot = (id, name, capability, value) => {
    const [deviceId, capabilityId] = id.split(':');
    return { deviceId, capabilityId, name, capability, value, ...(ROOMS[deviceId] ? { room: ROOMS[deviceId] } : {}) };
  };
  const VALUES = Object.fromEntries([
    slot('lr:measure_temperature', 'Living room sensor', cap('Temperature', 'number', '°C', 1), 22.4),
    slot('lr:measure_humidity', 'Living room sensor', cap('Humidity', 'number', '%', 0), 46),
    slot('air:measure_co2', 'Air monitor', cap('CO₂', 'number', 'ppm', 0), 640),
    slot('lamp:onoff', 'Floor lamp', cap('Turned on', 'boolean', null, null), true),
    slot('ceiling:dim', 'Ceiling light', cap('Dim level', 'number', '%', 0, { min: 0, max: 1 }), 0.65),
    { ...slot('hall:alarm_motion', 'Hall sensor', cap('Motion alarm', 'boolean', null, null), true), updatedAt: NOW - 8 * 60e3 },
    slot('meter:measure_power', 'Electricity meter', cap('Power', 'number', 'W', 0), 2410),
    slot('solar:measure_power', 'Solar inverter', cap('Power', 'number', 'W', 0), 1120),
    slot('heatpump:measure_power', 'Heat pump', cap('Power', 'number', 'W', 0), 1180),
    slot('oven:measure_power', 'Oven', cap('Power', 'number', 'W', 0), 640),
    slot('washer:measure_power', 'Washing machine', cap('Power', 'number', 'W', 0), 310),
    slot('garage:alarm_contact', 'Garage door', cap('Contact alarm', 'boolean', null, null), true),
    slot('garagelight:onoff', 'Garage light', cap('Turned on', 'boolean', null, null), false),
    slot('charger:measure_power', 'Car charger', cap('Power', 'number', 'kW', 1), 0),
    slot('bell:measure_battery', 'Doorbell', cap('Battery', 'number', '%', 0), 12),
    slot('tank:measure_water', 'Rain tank', cap('Level', 'number', '%', 0), 68),
    slot('porch:onoff', 'Porch light', cap('Turned on', 'boolean', null, null), true),
    slot('lock:locked', 'Front door', cap('Locked', 'boolean', null, null), true),
    slot('window:alarm_contact', 'Bedroom window', cap('Contact alarm', 'boolean', null, null), false),
    slot('back:alarm_contact', 'Back door', cap('Contact alarm', 'boolean', null, null), false),
    slot('shed:alarm_contact', 'Shed door', cap('Contact alarm', 'boolean', null, null), true),
    slot('heat:target_temperature', 'Bedroom thermostat', cap('Target temperature', 'number', '°C', 1, { min: 5, max: 30 }), 19.5),
    slot('heat:thermostat_mode', 'Bedroom thermostat', cap('Mode', 'enum', null, null,
      { values: [{ id: 'auto', title: 'Auto' }, { id: 'heat', title: 'Heat' }, { id: 'off', title: 'Off' }] }), 'heat'),
    // The teaser's example designs (DESIGNS.door … hallway).
    { ...slot('door:locked', 'Front door', cap('Locked', 'boolean', null, null), true), updatedAt: NOW - 8 * 60e3 },
    slot('bed:measure_temperature', 'Bedroom sensor', cap('Temperature', 'number', '°C', 1), 19.8),
    slot('bed:measure_humidity', 'Bedroom sensor', cap('Humidity', 'number', '%', 0), 52),
    slot('bedair:measure_co2', 'Bedroom air', cap('CO₂', 'number', 'ppm', 0), 780),
    slot('bedlamp:onoff', 'Bedside lamp', cap('Turned on', 'boolean', null, null), true),
    // The 1.5.0 poster's context aware design (CONTEXTS.evening).
    slot('tv:onoff', 'TV', cap('Turned on', 'boolean', null, null), true),
    slot('tv:volume_set', 'TV', cap('Volume', 'number', '%', 0, { min: 0, max: 1 }), 0.35),
  ].map(s => [`${s.deviceId}:${s.capabilityId}`, s]));
  const VARIABLES = {
    v1: { id: 'v1', name: 'House mode', type: 'string', value: 'home' },
    v2: { id: 'v2', name: 'Vacation', type: 'boolean', value: false },
    v3: { id: 'v3', name: 'Guests tonight', type: 'number', value: 4 },
  };
  const FLOWS = { 'flow:movie': { id: 'flow:movie', name: 'Movie night', enabled: true, triggerable: true } };
  // A day's temperature and power, a point every 30 min, ending now.
  const curve = (n, f) => Array.from({ length: n }, (_, i) => [NOW - (n - 1 - i) * HOUR / 2, f(i / (n - 1))]);
  const HISTORIES = {
    '24h\nlr:measure_temperature': curve(49, x => Math.round((21 + 1.2 * Math.sin(x * 6.3 - 1.6) + x * 0.8) * 10) / 10),
    '24h\nmeter:measure_power': curve(49, x => Math.round(900 + 1200 * Math.abs(Math.sin(x * 9)) + 500 * x)),
  };
  const at = (x, y, w = 1, h = 1) => ({ x, y, w, h });
  const part = (id, kind, place, o = {}) => ({ id, kind, name: '', at: place, color: null, icon: null, tile: true, rules: [], ...o });

  // A ready-made tile as the builder puts it together (settings/dashboard-readymades.js' tileParts()): a free-form
  // container of primitives, per cent of its box, bound to one device value.
  const kid = (id, kind, place, o = {}) => part(id, kind, place, { style: 'none', ...o });
  const value = (id, place, slot, o = {}) => kid(id, 'text', place, { text: '{1}', refs: [{ slot }], size: 'small', weight: 'bold', align: 'right', ...o });
  const label = (id, place, slot, o = {}) => kid(id, 'text', place, { text: '{1}', refs: [{ slot, show: 'name' }], size: 'small', weight: 'bold', overflow: 'ellipsis', ...o });
  const named = o => (o.name ? { text: o.name, refs: [] } : {});
  const box = (id, place, parts, o = {}) => part(id, 'container', place, { mode: 'free', background: { kind: 'none' }, style: 'tile', parts, ...o });
  // Device Values' compact tile: the icon and the value on a 20 px row, the name under it.
  const low = at(0, 58, 100, 42);
  const READY = {
    value: (id, place, slot, o = {}) => box(id, place, place.w === 1 ? [
      // One column: the icon over the value.
      kid(`${id}i`, 'icon', at(0, 0, 40, 42), { slot, icon: o.icon || null, color: o.color || null }),
      value(`${id}v`, low, slot, { align: 'left' }),
    ] : [
      kid(`${id}i`, 'icon', at(0, 0, 14, 42), { slot, icon: o.icon || null, color: o.color || null }), value(`${id}v`, at(16, 0, 84, 42), slot),
      ...(o.second ? [
        label(`${id}n`, at(0, 58, 62, 42), slot, named(o)),
        kid(`${id}2`, 'text', at(62, 58, 38, 42), { text: '{1}', refs: [{ slot: o.second }], size: 'small', align: 'right', muted: true, overflow: 'ellipsis' }),
      ] : [label(`${id}n`, low, slot, named(o))]),
    ], { rules: o.rules || [], ...(o.fill ? { fillBy: { slot }, redBelow: 10, yellowBelow: 20 } : {}) }),
    chart: (id, place, slot, o = {}) => box(id, place, [
      kid(`${id}i`, 'icon', at(0, 0, 14, 42), { slot, icon: o.icon || null }),
      label(`${id}n`, at(16, 0, 44, 42), slot, named(o)), value(`${id}v`, at(60, 0, 40, 42), slot),
      kid(`${id}s`, 'sparkline', at(0, 50, 100, 50), { slot, span: '24h', color: o.color || null, smooth: o.smooth }),
    ]),
    gauge: (id, place, slot, o = {}) => box(id, place, [
      kid(`${id}a`, 'arc', at(0, 0, 100, 82), { src: { slot }, min: o.min, max: o.max, color: o.color || null, zones: o.zones, yellowAt: o.yellowAt, redAt: o.redAt, rangeSpan: o.rangeSpan }),
      value(`${id}v`, at(0, 32, 100, 28), slot, { size: 'large', weight: undefined, align: 'center' }),
      label(`${id}n`, at(0, 82, 100, 18), slot, { align: 'center', weight: undefined, ...named(o) }),
    ]),
    level: (id, place, slot, o = {}) => box(id, place, [
      label(`${id}n`, at(0, 0, 60, 50), slot, named(o)), value(`${id}v`, at(60, 0, 40, 50), slot),
      kid(`${id}b`, 'bar', at(0, 60, 100, 40), { src: { slot }, min: 0, max: 100, color: o.color || null }),
    ], { rules: o.rules || [] }),
    status: (id, place, slot, o = {}) => box(id, place, [
      kid(`${id}d`, 'shape', at(0, 30, 8, 40), { shape: 'circle', background: { kind: 'none' }, opacity: 100, rules: [{ op: 'is', value: 'on', look: o.on || 'green', of: { slot } }] }),
      label(`${id}n`, at(12, 0, 88, 100), slot, named(o)),
    ], { rules: o.rules || [] }),
    // Light Controls' tile: the icon, the name and its value over the bar.
    slider: (id, place, slot, o = {}) => box(id, place, [
      kid(`${id}i`, 'icon', at(0, 0, 7, 46), { icon: o.icon || null, slot: o.icon ? undefined : slot }),
      label(`${id}n`, at(9, 0, 66, 46), slot, named(o)), value(`${id}v`, at(75, 0, 25, 46), slot, { weight: undefined }),
      kid(`${id}s`, 'slider', at(0, 50, 100, 50), { slot, color: o.color || null }),
    ]),
    trend: (id, place, slot, o = {}) => {
      const of = { part: `${id}c` };
      return box(id, place, [
        kid(`${id}c`, 'calc', at(86, 0, 14, 25), { inputs: [{ slot }], op: 'change', span: '24h', percent: !!o.percent, units: '' }),
        kid(`${id}i`, 'icon', at(0, 0, 14, 42), { icon: 'right', color: o.color || null, rules: [{ op: 'above', value: '0', look: 'same', icon: 'up', of }, { op: 'below', value: '0', look: 'same', icon: 'down', of }] }),
        kid(`${id}v`, 'text', at(16, 0, 84, 42), { text: '{1}', refs: [of], size: 'small', weight: 'bold', align: 'right' }),
        kid(`${id}n`, 'text', low, { text: `${o.name || '{1}'} · {2}`, refs: [{ slot, show: 'name' }, { slot }], size: 'small', weight: 'bold', overflow: 'ellipsis' }),
      ]);
    },
  };

  const DESIGNS = {
    living: [
      box('t', at(0, 0, 2, 2), [
        kid('ti', 'icon', at(0, 0, 20, 25), { slot: 'lr:measure_temperature' }),
        kid('tv', 'text', at(0, 22, 100, 30), { text: '{1}', refs: [{ slot: 'lr:measure_temperature' }], size: 'display' }),
        kid('tn', 'text', at(0, 50, 100, 18), { text: 'Living room', weight: 'bold' }),
        kid('ts', 'sparkline', at(0, 68, 100, 32), { slot: 'lr:measure_temperature', span: '24h' }),
      ]),
      READY.value('h', at(2, 0), 'lr:measure_humidity', { name: 'Humidity' }),
      READY.value('c', at(3, 0), 'air:measure_co2', { name: 'CO₂', rules: [{ op: 'above', value: '1000', look: 'orange', of: { slot: 'air:measure_co2' } }] }),
      part('l', 'switch', at(2, 1, 2), { slot: 'lamp:onoff', name: 'Floor lamp', icon: 'bulb', color: 'yellow' }),
      READY.slider('d', at(0, 2, 3), 'ceiling:dim', { name: 'Ceiling', icon: 'sun' }),
      part('m', 'button', at(3, 2), { flowId: 'flow:movie', name: 'Movie', icon: 'tv', color: 'purple' }),
    ],
    container: [
      part('box', 'container', at(0, 0, 4, 3), {
        mode: 'grid', background: { kind: 'gradient', from: '#2d4c7a', to: '#2a1958', angle: 135 }, parts: [
          kid('h', 'text', at(0, 0, 7, 4), { text: 'Living room', size: 'default' }),
          kid('md', 'shape', at(7, 1, 1, 2), { shape: 'circle', background: { kind: 'none' }, rules: [{ op: 'is', value: 'on', look: 'green', of: { slot: 'hall:alarm_motion' } }] }),
          kid('mt', 'text', at(8, 0, 4, 4), { text: 'Motion', size: 'small' }),
          kid('tv', 'text', at(0, 4, 7, 6), { text: '{1}', refs: [{ slot: 'lr:measure_temperature' }], size: 'display' }),
          kid('tn', 'text', at(0, 10, 7, 3), { text: 'Temperature', size: 'small' }),
          kid('ga', 'arc', at(7, 4, 5, 9), { src: { slot: 'lr:measure_humidity' }, min: 0, max: 100, color: 'teal' }),
          kid('gv', 'text', at(7, 7, 5, 3), { text: '{1}', refs: [{ slot: 'lr:measure_humidity' }], align: 'center', weight: 'bold' }),
          part('l', 'switch', at(0, 15, 6, 8), { slot: 'lamp:onoff', name: 'Floor lamp', icon: 'bulb', color: 'yellow' }),
          part('s', 'choice', at(6, 15, 6, 8), { variable: 'v1', name: 'House mode', color: 'purple',
            choices: [{ label: 'Home', value: 'home' }, { label: 'Away', value: 'away' }, { label: 'Night', value: 'night' }] }),
        ],
      }),
      READY.value('p', at(0, 3, 2), 'meter:measure_power', { name: 'Using now', icon: 'bolt', color: 'orange' }),
      READY.value('sol', at(2, 3, 2), 'solar:measure_power', { name: 'Solar', icon: 'sun' }),
    ],
    free: [
      part('box', 'container', at(0, 0, 4, 4), {
        mode: 'free', background: { kind: 'gradient', from: '#3a4a5e', to: '#2c3a2e', angle: 160 }, parts: [
          kid('clock', 'text', at(62, 4, 36, 14), { text: 'Front door', size: 'default', align: 'right' }),
          part('msgbg', 'shape', at(4, 36, 58, 24), { shape: 'rect', radius: 10, background: { kind: 'none' }, color: 'orange', opacity: 30, style: 'none' }),
          kid('msg', 'text', at(8, 36, 52, 24), { text: '', name: 'Message', size: 'small', weight: 'bold', bind: { text: 'door' } }),
          kid('lockd', 'shape', at(6, 80, 4, 8), { shape: 'circle', background: { kind: 'none' }, rules: [{ op: 'is', value: 'on', look: 'green', of: { slot: 'lock:locked' } }] }),
          kid('lockt', 'text', at(12, 72, 40, 24), { text: 'Locked', weight: 'bold' }),
          part('ring', 'button', at(68, 66, 28, 30), { name: 'Ring', icon: 'bell', color: 'yellow' }),
        ],
      }),
      part('porch', 'switch', at(0, 4, 2), { slot: 'porch:onoff', name: 'Porch light', icon: 'bulb', color: 'yellow' }),
      READY.level('bat', at(2, 4, 2), 'bell:measure_battery', { name: 'Doorbell', rules: [{ op: 'below', value: '20', look: 'red', of: { slot: 'bell:measure_battery' } }] }),
    ],
    rules: [
      kid('h', 'text', at(0, 0, 4), { text: 'Garage', size: 'default' }),
      READY.status('door', at(0, 1, 2), 'garage:alarm_contact', { name: 'Garage door', on: 'red', rules: [{ op: 'is', value: 'open', look: 'red', of: { slot: 'garage:alarm_contact' } }] }),
      part('light', 'switch', at(2, 1, 2), { slot: 'garagelight:onoff', name: 'Garage light', icon: 'bulb' }),
      READY.value('car', at(0, 2, 2), 'charger:measure_power', { name: 'Car charging', icon: 'car', rules: [{ op: 'below', value: '0.1', look: 'hide', of: { slot: 'charger:measure_power' } }] }),
      READY.level('tank', at(2, 2, 2), 'tank:measure_water', { name: 'Rain tank' }),
    ],
    controls: [
      part('set', 'stepper', at(0, 0, 2), { slot: 'heat:target_temperature', name: 'Bedroom', step: 0.5, min: 15, max: 25 }),
      part('mode', 'choice', at(2, 0, 2), { slot: 'heat:thermostat_mode', name: 'Heating', color: 'orange',
        choices: [{ label: 'Auto', value: 'auto' }, { label: 'Heat', value: 'heat' }, { label: 'Off', value: 'off' }] }),
      part('guests', 'variable', at(0, 1), { variable: 'v3', name: 'Guests' }),
      part('away', 'variable', at(1, 1), { variable: 'v2', name: 'Vacation', color: 'purple' }),
      READY.gauge('power', at(2, 1, 2, 2), 'meter:measure_power', { name: 'Using now', min: 0, max: 5000, color: 'orange' }),
      READY.chart('chart', at(0, 2, 2), 'meter:measure_power', { name: 'Today', color: 'orange' }),
    ],
    blocks: [
      kid('txt', 'text', at(0, 0, 4), { text: 'Inside {1} · humidity {2}', size: 'small',
        refs: [{ slot: 'lr:measure_temperature' }, { slot: 'lr:measure_humidity' }] }),
      part('netc', 'calc', at(3, 0), { name: 'From the grid', op: 'formula', formula: 'a - b', units: 'W', decimals: 0,
        inputs: [{ slot: 'meter:measure_power' }, { slot: 'solar:measure_power' }] }),
      part('openc', 'calc', at(3, 0), { name: 'Open', op: 'count', test: { op: 'is', value: 'on' },
        inputs: [{ slot: 'garage:alarm_contact' }, { slot: 'window:alarm_contact' }] }),
      box('net', at(0, 1, 2, 2), [
        kid('ni', 'icon', at(0, 0, 18, 22), { icon: 'plugzap', color: 'orange' }),
        kid('nv', 'text', at(0, 22, 100, 34), { text: '{1}', refs: [{ part: 'netc' }], size: 'display' }),
        kid('nn', 'text', at(0, 56, 100, 20), { text: 'From the grid', weight: 'bold' }),
      ], { rules: [{ op: 'above', value: '2000', look: 'orange', of: { part: 'netc' } }] }),
      box('open', at(2, 1), [
        kid('oi', 'icon', at(0, 0, 40, 50), { icon: 'dooropen' }),
        kid('ov', 'text', at(0, 50, 100, 50), { text: '{1} open', refs: [{ part: 'openc' }], weight: 'bold' }),
      ], { rules: [{ op: 'above', value: '0', look: 'red', of: { part: 'openc' } }] }),
      box('clock', at(3, 1), [kid('ck', 'text', at(0, 0, 100, 100), { text: '{1}', refs: [{ time: 'clock' }], size: 'default', align: 'center' })]),
      box('motion', at(2, 2, 2), [
        kid('mi', 'icon', at(0, 0, 18, 50), { icon: 'footprints' }),
        kid('mv', 'text', at(20, 0, 80, 50), { text: '{1}', refs: [{ since: 'hall:alarm_motion' }], size: 'default', align: 'right' }),
        kid('mn', 'text', at(0, 55, 100, 45), { text: 'Hall motion', weight: 'bold' }),
      ]),
      part('door', 'container', at(0, 3, 4, 1), { mode: 'free', background: { kind: 'none' }, parts: [
        part('bg', 'shape', at(0, 0, 100, 100), { shape: 'rect', radius: 14, opacity: 25, color: 'green', style: 'none',
          rules: [{ op: 'is', value: 'off', look: 'red', of: { slot: 'lock:locked' } }] }),
        part('dot', 'shape', at(5, 37, 4, 26), { shape: 'circle', color: 'green', style: 'none',
          rules: [{ op: 'is', value: 'off', look: 'red', of: { slot: 'lock:locked' } }] }),
        part('lbl', 'text', at(13, 28, 84, 44), { text: 'Front door locked', size: 'small', style: 'none' }),
      ] }),
    ],
    more: [
      part('view', 'state', at(0, 0, 4), { stateType: 'choice', initial: 'climate', style: 'none', name: '',
        choices: [{ label: 'Climate', value: 'climate' }, { label: 'Doors', value: 'doors' }] }),
      part('box', 'container', at(0, 1, 4, 2), { mode: 'pages', nav: 'state', pageBy: { part: 'view' }, background: { kind: 'none' },
        pages: [{ name: 'Climate' }, { name: 'Doors' }], parts: [
          part('ring', 'ring', at(0, 0, 6, 14), { name: 'Living room', center: 'value', page: 0, rings: [
            { src: { slot: 'lr:measure_temperature' }, min: 15, max: 30, color: 'orange' },
            { src: { slot: 'lr:measure_humidity' }, min: 0, max: 100, color: 'teal' },
            { src: { slot: 'air:measure_co2' }, min: 400, max: 1500, color: 'green' },
          ] }),
          part('img', 'image', at(6, 0, 6, 14), { image: { kind: 'url', url: 'cameras/garden.webp' }, fit: 'cover', page: 0 }),
          part('doors', 'repeat', at(0, 0, 12, 14), { capability: 'alarm_contact', page: 1 }),
        ] }),
      part('open', 'repeat', at(0, 3, 2, 2), { name: 'Open now', capability: 'alarm_contact', test: { op: 'is', value: 'on' }, text: 'All closed' }),
      part('night', 'button', at(2, 3, 2), { name: 'Good night', icon: 'moon', color: 'indigo', press: 'confirm', actions: [
        { do: 'set', slot: 'lamp:onoff', value: 'off' }, { do: 'state', part: 'view', value: 'doors' },
      ] }),
      part('guests', 'state', at(2, 4, 2), { stateType: 'toggle', initial: 'true', name: 'Guests', icon: 'users', color: 'purple' }),
    ],
  };
  DESIGNS.split = [
    part('bar', 'segments', at(0, 0, 4, 2), { name: 'Using now', units: 'W', segments: [
      { src: { slot: 'heatpump:measure_power' }, color: 'orange', label: '' }, { src: { slot: 'oven:measure_power' }, color: 'red', label: '' },
      { src: { slot: 'washer:measure_power' }, color: 'blue', label: 'Laundry' },
    ] }),
    part('donut', 'segments', at(0, 2, 2, 2), { name: 'Of 3 kW', barStyle: 'donut', scale: 'max', max: 3000, segments: [
      { src: { slot: 'heatpump:measure_power' }, color: 'orange', label: 'Heat' }, { src: { slot: 'oven:measure_power' }, color: 'red', label: 'Oven' },
    ] }),
    READY.trend('tt', at(2, 2, 2), 'lr:measure_temperature', { name: 'Living room', color: 'orange' }),
    READY.trend('tp', at(2, 3, 2), 'meter:measure_power', { name: 'Power', percent: true, color: 'blue' }),
  ];
  // The primitives on their own: a big text, an icon following a lock, a bar, a line, an arc, a dot, a toggle, a circle.
  DESIGNS.bare = [
    kid('big', 'text', at(0, 0, 3), { text: '{1}', refs: [{ slot: 'lr:measure_temperature' }], size: 'display' }),
    kid('lock', 'icon', at(3, 0), { slot: 'lock:locked', icon: null, color: 'green', rules: [{ op: 'is', value: 'off', look: 'red', icon: 'unlock' }] }),
    part('tank', 'bar', at(0, 1, 4), { src: { slot: 'tank:measure_water' }, min: 0, max: 100, color: 'teal', style: 'pill', thickness: 10 }),
    kid('line', 'sparkline', at(0, 2, 4), { slot: 'meter:measure_power', span: '24h', color: 'orange' }),
    part('arc', 'arc', at(0, 3), { src: { slot: 'lr:measure_humidity' }, min: 0, max: 100, color: 'blue', style: 'tile' }),
    part('dot', 'shape', at(1, 3), { shape: 'circle', background: { kind: 'none' }, color: 'green', opacity: 100, style: 'none', rules: [{ op: 'is', value: 'off', look: 'grey', of: { slot: 'hall:alarm_motion' } }] }),
    part('tog', 'switch', at(2, 3), { slot: 'lamp:onoff', color: 'yellow', hide: ['icon', 'name'] }),
    part('tap', 'shape', at(3, 3), { shape: 'circle', color: 'purple', opacity: 60, style: 'none', actions: [{ do: 'flow', flowId: 'flow:movie' }] }),
  ];
  // The normal widgets' looks and options: Quick Actions' pill (on as a lighter tile), Flow Buttons' button, Device Values'
  // second value and fill by level, Variables' number and read-only rows, Chart · Gauge's zones and range, Notes' Post-it,
  // Chart · Basic's values at the top.
  DESIGNS.widgets = [
    part('sw', 'switch', at(0, 0, 2), { slot: 'lamp:onoff', name: 'Floor lamp', icon: 'bulb', style: 'pill', active: 'lighter' }),
    part('fb', 'button', at(2, 0, 2), { flowId: 'flow:movie', name: 'Movie', icon: 'tv', color: 'purple' }),
    READY.value('lr', at(0, 1, 2), 'lr:measure_temperature', { name: 'Living room', second: 'lr:measure_humidity' }),
    READY.value('bat', at(2, 1, 2), 'bell:measure_battery', { name: 'Doorbell', fill: true }),
    part('guests', 'variable', at(0, 2, 4), { variable: 'v3', name: 'Guests tonight', max: 12 }),
    part('away', 'variable', at(0, 3, 4), { variable: 'v2', name: 'Vacation', readOnly: true, color: 'purple' }),
    READY.gauge('g', at(0, 4, 2, 2), 'meter:measure_power', { name: 'Using now', min: 0, max: 5000, zones: 'rising', yellowAt: 2500, redAt: 4000, rangeSpan: '24h' }),
    kid('note', 'text', at(2, 4, 2, 2), { text: 'Milk and bread', style: 'postit', size: 'default', color: 'yellow' }),
    part('ch', 'chart', at(0, 6, 4, 3), { name: 'Living room', series: [{ slot: 'lr:measure_temperature', color: 'orange' }], span: '24h', chartStyle: 'area', header: true, smooth: true, chartLegend: 'hidden' }),
  ];
  // Example designs for the 1.4.0 teaser (dev/whats-next-1.4.0.html): widgets a user might make, one column wide.
  // Front door: the lock with when it changed, a Flow's message, the porch light and the doorbell's battery.
  DESIGNS.door = [
    part('box', 'container', at(0, 0, 4, 2), { mode: 'free', background: { kind: 'none' }, style: 'tile', parts: [
      kid('li', 'icon', at(0, 4, 13, 34), { slot: 'door:locked', color: 'green', grow: true, rules: [{ op: 'is', value: 'off', look: 'red', icon: 'unlock' }] }),
      kid('ln', 'text', at(17, 2, 60, 30), { text: 'Front door', size: 'default' }),
      kid('ls', 'text', at(17, 30, 70, 24), { text: 'Locked · {1}', refs: [{ since: 'door:locked' }], size: 'small', muted: true }),
      part('msgbg', 'shape', at(0, 64, 100, 36), { shape: 'rect', radius: 10, background: { kind: 'none' }, color: 'orange', opacity: 30, style: 'none' }),
      kid('mi', 'icon', at(3, 70, 8, 24), { icon: 'gift', color: 'orange' }),
      kid('msg', 'text', at(14, 64, 84, 36), { text: '', size: 'small', weight: 'bold', bind: { text: 'door' } }),
    ] }),
    part('porch', 'switch', at(0, 2, 2), { slot: 'porch:onoff', name: 'Porch light', icon: 'bulb', color: 'yellow' }),
    READY.level('bat', at(2, 2, 2), 'bell:measure_battery', { name: 'Doorbell', rules: [{ op: 'below', value: '20', look: 'red', of: { slot: 'bell:measure_battery' } }] }),
    part('lockall', 'button', at(0, 3, 4), { name: 'Lock up for the night', icon: 'lock', color: 'indigo', press: 'confirm', actions: [{ do: 'set', slot: 'door:locked', value: 'on' }] }),
  ];
  // Energy: what the house uses now with its day, where it goes, the solar panels and what comes from the grid.
  DESIGNS.energy = [
    part('netc', 'calc', at(3, 0), { name: 'From the grid', op: 'formula', formula: 'a - b', units: 'W', decimals: 0,
      inputs: [{ slot: 'meter:measure_power' }, { slot: 'solar:measure_power' }] }),
    box('now', at(0, 0, 4, 2), [
      kid('ni', 'icon', at(0, 0, 7, 22), { icon: 'bolt', color: 'orange' }),
      kid('nl', 'text', at(9, 0, 60, 22), { text: 'Using now', size: 'small', weight: 'bold' }),
      kid('nv', 'text', at(0, 22, 60, 34), { text: '{1}', refs: [{ slot: 'meter:measure_power' }], size: 'display' }),
      kid('ns', 'sparkline', at(0, 62, 100, 38), { slot: 'meter:measure_power', span: '24h', color: 'orange', smooth: true }),
    ]),
    part('bar', 'segments', at(0, 2, 4, 2), { name: 'Where it goes', units: 'W', segments: [
      { src: { slot: 'heatpump:measure_power' }, color: 'orange', label: 'Heat pump' }, { src: { slot: 'oven:measure_power' }, color: 'red', label: 'Oven' },
      { src: { slot: 'washer:measure_power' }, color: 'blue', label: 'Laundry' },
    ] }),
    READY.value('sol', at(0, 4, 2), 'solar:measure_power', { name: 'Solar', icon: 'sun', color: 'yellow' }),
    box('grid', at(2, 4, 2), [
      kid('gi', 'icon', at(0, 0, 14, 42), { icon: 'plug' }),
      kid('gv', 'text', at(16, 0, 84, 42), { text: '{1}', refs: [{ part: 'netc' }], size: 'small', weight: 'bold', align: 'right' }),
      kid('gn', 'text', low, { text: 'From the grid', size: 'small', weight: 'bold' }),
    ], { rules: [{ op: 'above', value: '1000', look: 'orange', of: { part: 'netc' } }] }),
  ];
  // Bedroom: the room's climate in rings, the heating's setpoint and mode, the window and the bedside lamp.
  DESIGNS.bedroom = [
    box('clim', at(0, 0, 4, 2), [
      kid('cn', 'text', at(0, 0, 60, 22), { text: 'Bedroom', size: 'small', weight: 'bold' }),
      kid('cv', 'text', at(0, 22, 60, 36), { text: '{1}', refs: [{ slot: 'bed:measure_temperature' }], size: 'display' }),
      kid('cs', 'text', at(0, 64, 64, 30), { text: 'Humidity {1} · CO₂ {2}', refs: [{ slot: 'bed:measure_humidity' }, { slot: 'bedair:measure_co2' }], size: 'small', muted: true }),
      part('ring', 'ring', at(68, 0, 32, 100), { center: 'none', style: 'none', hide: ['name'], rings: [
        { src: { slot: 'bed:measure_temperature' }, min: 15, max: 25, color: 'orange' },
        { src: { slot: 'bed:measure_humidity' }, min: 0, max: 100, color: 'teal' },
        { src: { slot: 'bedair:measure_co2' }, min: 400, max: 1500, color: 'green' },
      ] }),
    ]),
    part('set', 'stepper', at(0, 2, 2), { slot: 'heat:target_temperature', name: 'Heat to', step: 0.5, min: 15, max: 25 }),
    part('mode', 'choice', at(2, 2, 2), { slot: 'heat:thermostat_mode', name: 'Heating', color: 'orange',
      choices: [{ label: 'Auto', value: 'auto' }, { label: 'Heat', value: 'heat' }, { label: 'Off', value: 'off' }] }),
    box('win', at(0, 3, 2), [
      kid('wi', 'icon', at(0, 0, 14, 42), { icon: 'window' }),
      kid('wv', 'text', at(16, 0, 84, 42), { text: 'Closed', size: 'small', weight: 'bold', align: 'right',
        rules: [{ op: 'is', value: 'open', look: 'hide', of: { slot: 'window:alarm_contact' } }] }),
      kid('wn', 'text', low, { text: 'Window', size: 'small', weight: 'bold' }),
    ], { rules: [{ op: 'is', value: 'open', look: 'orange', of: { slot: 'window:alarm_contact' } }] }),
    part('lamp', 'switch', at(2, 3, 2), { slot: 'bedlamp:onoff', name: 'Bedside lamp', icon: 'bed', color: 'yellow' }),
  ];
  // The hallway: the time and date, a reminder a Flow sets, what's still open, and two routines.
  DESIGNS.hallway = [
    part('top', 'container', at(0, 0, 4, 2), {
      mode: 'free', background: { kind: 'gradient', from: 'indigo', to: 'purple', angle: 135 }, style: 'tile', parts: [
        kid('ck', 'text', at(0, 4, 60, 44), { text: '{1}', refs: [{ time: 'clock' }], size: 'display' }),
        kid('dt', 'text', at(0, 48, 70, 22), { text: '{1}', refs: [{ time: 'date' }], size: 'small', weight: 'bold' }),
        kid('bi', 'icon', at(0, 74, 8, 22), { icon: 'trash' }),
        kid('bt', 'text', at(10, 72, 90, 26), { text: '', size: 'small', bind: { text: 'bins' } }),
      ] }),
    part('openc', 'calc', at(0, 2), { name: 'Open', op: 'count', test: { op: 'is', value: 'on' },
      inputs: [{ slot: 'garage:alarm_contact' }, { slot: 'back:alarm_contact' }, { slot: 'shed:alarm_contact' }, { slot: 'window:alarm_contact' }] }),
    box('open', at(0, 2, 2), [
      kid('oi', 'icon', at(0, 0, 14, 42), { icon: 'door' }),
      kid('ov', 'text', at(16, 0, 84, 42), { text: '{1} open', refs: [{ part: 'openc' }], size: 'small', weight: 'bold', align: 'right' }),
      kid('on', 'text', low, { text: 'Doors', size: 'small', weight: 'bold' }),
    ], { rules: [{ op: 'above', value: '0', look: 'orange', of: { part: 'openc' } }] }),
    part('porch', 'switch', at(0, 3, 2), { slot: 'porch:onoff', name: 'Porch light', icon: 'bulb', color: 'yellow' }),
    part('leave', 'button', at(2, 2, 2), { name: 'Leaving', icon: 'leave', color: 'blue' }),
    part('night', 'button', at(2, 3, 2), { name: 'Good night', icon: 'moon', color: 'indigo', press: 'confirm' }),
  ];
  // Contexts (1.5.0): canvases shown instead of the design's own while their trigger holds. `contexts` is a design with
  // the garage open (true in VALUES) and the doorbell's battery low, stacked.
  DESIGNS.contexts = DESIGNS.living;
  // `evening` (the 1.5.0 poster and its web showcase view): the living room, the TV's remote while it's on and the garage
  // while its door is open, side by side when both are, so each layout works at half the width too.
  DESIGNS.evening = [
    box('t', at(0, 0, 2, 2), [
      kid('tn', 'text', at(0, 0, 100, 20), { text: 'Living room', size: 'small', weight: 'bold' }),
      kid('tv', 'text', at(0, 22, 100, 34), { text: '{1}', refs: [{ slot: 'lr:measure_temperature' }], size: 'display' }),
      kid('ts', 'sparkline', at(0, 62, 100, 38), { slot: 'lr:measure_temperature', span: '24h' }),
    ]),
    ...DESIGNS.living.slice(1),
  ];
  const CONTEXTS = {
    evening: { several: 'side', contexts: [
      { id: 'cx-tv', name: 'TV on', match: 'any', stay: 60, conds: [{ of: { slot: 'tv:onoff' }, op: 'is', value: 'on' }], parts: [
        part('tvt', 'switch', at(0, 0, 4), { slot: 'tv:onoff', name: 'TV', icon: 'tv', color: 'purple' }),
        part('tvp', 'button', at(0, 1, 2), { name: 'Pause', icon: 'pause', color: 'purple' }),
        part('tvm', 'button', at(2, 1, 2), { name: 'Mute', icon: 'mute', color: 'purple' }),
        READY.slider('tvv', at(0, 2, 4), 'tv:volume_set', { name: 'Volume', icon: 'volume', color: 'purple' }),
      ] },
      { id: 'cx-open', name: 'Garage open', match: 'any', stay: 0, conds: [{ of: { slot: 'garage:alarm_contact' }, op: 'is', value: 'on' }], parts: [
        READY.value('gd', at(0, 0, 4), 'garage:alarm_contact', { name: 'Garage door', icon: 'garage', rules: [{ op: 'is', value: 'on', look: 'orange', of: { slot: 'garage:alarm_contact' } }] }),
        part('gl', 'switch', at(0, 1, 4), { slot: 'garagelight:onoff', name: 'Garage light', icon: 'bulb', color: 'yellow' }),
        part('gc', 'button', at(0, 2, 4), { name: 'Close the door', icon: 'garage', color: 'orange', press: 'confirm' }),
      ] },
    ] },
    contexts: { several: 'stack', contexts: [
      { id: 'cx-garage', name: 'Garage open', match: 'any', stay: 60, conds: [{ of: { slot: 'garage:alarm_contact' }, op: 'is', value: 'on' }], parts: [
        part('mg', 'switch', at(0, 0, 2), { slot: 'garagelight:onoff', name: 'Garage light', icon: 'bulb' }),
        READY.value('mgd', at(2, 0, 2), 'garage:alarm_contact', { name: 'Garage door' }),
      ] },
      { id: 'cx-bell', name: 'Doorbell battery', match: 'any', stay: 0, conds: [{ of: { slot: 'bell:measure_battery' }, op: 'below', value: '20' }], parts: [
        READY.value('mb', at(0, 0, 4), 'bell:measure_battery', { name: 'Doorbell battery' }),
      ] },
    ] },
  };
  // The repeaters' devices, as the app finds them (every device with the capability, by name).
  const REPEATS = { more: { doors: ['back:alarm_contact', 'window:alarm_contact', 'garage:alarm_contact', 'shed:alarm_contact'] } };
  REPEATS.more.open = REPEATS.more.doors;
  const NAMES = { living: 'Living room', container: 'Living room card', free: 'Entrance', rules: 'Garage', controls: 'Bedroom', blocks: 'At a glance', more: 'Home', split: 'Energy', bare: 'Bare parts', widgets: 'As the widgets', door: 'Front door', energy: 'Energy', bedroom: 'Bedroom', hallway: 'Hallway', contexts: 'Living room · Contexts', evening: 'Evening' };
  // What Flows set: the entrance's message.
  /** The Flow inputs each scene reads (lib/CustomWidgetService.ts' `inputs`): the front door's message, set by a Flow. */
  const INPUTS = {
    free: { door: { type: 'text', all: { value: 'Parcel by the door', at: NOW - 13 * 60e3 } } },
    door: { door: { type: 'text', all: { value: 'Parcel by the door', at: NOW - 13 * 60e3 } } },
    hallway: { bins: { type: 'text', all: { value: 'Paper bin out tomorrow', at: NOW - 3 * HOUR } } },
  };

  window.mockCustomState = function (scene = 'living') {
    // Drawn in the old grid's cells (4 columns of 64 px rows), as lib/customDesigns.ts' readDesign() reads a design kept
    // before 1.4.1's 12 columns of 16 px rows: each top-level cell 3 × 3.
    const cells = list => list.map(p => ({ ...p, at: { x: p.at.x * 3, y: p.at.y * 3, w: p.at.w * 3, h: p.at.h * 3 } }));
    const parts = cells(DESIGNS[scene] || DESIGNS.living);
    const mo = CONTEXTS[scene] ? { ...CONTEXTS[scene], contexts: CONTEXTS[scene].contexts.map(m => ({ ...m, parts: cells(m.parts) })) } : {};
    return JSON.parse(JSON.stringify({
      design: { id: `d-${scene}`, name: NAMES[scene] || scene, updatedAt: 1, grid: 12, parts, ...mo },
      values: VALUES, variables: VARIABLES, flows: FLOWS, histories: HISTORIES, inputs: INPUTS[scene] || {}, repeats: REPEATS[scene] || {}, language: 'en', timeFormat: '24', now: NOW,
    }));
  };
})();
