/*
 * Device Panel: one device as its sheet in Homey's app has it. The device's icon, name and a state line (a vacuum's
 * state, the charging state, the battery) on top; a round button for each of its settable on/off and button
 * capabilities, the quick action first; with `showPickers` its lists (a vacuum's suction power, cleaning mode) below;
 * with `showAlarms` the alarms that are on along the bottom. `layout: 'compact'`: the name and state on one line (an alarm
 * that's on at its start), the buttons as icon-only squares across the width, up to six per row, the lists as chips. With `chooseButtons` every button and list is drawn and a
 * tap shows or hides it, kept with the tile names (`hide:<deviceId>:<capabilityId>` → `1`), so shared as they are. A button only flashes when pressed (many drivers' values
 * don't say what the device is doing); an on/off is lit while on. Plain browser JS (served as-is).
 */
(function () {
  const { el, applyColors, onTap, touchGuard, messageLine, markOffline, tileNames, quick, optimistic: hoped, setMask, shake } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const HIDE = 'hide:'; // a hidden button's or list's tile-name key: `hide:<deviceId>:<capabilityId>`
  const FLASH_MS = 700; // how long a pressed button is lit
  const SEGMENTS_MAX = 3; // a list with up to this many choices is a segmented control; a longer one opens a list
  const COMPACT_MAX = 6; // compact: the most buttons in a row

  const DEFAULT_STRINGS = {
    selectDevices: 'Select a device in the widget settings.',
    error: 'Could not load the device.',
    unavailable: 'Unavailable',
    nothing: 'This device has no buttons or options.',
    failed: 'Could not change __name__.',
    renameFailed: 'Could not save the name.',
    choosing: 'Tap a button or option to show or hide it.',
    allHidden: 'Every button and option is hidden.',
    chooseFailed: 'Could not save your choice.',
    on: 'On',
    off: 'Off',
  };

  // A list's icon when the capability has none: three sliders.
  const PICKER_GLYPH = quick.svg('3.4 3.4 17.2 17.2', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h5M13 12h7"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="11" cy="12" r="2"/>');

  const base = id => String(id).split('.')[0];
  /** A driver's lower-case title (`vacuum & mop`) with a capital, as the sheet shows it. */
  const capital = s => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);
  /** An alarm's title without the word Alarm at its end (`Problem Alarm`), which the warning line says already. */
  const alarmTitle = s => String(s).replace(/\s+alarm$/i, '');

  /**
   * @param {HTMLElement} root
   * @param {{ t?: (key: string, tokens?: object) => string, renameTiles?: boolean,
   *   onRename?: (key: string, name: string) => Promise<any>, chooseButtons?: boolean, showPickers?: boolean, showAlarms?: boolean, layout?: string, columns?: string,
   *   color?: string, colorStyle?: string, onSet?: (deviceId: string, capabilityId: string, value: unknown) => Promise<any>,
   *   onHaptic?: () => void, onHeight?: (h: number) => void }} opts
   */
  function createDevicePanelWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('devicepanel', DEFAULT_STRINGS, opts);
    const showPickers = opts.showPickers === true;
    const showAlarms = opts.showAlarms !== false;
    const compact = opts.layout === 'compact';

    let device = null; // { id, name, icon, quickAction, actions, pickers, status, alarms, offline? } | { id, missing }
    const flashing = new Map(); // capabilityId → until
    // A value just sent (an on/off, a list's choice), shown until the device says the same or 10 s pass.
    const optimistic = hoped(() => render(), undefined, (d, capabilityId) => {
      const x = [...d.actions, ...d.pickers].find(c => c.id === capabilityId);
      return x ? x.value : null;
    });
    // What failed: a lasting message replaces the card, a transient one goes by itself.
    const message = messageLine(() => render(), { clear: () => { device = null; } });
    let shaking = null; // a rename field's key whose save failed
    const typed = tileNames(opts, () => render(), (key) => {
      if (key.startsWith(HIDE)) {
        message.set(t('chooseFailed'), true);
        shake(body.querySelector(`[data-cap="${CSS.escape(key.slice(key.lastIndexOf(':') + 1))}"]`));
        return;
      }
      shaking = key;
      setTimeout(() => { if (shaking === key) shaking = null; }, 400);
      message.set(t('renameFailed'), true);
    });
    // Choose buttons: every button and list is drawn, a tap shows or hides it. Rename tiles comes first.
    const choosing = opts.chooseButtons === true && !typed.renaming;

    root.classList.add('dp');
    root.classList.toggle('renaming', typed.renaming);
    root.classList.toggle('dp-choosing', choosing);
    root.classList.toggle('dp-compact', compact);
    root.dataset.columns = ['3', '5'].includes(String(opts.columns)) ? String(opts.columns) : '4';
    applyColors(root, { style: opts.colorStyle, color: opts.color, fallback: 'blue' });
    const body = el('div', { class: 'dp-body' }, root);
    const messageEl = el('div', { class: 'dp-message', dir: 'auto' }, root);
    const touches = touchGuard();

    function setState(list) {
      const first = Array.isArray(list) ? list[0] : null;
      device = first && typeof first === 'object' ? first : null;
      message.reset();
      render();
    }

    /** A realtime change of one of the panel's capabilities. */
    function pushChange({ deviceId, capabilityId, value }) {
      if (!device || 'missing' in device || device.id !== deviceId) return;
      const all = [...device.actions, ...device.pickers, ...device.status, ...device.alarms];
      const x = all.find(c => c.id === capabilityId);
      if (!x) return;
      x.value = value;
      // A list's choice is hoped for by its id as text (`values`' ids), which a device may report as a number.
      optimistic.confirm(deviceId, capabilityId, device.pickers.includes(x) && value != null ? String(value) : value);
      render();
    }

    const keyOf = capabilityId => `${device.id}:${capabilityId}`;
    const labelOf = x => typed.name(keyOf(x.id), capital(x.title));
    const nameOf = d => typed.name(d.id, d.name);
    const isHidden = x => !!typed.name(HIDE + keyOf(x.id), '');
    /** What the card shows: every button and list while choosing, else those not hidden. */
    const shownActions = d => (choosing ? d.actions : d.actions.filter(a => !isHidden(a)));
    const shownPickers = d => (!showPickers ? [] : choosing ? d.pickers : d.pickers.filter(p => !isHidden(p)));

    /** Choose buttons: shows a hidden button or list, hides a shown one. */
    function toggleHidden(x) {
      if (opts.onHaptic) opts.onHaptic();
      typed.save(HIDE + keyOf(x.id), isHidden(x) ? '' : '1');
    }

    /** While choosing, a button or list row's mark: ticked while shown. */
    function chooseMark(node, x) {
      const hidden = isHidden(x);
      node.classList.toggle('dp-hidden', hidden);
      node.setAttribute('aria-pressed', String(!hidden));
      el('span', { class: 'dp-tick', 'aria-hidden': 'true' }, node);
    }

    /** The state line: each of the device's state values (a list's choice, the battery), joined. */
    function stateText(d) {
      return d.status.map((s) => {
        if (s.value == null) return '';
        if (s.values) {
          const c = s.values.find(v => v.id === String(s.value));
          return capital(c ? c.title : String(s.value));
        }
        if (typeof s.value === 'number') return `${Math.round(s.value)}${s.units ? ` ${s.units}` : ''}`;
        return '';
      }).filter(Boolean).join(' · ');
    }

    /** Sends one change; a failure shakes what was tapped, says so and drops what was hoped for. */
    function send(node, capabilityId, value, hope) {
      if (!opts.onSet) return;
      const d = device;
      if (hope) {
        optimistic.set(d.id, capabilityId, value);
        setTimeout(render, 10050);
      }
      if (opts.onHaptic) opts.onHaptic();
      Promise.resolve()
        .then(() => opts.onSet(d.id, capabilityId, value))
        .catch((err) => {
          console.error(err);
          optimistic.drop(d.id, capabilityId);
          const x = [...d.actions, ...d.pickers].find(c => c.id === capabilityId);
          message.set(t('failed', { name: x ? labelOf(x) : capabilityId }), true);
          render();
          shake(body.querySelector(`[data-cap="${CSS.escape(capabilityId)}"]`) || node);
        });
    }

    /** A button: an on/off switches, any other is pressed (sent `true`) and flashes. */
    function press(a, node) {
      if (typed.renaming) return;
      if (choosing) { toggleHidden(a); return; }
      if (a.toggle) {
        send(node, a.id, optimistic.shown(device, a.id) !== true, true);
      } else {
        flashing.set(a.id, Date.now() + FLASH_MS);
        setTimeout(render, FLASH_MS + 20);
        send(node, a.id, true, false);
      }
      render();
    }

    function header(card, d) {
      const head = el('div', { class: 'dp-head' }, card);
      const icon = el('span', { class: `dp-icon${d.icon ? '' : ' fallback'}` }, head);
      setMask(icon, d.icon || null, '--dp-mask');
      const text = el('div', { class: 'dp-text' }, head);
      el('div', { class: 'dp-name', dir: 'auto', text: nameOf(d) }, text);
      const state = d.offline ? t('unavailable') : stateText(d);
      // Compact: the alarms that are on lead the state line, in orange, instead of a line of their own.
      const alarm = compact ? alarmText(d) : '';
      if (state || alarm) {
        const line = el('div', { class: `dp-state${d.offline ? ' warn' : ''}`, dir: 'auto' }, text);
        if (alarm) el('span', { class: 'dp-state-alarm', role: 'status', text: alarm }, line);
        if (alarm && state) line.append(' · ');
        if (state) line.append(state);
      }
    }

    /** The alarms that are on, joined; empty without Show alarms. */
    function alarmText(d) {
      if (!showAlarms) return '';
      return d.alarms.filter(a => a.value === true).map(a => capital(alarmTitle(a.title))).join(' · ');
    }

    function buttons(card, d) {
      const actions = shownActions(d);
      if (!actions.length) return;
      const grid = el('div', { class: 'dp-btns' }, card);
      if (compact) grid.style.setProperty('--dp-n', String(Math.min(actions.length, COMPACT_MAX)));
      for (const a of actions) {
        const on = a.toggle && optimistic.shown(d, a.id) === true;
        const lit = !a.toggle && (flashing.get(a.id) || 0) > Date.now();
        const label = labelOf(a);
        const node = el('div', {
          class: `dp-btn${on ? ' on' : ''}${lit ? ' flash' : ''}${a.id === d.quickAction && !a.toggle ? ' main' : ''}`,
          role: 'button', tabindex: '0', 'data-cap': a.id,
          'aria-label': a.toggle ? `${label}: ${t(on ? 'on' : 'off')}` : label,
        }, grid);
        if (a.toggle) node.setAttribute('aria-pressed', String(on));
        if (compact) node.title = label; // no name under the icon: a mouse's hover shows it
        if (choosing) chooseMark(node, a);
        const o = el('span', { class: 'dp-o' }, node);
        const glyph = el('span', { class: 'dp-glyph' }, o);
        setMask(glyph, a.icon || (base(a.id) === 'onoff' ? quick.glyphs.power : quick.glyphs.button), '--dp-mask');
        el('span', { class: 'dp-label', dir: 'auto', text: label }, node);
        onTap(node, () => press(a, node), { guard: touches });
      }
    }

    function pickers(card, d) {
      const shown = shownPickers(d);
      if (!shown.length) return;
      const list = el('div', { class: 'dp-pickers' }, card);
      if (compact) { chips(list, d, shown); return; }
      for (const p of shown) {
        const row = el('div', { class: 'dp-pk', 'data-cap': p.id }, list);
        if (choosing) {
          // The whole row shows or hides the list; its choices are only drawn.
          row.setAttribute('role', 'button');
          row.setAttribute('tabindex', '0');
          row.setAttribute('aria-label', capital(p.title));
          chooseMark(row, p);
          onTap(row, () => toggleHidden(p), { guard: touches });
        }
        const icon = el('span', { class: 'dp-pk-icon' }, row);
        setMask(icon, p.icon || PICKER_GLYPH, '--dp-mask');
        const label = labelOf(p);
        el('span', { class: 'dp-pk-label', dir: 'auto', text: label }, row);
        const value = optimistic.shown(d, p.id);
        const current = value == null ? null : String(value);
        if (p.values.length <= SEGMENTS_MAX) {
          const seg = el('div', { class: 'dp-seg', role: 'radiogroup', 'aria-label': label }, row);
          for (const c of p.values) {
            const on = c.id === current;
            const b = el('div', { class: `dp-seg-b${on ? ' on' : ''}`, role: 'radio', tabindex: '0', 'aria-checked': String(on), dir: 'auto', text: capital(c.title) }, seg);
            if (!choosing) onTap(b, () => { if (c.id !== current) { send(b, p.id, c.id, true); render(); } }, { guard: touches });
          }
        } else {
          const chosen = p.values.find(c => c.id === current);
          const sel = el('label', { class: 'dp-sel' }, row);
          el('span', { class: 'dp-sel-text', dir: 'auto', text: chosen ? capital(chosen.title) : '–' }, sel);
          listSelect(sel, d, p, current);
        }
      }
    }

    /** A hidden native select over `field`: a tap opens the system's own list of the choices. */
    function listSelect(field, d, p, current) {
      const chosen = p.values.find(c => c.id === current);
      const select = el('select', { 'aria-label': labelOf(p) }, field);
      if (!chosen) el('option', { value: '', text: '–' }, select);
      for (const c of p.values) el('option', { value: c.id, text: capital(c.title) }, select);
      select.value = chosen ? chosen.id : '';
      if (choosing) select.disabled = true;
      select.addEventListener('change', () => {
        if (select.value && select.value !== current) { send(field, p.id, select.value, true); render(); }
      });
    }

    /** Compact: each list a chip with its icon, name and choice, which opens the list (however few its choices). */
    function chips(list, d, shown) {
      for (const p of shown) {
        const current = optimistic.shown(d, p.id) == null ? null : String(optimistic.shown(d, p.id));
        const chosen = p.values.find(c => c.id === current);
        const chip = el('label', { class: 'dp-chip', 'data-cap': p.id }, list);
        if (choosing) {
          chip.setAttribute('role', 'button');
          chip.setAttribute('tabindex', '0');
          chip.setAttribute('aria-label', capital(p.title));
          chooseMark(chip, p);
          onTap(chip, () => toggleHidden(p), { guard: touches });
        }
        const icon = el('span', { class: 'dp-pk-icon' }, chip);
        setMask(icon, p.icon || PICKER_GLYPH, '--dp-mask');
        el('span', { class: 'dp-chip-label', dir: 'auto', text: labelOf(p) }, chip);
        el('span', { class: 'dp-chip-value', dir: 'auto', text: chosen ? capital(chosen.title) : '–' }, chip);
        listSelect(chip, d, p, current);
      }
    }

    function alarms(card, d) {
      const text = compact ? '' : alarmText(d);
      if (text) el('div', { class: 'dp-warn', dir: 'auto', role: 'status', text }, card);
    }

    /** Rename tiles: a field for the device, each button and each list shown. */
    function renameCard(d) {
      const card = el('section', { class: 'dp-card dp-renaming' }, body);
      const field = (key, own) => {
        const row = el('div', { class: `dp-rename-row${key === shaking ? ' shake' : ''}`, 'data-rename': key }, card);
        row.append(typed.field(key, own));
      };
      field(d.id, d.name);
      for (const a of shownActions(d)) field(keyOf(a.id), capital(a.title));
      for (const p of shownPickers(d)) field(keyOf(p.id), capital(p.title));
    }

    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);

    function render() {
      // A field being typed in isn't taken away (moving it would end the typing): drawn once it's left.
      const active = document.activeElement;
      if (typed.renaming && active && active.classList.contains('wk-rename') && body.contains(active)) {
        active.addEventListener('blur', () => render(), { once: true });
        return;
      }
      // A list that's open keeps its select: drawn again once it's closed.
      if (active && active.tagName === 'SELECT' && body.contains(active)) {
        active.addEventListener('blur', () => render(), { once: true });
        return;
      }
      body.textContent = '';
      const d = device;
      let note = '';
      if (d && 'missing' in d) {
        const card = el('section', { class: 'dp-card missing' }, body);
        const head = el('div', { class: 'dp-head' }, card);
        el('span', { class: 'dp-icon fallback' }, head);
        el('div', { class: 'dp-name', dir: 'auto', text: t('unavailable') }, el('div', { class: 'dp-text' }, head));
      } else if (d) {
        if (typed.renaming) renameCard(d);
        else {
          const card = el('section', { class: 'dp-card' }, body);
          header(card, d);
          buttons(card, d);
          pickers(card, d);
          alarms(card, d);
          markOffline(card, d.offline, t('unavailable'));
          const any = d.actions.length || (showPickers && d.pickers.length);
          if (!any) note = t('nothing');
          else if (choosing) note = t('choosing');
          else if (!shownActions(d).length && !shownPickers(d).length) note = t('allHidden');
        }
      }
      const shown = message.text || note;
      messageEl.textContent = shown;
      messageEl.style.display = shown ? '' : 'none';
      messageEl.classList.toggle('error', !!message.text && !!d);
      reportHeight();
    }

    if (typeof ResizeObserver === 'function') new ResizeObserver(() => reportHeight()).observe(body);
    render();

    return { setState, setNames: typed.set, pushChange, setMessage: (text, transient) => message.set(text, transient), render, t };
  }

  window.createDevicePanelWidget = createDevicePanelWidget;
})();
