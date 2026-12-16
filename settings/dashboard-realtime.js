/*
 * The web dashboards page — Homey's realtime socket (socket.io v2), as homey-api connects: our app's and other apps'
 * events for the widget frames. A part of the page (settings/dashboard.js): mountWebDashboards() runs it once with
 * `wd`, the page's shared state and functions. The core's functions and constants are taken from `wd` at the top;
 * the state that changes, and the other parts' functions, are read as `wd.<name>`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  window.WidgetkeeperWeb.part('realtime', (wd) => {
    const { APP_ID, listeners, loadSetup, request, root, route } = wd;

    const ACK_TIMEOUT_MS = 10e3;

    /** After a realtime outage this long, the frames reload: they may have missed changes (they re-read every 5 min). */
    const STALE_AFTER_MS = 30e3;

    /** How often an open page asks which version of the app is running. */
    const VERSION_EVERY_MS = 5 * 60e3;

    // ---- Realtime: Homey's socket (socket.io v2), as homey-api connects ------------------------------------

    let socketGen = 0;
    let retryMs = 2000;
    let lostAt = null;
    let activeSocket = null;
    let activeNs = null; // its `/api` namespace, once subscribed
    const otherApps = new Set(); // the other apps whose events their widgets' frames listen to
    let retryTimer = null;

    /** Closes a socket with its connection: closing the root socket alone left the `/api` namespace's open. */
    function closeSocket(socket) {
      try { socket.io.close(); } catch (e) { /* closed */ }
      try { socket.close(); } catch (e) { /* closed */ }
    }

    /** Closes the socket and stops its retries (a rejected key). */
    function stopSocket() {
      socketGen++;
      wd.socketStarted = false;
      retryMs = 2000;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      activeNs = null;
      if (activeSocket) closeSocket(activeSocket);
      activeSocket = null;
    }

    function ack(socket, event, data) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${event}: timeout`)), ACK_TIMEOUT_MS);
        socket.emit(event, data, (err, result) => {
          clearTimeout(timer);
          if (err != null) reject(err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err)));
          else resolve(result);
        });
      });
    }

    function waitFor(socket, event) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${event}: timeout`)), ACK_TIMEOUT_MS);
        socket.once(event, () => { clearTimeout(timer); resolve(undefined); });
      });
    }

    /**
     * Connects to the Homey's realtime socket with the key: `handshakeClient {token, homeyId}` names a namespace
     * (`/api`), where `subscribe` to `homey:app:<appId>` brings our app's `homey.api.realtime()` events. Any failure
     * or disconnect starts over after a growing pause.
     */
    async function connectSocket() {
      if (typeof window.io !== 'function' || !wd.setup) return;
      const gen = ++socketGen;
      const socket = window.io(location.origin, { transports: ['websocket'], autoConnect: false, reconnection: false, forceNew: true });
      activeSocket = socket;
      let failed = false;
      const fail = (why) => {
        if (failed || gen !== socketGen) return;
        failed = true;
        console.warn('Realtime:', why && why.message ? why.message : why);
        activeNs = null;
        closeSocket(socket);
        setLive(false);
        if (lostAt == null) lostAt = Date.now();
        retryTimer = setTimeout(() => { retryTimer = null; connectSocket(); }, retryMs);
        retryMs = Math.min(retryMs * 2, 60e3);
      };
      try {
        const connected = waitFor(socket, 'connect');
        socket.open();
        await connected;
        const res = await ack(socket, 'handshakeClient', { token: wd.key, homeyId: wd.setup.homeyId });
        const ns = socket.io.socket(res && res.namespace ? res.namespace : '/api');
        const uri = `homey:app:${APP_ID}`;
        ns.on(uri, (event, data) => dispatch(uri, event, data));
        if (!ns.connected) {
          const nsConnected = waitFor(ns, 'connect');
          ns.open();
          await nsConnected;
        }
        await ack(ns, 'subscribe', uri);
        socket.on('disconnect', () => fail('disconnected'));
        ns.on('disconnect', () => fail('namespace disconnected'));
        if (failed) return;
        if (gen !== socketGen) { closeSocket(socket); return; } // stopped meanwhile
        activeNs = ns;
        for (const appId of otherApps) subscribeApp(ns, appId);
        retryMs = 2000;
        setLive(true);
        checkVersion();
        if (lostAt != null && Date.now() - lostAt > STALE_AFTER_MS) wd.reloadFrames();
        if (lostAt != null) { wd.refreshPopups(); wd.refreshDim(); dashboardsChanged(); }
        lostAt = null;
      } catch (err) {
        fail(err);
      }
    }

    function setLive(on) {
      wd.live = on;
      // Kiosk mode hides the dashboard's bar while live (dashboard.css), by a class: older WebViews have no `:has()`.
      document.documentElement.classList.toggle('wd-online', !!on);
      for (const node of root.querySelectorAll('.wd-live')) /** @type {HTMLElement} */ (node).hidden = on;
    }

    /** Another app's realtime events (`homey:app:<appId>`), for its widgets' frames; one that fails just stays quiet. */
    function subscribeApp(ns, appId) {
      const uri = `homey:app:${appId}`;
      ns.on(uri, (event, data) => dispatch(uri, event, data));
      ack(ns, 'subscribe', uri).catch(err => console.warn(`Realtime ${uri}:`, err && err.message ? err.message : err));
    }

    /** Subscribes to an app's events once its first widget frame listens (and again on every new socket). */
    function listenToApp(appId) {
      if (otherApps.has(appId)) return;
      otherApps.add(appId);
      if (activeNs && activeNs.connected) subscribeApp(activeNs, appId);
    }

    /** Listeners are per app and event (`homey:app:<appId>\n<event>`): two apps may both send `state`. */
    const listenerKey = (uri, event) => `${uri}\n${event}`;

    function dispatch(uri, event, data) {
      for (const fn of listeners.get(listenerKey(uri, event)) || []) {
        try { fn(data); } catch (e) { console.error(e); }
      }
    }

    // ---- After an app update: the page reloads itself, so a wall tablet doesn't run the old page against the new app ----

    /** Not now: someone is editing or has a dialog open, or a reload would drop the browser out of full screen for good. */
    function busyToReload() {
      const page = /** @type {any} */ (document);
      return !!(wd.current && wd.current.editing) || !!document.querySelector('dialog[open]') || !!(wd.nav && wd.nav.customizing)
        || !!(page.fullscreenElement || page.webkitFullscreenElement);
    }

    /**
     * Reloads when the app runs another version than this page started with; while busy, a later check does. A page in
     * its own full screen (not a widget's, whose live video a reload would end) can't reload, so its widgets' frames
     * do instead, once per version: they load the new app's files (Homey serves them `max-age=0`), so a wall screen in
     * full screen at least runs the new widgets, and the page itself reloads once it's out of full screen.
     */
    async function checkVersion() {
      const started = wd.setup && wd.setup.appVersion;
      if (!started || document.hidden) return;
      let version;
      try {
        ({ version } = await request('GET', '/web/version'));
      } catch (err) {
        return; // the app is restarting, or the Homey can't be reached: the next check
      }
      if (typeof version !== 'string' || !version || version === started) return;
      if (!busyToReload()) { location.reload(); return; }
      const page = /** @type {any} */ (document);
      const full = page.fullscreenElement || page.webkitFullscreenElement;
      const working = !!(wd.current && wd.current.editing) || !!document.querySelector('dialog[open]') || !!(wd.nav && wd.nav.customizing);
      if (full && full === document.documentElement && !working && wd.framesVersion !== version) {
        wd.framesVersion = version;
        wd.reloadFrames();
      }
    }

    setInterval(checkVersion, VERSION_EVERY_MS);

    // ---- A dashboard changed in another browser (or by the app): what's on screen follows ------------------------------

    /** While busy, and after a failed read, it's tried again this much later. */
    const CHANGED_RETRY_MS = 3000;

    let reading = false;
    let readAgain = false;
    let changedTimer = null;

    /** Not now: an editor has the user's own copy, and a redrawn front page or side pane would lose what's being done. */
    function busyToUpdate() {
      return !!(wd.current && wd.current.editing) || /^#\/(edit$|builder|d\/[^/]+\/edit$)/.test(location.hash)
        || !!(wd.nav && wd.nav.customizing) || (!wd.current && !!document.querySelector('dialog[open]'));
    }

    function changedLater() {
      clearTimeout(changedTimer);
      changedTimer = setTimeout(dashboardsChanged, CHANGED_RETRY_MS);
    }

    /** Reads the dashboards again and brings the view in line; one read at a time, another after it if more changed. */
    async function dashboardsChanged() {
      clearTimeout(changedTimer);
      if (!wd.setup || wd.setup.disabled || wd.setup.passwordRequired) return;
      if (reading) { readAgain = true; return; }
      if (busyToUpdate()) { changedLater(); return; }
      reading = true;
      readAgain = false;
      try {
        const saves = wd.saving;
        await saves;
        const setup = await request('GET', '/web/setup');
        // Started editing, or saved something, meanwhile: this answer may be older than that.
        if (busyToUpdate() || wd.saving !== saves) changedLater();
        else if (setup.disabled || setup.passwordRequired) { await loadSetup(); route(); }
        else takeDashboards(setup);
      } catch (err) {
        // A lost connection reads again when it's back.
        if (wd.live && !(err && (err.handled || err.unauthorized))) changedLater();
      } finally {
        reading = false;
        if (readAgain) dashboardsChanged();
      }
    }

    function takeDashboards(setup) {
      const pending = wd.pendingDelete && wd.pendingDelete.id; // deleted here, with its Undo still on offer
      const dashboards = (setup.dashboards || []).filter(d => d.id !== pending);
      const front = { widgets: true, sections: [], ...setup.front };
      const codes = setup.codes || [];
      const all = (d, f, c) => JSON.stringify([d, f, c]);
      if (all(dashboards, front, codes) === all(wd.dashboards, wd.frontPage, wd.setup.codes || [])) return;
      const id = wd.current && wd.current.dashboard.id;
      const before = wd.dashboards.find(d => d.id === id);
      const fresh = dashboards.find(d => d.id === id);
      wd.dashboards = dashboards;
      wd.frontPage = front;
      wd.syncLinks = setup.sync || {};
      if (setup.designs) wd.designs = setup.designs;
      wd.setup = Object.assign({}, wd.setup, { dashboards: setup.dashboards, front: setup.front, sync: setup.sync, codes });
      if (id && fresh) wd.updateDashboard(fresh, JSON.stringify(before) !== JSON.stringify(fresh));
      else {
        const y = window.scrollY;
        route(); // the front page, or a dashboard that's gone (or came)
        window.scrollTo(0, y);
      }
    }

    {
      const k = listenerKey(`homey:app:${APP_ID}`, 'webdashboards:state');
      if (!listeners.has(k)) listeners.set(k, new Set());
      listeners.get(k).add(dashboardsChanged);
    }

    Object.assign(wd, { checkVersion, dashboardsChanged, connectSocket, listenerKey, listenToApp, setLive, stopSocket });
  });
})();
