/*
 * Sparklines: Device Values' tiles (widgets/values) with a small chart of each value's recent history,
 * its lowest and highest value at the chart's right edge. Display only.
 * Plain browser JS (served as-is).
 */
(function () {
  const { el, tileNames, formatNumber, formatValue, decimalsSetting, valueGlyph: glyph, applyColors, timeSpan, isTimeSpan, sixHourLog, messageLine, markOffline } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const DEFAULT_STRINGS = {
    selectSlots: 'Pick device values in the widget settings.',
    error: 'Could not load the values.',
    unavailable: 'Unavailable',
    renameFailed: 'Could not save the name.',
  };

  /** The chart's vertical padding, so the line and the dot aren't cut at the top and bottom. */
  const PAD = 3;

  /** The capability's own icon, else the glyph; batteries always get the glyph (drivers' own differ, some with a fixed level). */
  function iconFor(s) {
    if ('missing' in s || s.capabilityId.split('.')[0] === 'measure_battery') return glyph(s.capabilityId);
    return s.capability.icon || glyph(s.capabilityId);
  }


  /**
   * The line and area paths for `points` (`[t, v]`, oldest first) drawn over `[from, to]` in a `w` × `h`
   * box, and the lowest and highest value shown. x is by time; y runs from the lowest value (bottom) to
   * the highest (top). A flat series sits in the middle. Null with fewer than 2 points in the span. With `smooth` the
   * line is rounded off (the kit's `smoothValues()`); the scale and the lowest and highest stay the real values.
   * @param {[number, number][]} points
   * @param {number} from @param {number} to @param {number} w @param {number} h @param {boolean} [smooth]
   */
  function sparkPath(points, from, to, w, h, smooth = false) {
    const shown = points.filter(p => p[0] >= from && p[0] <= to && typeof p[1] === 'number' && isFinite(p[1]));
    if (shown.length < 2) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const [, v] of shown) { if (v < min) min = v; if (v > max) max = v; }
    const x = t => Math.round((t - from) / (to - from) * w * 10) / 10;
    const y = v => Math.round((max === min ? h / 2 : PAD + (1 - (v - min) / (max - min)) * (h - 2 * PAD)) * 10) / 10;
    const drawn = smooth ? window.WidgetkeeperKit.smoothValues(shown.map(p => p[1])) : shown.map(p => p[1]);
    const xy = shown.map(([t], i) => [x(t), y(drawn[i])]);
    const line = xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join('');
    const area = `${line}L${xy[xy.length - 1][0]} ${h}L${xy[0][0]} ${h}Z`;
    const [dx, dy] = xy[xy.length - 1];
    return { line, area, dot: { x: dx, y: dy }, min, max };
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const keyOf = s => `${s.deviceId}:${s.capabilityId}`;

  /** Each tile's key for its typed name: the value's own key, then `#2`, `#3` … for repeats, so reordering keeps the names. */
  function nameKeys(slots) {
    const seen = new Map();
    return slots.map((s) => {
      const k = keyOf(s);
      const n = (seen.get(k) || 0) + 1;
      seen.set(k, n);
      return n > 1 ? `${k}#${n}` : k;
    });
  }
  const lastT = points => (points.length ? points[points.length - 1][0] : -Infinity);

  /**
   * @param {HTMLElement} root
   * @param {{ colorStyle?: string, color?: string, smooth?: boolean, t?: (key: string, tokens?: object) => string, span?: string, columns?: number|string,
   *   renameTiles?: boolean, onRename?: (key: string, name: string) => Promise<any>,
   *   now?: () => number, decimals?: (string|number|undefined)[], labels?: Record<string, string>, onHeight?: (h: number) => void }} opts
   */
  function createSparklinesWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('sparklines', DEFAULT_STRINGS, opts);
    const now = opts.now || (() => Date.now());
    const span = isTimeSpan(opts.span) ? opts.span : '24h';
    /**
     * The chart's window at `at` (the kit's `timeSpan()`): a calendar day, week, month or year is the whole period,
     * the last one's ends at its end.
     */
    const windowAt = at => timeSpan(span, at);

    let slots = []; // [{ deviceId, capabilityId, name, capability, value, points } | { deviceId, capabilityId, missing }]
    // What failed: a lasting message replaces the content, a transient one goes by itself.
    const message = messageLine(() => render(), { clear: () => { slots = []; } });

    root.classList.add('sl');
    applyColors(root, { style: opts.colorStyle, color: opts.color }); // no colour (placed before the setting): Homey's blue
    const names = tileNames(opts, () => render(), (key) => {
      const i = nameKeys(slots).indexOf(key);
      const tile = i >= 0 ? tiles.get(`${keyOf(slots[i])}#${i}`) : null;
      if (tile) {
        window.WidgetkeeperKit.shake(tile.tile);
      }
      setMessage(t('renameFailed'), true);
    });
    root.classList.toggle('renaming', names.renaming);
    root.dataset.columns = String(opts.columns) === '1' ? '1' : '2';
    const grid = el('div', { class: 'sl-grid' }, root);
    const messageEl = el('div', { class: 'sl-message', dir: 'auto' }, root);
    const tiles = new Map();
    let offScreen = false; // a Smart Stack page that isn't the one on screen (`setVisible`)

    /**
     * Live points received since the last fetch are kept when a refresh brings an older history (it's cached up to 5 min),
     * unless the value's units changed (°C to °F in the app's settings).
     */
    function setState(list) {
      const previous = new Map();
      for (const s of slots) if (s.points) previous.set(keyOf(s), s);
      slots = (Array.isArray(list) ? list : []).map((s) => {
        if ('missing' in s) return s;
        const points = Array.isArray(s.points) ? s.points.slice() : [];
        const old = previous.get(keyOf(s));
        const after = lastT(points);
        return { ...s, points: points.concat(old && old.capability.units === s.capability.units ? old.points.filter(p => p[0] > after) : []) };
      });
      message.reset();
      render();
    }

    function pushChange({ deviceId, capabilityId, value }) {
      let changed = false;
      const at = now();
      for (const s of slots) {
        if (s.deviceId !== deviceId || s.capabilityId !== capabilityId || 'missing' in s) continue;
        s.value = value;
        const w = windowAt(at);
        // Not for a last day, week …, nor on Homey's 6-hour averages, a month or a year (`sixHourLog()`; the current value
        // still carries the line on to now).
        if (typeof value === 'number' && isFinite(value) && w.end === at && !sixHourLog(s)) {
          s.points.push([at, value]);
          while (s.points.length && s.points[0][0] < w.from) s.points.shift();
        }
        changed = true;
      }
      if (changed && !offScreen) render(); // else drawn when it's back
    }

    function setMessage(text, transient) {
      message.set(text, transient);
    }

    // The SVG and its shapes stay in place; only their attributes change.
    function tileFor(key) {
      let tile = tiles.get(key);
      if (!tile) {
        const node = el('div', { class: 'sl-tile', 'data-slot': key });
        const top = el('div', { class: 'sl-top' }, node);
        const icon = el('span', { class: 'sl-icon' }, top);
        const value = el('span', { class: 'sl-value', dir: 'auto' }, top);
        const chart = el('div', { class: 'sl-chart' }, node);
        const plot = el('svg', { class: 'sl-plot', 'aria-hidden': 'true' }, chart, SVG_NS);
        const area = el('path', { class: 'sl-area' }, plot, SVG_NS);
        const line = el('path', { class: 'sl-line' }, plot, SVG_NS);
        const dot = el('circle', { class: 'sl-dot', r: '2.5' }, plot, SVG_NS);
        const range = el('div', { class: 'sl-range' }, chart);
        const max = el('span', { class: 'sl-max' }, range);
        const min = el('span', { class: 'sl-min' }, range);
        const name = el('span', { class: 'sl-name', dir: 'auto' }, node);
        tile = { tile: node, icon, value, plot, area, line, dot, max, min, name, digits: null };
        tiles.set(key, tile);
      }
      return tile;
    }

    const setMask = (node, url) => window.WidgetkeeperKit.setMask(node, url, '--sl-mask');
    /** A gone device's tile keeps the name its setting was picked by (`opts.labels`, by slot), so it's clear which one went. */
    const lastName = s => (opts.labels && opts.labels[`${s.deviceId}:${s.capabilityId}`]) || t('unavailable');

    function drawChart(tile, s) {
      const w = Math.round(tile.plot.getBoundingClientRect().width) || 100;
      const h = Math.round(tile.plot.getBoundingClientRect().height) || 36;
      tile.plot.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const at = now();
      const { from, to, end } = windowAt(at);
      let points = 'missing' in s ? [] : s.points;
      // The value holds until it changes (Homey doesn't log repeats), so the line runs on to now (not yesterday's).
      const live = end === at && !('missing' in s) && typeof s.value === 'number' && isFinite(s.value);
      if (live && lastT(points) < at) points = points.concat([[at, s.value]]);
      const p = sparkPath(points.filter(q => q[0] <= end), from, to, w, h, opts.smooth === true);
      tile.line.setAttribute('d', p ? p.line : '');
      tile.area.setAttribute('d', p ? p.area : '');
      tile.dot.style.display = p ? '' : 'none';
      if (p) { tile.dot.setAttribute('cx', String(p.dot.x)); tile.dot.setAttribute('cy', String(p.dot.y)); }
      // The history's points are averages, so the high and low are rounded (`averaged`); the value on top isn't.
      // A tile's Decimals setting (`tile.digits`, set by `render()`) rounds all three alike.
      const cap = capOf(tile, s);
      tile.max.textContent = p ? `↑${formatNumber(cap, p.max, true)}` : '';
      tile.min.textContent = p ? `↓${formatNumber(cap, p.min, true)}` : '';
    }

    /** The slot's capability, with the tile's Decimals setting as `digits` when one is picked. */
    const capOf = (tile, s) => (tile.digits == null ? s.capability : { ...s.capability, digits: tile.digits });

    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);
    function render() {
      const keys = slots.map((s, i) => `${keyOf(s)}#${i}`);
      const named = nameKeys(slots);
      const wanted = new Set(keys);
      for (const [key, tile] of tiles) {
        if (!wanted.has(key)) { tile.tile.remove(); tiles.delete(key); }
      }
      let placed = null;
      slots.forEach((s, i) => {
        const tile = tileFor(keys[i]);
        // Keeps the order, moving only what is out of place: a moved node loses the focus of a field in it.
        const want = placed ? placed.nextSibling : grid.firstChild;
        if (tile.tile !== want) grid.insertBefore(tile.tile, want);
        placed = tile.tile;
        const missing = 'missing' in s;
        tile.name.textContent = missing ? names.name(named[i], lastName(s)) : names.name(named[i], s.name);
        if (names.renaming && !missing) {
          const field = names.field(named[i], s.name);
          if (field.previousSibling !== tile.name) tile.name.after(field);
        }
        tile.digits = decimalsSetting(opts.decimals && opts.decimals[i]);
        tile.value.textContent = missing ? '' : formatValue(capOf(tile, s), s.value);
        setMask(tile.icon, iconFor(s));
        drawChart(tile, s);
        tile.tile.classList.toggle('missing', missing);
        markOffline(tile.tile, missing || s.offline, t('unavailable'));
        tile.tile.dataset.capability = s.capabilityId;
        tile.tile.title = missing ? '' : s.capability.title;
      });
      grid.style.display = slots.length ? '' : 'none';
      messageEl.textContent = message.text || '';
      messageEl.style.display = message.text ? '' : 'none';
      messageEl.classList.toggle('error', !!message.text && slots.length > 0);

      reportHeight();
    }

    // The line scrolls with time: about one of its 120 points per redraw; not while the page is hidden or the stack shows
    // another page (drawn at once when it's back).
    const first = windowAt(now());
    setInterval(() => { if (!document.hidden && !offScreen) render(); }, Math.max(10e3, Math.min(60e3, (first.to - first.from) / 120)));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !offScreen) render(); });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => render()).observe(grid);

    /** The Smart Stack: whether this page is the one on screen. */
    function setVisible(visible) {
      if (offScreen === !visible) return;
      offScreen = !visible;
      if (visible) render();
    }

    /** The window to ask the app for now, as the chart widgets do: `<span>~<from>~<end>~<unit>` (lib/chartState.ts). */
    function windowQuery() {
      const w = windowAt(now());
      return `${span}~${Math.floor(w.from)}~${Math.ceil(w.end)}~${w.unit || ''}`;
    }

    return { setState, setNames: names.set, pushChange, setMessage, render, t, setVisible, windowQuery };
  }

  window.createSparklinesWidget = createSparklinesWidget;
  window.sparkPath = sparkPath;
})();
