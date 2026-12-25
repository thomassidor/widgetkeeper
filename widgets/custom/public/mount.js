/*
 * Wires createCustomWidget to Homey: the design setting, the app's API and its realtime events. index.html calls it
 * with the frame's own Homey and body. On a web dashboard (instances `web-<dashboard>-<widget>`) or a Homey dashboard
 * alike; only opening a web dashboard differs.
 */
window.mountCustomWidget = function (Homey, { root, frame }) {
  const REFRESH_MS = 5 * 60e3; // keeps the app's device subscriptions alive and resyncs state
  const MIN_HOMEY_HEIGHT = 16; // px: the least a Homey dashboard is told (the Spacer's lowest, known to work on iOS)

  const { wireFrame, onDeviceNames } = window.WidgetkeeperKit;
  const link = wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey);
  const haptic = window.WidgetkeeperKit.wireHaptic(Homey);

  const settings = Homey.getSettings() || {};
  const design = settings.design && typeof settings.design.id === 'string' && settings.design.id !== 'none' ? settings.design.id : '';
  // The widget's device: a design that works with any device shows this one's values. A web dashboard's Devices picker
  // (and a Homey dashboard widget placed before 1.4.0's manifest lost `devices`), else the Device setting (the phone's).
  const picked = settings.device && typeof settings.device.id === 'string' && settings.device.id !== 'none' ? settings.device.id : '';
  let device = picked;
  const devices = window.WidgetkeeperKit.getDeviceIds(Homey).then((ids) => { device = ids[0] || picked; });
  /** A request's device: a Repeater's copy names its own, else the widget's. */
  const deviceOf = part => (part && part.device) || device || undefined;
  let instance = '';
  try { instance = typeof Homey.getWidgetInstanceId === 'function' ? Homey.getWidgetInstanceId() : ''; } catch (e) { /* not on the web */ }
  const web = Promise.resolve(instance).then(id => { instance = id; return typeof id === 'string' && id.startsWith('web-'); }, () => false);
  // On a Homey dashboard never under 16 px, even with nothing to show (a context aware design whose Default is empty
  // and whose height fits): iOS kept a 0 or 1 px widget as the app's loading placeholder for good (the Spacer's note).
  // A web dashboard's frame may go down to 0.
  web.then((onWeb) => { if (!onWeb) frame.style.minHeight = `${MIN_HOMEY_HEIGHT}px`; });
  let loaded = false;
  let reading = 0;
  /** What came in realtime while the newest `/state` is on its way (else null): its values may be from before it. */
  let missed = null;

  /** A route's `{ok: false, reason}` as a thrown error the widget can explain. */
  async function call(method, path, body) {
    return window.WidgetkeeperKit.refused(await Homey.api(method, path, body));
  }

  /**
   * Opens an http or https address in the web dashboard's own window (this frame is the page's, same origin), so a
   * home-screen web app stays one. False where it can't: another origin above, or the page's editor (left alone).
   */
  function openHere(url) {
    if (!/^https?:\/\//i.test(url)) return false;
    let top;
    try { top = window.top; if (/\/edit$/.test(top.location.hash)) return true; } catch (e) { return false; }
    top.location.assign(url);
    return true;
  }

  const widget = window.createCustomWidget(root, {
    t: (key, tokens) => Homey.__(key, tokens),
    colorStyle: settings.colorStyle,
    onHeight: link.setHeight,
    onHaptic: haptic,
    onSet: (part, value, slot) => call('POST', part.variable ? '/variable' : '/set', { design, part: part.id, value, ...(slot ? { slot } : {}), device: deviceOf(part) }),
    onButton: part => call('POST', part.flowId ? '/flow' : '/tap', { design, part: part.id, instance, device: deviceOf(part) }),
    // A button's actions the app runs, one at a time and in order; `do` says which kind (its API key use).
    onAction: (part, index, action) => call('POST', '/action', { design, part: part.id, index, do: action.do, device: deviceOf(part) }),
    // A web dashboard's page opens one (as Dashboard Shortcuts does); a Homey dashboard its whole address, in the phone
    // app's own browser (this frame is `/app/<appId>/widgets/custom/`, the page `/app/<appId>/settings/dashboard.html`).
    onOpen: async (id) => {
      const hash = `#/d/${encodeURIComponent(id)}`;
      try { Homey.popup(await web ? hash : new URL(`../../settings/dashboard.html${hash}`, location.href).href); } catch (e) { console.error(e); }
    },
    // A web address: on a web dashboard in this window (`same`: the whole page goes there, as a link would; not from the
    // editor, where a tap shouldn't leave it) or a new tab; in the phone app always its own browser, the only way there.
    onUrl: async (url, same) => {
      try {
        if (same && await web && openHere(url)) return;
        Homey.popup(url);
      } catch (e) { console.error(e); }
    },
    onImage: part => Homey.api('GET', `/image?design=${encodeURIComponent(design)}&part=${encodeURIComponent(part.id)}${deviceOf(part) ? `&device=${encodeURIComponent(deviceOf(part))}` : ''}`),
    // Widget states are kept on this screen, per design.
    storeKey: design,
    onEmbed: (root, host, canvas, embed, changed) => mountEmbed(root, host, canvas, embed, changed),
    // Other apps' widgets only on a web dashboard, whose page runs them with its own key (`webHost()`).
    foreign: !!webHost(),
  });

  /**
   * The web dashboards' page this frame is on (same origin), which runs another app's widget for a canvas
   * (`foreignEmbed()` in settings/dashboard-frames.js); null on a Homey dashboard or anywhere else.
   */
  function webHost() {
    try {
      const host = window.parent !== window ? window.parent.WidgetkeeperWebHost : null;
      return host && typeof host.foreign === 'function' ? host : null;
    } catch (e) { return null; } // not this origin's
  }

  /**
   * One of the app's widgets a canvas shows (1.5.2): its files loaded into this page once per type (the kit's
   * `loadWidgets()`, as the Smart Stack's pages), then its own mount with a Homey of this widget's making: its settings
   * and devices the canvas's, its requests through `/call` to its own API, its instance id this widget's and the
   * canvas's (a Timers or Media widget keeps its own state per canvas), its height this widget's.
   */
  async function mountEmbed(root, host, canvas, embed, changed) {
    if (/^homey:app:/.test(String(embed.type))) {
      const page = webHost();
      if (!page) throw new Error('Web dashboards only');
      await web;
      host.classList.add('homey-widget-full');
      return page.foreign({ win: window, host, root, embed, instance: `${instance || 'custom'}:${canvas || 'default'}`, changed });
    }
    const K = window.WidgetkeeperKit;
    await K.loadWidgets([embed.type]);
    const mount = window[K.WIDGET_MOUNTS[embed.type]];
    if (typeof mount !== 'function') throw new Error(`No widget for ${embed.type}`);
    host.classList.add(...String(mount.frameClass || 'homey-widget-full').split(/\s+/).filter(Boolean));
    await web; // the instance id, read by then
    const id = `${instance || 'custom'}:${canvas || 'default'}`;
    // Let go (`dispose()`, when the canvas no longer shows it): its listeners hear nothing more and its requests never
    // answer, so its refreshes and retries stop asking the app (no mount returns a dispose of its own).
    let disposed = false;
    const heard = [];
    const inner = {
      api: (method, path, body) => {
        if (disposed) return new Promise(() => {});
        const [p, qs] = String(path).split('?');
        const query = {};
        // perf= is the frame's load marks (the kit's `wireFrame()`): this frame's, not the widget's, so it's left out.
        new URLSearchParams(qs || '').forEach((v, k) => { if (k !== 'perf') query[k] = v; });
        return Homey.api('POST', '/call', { design, context: canvas, type: embed.type, method, path: p, query, body: body || {} });
      },
      on: (event, fn) => {
        const h = { fn };
        heard.push(h);
        Homey.on(event, (...args) => { if (h.fn) h.fn(...args); });
      },
      __: (key, tokens) => Homey.__(key, tokens),
      getSettings: () => embed.settings || {},
      getDeviceIds: () => embed.deviceIds || [],
      getWidgetInstanceId: () => id,
      setHeight: () => changed(),
      ready: () => changed(),
      // Homey's throws unless a touch just ended (a click, a key): the widget's own mount mustn't depend on wrapping it.
      hapticFeedback: haptic,
      popup: (url) => { if (Homey.popup) Homey.popup(url); },
    };
    const ctl = mount(inner, { root, frame: host }) || {};
    return {
      ...ctl,
      dispose() {
        disposed = true;
        for (const h of heard) h.fn = null;
        if (typeof ctl.dispose === 'function') ctl.dispose();
      },
    };
  }

  const ready = () => link.ready({ fonts: true });

  async function load() {
    if (!design) { widget.setMessage(widget.t('pickDesign')); ready(); return; }
    await devices;
    const mine = ++reading;
    missed = [];
    try {
      const state = await Homey.api('GET', `/state?design=${encodeURIComponent(design)}${device ? `&device=${encodeURIComponent(device)}` : ''}${link.perfParam()}`);
      if (mine !== reading) return; // a newer read is on its way
      window.WidgetkeeperKit.takeTileShadow(state); // the app's Tile shadows ride along
      widget.setState(state);
      loaded = true;
      const again = missed;
      missed = null;
      for (const hear of again) hear();
    } catch (err) {
      console.error(err);
      if (mine !== reading) return; // a newer read has its own answer
      missed = null;
      refresh.failed();
      widget.setMessage(widget.t('error'), loaded);
    }
    ready();
  }

  /** Takes a realtime event now, and again after the `/state` on its way. */
  const on = (event, take) => Homey.on(event, (data) => {
    if (!data) return;
    if (missed) missed.push(() => take(data));
    take(data);
  });
  on('values:state', widget.pushValue);
  on('variables:state', widget.pushVariable);
  on('custom:input', widget.pushInput);
  Homey.on('custom:design', (data) => { if (data && data.id === design) load(); });
  // A JSON feed it reads found something new (`feedIds` in its last `/state`).
  on('custom:feed', (data) => { if (widget.readsFeed(data.feed)) load(); });
  // The app's time format rides along in `/state` (no route of its own); a change draws the times again.
  Homey.on('timeformat:state', (data) => {
    if (data && window.WidgetkeeperKit.setTimeFormat(data.timeFormat)) widget.update();
  });

  const refresh = window.WidgetkeeperKit.wireRefresh(load, REFRESH_MS);
  onDeviceNames(Homey, load);
  load();
  return { setVisible: widget.setVisible };
};
/** The classes index.html puts on its body. */
window.mountCustomWidget.frameClass = 'homey-widget-full';
