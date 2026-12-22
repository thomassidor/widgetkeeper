/*
 * Weather Forecast: hourly columns (icon, temperature, precipitation, wind) for the next 36 hours (or up to
 * 9 days),
 * from MET Norway via the app, in a horizontally scrolling strip. With two rows, the hours are laid out
 * in pages of two rows that scroll a page at a time. Plain browser JS (served as-is).
 */
(function () {
  const { el, hourLabel, getTimeFormat } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const SHOWN_HOURS = 36;
  const SPANS = [36, 48, 72, 120, 168, 216]; // the `span` setting's hours
  const HOUR = 3600e3;

  const DEFAULT_STRINGS = {
    now: 'Now',
    error: 'Could not load the forecast.',
    noLocation: 'Set Homey\'s location to see the forecast.',
    today: 'Today',
    tomorrow: 'Tomorrow',
  };

  // Temperature colour: the text colour at NEUTRAL, blending to full blue at COLD and full red at HOT.
  const NEUTRAL = 12;
  const COLD = -5;
  const HOT = 28;

  /**
   * Colours a temperature element: a `cold`/`warm` class and how far (`--k`, 0-1)
   * towards blue or red.
   */
  function colorTemp(node, r) {
    const warm = r > NEUTRAL;
    const k = warm ? (r - NEUTRAL) / (HOT - NEUTRAL) : (NEUTRAL - r) / (NEUTRAL - COLD);
    node.classList.add(warm ? 'warm' : 'cold');
    node.style.setProperty('--k', String(Math.round(Math.min(1, k) * 100) / 100));
  }

  // Colour themes (the `theme` setting). They only change colours and backgrounds, in widget.css.
  const THEMES = ['default', 'vivid', 'card'];
  // Themes removed in 1.0.0, read as the closest one left: Tinted by temperature as Warm and cold, Tinted by sky and the
  // first Vivid (`deep`, never released) as Weather background, which took the name Vivid.
  const OLD_THEMES = { temperature: 'vivid', sky: 'card', deep: 'card' };

  /** The kind of sky a MET symbol code shows, for the `card` theme's background (`data-sky`). */
  function skyOf(symbol) {
    if (!symbol) return '';
    if (symbol.includes('thunder')) return 'thunder';
    if (symbol.includes('snow') || symbol.includes('sleet')) return 'snow';
    if (symbol.includes('rain')) return 'rain';
    if (symbol === 'fog') return 'fog';
    if (symbol === 'cloudy') return 'cloudy';
    if (/_(night|polartwilight)$/.test(symbol)) return 'night';
    if (symbol.startsWith('partlycloudy')) return 'partly';
    return 'clear';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  /** A small arrow pointing up; rotated to where the wind blows. */
  function windArrow(parent) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'wf-arrow');
    svg.setAttribute('viewBox', '0 0 10 10');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M5 0.5 L9 9 L5 7 L1 9 Z');
    svg.appendChild(path);
    parent.appendChild(svg);
    return svg;
  }

  /**
   * @param {HTMLElement} root
   * @param {{ t?: (key: string, tokens?: object) => string, locale?: string, iconBase?: string,
   *   density?: 'compact' | 'detailed', rows?: number | string, step?: number | string,
   *   span?: number | string, current?: boolean,
   *   theme?: string, frame?: HTMLElement, now?: () => number, onHeight?: (h: number) => void }} opts
   *   `frame`: the element that paints the card (the widget's body), for the `card` theme's background.
   *   `current`: the current hour big in a column of its own on the left (icon, temperature, today's high and low),
   *   with the strip starting at the next hour beside it.
   */
  function createWeatherWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('weather', DEFAULT_STRINGS, opts);
    const now = opts.now || (() => Date.now());
    const iconBase = opts.iconBase != null ? opts.iconBase : 'icons/';
    const intFmt = new Intl.NumberFormat(opts.locale, { maximumFractionDigits: 0 });
    const mmFmt = new Intl.NumberFormat(opts.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    let weekdayFmt = new Intl.DateTimeFormat(opts.locale, { weekday: 'short' });
    // Compact (the default) fits about twice the hours: smaller icons and text, units only in the footer.
    const compact = opts.density !== 'detailed';
    const rows = Number(opts.rows) === 2 ? 2 : 1;
    // Hours per column: 1, or 2 or 3 with the hours combined (see combine()).
    const step = [2, 3].includes(Number(opts.step)) ? Number(opts.step) : 1;

    // How far ahead, in hours.
    const span = SPANS.includes(Number(opts.span)) ? Number(opts.span) : SHOWN_HOURS;

    // The current weather big beside the strip (the `current` setting).
    const current = opts.current === true;

    let hours = [];
    let icons = {}; // symbol → SVG text, sent with the forecast
    const iconUrls = {}; // symbol → data URL, kept across refreshes
    let message = null;
    let lastKey = null; // what's rendered, so an unchanged refresh doesn't rebuild the strip
    let hourTimer = null;
    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);

    root.classList.add('wf', compact ? 'wf-compact' : 'wf-detailed');
    if (rows === 2) root.classList.add('wf-paged');
    const asked = OLD_THEMES[opts.theme] || opts.theme;
    const theme = THEMES.includes(asked) ? asked : 'default';
    root.classList.add(`wf-theme-${theme}`);
    const frame = theme === 'card' ? opts.frame : null;
    if (frame) frame.classList.add('wf-card-frame');
    if (current) root.classList.add('wf-now');
    // With the current weather, it sits in a column on the left and the strip beside it, in a box of its own whose
    // width the strip's column counts follow (the container queries).
    const main = current ? el('div', { class: 'wf-main' }, root) : root;
    const nowBox = current ? el('div', { class: 'wf-current' }, main) : null;
    const hoursBox = current ? el('div', { class: 'wf-hours' }, main) : root;
    // The strip stays the same element across renders, so its scroll position survives.
    const strip = el('div', { class: 'wf-strip' }, hoursBox);
    const messageEl = el('div', { class: 'wf-message', dir: 'auto' }, root);
    const footer = el('div', { class: 'wf-footer' }, root);
    // Today's (the rest of it) and tomorrow's high and low.
    const summary = el('span', { class: 'wf-summary' }, footer);
    if (compact) el('span', { class: 'wf-units', text: 'mm · m/s' }, footer);

    // Two rows: a page holds two rows of as many columns as the width shows (set in CSS), so a
    // width change can need a different split.
    let pageCols = 0;
    if (rows === 2 && typeof ResizeObserver === 'function') {
      new ResizeObserver(() => { if (columns() !== pageCols) render(); }).observe(strip);
    }

    strip.addEventListener('scroll', updateEdges, { passive: true });
    enableMouseDrag(strip);

    /** The app's temperature unit (`c`, `f`; the forecast's `temperatureUnit`): MET's °C are shown in it. */
    let scale = 'c';
    /** A °C temperature as shown: whole degrees in the app's unit (`-0` as `0`). */
    function shownTemp(celsius) {
      const v = Math.round(window.WidgetkeeperKit.temperatureIn(celsius, '°C', scale));
      return v === 0 ? 0 : v;
    }

    /** `data`: the app's `/forecast` response. */
    function setForecast(data) {
      message = null;
      scale = data && data.temperatureUnit === 'f' ? 'f' : 'c';
      if (data && data.language) {
        try { weekdayFmt = new Intl.DateTimeFormat(data.language, { weekday: 'short' }); } catch (e) { /* keep the default */ }
      }
      if (data && data.noLocation) {
        hours = [];
        message = t('noLocation');
      } else {
        hours = (data && Array.isArray(data.hours)) ? data.hours : [];
      }
      icons = (data && data.icons) || {};
      render();
    }

    function setMessage(text) {
      message = text;
      hours = [];
      render();
    }

    /** `next`: from the next hour (the strip beside the current weather), to the same end. */
    function visibleHours(next) {
      const hour = Math.floor(now() / HOUR) * HOUR;
      const from = hour + (next ? HOUR : 0);
      // A 6-hour column (`h.span`, past MET's hourly ones) starting within the span is shown whole.
      return hours.filter(h => Date.parse(h.t) >= from && Date.parse(h.t) < hour + span * HOUR);
    }

    /** Columns per screen, from the CSS (`--wf-cols`, which depends on the widget's width). */
    function columns() {
      const n = parseInt(getComputedStyle(strip).getPropertyValue('--wf-cols'), 10);
      return n > 0 ? n : (compact ? 9 : 5);
    }

    function render() {
      const list = message ? [] : group(visibleHours(current));
      const nowHour = message ? null : visibleHours(false)[0] || null;
      // The widget refetches every 5 min, mostly getting the same forecast back.
      const key = JSON.stringify([message, hours, scale, getTimeFormat(), weekdayFmt.resolvedOptions().locale, Math.floor(now() / HOUR), rows === 2 ? columns() : 0]);
      if (key === lastKey) {
        scheduleHourTick();
        return;
      }
      lastKey = key;
      const scrollLeft = strip.scrollLeft;
      while (strip.firstChild) strip.removeChild(strip.firstChild);
      if (rows === 2) {
        pageCols = columns();
        // With room for more than there is, the two rows share it evenly.
        const cols = Math.min(pageCols, Math.max(1, Math.ceil(list.length / 2)));
        strip.style.setProperty('--wf-page-cols', String(cols));
        let page = null;
        list.forEach((h, i) => {
          if (i % (cols * 2) === 0) page = el('div', { class: 'wf-page' }, strip);
          renderHour(h, i, page, startsDay(list, i));
        });
      } else {
        strip.style.setProperty('--wf-count', String(Math.max(1, list.length)));
        list.forEach((h, i) => renderHour(h, i, strip, startsDay(list, i)));
      }
      if (nowBox) renderCurrent(nowHour);
      // The current sky, for the `card` theme's background.
      const sky = nowHour ? skyOf(nowHour.symbol) : '';
      root.setAttribute('data-sky', sky);
      if (frame) frame.setAttribute('data-sky', sky);
      strip.hidden = !list.length;
      if (current) main.hidden = !nowHour;
      messageEl.hidden = !message;
      messageEl.textContent = message || '';
      renderSummary();
      footer.hidden = !list.length && !nowHour;
      strip.scrollLeft = scrollLeft;
      updateEdges();
      scheduleHourTick();
      reportHeight();
    }

    /**
     * Columns of `step` hours, on the clock (with 3: 00, 03, 06 …). The first column runs from the
     * current hour to the next boundary, so it can be shorter. MET's 6-hour entries stay columns of their own.
     */
    function group(list) {
      if (step === 1) return list;
      const out = [];
      let cur = [];
      for (const h of list) {
        if (cur.length && (h.span || cur[0].span || new Date(h.t).getHours() % step === 0)) {
          out.push(combine(cur));
          cur = [];
        }
        cur.push(h);
      }
      if (cur.length) out.push(combine(cur));
      return out;
    }

    /**
     * Averages the temperature and wind speed, sums the precipitation, averages the wind direction
     * weighted by speed, and takes the icon of the wettest hour (the first one when it's dry).
     */
    function combine(hs) {
      const avg = (key) => {
        const v = hs.map(h => h[key]).filter(x => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const precips = hs.map(h => h.precip).filter(x => x != null);
      let x = 0;
      let y = 0;
      for (const h of hs) {
        if (h.windDir == null || h.wind == null) continue;
        const r = h.windDir * Math.PI / 180;
        x += Math.sin(r) * h.wind;
        y += Math.cos(r) * h.wind;
      }
      const wettest = hs.reduce((a, b) => ((b.precip || 0) > (a.precip || 0) ? b : a), hs[0]);
      return {
        t: hs[0].t,
        symbol: wettest.symbol || hs[0].symbol,
        temp: avg('temp'),
        wind: avg('wind'),
        windDir: x || y ? Math.round(Math.atan2(x, y) * 180 / Math.PI + 360) % 360 : null,
        precip: precips.length ? precips.reduce((a, b) => a + b, 0) : null,
      };
    }

    /** Whether a column is its day's first: at midnight, or for the 6-hour ones the first after it (01, say, as they're on UTC's clock). */
    function startsDay(list, i) {
      const date = new Date(list[i].t);
      return date.getHours() === 0 || (i > 0 && date.toDateString() !== new Date(list[i - 1].t).toDateString());
    }

    function renderHour(h, i, parent, newDay) {
      const date = new Date(h.t);
      const col = el('div', { class: `wf-col${newDay && i > 0 ? ' wf-newday' : ''}`, 'data-t': h.t }, parent);
      // Beside the current weather, the first column is the next hour, labelled as any other.
      const isNow = i === 0 && !current;
      const label = isNow ? t('now') : newDay ? weekdayFmt.format(date) : hourLabel(date.getHours()); // `14`, or `2 PM` in 12 hours
      el('div', { class: `wf-hour${isNow || newDay ? ' strong' : ''}`, dir: 'auto', text: label }, col);
      const iconBox = el('div', { class: 'wf-icon' }, col);
      if (h.symbol && /^[a-z_]+$/.test(h.symbol)) {
        const img = el('img', { src: iconSrc(h.symbol), alt: '', draggable: 'false' }, iconBox);
        img.addEventListener('error', () => img.remove(), { once: true });
      }
      const temp = el('div', { class: 'wf-temp' }, col);
      if (h.temp != null) {
        temp.textContent = `${intFmt.format(shownTemp(h.temp))}°`;
        colorTemp(temp, Math.round(h.temp)); // the colours are set in °C
      }
      el('div', { class: 'wf-precip', text: h.precip > 0 ? `${mmFmt.format(h.precip)}${compact ? '' : ' mm'}` : '' }, col);
      const wind = el('div', { class: 'wf-wind' }, col);
      if (h.wind != null) {
        if (h.windDir != null && h.wind >= 0.5) {
          // MET gives where the wind comes from; the arrow shows where it blows.
          windArrow(wind).style.transform = `rotate(${(h.windDir + 180) % 360}deg)`;
        }
        el('span', { text: `${intFmt.format(Math.round(h.wind))}${compact ? '' : ' m/s'}` }, wind);
      }
    }

    /** The current hour big: its icon and temperature, and today's high and low (which leave the footer). */
    function renderCurrent(h) {
      while (nowBox.firstChild) nowBox.removeChild(nowBox.firstChild);
      if (!h) return;
      nowBox.setAttribute('data-t', h.t);
      const iconBox = el('div', { class: 'wf-current-icon' }, nowBox);
      if (h.symbol && /^[a-z_]+$/.test(h.symbol)) {
        const img = el('img', { src: iconSrc(h.symbol), alt: '', draggable: 'false' }, iconBox);
        img.addEventListener('error', () => img.remove(), { once: true });
      }
      const temp = el('div', { class: 'wf-current-temp' }, nowBox);
      if (h.temp != null) {
        temp.textContent = `${intFmt.format(shownTemp(h.temp))}°`;
        colorTemp(temp, Math.round(h.temp));
      }
      const range = todayTemps();
      if (range.length) {
        const day = el('div', { class: 'wf-current-range' }, nowBox);
        tempRange(day, Math.max(...range), '↑');
        tempRange(day, Math.min(...range), '↓');
      }
    }

    /** The local day's start (`offset` days on) holding the current hour. */
    function dayStart(offset) {
      const d = new Date(Math.floor(now() / HOUR) * HOUR);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
    }

    /** Today's temperatures (°C) from the current hour on. */
    function todayTemps() {
      const from = Math.floor(now() / HOUR) * HOUR;
      const end = dayStart(1);
      return hours.filter(h => h.temp != null && Date.parse(h.t) >= from && Date.parse(h.t) < end).map(h => h.temp);
    }

    /**
     * High and low per local day, from all the hours the app sent (today from the current hour). With the current
     * weather shown, only tomorrow's: today's are in its column.
     */
    function renderSummary() {
      while (summary.firstChild) summary.removeChild(summary.firstChild);
      if (message) return;
      const from = Math.floor(now() / HOUR) * HOUR;
      const today = new Date(from);
      today.setHours(0, 0, 0, 0);
      const days = /** @type {[string, number][]} */ ([[t('today'), today.getTime()], [t('tomorrow'), new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime()]]);
      const dayAfter = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2).getTime();
      days.forEach(([label, start], i) => {
        if (current && i === 0) return;
        const end = i === 0 ? days[1][1] : dayAfter;
        const temps = hours
          .filter(h => h.temp != null && Date.parse(h.t) >= Math.max(from, start) && Date.parse(h.t) < end)
          .map(h => h.temp);
        if (!temps.length) return;
        const day = el('span', { class: 'wf-day' }, summary);
        el('span', { class: 'wf-day-label', dir: 'auto', text: label }, day);
        tempRange(day, Math.max(...temps), '↑');
        tempRange(day, Math.min(...temps), '↓');
      });
    }

    /** `value`: °C. */
    function tempRange(parent, value, arrow) {
      const v = Math.round(value);
      colorTemp(el('span', { class: 'wf-range', text: `${arrow}${intFmt.format(shownTemp(value))}°` }, parent), v === 0 ? 0 : v);
    }

    function iconSrc(symbol) {
      if (!iconUrls[symbol] && icons[symbol]) iconUrls[symbol] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icons[symbol])}`;
      return iconUrls[symbol] || `${iconBase}${symbol}.svg`;
    }

    /** Fades the edge that has more hours past it. */
    function updateEdges() {
      const max = strip.scrollWidth - strip.clientWidth;
      root.classList.toggle('more-left', strip.scrollLeft > 1);
      root.classList.toggle('more-right', max > 1 && strip.scrollLeft < max - 1);
    }

    /** Re-renders on the hour, so the hour that has passed drops off. */
    function scheduleHourTick() {
      if (hourTimer) clearTimeout(hourTimer);
      hourTimer = null;
      if (!hours.length) return;
      const next = (Math.floor(now() / HOUR) + 1) * HOUR;
      hourTimer = setTimeout(render, next - now() + 1000);
    }

    return { setForecast, setMessage, t, render, span };
  }

  /**
   * Touch scrolls the strip natively. A mouse has no horizontal swipe, so dragging scrolls it too
   * (Homey's web dashboard).
   */
  function enableMouseDrag(strip) {
    let drag = null;
    strip.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: strip.scrollLeft, moved: false };
    });
    strip.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        strip.classList.add('dragging');
        try { strip.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
      }
      strip.scrollLeft = drag.left - dx;
    });
    const end = () => {
      drag = null;
      strip.classList.remove('dragging');
    };
    strip.addEventListener('pointerup', end);
    strip.addEventListener('pointercancel', end);
  }

  window.createWeatherWidget = createWeatherWidget;
})();
