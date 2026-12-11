/*
 * Device Panel's made-up devices for the dev pages and renders: a robot vacuum (as a driver like the Roborock app's
 * gives one: eight buttons, lists, a charging state, a battery and alarms) and a TV. The icons are drawn here, in the
 * library icons' thin line, so no app's own icons are in the repo.
 */
(function () {
  const svg = body => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);
  const ICONS = {
    robot: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M7 7.5h10"/>'),
    clean: svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/>'),
    dock: svg('<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>'),
    bin: svg('<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>'),
    mop: svg('<path d="M12 3v11M6 14h12l-1 7H7z"/>'),
    pause: svg('<path d="M9 5v14M15 5v14"/>'),
    locate: svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
    spot: svg('<circle cx="12" cy="12" r="2"/><path d="M12 4a8 8 0 0 1 8 8M4 12a8 8 0 0 1 8-8M12 20a8 8 0 0 1-8-8"/>'),
    stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
    mode: svg('<path d="M4 6h16M4 12h10M4 18h6"/>'),
    fan: svg('<circle cx="12" cy="12" r="2"/><path d="M12 10c0-4 1-6 4-6s2 5-4 6M14 12c4 0 6 1 6 4s-5 2-6-4M12 14c0 4-1 6-4 6s-2-5 4-6M10 12c-4 0-6-1-6-4s5-2 6 4"/>'),
    drop: svg('<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>'),
    tv: svg('<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>'),
    mute: svg('<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M17 9l4 6M21 9l-4 6"/>'),
    up: svg('<path d="M12 5v14M5 12h14"/>'),
    down: svg('<path d="M5 12h14"/>'),
    next: svg('<path d="M6 6l8 6-8 6zM18 6v12"/>'),
  };
  const a = (id, title, icon, value = false, toggle = false) => ({ id, title, icon: ICONS[icon], value, toggle });
  const choices = list => list.map(([id, title]) => ({ id, title }));

  /** A robot vacuum, docked and charged; `cleaning` has it out cleaning at 64 %. */
  function vacuum({ cleaning = false } = {}) {
    return {
      id: 'vac', name: 'Robot vacuum', icon: ICONS.robot, quickAction: 'clean_full',
      actions: [
        a('clean_full', 'Clean all rooms', 'clean'), a('dock', 'Dock', 'dock'), a('empty_dustbin', 'Empty dustbin', 'bin'), a('wash_mop', 'Wash the mop', 'mop'),
        a('pause_clean', 'Pause cleaning', 'pause'), a('locate', 'Locate', 'locate'), a('spot_clean', 'Spot clean', 'spot'), a('cancel_and_dock', 'Stop and dock', 'stop'),
      ],
      pickers: [
        { id: 'clean_mode', title: 'Clean mode', icon: ICONS.mode, value: '1', values: choices([['0', 'vacuum'], ['1', 'vacuum & mop'], ['2', 'mop']]) },
        { id: 'suction_power', title: 'Suction power', icon: ICONS.fan, value: '104', values: choices([['101', 'quiet'], ['102', 'balanced'], ['103', 'turbo'], ['104', 'max'], ['110', 'smart']]) },
        { id: 'scrub_intensity', title: 'Mop intensity', icon: ICONS.drop, value: '201', values: choices([['200', 'off'], ['201', 'mild'], ['202', 'moderate'], ['203', 'intense']]) },
      ],
      status: [
        { id: 'battery_charging_state', value: cleaning ? 'discharging' : 'idle', units: null, values: choices([['charging', 'Charging'], ['discharging', 'Cleaning'], ['idle', 'Docked']]) },
        { id: 'measure_battery', value: cleaning ? 64 : 100, units: '%' },
      ],
      alarms: [
        { id: 'alarm_tank_empty', title: 'Water tank empty', value: true },
        { id: 'alarm_bin_full', title: 'Dustbin full', value: false },
      ],
    };
  }

  /** A TV that's on: its on/off a switch, the rest buttons. */
  function tv() {
    return {
      id: 'tv', name: 'Living room TV', icon: ICONS.tv, quickAction: 'onoff',
      actions: [a('onoff', 'Power', null, true, true), a('volume_mute', 'Mute', 'mute'), a('volume_up', 'Volume up', 'up'), a('volume_down', 'Volume down', 'down'), a('channel_up', 'Next channel', 'next')],
      pickers: [], status: [], alarms: [],
    };
  }

  /** The vacuum's tile names with Locate, Spot clean and Mop intensity hidden (Choose buttons). */
  const hidden = { 'hide:vac:locate': '1', 'hide:vac:spot_clean': '1', 'hide:vac:scrub_intensity': '1' };

  window.mockDevicePanel = { vacuum, tv, hidden, ICONS };
})();
