/*
 * The web dashboards page — what a screen does by itself: Dim at set times or from a Flow (the choices are in
 * dashboard.js, `dimWanted()`), Rotate dashboards and Go back after a while. A part of the page (settings/dashboard.js): mountWebDashboards()
 * runs it once with `wd`, the page's shared state and functions. The core's functions and constants are taken from `wd`
 * at the top; the state that changes, and the other parts' functions, are read as `wd.<name>`. Plain browser JS (served
 * as-is).
 */
(function () {
  'use strict';

  /** Rotate dashboards, this browser's choice in Settings: `{ids: [dashboard ids], seconds}`; absent is off. */
  const ROTATE_STORAGE = 'widgetkeeper.web.rotate';
  /** Not shorter: every frame of a dashboard loads again when it shows, ~1.5 s through Homey. */
  const ROTATE_MIN_SECONDS = 10;
  const ROTATE_MAX_SECONDS = 3600;
  const ROTATE_DEFAULT_SECONDS = 30;
  /** After a touch, a key or a scroll: long enough to use a widget without it being taken away. */
  const TOUCH_PAUSE_MS = 60e3;

  /** Go back after a while, this browser's choice in Settings: `{to: 'front' | dashboard id, minutes}`; absent is off. */
  const GO_BACK_STORAGE = 'widgetkeeper.web.goBack';
  const GO_BACK_MIN_MINUTES = 1;
  const GO_BACK_MAX_MINUTES = 120;
  const GO_BACK_DEFAULT_MINUTES = 5;

  /** A stored choice as `{to, minutes}`, the minutes within limits; null when off or unreadable. */
  function goBackConfigOf(raw) {
    let value = raw;
    try { if (typeof raw === 'string') value = JSON.parse(raw); } catch (e) { return null; }
    if (!value || typeof value !== 'object' || typeof value.to !== 'string' || !value.to) return null;
    const minutes = Math.round(Number(value.minutes));
    return {
      to: value.to,
      minutes: Number.isFinite(minutes) ? Math.min(GO_BACK_MAX_MINUTES, Math.max(GO_BACK_MIN_MINUTES, minutes)) : GO_BACK_DEFAULT_MINUTES,
    };
  }

  /** Where it goes back to: the chosen dashboard, or the front page (chosen, or the dashboard was deleted). */
  function goBackHash(config, dashboards) {
    return config.to !== 'front' && dashboards.some(d => d.id === config.to) ? `#/d/${config.to}` : '#/';
  }

  /** Whether `hash` is already that view (the front page's edit mode isn't: that's held anyway). */
  function isGoBackView(target, hash) {
    if (target === '#/') return !hash || hash === '#' || hash === '#/';
    const m = /^#\/d\/([A-Za-z0-9_-]+)/.exec(hash || '');
    return !!m && `#/d/${m[1]}` === target && !/^#\/d\/[^/]+\/p\//.test(hash); // another of its pages: back to the first
  }

  /** When it goes back: `minutes` after this view came up or the last touch, whichever is later. */
  function goBackDue(shownAt, touchedAt, minutes) {
    return Math.max(shownAt, touchedAt) + minutes * 60e3;
  }

  /** A stored choice as `{ids, seconds}`, the seconds within limits; null when off or unreadable. */
  function rotateConfigOf(raw) {
    let value = raw;
    try { if (typeof raw === 'string') value = JSON.parse(raw); } catch (e) { return null; }
    if (!value || typeof value !== 'object' || !Array.isArray(value.ids)) return null;
    const seconds = Math.round(Number(value.seconds));
    return {
      ids: value.ids.filter(id => typeof id === 'string'),
      seconds: Number.isFinite(seconds) ? Math.min(ROTATE_MAX_SECONDS, Math.max(ROTATE_MIN_SECONDS, seconds)) : ROTATE_DEFAULT_SECONDS,
    };
  }

  /** The ticked dashboards that still exist, in the front page's order: nothing to rotate through below two. */
  function rotationList(config, dashboards) {
    if (!config) return [];
    const ids = dashboards.map(d => d.id).filter(id => config.ids.includes(id));
    return ids.length >= 2 ? ids : [];
  }

  /** The dashboard after the one in `hash`; the first from the front page or one not in the list. */
  function nextInRotation(list, hash) {
    const m = /^#\/d\/([A-Za-z0-9_-]+)/.exec(hash || '');
    return list[(list.indexOf(m ? m[1] : '') + 1) % list.length];
  }

  /** When the page moves on: `seconds` after this view came up, and not within the pause after a touch. */
  function rotationDue(shownAt, touchedAt, seconds) {
    return Math.max(shownAt + seconds * 1000, touchedAt + Math.max(TOUCH_PAUSE_MS, seconds * 1000));
  }

  window.WidgetkeeperWeb.part('screen', (wd) => {
    const { APP_ID, applyDim, dimChoices, dimFlowHolds, dimWanted, listeners, request, storageGet, storageSet } = wd;

    // ---- Dim: at set times, or from a Flow ------------------------------------------------------------------

    let dimFlows = {}; // target (`all`, `name:<key>`) → {level, at}, `at` on Homey's clock
    let dimSkew = 0; // Homey's clock minus this browser's

    /** The newest level a Flow set for what's showing: every screen's, and this dashboard's Popups widgets' names. */
    function flowHere() {
      const m = /^#\/d\/([A-Za-z0-9_-]+)/.exec(location.hash);
      const names = m && wd.dashboards ? wd.screenNamesOf(m[1]) : new Set();
      let newest = null;
      for (const [target, entry] of Object.entries(dimFlows)) {
        if ((target === 'all' || names.has(target)) && (!newest || entry.at > newest.at)) newest = entry;
      }
      return newest && { level: newest.level, at: newest.at - dimSkew };
    }

    function dimNow() {
      return dimWanted({ ...dimChoices(), flow: flowHere(), now: new Date() });
    }

    function syncDim() {
      applyDim(dimNow());
    }

    /** The level a Flow holds this screen at right now, for Settings to say so; null when the browser's own choice holds. */
    function dimFlowLevel() {
      const flow = flowHere();
      return dimFlowHolds({ ...dimChoices(), flow, now: new Date() }) ? flow.level : null;
    }

    /** Takes `{flows, now}` from `/web/setup` or `/web/dim`. */
    function setDimFlows(state) {
      dimFlows = state && state.flows && typeof state.flows === 'object' ? state.flows : {};
      dimSkew = state && typeof state.now === 'number' ? state.now - Date.now() : 0;
      syncDim();
    }

    /** The levels again, after a reconnect: a screen that was offline missed their events. */
    function refreshDim() {
      request('GET', '/web/dim').then(setDimFlows, () => { /* the next reconnect tries again */ });
    }

    {
      const key = wd.listenerKey(`homey:app:${APP_ID}`, 'webdim:state');
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add((data) => {
        if (!data || typeof data.target !== 'string' || typeof data.level !== 'number') return;
        dimFlows = { ...dimFlows, [data.target]: { level: data.level, at: data.at } };
        if (typeof data.now === 'number') dimSkew = data.now - Date.now();
        syncDim();
      });
    }

    // The set times start and end by themselves; a sleeping tablet's timers may have stopped meanwhile.
    setInterval(syncDim, 30e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncDim(); });

    // ---- Rotate dashboards ----------------------------------------------------------------------------------

    let shownHash = location.hash;
    let shownAt = Date.now();
    let touchedAt = 0;

    function touched() {
      touchedAt = Date.now();
    }

    /** A touch, a key or a scroll in `win`: the page, or a widget's frame (same origin), where most of them land. */
    function watchTouches(win) {
      for (const type of ['pointerdown', 'touchstart', 'keydown', 'wheel']) win.addEventListener(type, touched, { capture: true, passive: true });
    }
    watchTouches(window);

    // ---- Five quick taps: kiosk mode (`toggleKiosk()`, dashboard.js) ----------------------------------------

    const KIOSK_TAPS = 5;
    const KIOSK_TAP_MS = 500; // at most this between two taps
    const KIOSK_TAP_REACH = 40; // px: the taps on one spot
    const KIOSK_TAP_SLOP = 10; // px: further is a drag
    let taps = { n: 0, at: 0, win: null, x: 0, y: 0 };

    /** Something a tap does something with (a widget's button, pressed five times on purpose): not a tap for kiosk mode. */
    function isControl(node, win) {
      if (!node || !node.closest) return false;
      return !!node.closest('a, button, input, select, textarea, label, video, [role="button"], [role="link"], [role="slider"], [role="switch"], [role="radio"], [role="tab"], .wd-nav, .wd-nav-scrim, dialog')
        || /^(pointer|grab|grabbing)$/.test(win.getComputedStyle(node).cursor);
    }

    /** Kiosk mode comes and goes on a dashboard and the front page, not in an editor or under a dialog. */
    function kioskTapsAllowed() {
      return !!wd.key && !wd.kioskLocked && /^(#(\/(d\/[A-Za-z0-9_-]+(\/p\/[A-Za-z0-9_-]+)?)?)?)?$/.test(location.hash)
        && !!wd.root.querySelector(':scope > .wd-grid, :scope > .wd-home') && !document.querySelector('dialog[open]')
        && !(wd.nav && wd.nav.customizing);
    }

    /** Counts the taps in `win`: the page, or a widget's frame, where most of them land. */
    function watchTaps(win) {
      let down = null;
      const on = (type, fn) => win.addEventListener(type, fn, { capture: true, passive: true });
      const forget = () => { down = null; taps.n = 0; };
      on('pointerdown', (e) => {
        if (!e.isPrimary || e.button || isControl(e.target, win)) { forget(); return; }
        down = { x: e.clientX, y: e.clientY };
      });
      on('pointercancel', forget);
      on('pointerup', (e) => {
        if (!down || !e.isPrimary) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > KIOSK_TAP_SLOP;
        const { x, y } = down;
        down = null;
        if (moved) { taps.n = 0; return; }
        const now = Date.now();
        const next = taps.n > 0 && taps.win === win && now - taps.at <= KIOSK_TAP_MS && Math.hypot(x - taps.x, y - taps.y) <= KIOSK_TAP_REACH;
        taps = { n: next ? taps.n + 1 : 1, at: now, win, x, y };
        if (taps.n < KIOSK_TAPS) return;
        taps.n = 0;
        if (!kioskTapsAllowed()) return;
        const selection = win.getSelection && win.getSelection();
        if (selection) selection.removeAllRanges(); // a mouse's clicks select the text under them
        wd.toggleKiosk();
      });
      win.document.documentElement.style.touchAction = 'manipulation'; // no double-tap zoom
    }
    watchTaps(window);

    /** Someone is at work, a question is on the screen, or the page has nothing to show yet: no moving on. */
    function holdRotation() {
      const full = document.fullscreenElement || /** @type {any} */ (document).webkitFullscreenElement;
      return document.hidden || !wd.key || !wd.setup || wd.setup.disabled || wd.setup.passwordRequired
        || /\/edit$/.test(location.hash) || !!(wd.current && wd.current.editing) || !!wd.drag
        || !!document.querySelector('dialog[open]') || !!(wd.nav && wd.nav.customizing)
        || (!!full && full.tagName === 'IFRAME'); // a widget's own full screen: someone is watching a camera
    }

    function rotateTick() {
      const now = Date.now();
      if (location.hash !== shownHash || holdRotation()) { // a view just came up, or the wait starts when it's let go
        shownHash = location.hash;
        shownAt = now;
        return;
      }
      const config = rotateConfigOf(storageGet(ROTATE_STORAGE));
      const list = rotationList(config, (wd.navInOrder ? wd.navInOrder() : wd.dashboards) || []);
      if (list.length) { // Rotate decides where the screen goes; going back would only cut a dashboard's turn short
        if (now < rotationDue(shownAt, touchedAt, config.seconds)) return;
        shownAt = now;
        location.hash = `#/d/${nextInRotation(list, location.hash)}`;
        return;
      }
      goBackTick(now);
    }

    /** Go back after a while: to the chosen view, unless the screen is held on a dashboard with a code. */
    function goBackTick(now) {
      const config = goBackConfigOf(storageGet(GO_BACK_STORAGE));
      if (!config) return;
      const target = goBackHash(config, wd.dashboards || []);
      if (isGoBackView(target, location.hash) || now < goBackDue(shownAt, touchedAt, config.minutes)) return;
      const m = /^#\/d\/([A-Za-z0-9_-]+)/.exec(location.hash);
      const here = m && (wd.dashboards || []).find(d => d.id === m[1]);
      if (here && target !== `#/d/${here.id}` && wd.lockOf && wd.lockOf(here)) return; // leaving it takes the code
      shownAt = now;
      location.hash = target;
    }
    setInterval(rotateTick, 1000);

    function rotateConfig() {
      return rotateConfigOf(storageGet(ROTATE_STORAGE));
    }

    function saveRotate(config) {
      storageSet(ROTATE_STORAGE, config ? JSON.stringify(config) : null);
    }

    function goBackConfig() {
      return goBackConfigOf(storageGet(GO_BACK_STORAGE));
    }

    function saveGoBack(config) {
      storageSet(GO_BACK_STORAGE, config ? JSON.stringify(config) : null);
    }

    Object.assign(wd, { dimFlowLevel, GO_BACK_DEFAULT_MINUTES, GO_BACK_MAX_MINUTES, GO_BACK_MIN_MINUTES, goBackConfig, saveGoBack, refreshDim, ROTATE_DEFAULT_SECONDS, ROTATE_MAX_SECONDS, ROTATE_MIN_SECONDS, rotateConfig, saveRotate, setDimFlows, syncDim, watchTaps, watchTouches });
  });
})();
