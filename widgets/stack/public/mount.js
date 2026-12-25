/*
 * Wires createStackWidget to Homey: reads the dashboard's pages, loads each page's widget files (from its own folder
 * next to this one, `../<widget>/`), and mounts each widget into its slide with a Homey of the stack's making. A
 * page's requests go through the stack's `/call`, to that widget's own API, so the app answers as if the page
 * were the widget itself (`getWidgetInstanceId()` is the dashboard widget's id: a Timers page shares its timer).
 * `frame` is the element whose height Homey gets.
 */
window.mountStackWidget = function (Homey, { root, frame }) {
  const haptic = window.WidgetkeeperKit.wireHaptic(Homey); // a tap that acts vibrates
  const REFRESH_MS = 5 * 60e3; // re-reads the pages (a widget added to the dashboard) and the smart-rotate state
  const OTHERS_AFTER_MS = 2000; // the pages not on screen are mounted once it has drawn, or this long after
  const ATTENTION_AFTER_MS = 3000; // the first smart-rotate read, after the pages' own requests
  const SEEN_FRESH_MS = 60e3; // a page whose own state came this recently isn't read again for smart rotate

  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = window.WidgetkeeperKit.wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey); // the app's Tile shadows (kit.css)

  const settings = Homey.getSettings() || {};
  // `none`: the autocomplete's item that says an API key is needed (StackService.listDashboards()).
  const dashboardId = settings.dashboard && settings.dashboard.id && settings.dashboard.id !== 'none' ? settings.dashboard.id : null;
  const interval = Number(settings.interval);
  let loaded = null; // what the pages were built from: a change rebuilds the stack
  let built = false; // pages are mounted: from then on, any other set of pages reloads the frame
  const mounted = new Map(); // page id → what its mount returned
  let onPage = true; // a web dashboard's page with this stack on is on screen (the kit's `followPage()`)
  let slides = []; // the pages' slides, once built
  let watcher = null;

  const widget = window.createStackWidget(root, {
    t: (key, tokens) => Homey.__(key, tokens),
    intervalMs: settings.interval === 'never' ? 0 : (interval > 0 ? interval : 30) * 1000,
    smart: settings.smart !== false,
    resumeAfterMs: (Number(settings.resumeAfter) || 60) * 1000,
    showDots: settings.showDots !== false,
    dotsPosition: settings.dotsPosition === 'above' ? 'above' : 'below',
    dotsSize: settings.dotsSize === 'large' ? 'large' : 'small',
    dotsStyle: ['tabs', 'tabsNames', 'tabsIcons'].includes(settings.dotsStyle) ? settings.dotsStyle : 'dots',
    onHaptic: haptic,
    onVisible: (page, visible) => {
      // A page brought on screen before the others were mounted (a Flow request) is mounted now.
      const s = visible ? slides.find(x => x.page.id === page.id) : null;
      if (s) mountSlide(s);
      const m = mounted.get(page.id);
      if (m && typeof m.setVisible === 'function') m.setVisible(visible && onPage);
      if (visible) checkFirstPage();
    },
    onHeight: link.setHeight,
  });

  // Shown once the text font has loaded and the first page has drawn itself (at most 3 s).
  let firstPageReady = null;
  const firstPage = new Promise((resolve) => { firstPageReady = resolve; });
  const readyPages = new Set(); // pages that have drawn themselves (their widget called ready, or failed)
  /** Resolves `firstPage` once the page on screen has drawn itself. */
  function checkFirstPage() {
    const current = widget.current();
    if (current && readyPages.has(current.id)) firstPageReady();
  }
  function ready(waitForPage) {
    return link.ready({ fonts: true, waitFor: () => (waitForPage ? [firstPage] : []), maxMs: 3000, before: () => widget.measure() });
  }

  /** A page's request, sent through the stack to the page's own widget API. */
  function call(type, method, path, query, body) {
    return Homey.api('POST', '/call', { type, method, path, query: query || {}, body: body || {} });
  }

  /** The Homey a page's widget gets: its own settings, devices and instance id; requests through `/call`. */
  function pageHomey(page) {
    return {
      api: (method, path, body) => {
        const [p, qs] = String(path).split('?');
        const query = {};
        // perf= is the frame's load marks (the kit's `wireFrame()`): the stack frame's, not the page's, so it's left out.
        new URLSearchParams(qs || '').forEach((v, k) => { if (k !== 'perf') query[k] = v; });
        const res = call(page.type, method, p, query, body);
        // A page's own state also says whether it wants attention (smart rotate), so the watcher needn't read it too.
        if (method === 'GET' && p === '/state') res.then((r) => { if (watcher) watcher.seen(page, query, r); }, () => {});
        return res;
      },
      on: (event, fn) => Homey.on(event, fn),
      __: (key, tokens) => Homey.__(key, tokens),
      getSettings: () => page.settings || {},
      getDeviceIds: () => page.deviceIds || [],
      getWidgetInstanceId: () => page.id,
      setHeight: () => widget.measure(),
      ready: () => { widget.measure(); readyPages.add(page.id); checkFirstPage(); },
      // Homey's throws unless a touch just ended (a click, a key): a page's mount mustn't depend on wrapping it.
      hapticFeedback: haptic,
      popup: (url) => { if (Homey.popup) Homey.popup(url); },
    };
  }

  /** The widget types whose files didn't all come: their pages say so, and are mounted once a later try brings them. */
  let missing = [];
  const late = new Set(); // those pages' ids, while they say so
  /** Each page's widget files, once per widget type (the kit's loader, shared with the Widget Builder's contexts). */
  const loadAssets = async (pages) => {
    missing = await window.WidgetkeeperKit.loadWidgets([...new Set(pages.map(p => p.type))]);
    if (missing.length) refresh.failed(); // tried again soon
  };

  /** What the pages are built from; when it changes (a widget added, a setting changed) the stack is rebuilt. */
  const signature = (pages) => JSON.stringify(pages.map(p => [p.id, p.type, p.title, p.settings, p.deviceIds]));

  /** Mounts a page's widget into its slide, once; a page that fails says so there, one without its files until they come. */
  function mountSlide(s) {
    if (mounted.has(s.page.id)) return;
    const fail = () => {
      s.root.className = 'sk-message error';
      s.root.textContent = widget.t('pageFailed');
      readyPages.add(s.page.id);
    };
    if (missing.includes(s.page.type)) { late.add(s.page.id); fail(); return; }
    if (late.delete(s.page.id)) { // its files came at last
      s.root.className = '';
      s.root.textContent = '';
      widget.frameSlide(s.frame, s.page.type);
    }
    const mount = window[window.STACK_TYPES[s.page.type]];
    try {
      if (typeof mount !== 'function') throw new Error(`No widget for ${s.page.type}`);
      mounted.set(s.page.id, mount(pageHomey(s.page), { root: s.root, frame: s.frame }) || {});
    } catch (err) {
      console.error(err);
      mounted.set(s.page.id, {});
      fail();
    }
    // A page that isn't on screen: a camera page stops its snapshots.
    const m = mounted.get(s.page.id);
    const current = widget.current();
    if (typeof m.setVisible === 'function') m.setVisible(onPage && !!current && current.id === s.page.id);
  }

  async function build(pages) {
    await loadAssets(pages);
    watcher = window.createStackAttentionWatcher(pages, {
      call: (type, method, path, query) => call(type, method, path, query),
      on: (event, fn) => Homey.on(event, fn),
      onChange: (pageId, on) => widget.setAttention(pageId, on),
      // The media widget remembers the speaker this screen switched to (its mount.js, per widget instance).
      speakerOf: (page) => {
        try { return page.settings.switchSpeakers !== false ? localStorage.getItem(`widgetkeeper.media.speaker.${page.id}`) : null; } catch (e) { return null; }
      },
    });
    slides = widget.setPages(pages);
    // The page on screen first, the others once it has drawn itself (or OTHERS_AFTER_MS on), so its requests don't
    // wait behind theirs.
    const current = widget.current();
    const first = slides.find(s => current && s.page.id === current.id) || slides[0];
    if (first) mountSlide(first);
    built = true;
    checkFirstPage();
    Promise.race([firstPage, new Promise(r => setTimeout(r, OTHERS_AFTER_MS))]).then(() => {
      for (const s of slides) mountSlide(s);
      // Most watched pages' attention comes with their own state (`seen`); this reads the rest (a camera page's
      // alarms) once the pages' own requests have gone out.
      setTimeout(() => watcher.refresh(SEEN_FRESH_MS), ATTENTION_AFTER_MS);
    });
  }

  /**
   * Flow requests carry the Homey's clock (`until`, with its `now`); this screen's clock may differ, so each is moved
   * into this screen's time.
   */
  const localRequests = (list, homeyNow) => (list || []).map(r => ({ type: r.type, until: toLocal(r.until, homeyNow) }));
  const toLocal = (until, homeyNow) => (Number(homeyNow) > 0 ? until - homeyNow + Date.now() : until);

  async function load() {
    if (!dashboardId) {
      widget.setMessage(widget.t('selectDashboard'));
      ready(false);
      return;
    }
    try {
      const res = await Homey.api('GET', `/pages?dashboardId=${encodeURIComponent(dashboardId)}${link.perfParam()}`);
      window.WidgetkeeperKit.takeTileShadow(res); // the app's Tile shadows come with it (kit.css)
      if (res && res.ok === false) {
        if (!loaded) widget.setMessage(widget.t(window.WidgetkeeperKit.KEY_PROBLEMS.includes(res.reason) ? res.reason : 'error'), true);
        ready(false);
        return;
      }
      const pages = (res && res.pages) || [];
      if (((res && res.missing) || !pages.length) && !built) {
        widget.setMessage(widget.t(res && res.missing ? 'dashboardMissing' : 'noPages'), !!(res && res.missing));
      }
      if ((res && res.missing) || !pages.length) {
        // The mounted pages would keep running behind the message: start again from a clean frame.
        if (built) { location.reload(); return; }
        loaded = null;
        ready(false);
        return;
      }
      const sig = signature(pages);
      if (loaded === null) {
        loaded = sig;
        await build(pages);
        widget.setRequests(localRequests(res.requests, res.now));
        ready(true);
      } else if (loaded !== sig) {
        // A page was added, removed or changed on the dashboard: start again with the new pages.
        location.reload();
      } else {
        if (missing.length) {
          await loadAssets(pages);
          for (const s of slides) mountSlide(s); // those that weren't
        }
        widget.setRequests(localRequests(res.requests, res.now));
        if (watcher) watcher.refresh(SEEN_FRESH_MS);
      }
    } catch (err) {
      console.error(err);
      // A failed refresh keeps the pages; only a failed first load shows the error.
      if (!built) loaded = null; // its pages' files didn't load: the next read builds it
      if (!loaded) widget.setMessage(widget.t('error'), true);
      refresh.failed();
      ready(false);
    }
  }

  Homey.on('stack:show', (data) => { if (data && data.type) widget.request(data.type, toLocal(data.until, data.now)); });
  Homey.on('stack:resume', () => widget.resume());

  const refresh = window.WidgetkeeperKit.wireRefresh(load, REFRESH_MS);
  load();

  return {
    /** Its web dashboard's page came on screen or went: so did the page of the stack that shows. */
    setVisible(visible) {
      onPage = visible;
      const current = widget.current();
      const m = current && mounted.get(current.id);
      if (m && typeof m.setVisible === 'function') m.setVisible(visible);
    },
  };
};
/** The classes index.html puts on its body. */
window.mountStackWidget.frameClass = 'homey-widget-full';
