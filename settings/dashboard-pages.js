/*
 * The web dashboards page — a dashboard's pages: one grid per page, each kept in its place in the document (moving an
 * iframe reloads it) and only hidden while another shows, so a page that has been drawn comes back at once with its
 * widgets running; the tabs and the swipe between them; and the editor's strip to add, name, order and remove pages. A
 * part of the page (settings/dashboard.js): mountWebDashboards() runs it once with `wd`, the page's shared state and
 * functions. The core's functions and constants are taken from `wd` at the top; the state that changes, and the other
 * parts' functions, are read as `wd.<name>`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  /** The other pages are drawn this long after the dashboard, then one at a time this far apart: the page on screen first. */
  const PRELOAD_AFTER_MS = 4000;
  const PRELOAD_EVERY_MS = 2500;
  /** A swipe between pages: at least this far, mostly sideways, and quick. */
  const SWIPE_PX = 60;
  const SWIPE_MS = 700;

  window.WidgetkeeperWeb.part('pages', (wd) => {
    const { button, clone, confirmButton, el, frames, icon, LAYOUT, parseView, persist, request, root, t, toast, unlocked, viewHash } = wd;

    /** The open dashboard's pages, `{id, name, columns}`; one without an id for a dashboard without pages. */
    const pages = () => LAYOUT.pagesOf(wd.current.dashboard);
    const pageName = (p, i) => p.name || t('pageNumber', { n: i + 1 });

    // ---- The grids ------------------------------------------------------------------------------------------

    /** A page's grid and what's in it; `built` once its widgets are drawn. */
    function newView() {
      const view = { grid: el('main', 'wd-grid off'), widgets: new Map(), covers: new Map(), built: false, scroll: 0 };
      root.append(view.grid);
      wd.sizes.observe(view.grid);
      return view;
    }

    function dropView(view) {
      for (const entry of view.widgets.values()) wd.sizes.unobserve(entry.el);
      wd.sizes.unobserve(view.grid);
      view.grid.remove();
    }

    /**
     * The grids in line with the dashboard's pages, and the one on screen. A dashboard's first page has no id until there
     * are two (and the last one left loses it): its grid is known by its widgets then, so they keep running.
     */
    function syncViews() {
      const cur = wd.current;
      const now = pages();
      const holds = (p, view) => p.columns.reduce((n, col) => n + col.filter(w => view.widgets.has(w.id)).length, 0);
      const rename = (from, to) => {
        cur.views.set(to, cur.views.get(from));
        cur.views.delete(from);
        if (cur.page === from) cur.page = to;
      };
      if (now[0].id && cur.views.has('')) {
        const view = cur.views.get('');
        rename('', now.reduce((best, p) => (holds(p, view) > holds(best, view) ? p : best), now[0]).id);
      } else if (!now[0].id && !cur.views.has('') && cur.views.size) {
        const views = [...cur.views];
        rename(views.reduce((best, v) => (holds(now[0], v[1]) > holds(now[0], best[1]) ? v : best), views[0])[0], '');
      }
      for (const [id, view] of cur.views) {
        if (now.some(p => p.id === id)) continue;
        dropView(view);
        cur.views.delete(id);
      }
      let i = now.findIndex(p => p.id === cur.page);
      if (i < 0) i = Math.min(cur.index || 0, now.length - 1); // it was removed: the one now in its place
      cur.index = i;
      cur.page = now[i].id;
      if (!cur.views.has(cur.page)) cur.views.set(cur.page, newView());
      const view = cur.views.get(cur.page);
      view.built = true;
      Object.assign(cur, { grid: view.grid, widgets: view.widgets, covers: view.covers });
      cur.dashboard.columns = now[i].columns;
      for (const v of cur.views.values()) v.grid.classList.toggle('off', v !== view);
    }

    /** The pages that are drawn, `[page, its grid]`. */
    const builtPages = () => pages().filter(p => wd.current.views.has(p.id) && wd.current.views.get(p.id).built)
      .map(p => [p, wd.current.views.get(p.id)]);

    /** Tells each widget whether its page is on screen (the kit's `pageShown()`: a camera stops its pictures while it isn't). */
    function stampPages() {
      for (const { app, iframe } of frames) {
        const hidden = !!iframe.closest('.wd-grid.off');
        if (app || hidden === (iframe.dataset.wkHidden === '1')) continue;
        if (hidden) iframe.dataset.wkHidden = '1'; else delete iframe.dataset.wkHidden;
        try {
          const kit = iframe.contentWindow && /** @type {any} */ (iframe.contentWindow).WidgetkeeperKit;
          if (kit && kit.pageShown) kit.pageShown();
        } catch (e) { /* still loading: the kit reads it itself */ }
      }
    }

    /** Shows a page (the first for an id that isn't there): its widgets as they were left, or drawn now. */
    function showPage(id) {
      const cur = wd.current;
      if (!cur) return;
      const now = pages();
      const to = now.find(p => p.id === id) || now[0];
      if (to.id !== cur.page) {
        cur.views.get(cur.page).scroll = window.scrollY;
        cur.page = to.id;
        const drawn = cur.views.get(to.id);
        if (drawn && drawn.built) {
          if (wd.drag) wd.endDrag(false);
          if (wd.resizing) wd.endResize(false);
          syncViews();
          stampPages();
          wd.stepColumns(root);
          wd.layoutWide();
        } else wd.syncGrid();
        window.scrollTo(0, cur.views.get(to.id).scroll);
        drawPages();
      }
      syncAddress();
    }

    /** The address says which page shows, without a step in the browser's history for each. */
    function syncAddress() {
      const at = parseView(location.hash);
      const cur = wd.current;
      if (!at || !cur || cur.editing || at.editing || at.id !== cur.dashboard.id) return;
      const hash = pageHash();
      if (location.hash !== hash) history.replaceState(history.state, '', hash);
    }

    /** The address of the page on screen: the dashboard's own for its first. */
    function pageHash() {
      const { dashboard, page } = wd.current;
      return viewHash(dashboard.id, page === pages()[0].id ? '' : page);
    }

    /** An address change that only goes to another page of the dashboard on screen: shown without drawing it again. */
    function showAddress() {
      const at = parseView(location.hash);
      if (!at || at.editing || !wd.current || wd.current.editing || wd.current.dashboard.id !== at.id) return false;
      showPage(at.page);
      return true;
    }

    // ---- The other pages, drawn ahead -------------------------------------------------------------------------

    let ahead = null;
    /** Draws the pages not shown yet, one after another, so switching to one shows it at once. Not in the editor. */
    function drawAhead(wait = PRELOAD_AFTER_MS) {
      clearTimeout(ahead);
      const cur = wd.current;
      if (cur.editing || wd.opts.mountWidget || pages().length < 2) return;
      ahead = setTimeout(() => {
        if (wd.current !== cur) return;
        const next = !document.hidden && pages().find(p => !cur.views.has(p.id) || !cur.views.get(p.id).built);
        if (next) {
          if (!cur.views.has(next.id)) cur.views.set(next.id, newView());
          cur.views.get(next.id).built = true;
          wd.syncGrid();
        }
        if (document.hidden || pages().some(p => !cur.views.has(p.id))) drawAhead(PRELOAD_EVERY_MS);
      }, wait);
    }

    // ---- The tabs -----------------------------------------------------------------------------------------------

    /** The pages as tabs, in the bar of a dashboard and of its editor. */
    function pageTabs() {
      const list = el('div', 'wd-pages');
      list.setAttribute('role', 'tablist');
      list.setAttribute('aria-label', t('pages'));
      const now = pages();
      now.forEach((p, i) => {
        const on = p.id === wd.current.page;
        const tab = button(`wd-page-tab${on ? ' on' : ''}`, pageName(p, i), () => showPage(p.id));
        tab.dir = 'auto';
        tab.dataset.page = p.id;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        list.append(tab);
      });
      list.addEventListener('keydown', (e) => {
        const at = now.findIndex(p => p.id === wd.current.page);
        const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: now.length - 1 }[e.key];
        if (to === undefined || !now[to]) return;
        e.preventDefault();
        showPage(now[to].id);
        /** @type {HTMLElement | null} */ (root.querySelector('.wd-page-tab.on'))?.focus();
      });
      return list;
    }

    /** The current tab in view, in a row of them that scrolls. */
    function revealTab() {
      const list = /** @type {HTMLElement | null} */ (root.querySelector('.wd-pages'));
      const tab = /** @type {HTMLElement | null} */ (list && list.querySelector('.on'));
      if (!list || !tab) return;
      const [a, b] = [list.getBoundingClientRect(), tab.getBoundingClientRect()];
      if (b.left < a.left) list.scrollLeft += b.left - a.left - 24;
      else if (b.right > a.right) list.scrollLeft += b.right - a.right + 24;
    }

    /** The tabs, or the editor's strip, again: another page shows, or the pages changed. */
    function drawPages() {
      const old = root.querySelector('.wd-pagestrip, .wd-bar .wd-pages');
      if (old) {
        const scrolled = old.classList.contains('wd-pages') ? old.scrollLeft : 0;
        const fresh = old.classList.contains('wd-pagestrip') ? pageStrip() : pageTabs();
        old.replaceWith(fresh);
        fresh.scrollLeft = scrolled;
      }
      revealTab();
    }

    // ---- A swipe --------------------------------------------------------------------------------------------------

    /** What a sideways drag there already does something with: a slider, a chart, a row that scrolls. */
    function takesSwipes(node, win) {
      for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
        if (n.matches('input, textarea, select, video, dialog, .wd-nav, .wd-pages, [role="slider"]')) return true;
        const style = win.getComputedStyle(n);
        if (/none|pan-y/.test(style.touchAction) && !/pan-x/.test(style.touchAction)) return true;
        if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(style.overflowX)) return true;
      }
      return false;
    }

    /** Swipes in `win`, the page or a widget's frame (same origin; a sandboxed widget's aren't seen): the next or previous page. */
    function watchSwipes(win) {
      let from = null;
      const on = (type, fn) => win.addEventListener(type, fn, { passive: true });
      const forget = () => { from = null; };
      on('touchstart', (e) => {
        from = null;
        if (e.touches.length !== 1 || !wd.current || wd.current.editing || pages().length < 2) return;
        if (document.querySelector('dialog[open]') || takesSwipes(e.target, win)) return;
        from = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() };
      });
      on('touchmove', (e) => { if (e.touches.length !== 1 || e.defaultPrevented) forget(); });
      on('touchcancel', forget);
      on('touchend', (e) => {
        const start = from;
        from = null;
        if (!start || !wd.current || wd.current.editing || Date.now() - start.at > SWIPE_MS) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
        const now = pages();
        const to = now[now.findIndex(p => p.id === wd.current.page) + (dx < 0 ? 1 : -1)];
        if (to) showPage(to.id);
      });
    }
    watchSwipes(window);

    // ---- The editor ------------------------------------------------------------------------------------------------

    /** The dashboard with other pages (one left is a dashboard without), saved and drawn. */
    function setPages(list, show) {
      const { dashboard } = wd.current;
      if (list.length > 1) dashboard.pages = list;
      else delete dashboard.pages;
      dashboard.columns = list[0].columns;
      if (show !== undefined && list.length > 1) wd.current.page = show;
      persist();
      wd.syncGrid();
      wd.drawEditBar();
    }

    /** The pages with ids of their own, as they need once there are two. */
    function withIds() {
      const now = pages();
      if (now[0].id) return [...now];
      const first = { ...now[0], id: wd.newId() };
      wd.current.views.set(first.id, wd.current.views.get(''));
      wd.current.views.delete('');
      wd.current.page = first.id;
      return [first];
    }

    /** The editor's row of pages: the tabs, then the current one's name, place and bin, and Add page. */
    function pageStrip() {
      const strip = el('div', 'wd-pagestrip');
      const add = button('wd-btn wd-page-add', '', () => addPage(), t('addPage'));
      add.append(icon('plus'), el('span', 'wd-bar-label', t('addPage')));
      const now = pages();
      if (now.length < 2) {
        strip.append(add);
        return strip;
      }
      strip.classList.add('paged');
      add.disabled = now.length >= wd.maxPages;
      const i = now.findIndex(p => p.id === wd.current.page);
      const page = now[i];
      const name = el('input', 'wd-input wd-page-name');
      name.value = page.name;
      name.maxLength = 40;
      name.dir = 'auto';
      name.placeholder = t('pageNumber', { n: i + 1 });
      name.setAttribute('aria-label', t('pageName'));
      name.addEventListener('change', () => {
        // By id: a save the app corrected swaps the dashboard for the app's copy.
        const p = pages().find(x => x.id === page.id);
        if (!p) return;
        p.name = name.value.trim();
        persist();
        const tab = [...strip.querySelectorAll('.wd-page-tab')].find(x => /** @type {HTMLElement} */ (x).dataset.page === page.id);
        if (tab) tab.textContent = pageName(p, i);
      });
      const tool = (glyph, label, disabled, run) => {
        const b = button('wd-icon', '', run, label);
        b.append(icon(glyph));
        b.disabled = disabled;
        return b;
      };
      const step = (by) => {
        const list = [...pages()];
        const at = list.findIndex(p => p.id === page.id);
        if (at < 0 || !list[at + by]) return;
        list.splice(at + by, 0, ...list.splice(at, 1));
        setPages(list);
      };
      const tools = el('span', 'wd-page-tools');
      tools.append(
        name,
        tool('left', t('pageLeft'), i === 0, () => step(-1)),
        tool('right', t('pageRight'), i === now.length - 1, () => step(1)),
        confirmButton('wd-icon wd-bar-delete', icon('trash'), () => wd.withUndo('pageRemoved', () => {
          setPages(pages().filter(p => p.id !== page.id));
        }), t('tapAgain'), t('removePage')),
      );
      strip.append(pageTabs(), tools, add);
      return strip;
    }

    /** Add page: an empty one, or a copy of another dashboard's (all its pages), after the ones there are. */
    function addPage() {
      const here = wd.current.dashboard;
      const count = LAYOUT.widgetCount(here);
      const { d, body } = wd.dialog(t('addPage'));
      d.classList.add('wd-copy');
      const list = el('div', 'wd-backup-list wd-copy-list');
      list.setAttribute('role', 'radiogroup');
      let chosen = null; // null: an empty page
      const item = (dash) => {
        const widgets = dash ? LAYOUT.widgetCount(dash) : 0;
        const full = !!dash && (count + widgets > wd.maxWidgets || pages().length + LAYOUT.pagesOf(dash).length > wd.maxPages);
        const label = el('label', `wd-backup-item${full ? ' off' : ''}`);
        const input = el('input');
        input.type = 'radio';
        input.name = 'wd-add-page';
        input.checked = !dash;
        input.disabled = full;
        input.addEventListener('change', () => { chosen = dash; });
        const text = el('span', 'wd-backup-item-text');
        const name = el('span', 'wd-backup-item-name', dash ? dash.name || t('untitled') : t('emptyPage'));
        name.dir = 'auto';
        text.append(name);
        if (dash) text.append(el('span', 'wd-muted', t('widgetCount', { count: widgets })));
        label.append(input, text);
        if (full) label.append(el('span', 'wd-backup-tag', t('pageNoRoom')));
        return label;
      };
      list.append(item(null), ...wd.dashboards.filter(x => x.id !== here.id).map(item));
      const go = button('wd-btn primary', t('addPage'), () => {
        const from = chosen;
        d.close();
        if (!from) { addEmpty(); return; }
        // One locked by another code than this one's takes it first, or copying would go round it.
        const sameLock = here.code && from.code && here.code.id === from.code.id;
        if (sameLock || unlocked.has(from.id)) addCopy(from);
        else wd.askCode(from, () => addCopy(from));
      });
      const actions = el('div', 'wd-actions');
      actions.append(button('wd-btn quiet', t('cancel'), () => d.close()), go);
      body.append(list, el('p', 'wd-muted', t('addPageHint')), actions);
      d.showModal();
    }

    function addEmpty() {
      if (pages().length >= wd.maxPages) return;
      const list = withIds();
      const page = { id: wd.newId(), name: '', columns: [[], [], []] };
      setPages([...list, page], page.id);
      window.scrollTo(0, 0);
      /** @type {HTMLElement | null} */ (root.querySelector('.wd-page-name'))?.focus();
    }

    /** The app copies the other dashboard's widgets with their tile names, after the saves already queued. */
    function addCopy(from) {
      const view = wd.current;
      const { id } = view.dashboard;
      const snapshot = JSON.stringify(wd.stored(view.dashboard));
      wd.saving = wd.saving.then(async () => {
        if (wd.deleted.has(id) || wd.deleted.has(from.id)) return;
        try {
          const res = await request('POST', `/web/dashboards/${encodeURIComponent(id)}/pages`, { from: from.id });
          if (res && Array.isArray(res.dashboards)) wd.dashboards = res.dashboards;
          if (!res || !res.dashboard || wd.current !== view) return;
          // Changed here meanwhile: that save brings the pages (it was made from an older copy, so the app merges both).
          if (JSON.stringify(wd.stored(view.dashboard)) !== snapshot) return;
          view.base = view.sent = res.dashboard;
          wd.takeSaved(res.dashboard);
          showPage(res.page);
          toast(t('pageAdded', { name: from.name || t('untitled') }));
        } catch (err) {
          if (/At most/.test(String(err && err.message))) toast(t('pageNoRoom'));
          else wd.failed(err);
        }
      });
    }

    /** Move to page: the other pages, one tap; the widget goes to the end of the same column there. */
    function moveToPage(id) {
      const { d, body } = wd.dialog(t('moveToPage'));
      d.classList.add('wd-copy');
      const list = el('div', 'wd-page-list');
      pages().forEach((p, i) => {
        if (p.id === wd.current.page) return;
        const b = button('wd-btn', pageName(p, i), () => { d.close(); wd.withUndo('widgetMoved', () => putOnPage(id, p.id)); });
        b.dir = 'auto';
        list.append(b);
      });
      body.append(list);
      d.showModal();
    }

    function putOnPage(id, pageId) {
      const at = wd.find(id);
      const page = pages().find(p => p.id === pageId);
      if (!at || !page) return;
      const span = LAYOUT.spanOf(at.widget, at.c, wd.current.dashboard.columns.length);
      for (const column of wd.current.dashboard.columns) {
        const i = column.findIndex(e => e.id === id || e.cover === id);
        if (i >= 0) column.splice(i, 1);
      }
      const widget = clone(at.widget);
      const n = page.columns.length;
      const c = Math.max(0, Math.min(at.c, n - span));
      if (span > 1) widget.span = Math.min(span, n);
      page.columns[c].push(widget);
      for (let k = c + 1; k < Math.min(n, c + span); k++) page.columns[k].push({ cover: id });
      persist();
      wd.syncGrid();
    }

    Object.assign(wd, { builtPages, drawAhead, drawPages, moveToPage, pageHash, pageName, pageStrip, pageTabs, showAddress, showPage, stampPages, syncAddress, syncViews, watchSwipes });
  });
})();
