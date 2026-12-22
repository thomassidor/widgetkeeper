/*
 * The web dashboards page — the pickers in the settings dialog: devices, device values and autocompletes. A part of
 * the page (settings/dashboard.js): mountWebDashboards() runs it once with `wd`, the page's shared state and
 * functions. The core's functions and constants are taken from `wd` at the top; the state that changes, and the
 * other parts' functions, are read as `wd.<name>`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  window.WidgetkeeperWeb.part('pickers', (wd) => {
    const { bracketQuery, button, el, homeyRequest, icon, request, t, toast } = wd;

    /** A device's icon: Homey's own drawing (a black glyph, inverted in dark mode), else a rounded square. */
    function deviceIcon(dev, className) {
      const box = el('span', `wd-devicon${className ? ` ${className}` : ''}`);
      if (dev && dev.icon) {
        const img = el('img');
        img.src = dev.icon;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => img.remove());
        box.append(img);
      }
      return box;
    }

    /** `Kitchen`, or `Ground floor › Kitchen` when the room sits under another zone. */
    const roomLabel = (dev) => (dev.zone ? [...dev.zone.path, dev.zone.name].join(' › ') : t('noRoom'));

    /**
     * The widget's devices in its settings: the chosen ones in their order (the widget's tiles follow it; drag the
     * grip to change it, ✕ to drop one) and a button that opens the device picker.
     */
    function devicePicker(def, draft, openAtOnce, onChange = () => {}) {
      const singular = def.devices.singular;
      const wrap = el('section', 'wd-set-card wd-set-devices');
      const head = el('div', 'wd-set-cardhead');
      const count = el('span', 'wd-set-count');
      const list = el('div', 'wd-devlist');
      const hint = el('p', 'wd-hint', t('dragToOrder'));
      let byId = null; // id → device, once loaded
      // Another app's widget sends its filter: only this page can read that app's manifest.
      const filter = def.app ? `&class=${encodeURIComponent(def.devices.class)}&capabilities=${encodeURIComponent(def.devices.capabilities)}${def.devices.app ? '&app=1' : ''}` : '';
      const loading = request('GET', `/web/devices?type=${encodeURIComponent(def.type)}${filter}`).then((items) => {
        byId = new Map((items || []).map(d => [d.id, d]));
        draw();
        return items || [];
      });
      loading.catch((err) => { list.textContent = ''; list.append(el('p', 'wd-error', String(err.message || err))); });
      const choose = button('wd-btn small', '', async () => {
        let items;
        try { items = await loading; } catch (e) { return; }
        chooseDevices(def, items, draft.deviceIds, (ids) => { draft.deviceIds = ids; draw(); });
      });
      const caption = el('h3', 'wd-set-title', singular ? t('device') : t('devices'));
      head.append(caption, count, el('span', 'wd-spacer'), choose);
      wrap.append(head, list, hint);

      function draw() {
        onChange();
        list.textContent = '';
        const ids = draft.deviceIds;
        choose.textContent = t(ids.length ? (singular ? 'changeDevice' : 'changeDevices') : (singular ? 'chooseDevice' : 'chooseDevices'));
        hint.hidden = singular || ids.length < 2;
        count.textContent = singular || !ids.length ? '' : String(ids.length);
        if (!ids.length) { list.append(el('p', 'wd-hint wd-devnone', t('noneChosen'))); return; }
        for (const id of ids) {
          const dev = (byId && byId.get(id)) || { id, name: byId ? t('missingDevice') : '…', zone: null, icon: null, missing: !!byId };
          const row = el('div', `wd-devrow${dev.missing ? ' missing' : ''}`);
          row.dataset.id = id;
          if (!singular && ids.length > 1) {
            const grip = el('span', 'wd-devgrip');
            grip.title = t('drag');
            grip.append(icon('grip'));
            reorderBy(grip, row);
            row.append(grip);
          }
          const text = el('span', 'wd-devtext');
          text.append(el('span', 'wd-devname', dev.name));
          if (byId && !dev.missing) text.append(el('span', 'wd-hint', roomLabel(dev)));
          const remove = button('wd-icon wd-devremove', '', () => {
            draft.deviceIds = draft.deviceIds.filter(x => x !== id);
            draw();
          }, t('remove'));
          remove.append(icon('close'));
          row.append(deviceIcon(dev), text, remove);
          list.append(row);
        }
      }

      /** Drag a row by its grip (pointer events, so touch works): the rows move as it passes their middles. */
      function reorderBy(grip, row) {
        grip.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          grip.setPointerCapture(e.pointerId);
          row.classList.add('lifted');
          const move = (ev) => {
            const rows = [...list.querySelectorAll('.wd-devrow')].filter(r => r !== row);
            const before = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
            if (before) { if (row.nextSibling !== before) list.insertBefore(row, before); } else if (list.lastChild !== row) list.append(row);
          };
          const up = () => {
            grip.removeEventListener('pointermove', move);
            grip.removeEventListener('pointerup', up);
            grip.removeEventListener('pointercancel', up);
            row.classList.remove('lifted');
            draft.deviceIds = [...list.querySelectorAll('.wd-devrow')].map(r => r.dataset.id);
            draw();
          };
          grip.addEventListener('pointermove', move);
          grip.addEventListener('pointerup', up);
          grip.addEventListener('pointercancel', up);
        });
      }

      draw();
      if (openAtOnce && !draft.deviceIds.length) setTimeout(() => choose.click(), 0);
      return wrap;
    }

    /**
     * The device and value pickers' dialog: a search and the room chips over the room groups' box, Cancel below
     * (`actions`, for the device picker's count and Done before it).
     */
    function pickerDialog(title) {
      const { d, body } = wd.dialog(title);
      d.classList.add('wide', 'tall');
      const tools = el('div', 'wd-devtools');
      const search = el('input', 'wd-input');
      search.type = 'search';
      search.placeholder = t('search');
      const rooms = el('div', 'wd-rooms wrap');
      // The chips wrap; on a narrow screen they scroll sideways without a scrollbar: a finger swipes them, and a
      // mouse's wheel turns them here.
      rooms.addEventListener('wheel', (ev) => {
        if (ev.deltaX || !ev.deltaY || rooms.scrollWidth <= rooms.clientWidth) return;
        ev.preventDefault();
        rooms.scrollLeft += ev.deltaY;
      }, { passive: false });
      tools.append(search, rooms);
      const box = el('div', 'wd-devgroups');
      body.append(tools, box);
      const actions = el('div', 'wd-actions');
      d.append(actions);
      return { d, search, rooms, box, actions };
    }

    /** The devices by room, in the order of the rooms' place in the home (`Ground floor › Kitchen`), those without one last. */
    function roomGroups(devices) {
      const groups = new Map();
      for (const dev of devices) {
        const key = dev.zone ? dev.zone.id : '';
        if (!groups.has(key)) groups.set(key, { key, label: dev.zone ? dev.zone.name : t('noRoom'), path: dev.zone ? dev.zone.path : [], devices: [] });
        groups.get(key).devices.push(dev);
      }
      const sortKey = (g) => (g.key ? [...g.path, g.label].join('\u0000').toLowerCase() : '\uffff');
      return [...groups.values()].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    }

    /** The room chips (`[id, label, count]`), `room` the one that's on; a tap calls `pick(id)`. */
    function drawRoomChips(rooms, room, chips, pick) {
      rooms.textContent = '';
      for (const [id, label, n] of chips) {
        const b = button(`wd-room${room === id ? ' on' : ''}`, '', () => pick(id));
        b.append(el('span', null, label), el('span', 'wd-room-count', String(n)));
        b.setAttribute('aria-pressed', String(room === id));
        rooms.append(b);
      }
    }

    /** A room group's heading: the zones above it, its name, and `extra` (Select all) on the right. */
    function groupHead(g, extra) {
      const head = el('div', 'wd-devgroup-head');
      const title = el('div', 'wd-devgroup-title');
      if (g.path.length) title.append(el('span', 'wd-hint', g.path.join(' › ')));
      title.append(el('h3', 'wd-h2', g.label));
      head.append(title);
      if (extra) head.append(extra);
      return head;
    }

    /**
     * The device picker: a wide dialog over the settings, with a search, the rooms as filters and the devices grouped
     * by room as tiles. One device: a tap picks it. Several: taps tick them (in that order), a room's Select all ticks
     * the room, and Done keeps it.
     */
    function chooseDevices(def, items, current, onDone) {
      const singular = def.devices.singular;
      let chosen = current.slice();
      const { d, search, rooms, box: groupsBox, actions } = pickerDialog(t(singular ? 'chooseDevice' : 'chooseDevices'));
      const count = el('span', 'wd-muted wd-devcount');
      if (singular) {
        actions.append(button('wd-btn quiet', t('cancel'), () => d.close()));
      } else {
        actions.append(count, el('span', 'wd-spacer'), button('wd-btn quiet', t('cancel'), () => d.close()),
          button('wd-btn primary', t('done'), () => { onDone(chosen); d.close(); }));
      }

      const ordered = roomGroups(items);
      let room = 'all'; // 'all', 'chosen' or a zone id ('' for no room)

      function drawRooms() {
        const chips = [['all', t('allRooms'), items.length]];
        if (!singular) chips.push(['chosen', t('chosen'), chosen.length]);
        if (ordered.length > 1) for (const g of ordered) chips.push([g.key, g.label, g.devices.length]);
        drawRoomChips(rooms, room, chips, (id) => { room = id; drawRooms(); draw(); });
      }

      function draw() {
        const q = search.value.trim().toLowerCase();
        const scroll = groupsBox.scrollTop;
        groupsBox.textContent = '';
        count.textContent = t('chosenCount', { count: chosen.length });
        let shown = 0;
        for (const g of ordered) {
          if (room !== 'all' && room !== 'chosen' && room !== g.key) continue;
          const devices = g.devices.filter(dev => (room !== 'chosen' || chosen.includes(dev.id))
            && (!q || `${dev.name} ${roomLabel(dev)}`.toLowerCase().includes(q)));
          if (!devices.length) continue;
          shown += devices.length;
          const group = el('section', 'wd-devgroup');
          let selectAll = null;
          if (!singular) {
            const all = devices.every(dev => chosen.includes(dev.id));
            selectAll = button('wd-btn quiet small', t(all ? 'clearAll' : 'selectAll'), () => {
              if (all) chosen = chosen.filter(id => !devices.some(dev => dev.id === id));
              else for (const dev of devices) if (!chosen.includes(dev.id)) chosen.push(dev.id);
              drawRooms();
              draw();
            });
          }
          const head = groupHead(g, selectAll);
          const tiles = el('div', 'wd-devtiles');
          for (const dev of devices) {
            const on = chosen.includes(dev.id);
            const tile = button(`wd-devtile${on ? ' on' : ''}`, '', () => {
              if (singular) { onDone([dev.id]); d.close(); return; }
              chosen = on ? chosen.filter(id => id !== dev.id) : [...chosen, dev.id];
              drawRooms();
              draw();
            });
            tile.setAttribute('aria-pressed', String(on));
            const mark = el('span', 'wd-devcheck');
            mark.append(icon('check'));
            const order = chosen.indexOf(dev.id);
            if (!singular && on && chosen.length > 1) mark.dataset.n = String(order + 1);
            tile.append(deviceIcon(dev, 'large'), el('span', 'wd-devtile-name', dev.name), mark);
            tiles.append(tile);
          }
          group.append(head, tiles);
          groupsBox.append(group);
        }
        if (!shown) groupsBox.append(el('p', 'wd-hint', t('noDevices')));
        groupsBox.scrollTop = scroll;
      }

      search.addEventListener('input', draw);
      drawRooms();
      draw();
      d.showModal();
      search.focus();
    }

    /**
     * The devices with the values a widget's slots may show (`/web/values`), shared by its slots while they're open
     * and read again after 30 s, so a dialog shows current readings.
     */
    const valueLists = new Map(); // type → {at, promise}
    function valueDevices(type) {
      const hit = valueLists.get(type);
      if (hit && Date.now() - hit.at < 30e3) return hit.promise;
      const promise = request('GET', `/web/values?type=${encodeURIComponent(type)}`).then(items => items || []);
      promise.catch(() => valueLists.delete(type));
      valueLists.set(type, { at: Date.now(), promise });
      return promise;
    }

    /** A value as its tile shows it (the kit's `formatValue()`, which the page loads first). */
    function formatReading(cap) {
      return window.WidgetkeeperKit.formatValue(cap, cap.value, key => t(key === 'on' ? 'valueOn' : 'valueOff'));
    }

    /** What a slot keeps (as its autocomplete's item, `listCapabilitySlots()`): the widgets read the id. */
    function slotItem(dev, cap) {
      const description = [dev.zone && dev.zone.name, cap.units].filter(Boolean).join(' · ');
      return { id: `${dev.id}:${cap.id}`, name: `${dev.name} · ${cap.title}`, ...(description ? { description } : {}) };
    }

    /**
     * A device value slot (Device Values' and Sparklines' tiles): the chosen value as a row (the device's icon, the
     * value's name over the device and room; a tap changes it, ✕ empties the tile), or a button that opens the picker.
     */
    function valuePicker(def, s, draft, changed = () => {}) {
      const wrap = el('div', 'wd-valsel');
      let devices = null;
      valueDevices(def.type).then((list) => { devices = list; draw(); }, () => {});

      const find = (id) => {
        const i = typeof id === 'string' ? id.indexOf(':') : -1;
        if (i < 0 || !devices) return null;
        // Every app's logged values come as a device `log` of its own (`valueDevices()`), so look in each with the id.
        for (const dev of devices) {
          const cap = dev.id === id.slice(0, i) && dev.caps.find(c => c.id === id.slice(i + 1));
          if (cap) return { dev, cap };
        }
        return null;
      };
      const open = async () => {
        let list;
        try { list = await valueDevices(def.type); } catch (err) { toast(String(err.message || err)); return; }
        devices = list;
        const v = draft.settings[s.id];
        chooseValue(list, v && v.id, (item) => { draft.settings[s.id] = item; draw(); changed(); });
      };

      function draw() {
        wrap.textContent = '';
        const v = draft.settings[s.id];
        const id = v && typeof v.id === 'string' && v.id.includes(':') ? v.id : null;
        if (!id) {
          wrap.append(button('wd-btn', t('chooseValue'), open));
          return;
        }
        const hit = find(id);
        const row = button(`wd-valrow${devices && !hit ? ' missing' : ''}`, '', open);
        row.title = t('changeValue');
        const text = el('span', 'wd-devtext');
        if (hit) {
          text.append(el('span', 'wd-devname', hit.cap.title),
            el('span', 'wd-hint', [hit.dev.name, hit.dev.zone && hit.dev.zone.name].filter(Boolean).join(' · ')));
        } else {
          text.append(el('span', 'wd-devname', v.name || id), el('span', 'wd-hint', devices ? t('missingValue') : '…'));
        }
        row.append(deviceIcon(hit && hit.dev), text);
        if (hit) row.append(el('span', 'wd-valreading', formatReading(hit.cap)));
        const remove = button('wd-icon wd-devremove', '', () => { draft.settings[s.id] = null; draw(); changed(); }, t('clear'));
        remove.append(icon('close'));
        const line = el('div', 'wd-valline');
        line.append(row, remove);
        wrap.append(line);
      }

      draw();
      return wrap;
    }

    /**
     * The device value picker: the device picker's dialog (a search, the rooms as filters, each room's devices as
     * tiles), where a device opens its values with their readings and a tap on one picks it. A search also lists the
     * matching values straight away (`temperature` gives every temperature), so one tap is enough.
     */
    function chooseValue(devices, currentId, onDone) {
      const { d, search, rooms, box, actions } = pickerDialog(t('chooseValue'));
      actions.append(el('span', 'wd-spacer'), button('wd-btn quiet', t('cancel'), () => d.close()));

      const pick = (dev, cap) => { onDone(slotItem(dev, cap)); d.close(); };

      const ordered = roomGroups(devices);
      let room = 'all';
      // The device whose values show, or null for the rooms; opens at the current choice's device.
      const sep = typeof currentId === 'string' ? currentId.indexOf(':') : -1;
      let device = sep > 0 ? devices.find(x => x.id === currentId.slice(0, sep) && x.caps.some(c => c.id === currentId.slice(sep + 1))) || null : null;

      function drawRooms() {
        rooms.hidden = !!device || ordered.length < 2;
        drawRoomChips(rooms, room, [['all', t('allRooms'), devices.length], ...ordered.map(g => [g.key, g.label, g.devices.length])],
          (id) => { room = id; drawRooms(); draw(); });
      }

      /** A value's row: its title over the device (with the device's icon when `withDevice`), and its reading. */
      function valueRow(dev, cap, withDevice) {
        const on = `${dev.id}:${cap.id}` === currentId;
        const row = button(`wd-valoption${on ? ' on' : ''}`, '', () => pick(dev, cap));
        const text = el('span', 'wd-devtext');
        text.append(el('span', 'wd-devname', cap.title));
        if (withDevice) text.append(el('span', 'wd-hint', dev.name));
        if (withDevice) row.append(deviceIcon(dev));
        row.append(text, el('span', 'wd-valreading', formatReading(cap)));
        const mark = el('span', 'wd-valcheck');
        if (on) mark.append(icon('check'));
        row.append(mark);
        return row;
      }

      function draw() {
        box.textContent = '';
        drawRooms();
        if (device) { drawDevice(); return; }
        const q = search.value.trim().toLowerCase();
        let shown = 0;
        for (const g of ordered) {
          if (room !== 'all' && room !== g.key) continue;
          const section = el('section', 'wd-devgroup');
          if (!q) {
            // The devices as tiles; a tap opens its values.
            const tiles = el('div', 'wd-devtiles');
            for (const dev of g.devices) {
              // By its values too: every app's logged values come as a device `log` (`valueDevices()`).
              const chosen = sep > 0 && dev.id === currentId.slice(0, sep) && dev.caps.some(c => c.id === currentId.slice(sep + 1));
              const tile = button(`wd-devtile${chosen ? ' on' : ''}`, '', () => { device = dev; box.scrollTop = 0; draw(); });
              tile.append(deviceIcon(dev, 'large'), el('span', 'wd-devtile-name', dev.name),
                el('span', 'wd-hint wd-valnames', dev.caps.map(c => c.title).join(', ')));
              tiles.append(tile);
            }
            shown += g.devices.length;
            section.append(groupHead(g), tiles);
          } else {
            // A search lists the values: all of a device whose name or room matches, else those whose title does.
            const list = el('div', 'wd-vallist');
            for (const dev of g.devices) {
              const whole = `${dev.name} ${roomLabel(dev)}`.toLowerCase().includes(q);
              for (const cap of dev.caps) {
                if (!whole && !`${cap.title} ${cap.id}`.toLowerCase().includes(q)) continue;
                list.append(valueRow(dev, cap, true));
                shown++;
              }
            }
            if (!list.childElementCount) continue;
            section.append(groupHead(g), list);
          }
          box.append(section);
        }
        if (!shown) box.append(el('p', 'wd-hint', t(q ? 'noValues' : 'noDevices')));
      }

      /** One device's values, with a way back to the rooms. */
      function drawDevice() {
        const head = el('div', 'wd-valhead');
        const back = button('wd-btn quiet small wd-valback', '', () => { device = null; draw(); search.focus(); });
        back.append(icon('left'), el('span', null, t('allDevices')));
        const who = el('div', 'wd-valwho');
        const text = el('span', 'wd-devtext');
        text.append(el('span', 'wd-devname', device.name), el('span', 'wd-hint', roomLabel(device)));
        who.append(deviceIcon(device, 'large'), text);
        head.append(back, who);
        const list = el('div', 'wd-vallist');
        for (const cap of device.caps) list.append(valueRow(device, cap, false));
        box.append(head, list);
      }

      // Typing goes back to the rooms, where the search lists the matching values.
      search.addEventListener('input', () => { device = null; draw(); });
      draw();
      d.showModal();
      if (!device) search.focus();
    }

    /** Whether a list's row is what the setting holds: by id, or for the thermostat's presets (no id) by what they set. */
    function isChosen(current, item) {
      if (!current || current.id === 'none') return false;
      if (current.id !== undefined || item.id !== undefined) return current.id === item.id;
      return current.capabilityId !== undefined && current.capabilityId === item.capabilityId && current.value === item.value;
    }

    /**
     * A choice with a search under it (an autocomplete setting's, the Widget Builder's Flows, variables and pictures):
     * the head is `label()` and Clear (`onClear`, while `chosen()`), a tap opens the search; `fetch(query)` gives the
     * rows, `onPick(item)` takes one, `isCurrent(item)` ticks it. A `hint` row only says something (`Pick a device
     * first`, `12 more: keep typing`).
     * @param {{ label: () => string, chosen: () => boolean, onClear: () => void, fetch: (query: string) => Promise<any[]>,
     *   onPick: (item: any) => void, isCurrent?: (item: any) => boolean, debounce?: number }} opts
     */
    function searchPicker({ label, chosen, onClear, fetch, onPick, isCurrent = () => false, debounce = 250 }) {
      const wrap = el('div', 'wd-picker');
      const head = el('div', 'wd-row');
      const pick = button('wd-btn wd-choice', '', () => toggle());
      const clear = button('wd-btn quiet small', t('clear'), () => {
        onClear();
        relabel();
      });
      head.append(pick, clear);
      const search = el('input', 'wd-input');
      search.type = 'search';
      search.placeholder = t('search');
      const list = el('div', 'wd-options');
      wrap.append(head);
      const relabel = () => {
        pick.textContent = label();
        clear.hidden = !chosen();
      };
      relabel();
      let open = false;
      let seq = 0;
      let timer = null;
      let listed = null; // the text the rows are for
      let entered = false; // Enter, before the rows for the text typed were there
      const load = async () => {
        const mine = ++seq;
        const query = search.value;
        try {
          const items = await fetch(query);
          if (mine !== seq) return;
          listed = query;
          list.textContent = '';
          if (!items || !items.length) list.append(el('p', 'wd-hint', t('nothingFound')));
          for (const item of items || []) {
            if (item.hint) {
              list.append(el('p', 'wd-hint', item.description || item.name));
              continue;
            }
            const row = button('wd-option', '', () => {
              onPick(item);
              relabel();
              toggle(false);
            });
            if (item.image) {
              const img = el('img', 'wd-option-image');
              img.src = item.image;
              img.alt = '';
              row.append(img);
            }
            const text = el('span', 'wd-option-text');
            text.append(el('span', 'wd-option-name', item.name));
            if (item.description) text.append(el('span', 'wd-hint', item.description));
            row.append(text);
            if (isCurrent(item)) {
              row.classList.add('current');
              row.setAttribute('aria-current', 'true');
              const mark = icon('check');
              mark.classList.add('wd-option-mark');
              row.append(mark);
            }
            list.append(row);
          }
          if (entered && rows()[0]) rows()[0].click();
        } catch (err) {
          if (mine !== seq) return;
          listed = null;
          list.textContent = '';
          list.append(el('p', 'wd-error', String(err.message || err)));
        }
      };
      search.addEventListener('input', () => {
        entered = false;
        clearTimeout(timer);
        timer = setTimeout(load, debounce);
      });
      // The arrows go from the search to the rows and between them, Enter in the search takes the first (a row is a
      // button: Enter on one presses it), Escape on a row goes back to the search.
      const rows = () => [...list.querySelectorAll('.wd-option')];
      search.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (rows()[0]) rows()[0].focus();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (listed === search.value) { if (rows()[0]) rows()[0].click(); return; }
          // The rows are still an earlier search's: this one's first, once they're here.
          clearTimeout(timer);
          entered = true;
          load();
        }
      });
      list.addEventListener('keydown', (e) => {
        const all = rows();
        const at = all.indexOf(e.target);
        if (at < 0) return;
        if (e.key === 'ArrowDown' && all[at + 1]) {
          e.preventDefault();
          all[at + 1].focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          (all[at - 1] || search).focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          search.focus();
        }
      });
      function toggle(on = !open) {
        open = on;
        listed = null;
        entered = false;
        wrap.classList.toggle('open', open);
        if (open) {
          wrap.append(search, list);
          search.value = '';
          list.textContent = '';
          load();
          search.focus();
        } else {
          search.remove();
          list.remove();
        }
      }
      return wrap;
    }

    /** An autocomplete setting: the choice, and a search through the app's own listener (with the draft's settings). */
    function autocompletePicker(def, s, draft, changed = () => {}) {
      return searchPicker({
        label: () => { const v = draft.settings[s.id]; return v && v.name ? v.name : t('choose'); },
        chosen: () => !!draft.settings[s.id],
        onClear: () => { draft.settings[s.id] = null; changed(); },
        // The page's key goes along: the Smart Stack's dashboards are read with the app's stored key. Another app's
        // autocomplete is Homey's to ask that app (it needs a key with full access, as Homey's list of them does).
        fetch: query => (def.app
          ? homeyRequest('GET', `/manager/dashboards/appwidget/${encodeURIComponent(def.type)}/autocomplete?${bracketQuery(new URLSearchParams({ settingId: s.id, query }), draft.settings, 'settings')}`)
          : request('POST', '/web/autocomplete', { type: def.type, setting: s.id, query, settings: draft.settings, key: wd.key })),
        onPick: (item) => {
          const chosen = {};
          for (const k in item) if (k !== 'image') chosen[k] = item[k];
          draft.settings[s.id] = chosen;
          changed();
        },
        isCurrent: item => isChosen(draft.settings[s.id], item),
      });
    }

    Object.assign(wd, { autocompletePicker, searchPicker, chooseDevices, chooseValue, devicePicker, valueDevices, valuePicker, isChosen });
  });
})();
