/*
 * The web dashboards page — the Widget Builder (1.4.0, `.claude/rules/widgets/custom.md`): the designs on the front
 * page, and the builder (`#/builder/<id>`): the parts library and Layers on the left, the design in the middle at its
 * real size (the real widget, `widgets/custom/public/widget.js`, in a same-origin frame of its own so its stylesheet
 * stays there, with an overlay to select, move and resize parts), and the selected part's Settings, Style and Rules
 * tabs on the right, a ⚡ beside each setting a Flow input may set. Every change shows at once and is saved half a second later (`PUT /web/designs`). A part of the
 * page (settings/dashboard.js): mountWebDashboards() runs it once with `wd`. Plain browser JS (served as-is).
 */
(function () {
  'use strict';

  window.WidgetkeeperWeb.part('builder', (wd) => {
    const { button, CONFIRM_MS, confirmButton, el, failed, icon, request, root, storageGet, storageSet, t, THEME_STORAGE, toast } = wd;

    /**
     * The top grid: 12 columns of 16 px rows (1.4.1, the user's ask: finer than 4 columns of 64 px rows). The canvas still
     * draws those as guides (`GUIDE`), each `STEP` × `STEP` cells (lib/customDesigns.ts' GRID_STEP).
     */
    const GRID = { cols: 12, row: 16, gap: 8 };
    const STEP = 3;
    const GUIDE = { cols: GRID.cols / STEP, row: STEP * GRID.row + (STEP - 1) * GRID.gap };
    const FINE = { cols: 12, row: 8, gap: 6 };
    const MAX_RULES = 6;
    const MAX_CHOICES = 6;
    const MAX_PARTS = 80;
    const SAVE_MS = 500;
    const PREVIEW_MS = 400;
    const SNAP = 2; // per cent: free-form parts snap to the others' edges and middles within this
    const WIDTHS = [300, 440];
    const COLUMN_GAP = 16; // the web dashboards' gap between columns (.wd-grid)

    /**
     * The library: each kind, its group, the kit's icon and the size it gets at the top. A Shape is three components,
     * Rectangle, Circle and Line (the user, 2026-11-27): one kind (`shape`) in the design, its `shape` set when added.
     */
    const KINDS = [
      ['sparkline', 'show', 'pulse', 4, 1], ['arc', 'show', 'gauge', 1, 1], ['bar', 'show', 'progress', 4, 1],
      ['switch', 'control', 'power', 2, 1], ['button', 'control', 'play', 2, 1], ['slider', 'control', 'slider', 4, 1],
      ['stepper', 'control', 'stepper', 4, 1], ['choice', 'control', 'radio', 4, 1], ['variable', 'control', 'variable', 4, 1],
      ['container', 'layout', 'group', 4, 3], ['text', 'layout', 'type', 4, 1], ['icon', 'layout', 'star', 1, 1],
      ['shape:rect', 'layout', 'square', 4, 1], ['shape:circle', 'layout', 'circle', 1, 1], ['shape:line', 'layout', 'minus', 4, 1],
      ['calc', 'show', 'calculator', 2, 1],
      ['image', 'layout', 'picture', 2, 2], ['html', 'layout', 'code', 4, 2], ['ring', 'show', 'ring', 2, 2], ['repeat', 'show', 'list', 4, 2],
      ['state', 'control', 'bookmark', 2, 1], ['segments', 'show', 'segments', 4, 2], ['chart', 'show', 'chart', 4, 2],
      ['each', 'layout', 'stack', 4, 2],
      // The sizes in guide cells, kept in the top grid's.
    ].map(([key, group, glyph, w, h]) => ({ key, kind: String(key).split(':')[0], shape: String(key).split(':')[1], group, glyph, w: Number(w) * STEP, h: Number(h) * STEP }));
    /** A library entry for a part (a shape's by its form). */
    const entryOf = (kind, shape) => KINDS.find(k => k.kind === kind && (kind !== 'shape' || k.shape === (shape || 'rect')));
    /** A kind's icon (a shape's by its form); a linked ready-made (`use`, not in the library) has its own. */
    const glyphOf = (kind, shape) => (kind === 'use' ? 'link' : (entryOf(kind, shape) || {}).glyph || 'star');
    /**
     * The builder's own icons for what the kit's (home and device icons, also every icon setting's list) has none
     * for: drawn here, or from Lucide (ISC, widgets/spacer/public/icons.LICENSE.txt) as one path. Not in the kit, so
     * they don't show up in the widgets' icon pickers.
     */
    const BUILDER_ICONS = {
      braces: 'M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1',
      code: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
      slider: 'M2 12h6M16 12h6M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0z',
      ring: 'M12 2a10 10 0 1 1-10 10M12 7a5 5 0 1 1-5 5',
      segments: 'M2 8h5v8H2zM9.5 8h5v8h-5zM17 8h5v8h-5z',
      progress: 'M5 8h14a4 4 0 0 1 0 8H5a4 4 0 0 1 0-8zM6 12h7',
      stepper: 'M2 12h8M14 12h8M18 8v8',
      type: 'M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6',
      square: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      circle: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0z',
      minus: 'M4 12h16',
      calculator: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01',
      radio: 'M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0zM2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0z',
      variable: 'M8 21s-4-3-4-9 4-9 4-9M16 3s4 3 4 9-4 9-4 9M15 9l-6 6M9 9l6 6',
      group: 'M3 7V5c0-1.1.9-2 2-2h2M17 3h2c1.1 0 2 .9 2 2v2M21 17v2c0 1.1-.9 2-2 2h-2M7 21H5c-1.1 0-2-.9-2-2v-2M8 7h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM11 12h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z',
      picture: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
      stack: 'M4 10c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2M10 16c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2M16 14h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z',
      link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
      pulse: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2',
      trend: 'M16 7h6v6M22 7l-8.5 8.5-5-5L2 17',
      hash: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18',
      toggle: 'M9 5h6a7 7 0 0 1 0 14H9A7 7 0 0 1 9 5zM12 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z',
      droplet: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
    };
    const GROUPS = ['ready', 'layout', 'show', 'control'];

    /**
     * Ready-made (settings/dashboard-readymades.js): the tiles that used to be components of their own (Value, Mini
     * chart, Gauge …), and the normal widgets recreated from the components (2026-11-30), each put together from
     * primitives in a free-form container (per cent of its box). The tiles' sizes in guide cells, as KINDS'.
     */
    const RM = window.WidgetkeeperReadyMades;
    const READY = RM.TILES.map(r => ({ ...r, w: r.w * STEP, h: r.h * STEP }));
    const WIDGET_READY = RM.WIDGETS.map(r => ({ ...r, widget: true })); // already in top-grid cells: a tile of the widget
    const readyParts = (id, slot, second) => RM.tileParts(id, slot, second, partId, t('builderReady_flowvalue'));
    /** A ready-made's name: a tile's own, a widget's its name in the page's language. */
    const readyName = r => (r.widget ? ((wd.types && wd.types.get(r.id)) || {}).name || r.id : t(`builderReady_${r.id}`));
    /** The kinds whose value is picked in the Part tab's value row: lib/customDesigns.ts' SLOT_KINDS but the icon, which has its own Follows row. */
    const SLOT_KINDS = ['switch', 'slider', 'stepper', 'choice', 'sparkline'];
    /** lib/customDesigns.ts' TEXT_KINDS: the kinds with a text colour. */
    const TEXT_KINDS = ['text', 'switch', 'button', 'state', 'stepper', 'choice', 'variable', 'ring', 'segments', 'repeat', 'chart', 'container'];
    /** The kinds whose own colour accents them (an icon, a toggle, a bar, a line); a shape's is its fill. */
    const ACCENT_KINDS = ['switch', 'button', 'state', 'slider', 'stepper', 'choice', 'variable', 'icon', 'sparkline', 'arc', 'bar', 'ring', 'segments', 'repeat', 'chart', 'image'];
    /** The kinds that may take their colour from a value along a scale (lib/customDesigns.ts' `SCALE_KINDS`). */
    const SCALE_KINDS = ['shape', 'text', 'icon', 'bar', 'arc'];
    const MAX_SERIES = 3;
    const MAX_EACH = 24;
    const MAX_SPAN = 3;
    const VARIABLE_KINDS = ['slider', 'stepper', 'choice', 'variable'];
    const RANGE_KINDS = ['arc', 'bar', 'sparkline', 'slider', 'stepper', 'variable'];
    /** The charts' time span units (scripts/chart-settings.json's `span`), as the kit's span ids write them. */
    const SPAN_UNITS = [['minutes', 'm'], ['hours', 'h'], ['days', 'd'], ['weeks', 'w'], ['months', 'mo'], ['years', 'y'], ['calDays', 'd!'], ['calWeeks', 'w!'], ['calMonths', 'mo!'], ['calYears', 'y!']];
    const SPAN_LETTER = { minute: 'm', hour: 'h', day: 'd', week: 'w', month: 'mo', year: 'y' };
    const RULE_OPS = ['above', 'below', 'between', 'is', 'isNot'];
    const CALC_OPS = ['sum', 'avg', 'median', 'min', 'max', 'diff', 'count', 'formula', 'change', 'since'];
    const MAX_INPUTS = 12;
    const MAX_REFS = 6;
    const INPUT_NAMES = 'abcdefghijkl';
    /** Kinds without a value of their own: each rule names the value it checks (lib/customDesigns.ts' VALUELESS_KINDS). */
    const VALUELESS_KINDS = ['shape', 'text', 'icon', 'button', 'container', 'image', 'html'];
    /** The kinds another component may read (a `{part}` source): lib/customDesigns.ts' SOURCE_KINDS. */
    const SOURCE_KINDS = ['calc', 'state', 'repeat'];
    const ACTION_KINDS = ['set', 'variable', 'flow', 'dashboard', 'url', 'state', 'input'];
    const MAX_ACTIONS = 6;
    const MAX_PAGES = 6;
    const MAX_RINGS = 3;
    const MAX_SEGMENTS = 6;
    const MAX_HTML = 20000;
    /** What a new HTML component starts with: something that moves, in the widget's own text colour. */
    const HTML_START = [
      '<style>',
      '  .dot { width: 24px; height: 24px; border-radius: 50%; background: #2f8df6; animation: move 2s ease-in-out infinite alternate; }',
      '  .dark .dot { background: #71d51b; }',
      '  @keyframes move { to { transform: translateX(120px); } }',
      '</style>',
      '<div class="dot"></div>',
      '<p>HTML</p>',
    ].join('\n');
    /** lib/customDesigns.ts' ELEMENTS and TAP_KINDS: the parts that can be turned off, and the kinds a tap can act on. */
    const ELEMENTS = {
      switch: ['icon', 'name'], stepper: ['name'], choice: ['name'], variable: ['name'],
      ring: ['name', 'value'], segments: ['name', 'value'], button: ['icon', 'name'], state: ['icon', 'name'],
    };
    /** Kinds whose name, left empty, is their device's, variable's or Flow's. */
    const NAMED_KINDS = [...new Set([...SLOT_KINDS, ...VARIABLE_KINDS, 'button'])];
    const TAP_KINDS = ['container', 'text', 'icon', 'shape', 'calc', 'image', 'html', 'ring', 'segments', 'sparkline', 'arc', 'bar', 'chart'];
    /** lib/customDesigns.ts' ICON_KINDS: the kinds that draw an icon (a Ring only with one in its middle). */
    const ICON_KINDS = ['switch', 'button', 'state', 'ring', 'icon'];
    const drawsIcon = p => ICON_KINDS.includes(p.kind) && (p.kind !== 'ring' || p.center === 'icon');
    /**
     * lib/customDesigns.ts' Flow inputs: their types, the settings a ⚡ binds (`bindPropsOf()`) and the types each takes
     * (`BIND_TYPES`).
     */
    const INPUT_TYPES = ['text', 'number', 'yesno', 'color', 'icon'];
    const BIND_TYPES = { text: ['text', 'number'], color: ['color'], textColor: ['color'], fill: ['color'], icon: ['icon'], shown: ['yesno'], page: ['number', 'text'] };
    const LABEL_KINDS = ['text', 'switch', 'button', 'state', 'stepper', 'choice', 'variable', 'ring', 'segments', 'chart'];
    function bindPropsOf(p) {
      if (p.kind === 'calc') return [];
      if (p.kind === 'use' || p.kind === 'each') return ['shown'];
      const out = [];
      if (LABEL_KINDS.includes(p.kind)) out.push('text');
      if (ACCENT_KINDS.includes(p.kind)) out.push('color');
      if (TEXT_KINDS.includes(p.kind)) out.push('textColor');
      if (p.kind === 'container' || p.kind === 'shape') out.push('fill');
      if (ICON_KINDS.includes(p.kind)) out.push('icon');
      out.push('shown');
      if (p.kind === 'container' && p.mode === 'pages') out.push('page');
      return out;
    }

    /** A colour's name in Homey's language: Dashboard Shortcuts' colour setting lists every one (the manifests are translated). */
    function colourName(id) {
      const def = wd.types && wd.types.get('shortcuts');
      const s = def && (def.settings || []).find(x => x.id === 'color1');
      const v = s && (s.values || []).find(x => x.id === id);
      return (v && v.title) || id;
    }

    /** A widget setting's title in Homey's language (the manifests are translated), or null. */
    function settingTitle(type, id) {
      const def = wd.types && wd.types.get(type);
      const s = def && (def.settings || []).find(x => x.id === id);
      return (s && s.title) || null;
    }

    /** The builder now: the design being built, the selection, the view's choices, undo, the preview. */
    let b = null;
    /** A context aware widget: one with a list of contexts, empty or not (lib/customDesigns.ts); the rest are standard. */
    const isAware = d => !!d && !d.ready && Array.isArray(d.contexts);
    /** The design's canvases: Default (the design's own parts, id '') and each context, highest first. */
    const canvasesOf = d => [{ id: '', parts: d.parts, ...(d.show ? { show: d.show } : {}) }, ...(d.contexts || [])];
    /** The canvas `id` ('' Default) of the design being built: the design itself or a context. */
    const canvasById = id => (id ? (b.design.contexts || []).find(m => m.id === id) || null : b.design);
    /** Whether the canvas open is a linked design's: nothing is added to it (Paste, a library drop). */
    const linkedCanvas = () => !!(b && isAware(b.design) && ed().show);
    /** Whether a canvas has anything to show: components, or a linked design. */
    const canvasFull = c => !!(c && (c.parts.length || c.show));
    /** The context whose canvas is open, or null for Default's. */
    const editedContext = () => (b && b.edit ? (b.design.contexts || []).find(m => m.id === b.edit) || null : null);
    /** What the canvas edits: the context open, else the design itself (Default). */
    const ed = () => editedContext() || b.design;
    /**
     * The web dashboard columns the design is shown over (the preview's width, and Add to dashboard's), and its grid's
     * columns: always 12 (4 guides), as a design is made for one column and stretches over more as a normal widget does (the user,
     * 2026-11-24: no widget is wider than one column by design, so it fits a Homey dashboard too).
     */
    const spanOf = () => Math.min(MAX_SPAN, Math.max(1, Number(b.design.span) || 1));
    const cols = () => GRID.cols;
    /**
     * A new span: the same design over more columns, stretched. A view of it, as the column width and colour style
     * are, so no Undo step, and Undo and Redo keep it (restore(); the user, 2026-11-25).
     */
    function setSpan(n) {
      change(() => { if (n > 1) b.design.span = n; else delete b.design.span; }, { preview: false, undo: false });
      sizeCanvas();
    }

    const strings = () => (wd.setup && wd.setup.strings) || {};
    const kindName = kind => (strings().custom && strings().custom.kinds && strings().custom.kinds[kind]) || kind;
    /** What a part is called: its kind's name, a shape's by its form (Rectangle, Circle, Line). */
    const partKind = p => (p.kind === 'shape' ? t(`builderShape_${p.shape || 'rect'}`) : kindName(p.kind));
    /** A library entry's name. */
    const entryName = k => (k.kind === 'shape' ? t(`builderShape_${k.shape}`) : kindName(k.kind));
    const designs = () => wd.designs || (wd.designs = (wd.setup && wd.setup.designs) || []);
    const clone = x => JSON.parse(JSON.stringify(x));
    const partId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
    const kitIcon = (id, cls) => {
      const def = BUILDER_ICONS[id] ? { d: BUILDER_ICONS[id] } : window.WidgetkeeperKit.icons[id];
      return def ? window.WidgetkeeperKit.svgIcon(def, cls) : el('span', cls);
    };

    // ---- The Widget Builder's own page, and the front page's banner ---------------------------------------------

    const PROMO_STORAGE = 'widgetkeeper.web.builderPromo';
    const MAX_DESIGNS = 50; // lib/customDesigns.ts' (a test checks they agree)

    /** The front page's banner for the Widget Builder, until it's put away in this browser (null then). */
    function builderPromo() {
      if (storageGet(PROMO_STORAGE) === 'hidden') return null;
      const box = el('section', 'wdb-promo');
      const art = el('span', 'wdb-promo-art');
      art.append(kitIcon('sparkles', 'wdb-promo-icon'));
      const text = el('div', 'wdb-promo-text');
      text.append(el('strong', null, t('builderPromoTitle')), el('span', null, t('builderPromoText')));
      const open = el('a', 'wd-btn primary', t('builderPromoOpen'));
      open.href = '#/builder';
      const close = button('wd-icon small wdb-promo-close', '', () => { storageSet(PROMO_STORAGE, 'hidden'); box.remove(); }, t('builderPromoHide'));
      close.append(icon('close'));
      box.append(art, text, open, close);
      return box;
    }

    /**
     * `#/builder`: every design as a card (the real widget, drawn small) to open in the builder, New design, the
     * ready-made components of your own under them, then the Flow inputs. `#/builder/edit` (the pen) is its edit mode,
     * as the front page's: the cards dragged into order (within their group), each with Duplicate, Delete and a pen.
     */
    function renderBuilderHome(editing = false) {
      closePopover();
      wd.clearRoot();
      wd.applyTheme('auto');
      const page = el('div', `wd-home wdb-home${editing ? ' arranging' : ''}`);
      const head = el('div', 'wd-section-head');
      const titles = el('div', 'wd-section-titles');
      titles.append(el('h1', 'wd-h1', t('builderTitle')), el('p', 'wd-muted', t(editing ? 'builderArrangeHint' : 'builderHomeHint')));
      head.append(titles);
      page.append(head);
      // The two kinds, each a section with its own New card (the dialog asks which, that one picked). Standard widgets
      // first until there's a context aware one.
      const own = designs().filter(x => !x.ready);
      const kinds = own.some(isAware) ? [true, false] : [false, true];
      for (const aware of kinds) {
        const list = own.filter(d => isAware(d) === aware);
        if (editing && !list.length) continue;
        const title = el('h2', 'wd-group-title wdb-kind-title');
        if (aware) title.append(toolIcon('contexts'));
        title.append(el('span', null, t(aware ? 'builderAwareTitle' : 'builderStandardTitle')));
        const grid = el('div', 'wd-dashboards wdb-cards');
        grid.dataset.section = aware ? 'aware' : 'designs';
        for (const d of list) grid.append(designCard(d, editing));
        if (!editing) {
          const add = button(`wd-dash wd-dash-new${aware ? ' wdb-new-aware' : ''}`, '', () => newWidget(aware));
          const plus = el('span', 'wd-dash-plus');
          plus.append(icon('plus'));
          add.append(plus, el('span', 'wd-dash-new-text', t(aware ? 'builderNewAware' : 'builderNewStandard')));
          add.disabled = designs().length >= MAX_DESIGNS;
          grid.append(add);
        }
        const about = el('div', 'wdb-kind-head');
        about.append(title, el('p', 'wd-muted', t(aware ? 'builderAwareHint' : 'builderStandardHint')));
        page.append(about, grid);
      }
      const ready = designs().filter(x => x.ready);
      if (ready.length) {
        page.append(el('h2', 'wd-group-title', t('builderGroup_mine')), el('p', 'wd-muted wdb-home-note', t('builderMineHint')));
        const mine = el('div', 'wd-dashboards wdb-cards');
        mine.dataset.section = 'ready';
        for (const d of ready) mine.append(designCard(d, editing));
        page.append(mine);
      }
      if (editing) {
        wd.arrangeCards(page, { within: true, save: now => saveOrder(now.map(x => x.id)) });
        const done = el('a', 'wd-btn primary', t('done'));
        done.href = '#/builder';
        const node = wd.bar(wd.brand(), el('span', 'wd-spacer'), done);
        node.classList.add('wd-bar-front');
        root.append(node, page);
        wd.showNav({ inactive: true });
        followDesigns(page, editing);
        return;
      }
      page.append(inputsSection(), feedsSection());
      // Import a shared design (its code or file).
      const imp = button('wd-btn', '', () => importDesign(), t('builderImportDesign'));
      imp.append(toolIcon('import'), el('span', 'wd-bar-label', t('builderImportDesign')));
      // A pill as the two beside it: a bare pen between them looked messy (the user, 2026-12-07).
      const edit = el('a', 'wd-btn');
      edit.href = '#/builder/edit';
      edit.title = t('edit');
      edit.setAttribute('aria-label', t('edit'));
      edit.append(icon('pen'), el('span', 'wd-bar-label', t('edit')));
      const add = button('wd-btn primary', '', () => newWidget(false), t('builderNewWidget'));
      add.append(icon('plus'), el('span', 'wd-bar-label', t('builderNewWidget')));
      add.disabled = designs().length >= MAX_DESIGNS;
      const node = wd.bar(wd.navButton(), wd.brand(), el('span', 'wd-spacer'), edit, imp, add);
      node.classList.add('wd-bar-front');
      root.append(node, page);
      wd.showNav();
      followDesigns(page, editing);
    }

    /** The builder's home drawn again if the designs turn out to have changed in another browser. */
    function followDesigns(page, editing) {
      const drawn = JSON.stringify(designs());
      readDesigns().then(() => {
        if (page.isConnected && JSON.stringify(designs()) !== drawn && !root.classList.contains('dragging') && !document.querySelector('dialog[open]')) renderBuilderHome(editing);
      }).catch(console.error);
    }

    /**
     * A design's card: the real widget drawn small (nothing until it's drawn), its name and how many components. In
     * edit mode it opens nothing: it's dragged (a grip), with a pen (the builder), Duplicate and Delete (a second tap).
     */
    function designCard(d, editing = false) {
      const card = el('div', 'wd-dash wdb-card');
      card.dataset.id = d.id;
      const aware = isAware(d);
      const art = designArt(d, `wd-dash-art wdb-art wdb-art-bare${aware ? ' wdb-art-aware' : ''}`);
      card.classList.toggle('wdb-card-aware', aware);
      card.append(art);
      const link = el('a', 'wd-dash-link');
      if (!editing) link.href = `#/builder/${d.id}`;
      const info = el('span', 'wd-dash-info');
      const count = d.parts.reduce((n, p) => n + 1 + (p.parts ? p.parts.length : 0), 0);
      const line = el('span', 'wd-muted wd-dash-count', aware ? t('builderContextCount', { count: d.contexts.length }) : t('builderPartCount', { count }));
      info.append(el('span', 'wd-dash-name', d.name || t('untitled')), line);
      if (aware) awareArt(art, d);
      link.append(info);
      card.append(link);
      if (!editing) return card;
      card.tabIndex = 0;
      card.setAttribute('aria-roledescription', t('drag'));
      card.setAttribute('aria-label', d.name || t('untitled'));
      const grip = el('span', 'wd-icon wd-dash-grip');
      grip.append(icon('grip'));
      const edit = el('a', 'wd-icon wd-dash-edit');
      edit.href = `#/builder/${d.id}`;
      edit.title = t('edit');
      edit.setAttribute('aria-label', t('edit'));
      edit.append(icon('pen'));
      const copy = button('wd-icon wd-dash-copy', '', () => copyDesign(d.id, copy), t('duplicate'));
      copy.append(icon('copy'));
      copy.disabled = designs().length >= MAX_DESIGNS;
      const label = d.ready ? t('builderDeleteReady', { name: d.name || t('untitled') }) : t('builderDelete');
      const remove = confirmButton('wd-icon wd-dash-delete', icon('trash'), () => removeDesign(d.id), t('tapAgain'), label);
      card.append(remove, copy, edit, grip);
      return card;
    }

    /** The builder home's edit mode: the designs' new order (the page's own list at once, then the app's). */
    function saveOrder(ids) {
      const rank = new Map(ids.map((id, i) => [id, i]));
      const list = designs();
      // Each group keeps its own place: designs and ready-mades are only ever moved among themselves.
      const sorted = [...list.filter(x => !x.ready), ...list.filter(x => x.ready)]
        .sort((a, b) => (a.ready === b.ready ? (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) : 0));
      wd.designs = sorted;
      const order = sorted.map(x => x.id);
      wd.saving = wd.saving.then(async () => {
        try {
          await request('PUT', '/web/designs/order', { order });
        } catch (err) { failed(err); }
      });
    }

    /**
     * A context aware widget's picture: a deck of sheets with what it shows now on the front one (the real widget, drawn
     * by startLive()), and its contexts' names under it; the one showing is lit once the widget has said which (the card's line is only the count:
     * with what's showing too it ran to three lines).
     */
    function awareArt(art, d) {
      for (let i = 0; i < 3; i++) art.prepend(el('span', 'wdb-sheet'));
      const chips = el('span', 'wdb-deck-names');
      const names = [...d.contexts.map(m => [m.id, m.name]), ['', t('builderDefault')]];
      const nodes = new Map(names.map(([id, name]) => [id, el('span', 'wdb-deck-name', name)]));
      chips.append(...nodes.values());
      art.append(chips);
      /** @type {any} */ (art).wdbShown = (shown) => {
        for (const [id, n] of nodes) n.classList.toggle('on', shown.includes(id));
        // The one showing first in the row, so it's never cut off.
        for (const id of [...shown].reverse()) if (nodes.has(id)) chips.prepend(nodes.get(id));
      };
    }

    /** Edit mode's Duplicate: the app puts the copy last in its group; it's shown, focused and marked for a moment. */
    function copyDesign(id, node) {
      if (node) node.disabled = true;
      wd.saving = wd.saving.then(async () => {
        try {
          const res = await request('POST', `/web/designs/${encodeURIComponent(id)}/copy`);
          wd.designs = res.designs;
          if (location.hash !== '#/builder/edit') return;
          renderBuilderHome(true);
          const card = /** @type {HTMLElement} */ (root.querySelector(`.wdb-card[data-id="${res.design.id}"]`));
          if (!card) return;
          card.classList.add('fresh');
          card.addEventListener('animationend', () => card.classList.remove('fresh'), { once: true });
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'nearest' });
        } catch (err) {
          failed(err);
          if (location.hash === '#/builder/edit') renderBuilderHome(true);
        }
      });
    }

    /** Edit mode's Delete (a second tap); a ready-made a Repeater repeats is kept, with a word why. */
    function removeDesign(id) {
      wd.saving = wd.saving.then(async () => {
        try {
          const res = await request('DELETE', `/web/designs/${encodeURIComponent(id)}`);
          wd.designs = res.designs;
          refusedRepeated(res);
        } catch (err) { failed(err); }
        if (location.hash === '#/builder/edit') renderBuilderHome(true);
      });
    }

    /** A sketch of a design's grid (its first six rows): a block per part, a container in its background. */
    function designArt(d, cls = 'wd-dash-art wdb-art') {
      const art = el('div', cls);
      art.style.gridTemplateColumns = `repeat(${GRID.cols}, 1fr)`;
      const most = 6 * STEP;
      const rows = Math.max(2 * STEP, ...d.parts.map(p => p.at.y + p.at.h));
      art.style.setProperty('--rows', String(Math.min(rows, most)));
      for (const p of d.parts) {
        if (p.at.y >= most) continue;
        const cell = el('span', `wdb-thumb wdb-thumb-${p.kind}`);
        cell.style.gridColumn = `${p.at.x + 1} / span ${p.at.w}`;
        cell.style.gridRow = `${p.at.y + 1} / span ${Math.min(p.at.h, most - p.at.y)}`;
        if (p.kind === 'container' && p.background && p.background.kind !== 'none') {
          const css = c => (/^#/.test(c) ? c : `var(--wk-${c}-bright, ${c})`);
          cell.style.background = p.background.kind === 'color' ? css(p.background.from) : `linear-gradient(${p.background.angle}deg, ${css(p.background.from)}, ${css(p.background.to)})`;
        }
        art.append(cell);
      }
      art.classList.add('wk');
      livePreview(art, d);
      return art;
    }

    // ---- The cards' live previews: the real widget, drawn small over the sketch once it's in view ------------------

    const LIVE_WIDTH = WIDTHS[0]; // a column's width the miniature is drawn at, then scaled to the card
    const liveStates = new Map(); // `<id>:<updatedAt>` → the preview's answer (a promise), for this page's life
    let liveSeen = null;

    /** Runs `go` once `node` is in view or nearly (folded or hidden: once it shows); at once where that can't be told. */
    function whenSeen(node, go) {
      if (typeof IntersectionObserver !== 'function') { go(); return; }
      if (!liveSeen) {
        liveSeen = new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            liveSeen.unobserve(e.target);
            const run = /** @type {any} */ (e.target).wdbLive;
            if (run) run();
          }
        }, { rootMargin: '200px' });
      }
      /** @type {any} */ (node).wdbLive = go;
      liveSeen.observe(node);
    }

    /** The design's widget in a frame over its sketch, once the card scrolls into view; the sketch stays if it fails. */
    function livePreview(art, d) {
      if (typeof IntersectionObserver !== 'function' || !canvasesOf(d).some(c => c.parts.length)) return;
      whenSeen(art, () => startLive(art, d));
    }

    function liveState(d) {
      const key = `${d.id}:${d.updatedAt || ''}`;
      if (!liveStates.has(key)) {
        const p = request('POST', '/web/designs/preview', { design: d });
        p.catch(() => liveStates.delete(key));
        liveStates.set(key, p);
      }
      return liveStates.get(key);
    }

    function startLive(art, d) {
      const span = Math.min(MAX_SPAN, Math.max(1, Number(d.span) || 1));
      const width = LIVE_WIDTH * span + COLUMN_GAP * (span - 1);
      const frame = /** @type {HTMLIFrameElement} */ (el('iframe', 'wdb-live'));
      frame.title = d.name || t('untitled');
      frame.tabIndex = -1;
      frame.setAttribute('scrolling', 'no');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.width = `${width}px`;
      frame.style.height = '1200px';
      let height = 0;
      const fit = () => {
        if (!height || !art.isConnected) return;
        const cs = getComputedStyle(art);
        const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        const boxW = art.clientWidth - padX;
        const boxH = art.clientHeight - padY;
        if (boxW <= 0 || boxH <= 0) return;
        // Whole where it fits; a tall design at no less than 70 % of the card's width, its foot faded out.
        const fitW = boxW / width;
        const scale = Math.min(1, fitW, Math.max(boxH / height, fitW * 0.7));
        const left = parseFloat(cs.paddingLeft) + (boxW - width * scale) / 2;
        const shown = height * scale;
        const top = parseFloat(cs.paddingTop) + Math.max(0, (boxH - shown) / 2);
        frame.style.height = `${height}px`;
        frame.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
        const cut = shown > boxH + 1;
        // Clipped at the box's foot: on a context aware card the padding below holds the contexts' names, which a tall
        // design ran under.
        frame.style.clipPath = cut ? `inset(0 0 ${height - boxH / scale}px 0)` : '';
        art.classList.toggle('wdb-art-cut', cut);
      };
      const measure = (doc) => {
        const root = doc.getElementById('root');
        const h = Math.ceil(root ? root.getBoundingClientRect().height : doc.body.scrollHeight);
        if (h > 0 && h !== height) { height = h; fit(); }
      };
      frame.addEventListener('load', async () => {
        const win = /** @type {any} */ (frame.contentWindow);
        if (!win || !win.createCustomWidget) return;
        const doc = win.document;
        doc.documentElement.classList.toggle('homey-dark-mode', wd.isDark());
        doc.documentElement.style.overflow = 'hidden';
        const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), strings());
        let widget;
        try {
          widget = win.createCustomWidget(doc.getElementById('root'), {
            t: key => lookup(key) || key,
            colorStyle: 'soft',
            preview: true,
            embedPreview: embedPicture,
            onHeight: () => queueMicrotask(() => measure(doc)),
            onImage: part => request('POST', '/web/designs/image', { device: part.image.device }),
          });
          const state = await liveState(d);
          if (!art.isConnected) return;
          // A context aware widget at the height of what it shows, not of its tallest context.
          widget.setState({ ...state, design: { ...bindSample(d), ...(isAware(d) ? { height: 'fit' } : {}), updatedAt: d.updatedAt || 1 } });
          if (isAware(d)) {
            const { shown } = widget.contexts();
            if (/** @type {any} */ (art).wdbShown) /** @type {any} */ (art).wdbShown(shown);
            // Nothing on it now (an empty Default): the first that has components, so the card isn't blank.
            const full = canvasesOf(d).filter(c => c.parts.length || c.show).map(c => c.id);
            if (!shown.some(id => full.includes(id))) widget.showCanvas(full[0]);
          }
        } catch (err) {
          console.error(err);
          frame.remove();
          return;
        }
        measure(doc);
        if (!height) { frame.remove(); return; }
        art.classList.add('wdb-art-live');
        if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(art);
      });
      fillFrame(frame);
      art.append(frame);
    }

    /**
     * New widget: its name and which kind, each with a drawing of it (the user's ask, 2026-12-06). A standard one opens on
     * its empty canvas, a context aware one on its Overview.
     */
    function newWidget(aware) {
      const { d, body } = wd.dialog(t('builderNewWidget'));
      d.classList.add('wdb-new');
      const form = el('form', 'wdb-new-form');
      const name = el('input', 'wd-input');
      name.maxLength = 40;
      name.placeholder = t('name');
      name.setAttribute('aria-label', t('name'));
      const kinds = el('div', 'wdb-kinds');
      kinds.setAttribute('role', 'radiogroup');
      kinds.setAttribute('aria-label', t('builderNewWidget'));
      for (const kind of [false, true]) {
        const label = el('label', `wdb-kindpick${kind ? ' aware' : ''}`);
        const radio = el('input');
        radio.type = 'radio';
        radio.name = 'wdb-kind';
        radio.checked = kind === aware;
        radio.addEventListener('change', () => { aware = kind; });
        label.append(radio, kindArt(kind), el('strong', null, t(kind ? 'builderAwareOne' : 'builderStandardOne')), el('span', 'wd-muted', t(kind ? 'builderAwareText' : 'builderStandardText')));
        kinds.append(label);
      }
      const acts = el('div', 'wdb-new-acts');
      const create = el('button', 'wd-btn primary', t('builderCreate'));
      create.type = 'submit';
      acts.append(button('wd-btn', t('cancel'), () => d.close()), create);
      form.append(name, kinds, el('p', 'wd-hint', t('builderKindLater')), acts);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (create.disabled) return;
        create.disabled = true;
        try {
          const res = await request('PUT', '/web/designs', { name: name.value.trim() || t('builderNewWidget'), grid: GRID.cols, parts: [], ...(aware ? { contexts: [] } : {}) });
          wd.designs = res.designs;
          d.close();
          location.hash = `#/builder/${res.design.id}`;
        } catch (err) {
          create.disabled = false;
          failed(err);
        }
      });
      body.append(form);
      d.showModal();
      name.focus();
    }

    /** The dialog's drawings: one layout, or three with the first lit. */
    function kindArt(aware) {
      const art = el('span', 'wdb-kindart');
      art.setAttribute('aria-hidden', 'true');
      for (const look of aware ? ['a', 'b', 'c'] : ['c']) {
        const sheet = el('span', `wdb-kindsheet ${look}`);
        for (let i = 0; i < 4; i++) sheet.append(el('i'));
        art.append(sheet);
      }
      return art;
    }

    // ---- The builder -------------------------------------------------------------------------------------------

    function renderBuilder(id) {
      closePopover();
      closeMenu();
      if (b && b.saveTimer) save(); // a change to the design open before this
      const keep = b && b.design.id === id ? b : null;
      // Changes the app doesn't have yet (a save that failed) stay; without any it's the design as stored.
      const rest = keep && unsaved(keep) ? keep : problem && problem.mine.design.id === id ? problem.mine : null;
      const found = (rest && rest.design) || designs().find(d => d.id === id);
      if (!found) {
        wd.renderMissing();
        // Made in another browser since this page loaded.
        readDesigns().then(() => { if (location.hash === `#/builder/${id}` && designs().some(d => d.id === id)) renderBuilder(id); }).catch(console.error);
        return;
      }
      letGoEmbeds();
      wd.clearRoot();
      wd.applyTheme('auto');
      wd.hideNav();
      if (keep) clearInterval(keep.cxTicker);
      b = {
        design: clone(found), sync: rest ? rest.sync : syncOf(found), selected: keep ? keep.selected : null, libTab: keep ? keep.libTab : 'parts', tab: keep ? keep.tab : 'part',
        // A context aware widget's page (1.5.0): its Overview, or the canvas of a context (`edit`; null: Default).
        mode: isAware(found) ? (keep ? keep.mode : 'overview') : 'design', edit: keep ? keep.edit : null, rows: new Map(), held: keep ? keep.held : {},
        width: keep ? keep.width : 440, dark: wd.isDark(), vivid: keep ? keep.vivid : false,
        query: '', undo: [], redo: [], state: null, rev: 1, saveTimer: null, previewTimer: null, status: rest ? (rest.sync.failed || rest.sync.conflict ? 'failed' : 'saving') : 'saved', node: null,
        // The editor's own views (1.4.1): the selection's other components, hidden ones, tried values, zoom, outlines.
        multi: [], hiddenIds: new Set(keep ? keep.hiddenIds : []), tries: {}, tried: {}, tryOpen: null, zoom: keep ? keep.zoom : 1,
        outlines: keep ? keep.outlines : false, guides: keep ? keep.guides : true,
      };
      if (b.edit && !editedContext()) b.edit = null;
      redrawBuilder();
      loadPreview(true);
      const mine = b;
      readDesigns().then(() => {
        if (b !== mine || location.hash !== `#/builder/${id}` || unsaved(mine) || document.querySelector('dialog[open]')) return; // a save says so too
        const now = designs().find(d => d.id === id);
        if (!now) wd.renderMissing();
        else if (now.updatedAt !== mine.sync.base) renderBuilder(id);
      }).catch(console.error);
      // The device values, for the picked ones' names and readings (shared with the value picker for 30 s).
      wd.valueDevices('values').then((list) => { if (b && b.design.id === id) { b.devices = list; redrawContexts(); redrawInspector(); } }, () => {});
    }

    /** The ribbon's head, before its tabs: back and the design's name. */
    function barStart() {
      const back = el('a', 'wd-icon');
      back.href = '#/builder';
      back.title = t('builderTitle');
      back.setAttribute('aria-label', t('builderTitle'));
      back.append(icon('left'));
      const name = el('input', 'wd-input wd-title-input wdb-name');
      name.value = b.design.name;
      name.setAttribute('aria-label', t('builderName'));
      name.addEventListener('change', () => change(() => { b.design.name = name.value.trim().slice(0, 40) || t('builderUntitled'); }, { preview: false }));
      if (b.design.ready) return [back, name];
      const aware = isAware(b.design);
      const kind = el('span', `wdb-kind${aware ? ' aware' : ''}`);
      if (aware) kind.append(toolIcon('contexts'));
      kind.append(el('span', null, t(aware ? 'builderAware' : 'builderStandard')));
      return [back, name, kind];
    }

    /** The ribbon's head, after its tabs: whether it's saved, Undo and Redo (always at hand, as Office's quick access) and Done. */
    function barEnd() {
      const status = el('span', 'wdb-status', t('builderSaved'));
      status.setAttribute('role', 'status');
      b.statusNode = status;
      // Undo and Redo as icons, their names as tooltips (Ctrl or ⌘ with Z, Shift+Z), so the head fits a phone.
      const undo = button('wd-icon', '', () => undoChange(), t('undo'));
      undo.append(icon('undo'));
      undo.disabled = true;
      b.undoNode = undo;
      const redo = button('wd-icon', '', () => redoChange(), t('redo'));
      redo.append(icon('redo'));
      redo.disabled = true;
      b.redoNode = redo;
      const done = el('a', 'wd-btn primary', t('done'));
      done.href = '#/builder';
      done.addEventListener('click', async (e) => {
        e.preventDefault();
        if (done.classList.contains('busy')) return;
        wd.waitButton(done, true);
        const ok = await flush(true);
        wd.waitButton(done, false);
        if (ok) wd.leaveEditor('#/builder');
      });
      const end = el('span', 'wd-bar-end');
      end.append(status, undo, redo, done);
      return end;
    }

    /** Dark or light: this browser's own choice (as Settings' Dark or light), the page and the preview alike. */
    function toggleTheme() {
      b.dark = !b.dark;
      storageSet(THEME_STORAGE, b.dark ? 'dark' : 'light');
      wd.applyTheme('auto');
      if (isAware(b.design)) { b.barNode = null; redrawBuilder(); } else mountPreview();
    }

    // ---- Context aware widgets (1.5.0): several contexts, each a canvas shown while its trigger holds ---------------
    // The user's picks from mocked-up editors (2026-12-06): the storyboard (`temp/moments-mockup.html`, layout C) as the
    // Overview, and the contexts across the top as small live widgets (`temp/context-aware-mockup.html`): Overview, each
    // context by priority, Default, + Context. A context's canvas is edited with everything a standard widget has.

    /** How long a context may stay, in seconds (lib/customDesigns.ts' `CONTEXT_STAYS`, `MAX_CONTEXTS`, `MAX_CONDS`; a test checks). */
    const CONTEXT_STAYS = [0, 30, 60, 120, 300, 900];
    /** How long one may show from when its trigger starts (`showFor`), in seconds (lib/customDesigns.ts' own, the same test). */
    const CONTEXT_SHOWS = [5, 10, 30, 60, 120, 300];
    /** How a canvas comes on (1.6.0; lib/customDesigns.ts' own, a test checks): the first of each is the default, not stored. */
    const CONTEXT_ENTERS = ['fade', 'slide', 'zoom', 'ripple', 'none'];
    const CONTEXT_HIGHLIGHTS = ['none', 'pulse', 'ripple', 'flash', 'glow'];
    /** The open condition's first control, where the focus goes when one is added. */
    const COND_FIRST = '.wdb-cx-cond select, .wdb-cx-cond button';
    const MAX_CONTEXTS = 8;
    const MAX_CONDS = 6;

    /** The Overview (`overview`) or a canvas (`design`; `edit` a context's id, null: Default): the page drawn again. */
    function setMode(mode, edit = null) {
      if (!b) return;
      b.mode = mode;
      b.edit = mode === 'design' ? edit || null : null;
      b.selected = null;
      b.multi = [];
      b.editPage = {};
      b.openCond = null;
      redrawBuilder();
      showPreview();
      loadPreview(true);
      // The page was drawn again under the focus: it goes to the bar's open tab.
      const open = b.barNode && b.barNode.querySelector('.wdb-cxtab.sel .wdb-cxtab-pick');
      if (open && document.activeElement === document.body) open.focus({ preventScroll: true });
    }

    /**
     * The builder's page: the library, stage and inspector, or a context aware widget's Overview. Its context bar stays
     * in the page from one to the other: a frame taken out and put back loads again.
     */
    function redrawBuilder() {
      closePopover();
      closeMenu();
      clearInterval(b.cxTicker);
      const aware = isAware(b.design);
      const bar = aware && b.barNode && b.barNode.isConnected ? b.barNode : null;
      if (!bar) b.barNode = null;
      if (bar) { for (const n of [...root.children]) if (n !== bar) n.remove(); } else wd.clearRoot();
      Object.assign(b, { widget: null, frame: null, overlay: null, canvas: null, sizer: null, inspNode: null, libNode: null, boardNode: null, whenNode: null, whyNode: null, optsNode: null, tryNode: null, sampleNode: null, rows: new Map() });
      const page = el('div', `wdb${b.mode === 'overview' ? ' wdb-cx' : ''}`);
      b.node = page;
      if (b.mode === 'overview') page.append(contextsBoard(), contextsSide());
      else {
        page.append(library(), stage(), inspector());
        // A linked canvas is the linked design's: nothing to add or pick here (its panel says where it's changed).
        const linked = !!(aware && ed().show);
        page.classList.toggle('wdb-linked', linked);
        b.libNode.inert = linked;
      }
      if (bar) {
        bar.before(...ribbon());
        bar.after(page);
        drawBar();
      } else root.append(...ribbon(), ...(aware ? [contextBar()] : []), page);
      if (aware) {
        // The stays count down, and the tags and the line on why with them.
        const mine = b;
        b.cxTicker = setInterval(() => { if (b !== mine || !page.isConnected) clearInterval(mine.cxTicker); else contextTags(); }, 1000);
      }
      undoButtons();
      setStatus(b.status);
    }

    /** Make it context aware: what there is becomes its Default, and the Overview opens for the first context. */
    function makeAware() {
      change(() => { b.design.contexts = []; }, { preview: false });
      setMode('overview');
    }
    /**
     * Make it standard: its Default stays, its contexts go (Undo brings them back). A linked Default becomes a copy, as
     * only a context aware design keeps a link; a widget of the app's can't be one, so it goes with a word on it.
     */
    function makeStandard() {
      const had = (b.design.contexts || []).length;
      const linked = linkedOf(b.design);
      const embed = embedIn(b.design);
      change(() => {
        if (linked) b.design.parts = copyLinked(linked, b.design.show.device);
        if (linked && !b.design.sample && linked.sample) b.design.sample = linked.sample;
        delete b.design.show;
        delete b.design.contexts; delete b.design.several; delete b.design.height; delete b.design.enter; delete b.design.highlight; delete b.design.highlightColor;
      }, { preview: false });
      setMode('design');
      if (had || embed) toast(t(embed ? 'builderStandardNoWidget' : 'builderMadeStandard'), { label: t('undo'), run: () => undoChange(), ms: 8000 });
    }

    const BAR_STORAGE = 'widgetkeeper.web.builderContexts';

    /** The contexts across the top: each a small live widget with its name and trigger; folded, only the names. */
    function contextBar() {
      const bar = el('nav', 'wdb-cxbar');
      bar.setAttribute('aria-label', t('builderContexts'));
      const saved = storageGet(BAR_STORAGE);
      bar.classList.toggle('folded', saved ? saved === 'folded' : window.innerWidth <= 960);
      b.barNode = bar;
      b.barCards = new Map();
      // Only the contexts scroll: Overview, Default and + stay in sight with eight of them (a phone scrolls the whole bar).
      b.barScroll = el('div', 'wdb-cxbar-scroll');
      drawBar();
      return bar;
    }

    function drawBar() {
      const bar = b && b.barNode;
      if (!bar || !isAware(b.design)) return;
      const contexts = b.design.contexts;
      const card = (id, cls, open) => {
        let c = b.barCards.get(id);
        if (!c) {
          c = { node: el('div', `wdb-cxtab ${cls}`), shot: el('span', 'wdb-cxtab-shot'), n: el('span', 'wdb-cx-n'), name: el('span', 'wdb-cxtab-text'), tag: el('span', 'wdb-cx-tag'), when: el('span', 'wdb-cxtab-when'), src: el('span', 'wdb-cxtab-src') };
          c.tag.hidden = true;
          const line = el('span', 'wdb-cxtab-name');
          line.append(c.n, c.name, c.tag);
          // The button covers the card: a frame can't be inside one.
          c.pick = button('wdb-cxtab-pick', '', open);
          c.node.append(c.shot, line, c.src, c.when, c.pick);
          b.barCards.set(id, c);
        }
        return c;
      };
      const say = (c, name, when, n, on) => {
        c.name.textContent = name;
        c.when.textContent = when;
        c.n.textContent = n;
        c.n.hidden = !n;
        c.node.classList.toggle('sel', on);
        c.pick.setAttribute('aria-label', when ? `${name}: ${when}` : name);
        c.node.title = when;
        if (on) c.pick.setAttribute('aria-current', 'page'); else c.pick.removeAttribute('aria-current');
      };
      const go = (mode, id) => () => { if (b.mode !== mode || (b.edit || '') !== (id || '')) setMode(mode, id); };
      const over = card('overview:', 'over', go('overview'));
      if (!over.shot.firstChild) over.shot.append(toolIcon('overview'));
      say(over, t('builderOverview'), t('builderOverviewAbout'), '', b.mode === 'overview');
      const nodes = [];
      const canvas = (id) => {
        const c = card(id, id ? '' : 'other', go('design', id));
        if (!c.frame) thumb(c, id);
        // What a linked canvas shows: its tag, under the name.
        const cv = canvasById(id);
        c.src.replaceChildren(...(cv && cv.show ? [linkTag(cv)] : []));
        c.src.hidden = !(cv && cv.show);
        return c;
      };
      contexts.forEach((m, i) => {
        const c = canvas(m.id);
        const texts = m.conds.map((x) => { const { what, test } = condText(x); return `${what} ${test.charAt(0).toLowerCase()}${test.slice(1)}`; });
        const issue = contextIssue(m);
        const when = issue === 'none' ? t('builderNoConds') : issue === 'trigger' ? t('builderContextNoTrigger') : texts.join(` ${t(m.match === 'all' ? 'builderAnd' : 'builderOr')} `);
        say(c, m.name, when, String(i + 1), b.mode === 'design' && b.edit === m.id);
        nodes.push(c.node);
      });
      const other = canvas('');
      say(other, t('builderDefault'), t('builderDefaultWhen'), '', b.mode === 'design' && !b.edit);
      const add = card('add:', 'add', () => addContext());
      if (!add.shot.firstChild) add.shot.append(icon('plus'));
      const full = contexts.length >= MAX_CONTEXTS;
      say(add, t('builderAddContext'), full ? t('builderContextsMax', { count: MAX_CONTEXTS }) : '', '', false);
      add.pick.disabled = full;
      let fold = bar.querySelector(':scope > .wdb-cxbar-fold');
      if (!fold) {
        fold = button('wd-icon small wdb-cxbar-fold', '', () => {
          const folded = bar.classList.toggle('folded');
          storageSet(BAR_STORAGE, folded ? 'folded' : 'open');
          drawBar();
          if (!folded) for (const c of b.barCards.values()) if (c.fit) c.fit();
        });
        bar.append(fold);
      }
      const label = t(bar.classList.contains('folded') ? 'builderBarShow' : 'builderBarHide');
      fold.title = label;
      fold.setAttribute('aria-label', label);
      fold.setAttribute('aria-expanded', String(!bar.classList.contains('folded')));
      fold.replaceChildren(icon(bar.classList.contains('folded') ? 'down' : 'up'));
      const fixed = [over.node, b.barScroll, other.node, add.node, fold];
      for (const [id, c] of [...b.barCards]) if (!nodes.includes(c.node) && !fixed.includes(c.node)) { c.node.remove(); b.barCards.delete(id); }
      fixed.forEach((n, i) => { if (bar.children[i] !== n) bar.insertBefore(n, bar.children[i] || null); });
      nodes.forEach((n, i) => { if (b.barScroll.children[i] !== n) b.barScroll.insertBefore(n, b.barScroll.children[i] || null); });
      const sel = [...nodes, ...fixed].find(n => n.classList.contains('sel'));
      if (sel && b.barSel !== sel) { b.barSel = sel; requestAnimationFrame(() => { if (sel.isConnected && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }); }
    }

    /** The bar anew (the colour style changed: a widget takes it when it's made). */
    function redoBar() {
      if (!b.barNode || !b.barNode.isConnected) return;
      const old = b.barNode;
      old.replaceWith(contextBar());
    }

    /** The bar's small widgets as the design is now, a moment after the last change (a drag redraws often). */
    function fillBarSoon() {
      if (!b || !b.barNode) return;
      clearTimeout(b.barTimer);
      const mine = b;
      b.barTimer = setTimeout(() => { if (b === mine && b.barNode && b.barNode.isConnected) for (const c of b.barCards.values()) fillThumb(c); }, 250);
    }

    /** What shows a context's trigger, drawn again: the bar, and the Overview or the line over the canvas. */
    function redrawContexts() {
      if (!isAware(b.design)) return;
      const back = focusKey();
      drawBar();
      if (b.mode === 'overview') { drawBoard(b.boardNode); drawOpts(); drawTry(); } else drawWhen();
      contextTags();
      focusBack(back);
    }

    /**
     * Where the focus is before a redraw (the part of the page, `data-fk`, and which of its controls), and the focus put
     * back after it: every change draws the cards again, and the keyboard was left on nothing. `b.focusWant` (a
     * selector) names what was just added instead.
     */
    const FOCUSABLE = 'button, input, select, textarea';
    function focusKey() {
      const a = document.activeElement;
      const scope = a && a.closest ? a.closest('[data-fk]') : null;
      if (!scope || !root.contains(scope)) return null;
      return { fk: /** @type {HTMLElement} */ (scope).dataset.fk, at: [...scope.querySelectorAll(FOCUSABLE)].indexOf(a) };
    }
    function focusBack(key) {
      const want = b.focusWant;
      b.focusWant = null;
      let node = want ? root.querySelector(want) : null;
      if (!node && key) {
        const a = document.activeElement;
        if (a && a !== document.body && a.isConnected) return;
        const scope = [...root.querySelectorAll('[data-fk]')].find(n => /** @type {HTMLElement} */ (n).dataset.fk === key.fk);
        const list = scope ? [...scope.querySelectorAll(FOCUSABLE)] : [];
        const usable = n => n && !n.disabled;
        // The same control, or the nearest one that can take it (Move up at the top is disabled).
        for (let d = 0; d < list.length && !node; d++) node = [list[key.at + d], list[key.at - d]].find(usable) || null;
      }
      if (node && node.focus) node.focus({ preventScroll: !want });
    }

    /**
     * A yes/no value's two words as the widget says them (a contact's Open and Closed, Motion, Alarm, else On and Off; a
     * variable's or a Flow input's Yes and No); null for a value that isn't a yes/no, or isn't read yet.
     */
    function yesNoWords(src) {
      if (!src) return null;
      const own = (key, fallback) => { const c = strings().custom; return (c && c[key]) || fallback; };
      if (src.slot) {
        const key = tryKey(src);
        const e = key && b.state && b.state.values ? b.state.values[key.slice(2)] : null;
        if (!e || !e.capability || e.capability.type !== 'boolean') return null;
        const base = String(src.slot.split(':')[1] || '').split('.')[0];
        if (base === 'alarm_contact') return [own('open', 'Open'), own('closed', 'Closed')];
        if (base === 'alarm_motion') return [own('motion', 'Motion'), own('noMotion', 'No motion')];
        if (base.startsWith('alarm_')) return [own('alarm', 'Alarm'), own('ok', 'OK')];
        return [own('on', 'On'), own('off', 'Off')];
      }
      const v = src.variable && b.state && b.state.variables ? b.state.variables[src.variable] : null;
      const input = src.input ? inputById(src.input) : null;
      return (v && v.type === 'boolean') || (input && input.type === 'yesno') ? [t('builderYes'), t('builderNo')] : null;
    }
    const YES_WORD = /^(on|yes|true|open|1)$/i;
    const NO_WORD = /^(off|no|false|closed|0)$/i;

    /** Whether a condition can ever hold: a value picked and something to compare it with. */
    function condReady(c) {
      const key = tryKey(c.of);
      // A component (a calculated value, a widget state, a List) has no key to try: it only has to be there.
      if (c.of && c.of.part ? !allCalcs().some(p => p.id === c.of.part) : !key || /^s:[^:]*:?$/.test(key) || key === 'v:' || key === 'i:') return false;
      const typed = v => v != null && String(v).trim() !== '';
      return typed(c.value) || (c.op === 'between' && typed(c.to));
    }
    /**
     * What keeps a context from working: `none` (no conditions) or `trigger` (one that isn't finished, so with *all* it
     * never holds, and with *any* only when none is), else `empty` (nothing on its canvas: a blank widget while it
     * shows), else null.
     */
    function contextIssue(m) {
      if (!m.conds.length) return 'none';
      const ready = m.conds.filter(condReady).length;
      if (m.match === 'all' ? ready < m.conds.length : !ready) return 'trigger';
      return canvasFull(m) ? null : 'empty';
    }
    /** A context's name as a field, and its tools: up and down (the Overview's), Duplicate, Delete (a second tap). */
    function contextName(m, i) {
      const name = el('input', 'wd-input wdb-cx-name');
      name.value = m.name;
      name.maxLength = 40;
      name.setAttribute('aria-label', t('name'));
      name.addEventListener('change', () => change(() => { m.name = name.value.trim().slice(0, 40) || t('builderContextN', { n: i + 1 }); }, { preview: false }));
      return name;
    }
    function contextTools(m, i, moves) {
      const contexts = b.design.contexts;
      const tools = el('span', 'wdb-cx-tools');
      if (moves) {
        const up = button('wd-icon small', '', () => change(() => { contexts.splice(i - 1, 0, ...contexts.splice(i, 1)); }, { preview: false }), t('builderMoveUp'));
        up.append(icon('up'));
        up.disabled = i === 0;
        const down = button('wd-icon small', '', () => change(() => { contexts.splice(i + 1, 0, ...contexts.splice(i, 1)); }, { preview: false }), t('builderMoveDown'));
        down.append(icon('down'));
        down.disabled = i === contexts.length - 1;
        tools.append(up, down);
      }
      const copy = button('wd-icon small', '', () => duplicateContext(i), t('duplicate'));
      copy.append(icon('copy'));
      copy.disabled = contexts.length >= MAX_CONTEXTS;
      tools.append(copy, confirmButton('wd-icon small', icon('trash'), () => {
        const open = b.mode === 'design' && b.edit === m.id;
        change(() => { contexts.splice(i, 1); });
        // Its canvas was open: back to the Overview.
        if (open) setMode('overview');
      }, t('tapAgain'), t('builderDeleteContext')));
      return tools;
    }

    /** Over a context's canvas: when it shows and how long it stays; over Default's, that it's the rest of the time. */
    function drawWhen() {
      const box = b.whenNode;
      if (!box) return;
      box.textContent = '';
      b.whenChips = [];
      box.dataset.fk = 'when';
      const m = editedContext();
      const line = el('div', 'wdb-cxwhen-line');
      box.append(line);
      // Values tried in the Overview still show here: said, with the way back.
      const trying = () => [tryingPill()];
      if (!m) {
        line.append(el('span', 'wd-muted', t('builderDefaultWhen')), ...trying());
        line.append(...linkLine(b.design, ''));
        if (!canvasFull(b.design)) line.append(el('span', 'wd-muted wdb-cx-issue', t(b.design.height === 'fit' ? 'builderDefaultHides' : 'builderDefaultEmpty')));
        line.append(motionLine(b.design, ''));
        return;
      }
      const at = b.design.contexts.indexOf(m);
      line.append(contextName(m, at), ...linkLine(m, m.id), el('span', 'wd-muted', t('builderWhen')));
      if (m.conds.length > 1) line.append(matchPick(m));
      m.conds.forEach((c, k) => { const chip = condChip(m, c, k); b.whenChips.push(chip); line.append(chip); });
      if (!m.conds.length) line.append(el('span', 'wd-muted', t('builderNoConds')));
      const shows = labelled(t('builderShows'), showsPick(m));
      const stays = labelled(t('builderStays'), stayPick(m), el('span', 'wd-muted', t('builderStaysHint')));
      line.append(addCond(m), shows, ...(m.showFor ? [] : [stays]), motionLine(m, m.id), ...trying(), contextTools(m, at, false));
      const open = m.conds.findIndex((c, k) => b.openCond === `${m.id}:${k}`);
      if (open >= 0) box.append(condEditor(m, m.conds[open], open));
      const issue = contextIssue(m);
      if (issue === 'trigger' || issue === 'empty') box.append(el('p', 'wd-hint wdb-cx-issue', t(issue === 'trigger' ? 'builderContextNoTrigger' : 'builderContextEmpty')));
    }

    /** A setting's word and its controls on one line, kept together where the line wraps. */
    function labelled(text, ...controls) {
      const box = el('span', 'wdb-cxwhen-stay');
      box.append(el('span', 'wd-muted', text), ...controls);
      return box;
    }
    /** How the canvas comes on, in the trigger line over it (as the Overview's row has it). */
    function motionLine(m, id) {
      const box = el('span', 'wdb-cxwhen-stay wdb-cxwhen-motion');
      box.append(...motionPicks(m, id));
      return box;
    }
    /** A trigger's controls, the same in the Overview's card and over the canvas. */
    const matchPick = m => segs([['any', t('builderMatchAny')], ['all', t('builderMatchAll')]], m.match, v => change(() => { m.match = v; }, { preview: false }));
    /** While its trigger holds, or for a set time from when it starts (its stay is then left out, but kept). */
    const showsPick = (m) => {
      const times = m.showFor && !CONTEXT_SHOWS.includes(m.showFor) ? [...CONTEXT_SHOWS, m.showFor] : CONTEXT_SHOWS;
      const pick = selectOf([['0', t('builderShowsHolds')], ...times.map(s => [String(s), t('builderShowsFor', { time: stayName(s) })])], String(m.showFor || 0),
        v => change(() => { if (Number(v)) m.showFor = Number(v); else delete m.showFor; }, { preview: false }));
      pick.setAttribute('aria-label', t('builderShows'));
      return pick;
    };
    const stayPick = (m) => {
      const pick = selectOf(CONTEXT_STAYS.map(s => [String(s), s ? stayName(s) : t('builderStayNone')]), String(m.stay), v => change(() => { m.stay = Number(v); }, { preview: false }));
      pick.setAttribute('aria-label', t('builderStays'));
      return pick;
    };
    /**
     * How a canvas comes on and what it does to be seen (`m` a context, or the design for Default), each change played
     * on the Overview's preview, with Play to see it again.
     */
    function motionPicks(m, id) {
      const words = {
        fade: 'builderEnterFade', slide: 'builderEnterSlide', zoom: 'builderEnterZoom', ripple: 'builderMotionRipple', none: 'builderEnterNone',
      };
      const lights = { none: 'builderHighlightNone', pulse: 'builderHighlightPulse', ripple: 'builderMotionRipple', flash: 'builderHighlightFlash', glow: 'builderHighlightGlow' };
      const set = (key, value, standard) => {
        change(() => {
          if (value === standard) delete m[key]; else m[key] = value;
          if (!m.highlight) delete m.highlightColor;
        }, { preview: false });
        playCanvas(id);
      };
      const enter = selectOf(CONTEXT_ENTERS.map(v => [v, t(words[v])]), m.enter || 'fade', v => set('enter', v, 'fade'));
      enter.setAttribute('aria-label', t('builderEnter'));
      const light = selectOf(CONTEXT_HIGHLIGHTS.map(v => [v, t(lights[v])]), m.highlight || 'none', v => set('highlight', v, 'none'));
      light.setAttribute('aria-label', t('builderHighlight'));
      // The highlight's colour, the palette's (blue unless picked), only with a highlight.
      const colour = m.highlight ? selectOf(window.WidgetkeeperKit.COLORS.map(c => [c, colourName(c)]), m.highlightColor || 'blue', v => set('highlightColor', v, 'blue')) : null;
      if (colour) colour.setAttribute('aria-label', `${t('builderHighlight')}: ${t('builderColour')}`);
      const play = button('wd-btn small wdb-cx-play', t('builderPlay'), () => playCanvas(id));
      return [labelled(t('builderEnter'), enter), labelled(t('builderHighlight'), light, ...(colour ? [colour] : [])), play];
    }
    /**
     * Plays a canvas's way in, each time it's asked (the user, 2026-12-11: a second Play did nothing): in the Overview on
     * the row's own small widget and on the preview (where the triggers don't show it, shown on its own for a few
     * seconds); over a canvas being edited, on the editor's preview.
     */
    function playCanvas(id) {
      const w = b && b.widget;
      if (!w || !w.playCanvas) return;
      if (b.mode === 'design') { if ((b.edit || '') === id) w.playCanvas(id); return; }
      if (b.mode !== 'overview') return;
      const r = b.rows.get(id);
      if (r && r.widget && r.widget.playCanvas) r.widget.playCanvas(id);
      clearTimeout(b.playTimer);
      if (w.contexts().shown.includes(id)) w.showCanvas(null);
      else {
        w.showCanvas(id);
        b.playTimer = setTimeout(() => { if (b && b.widget === w && b.mode === 'overview') w.showCanvas(null); }, 5000);
      }
      // Played here as well: showing it plays it only when it wasn't shown already (a second Play while it is).
      w.playCanvas(id);
    }
    function condChip(m, c, k) {
      const key = `${m.id}:${k}`;
      const open = b.openCond === key;
      const { what, test } = condText(c);
      const chip = button(`wdb-cx-chip${open ? ' open' : ''}`, '', () => { b.openCond = open ? null : key; redrawContexts(); });
      chip.setAttribute('aria-expanded', String(open));
      chip.classList.toggle('unset', !condReady(c));
      chip.append(el('span', 'wdb-cx-chip-what', what), el('span', 'wdb-cx-chip-test', test));
      return chip;
    }
    function addCond(m) {
      const add = addButton(t('builderAddCond'), () => change(() => {
        m.conds.push(freshCond());
        b.openCond = `${m.id}:${m.conds.length - 1}`;
        b.focusWant = COND_FIRST;
      }, { preview: false }));
      add.disabled = m.conds.length >= MAX_CONDS;
      return add;
    }

    /** A length of time as the page's language writes it short (`30 s`, `1 min`). */
    function stayName(s) {
      const lang = (wd.setup && wd.setup.language) || 'en';
      const [n, unit] = s < 60 ? [s, 'second'] : [s / 60, 'minute'];
      try { return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'short' }).format(n); } catch (e) { return `${n} ${unit === 'second' ? 's' : 'min'}`; }
    }
    /** m:ss of a stay's time left. */
    const clockLeft = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

    /**
     * A new condition: *is on*, until its value's kind is known. A text (a variable's, a device's) then gets an empty
     * field and a number *is above*: *is on* stayed on a text variable's condition, which then never held, and its chip
     * said *is on* whatever the variable (a user's report, 2026-12-17). Only this session's new ones, kept in a WeakSet
     * (not in the design), so a typed *on* is never taken away.
     */
    const freshConds = new WeakSet();
    function freshCond() {
      const c = { of: { slot: '' }, op: 'is', value: 'on' };
      freshConds.add(c);
      return c;
    }
    /** What kind of value a source gives (`boolean`, `number`, `string`), or null while it isn't read yet. */
    function valueType(src) {
      if (!src || !b.state) return null;
      if (src.slot) {
        const key = tryKey(src);
        const e = key && b.state.values ? b.state.values[key.slice(2)] : null;
        return (e && e.capability && e.capability.type) || null;
      }
      if (src.variable) {
        const v = b.state.variables && b.state.variables[src.variable];
        return (v && v.type) || null;
      }
      if (src.input) {
        const x = inputById(src.input);
        return x ? (x.type === 'yesno' ? 'boolean' : x.type === 'number' ? 'number' : 'string') : null;
      }
      if (src.feed && src.feed !== '@') {
        const read = b.state.feeds && b.state.feeds[src.feed];
        const v = read && read.values ? read.values[src.path] : undefined;
        return v == null ? null : typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : 'string';
      }
      return null;
    }
    /** A new condition's test to its value's kind, once that's known; whether it changed. */
    function settleCond(c) {
      if (!freshConds.has(c)) return false;
      const kind = valueType(c.of);
      if (!kind) return false;
      freshConds.delete(c);
      if (kind === 'boolean') return false;
      if (kind === 'number') c.op = 'above';
      c.value = '';
      return true;
    }
    /** Every new condition settled after the preview's values came in (no Undo step: nothing the user did). */
    function settleConds() {
      let changed = false;
      for (const m of b.design.contexts || []) for (const c of m.conds || []) if (settleCond(c)) changed = true;
      if (!changed) return;
      b.rev++;
      redrawContexts();
      saveSoon();
    }

    /** What a condition says, on its chip: the value (device · capability), then the test (Is above 24). */
    function condText(c) {
      const sum = sourceSummary(c.of);
      const words = yesNoWords(c.of);
      const said = words && ['is', 'isNot'].includes(c.op) && (YES_WORD.test(c.value) ? words[0] : NO_WORD.test(c.value) ? words[1] : '');
      const test = said ? `${t(`builderOp_${c.op}`)} ${said}` : testText(c, isPercent(c.of));
      return { what: sum.sub ? `${sum.title} · ${sum.sub}` : sum.title, test };
    }

    /** The storyboard: what decides, then a row per context and Default's. */
    function contextsBoard() {
      const main = el('div', 'wdb-cx-main');
      b.boardNode = main;
      drawBoard(main);
      return main;
    }
    function drawBoard(main) {
      const contexts = b.design.contexts || [];
      // No title: the open tab right above says Overview.
      if (!main.querySelector(':scope > .wdb-cx-lead')) main.prepend(el('p', 'wd-hint wdb-cx-lead', t('builderContextsHint')));
      // A row per canvas, kept from the last draw so its small widget isn't loaded again; moved only when the order changed.
      let list = main.querySelector(':scope > .wdb-cx-rows');
      if (!list) { list = el('div', 'wdb-cx-rows'); main.append(list); }
      const ids = [...contexts.map(m => m.id), ''];
      const rows = b.rows;
      for (const [id, r] of [...rows]) if (!ids.includes(id)) { r.node.remove(); rows.delete(id); }
      ids.forEach((id, i) => {
        let r = rows.get(id);
        if (!r) {
          r = { node: el('div', 'wdb-cx-row'), n: el('span', 'wdb-cx-n'), card: el('div', 'wdb-cx-card'), arrow: el('span', 'wdb-cx-arrow'), shot: el('div', 'wdb-cx-shot'), stay: el('div', 'wdb-cx-stay') };
          r.arrow.setAttribute('aria-hidden', 'true');
          r.node.append(r.n, r.card, r.arrow, r.shot, r.stay);
          r.card.dataset.fk = `card:${id}`;
          r.stay.dataset.fk = `stay:${id}`;
          rows.set(id, r);
          thumb(r, id);
        }
        r.node.classList.toggle('other', id === '');
        r.n.textContent = id ? String(i + 1) : '–';
        r.card.textContent = '';
        r.stay.textContent = '';
        if (id) contextCard(r, contexts[i], i); else otherCard(r);
        if (list.children[i] !== r.node) list.insertBefore(r.node, list.children[i] || null);
      });
      // + Context, between the contexts and Default.
      let add = list.querySelector(':scope > .wdb-cx-add');
      if (add) add.remove();
      add = addButton(t('builderAddContext'), () => addContext());
      add.classList.add('wdb-cx-add');
      add.disabled = contexts.length >= MAX_CONTEXTS;
      list.insertBefore(add, rows.get('').node);
      const intro = list.querySelector(':scope > .wdb-cx-intro');
      if (intro) intro.remove();
      if (!contexts.length) add.after(el('p', 'wd-hint wdb-cx-intro', t('builderContextsIntro')));
      else if (add.disabled) add.after(el('p', 'wd-hint wdb-cx-intro', t('builderContextsMax', { count: MAX_CONTEXTS })));
    }
    /**
     * The whole widget's choices (when several are met, its height), under the preview that shows what they do: above the
     * rows they lined up with nothing and looked like a part of the storyboard (the user, 2026-12-07).
     */
    function drawOpts() {
      if (!b.optsNode) return;
      b.optsNode.textContent = '';
      if (!(b.design.contexts || []).length) return;
      const set = (key, value, standard) => change(() => { if (value === standard) delete b.design[key]; else b.design[key] = value; }, { preview: false });
      const fit = b.design.height === 'fit';
      b.optsNode.append(
        row(t('builderSeveral'), segs([['top', t('builderSeveralTop')], ['stack', t('builderSeveralStack')], ['side', t('builderSeveralSide')]], b.design.several || 'top', v => set('several', v, 'top')),
          t({ stack: 'builderSeveralStackHint', side: 'builderSeveralSideHint' }[b.design.several] || 'builderSeveralTopHint')),
        row(t('builderHeight'), segs([['steady', t('builderHeightSteady')], ['fit', t('builderHeightFit')]], fit ? 'fit' : 'steady', v => set('height', v, 'steady')),
          t(fit ? 'builderHeightFitHint' : 'builderHeightSteadyHint')),
      );
    }
    /** *Try it*, under the preview it changes (it sat under the last row, out of sight with two contexts). */
    function drawTry() {
      if (!b.tryNode) return;
      b.tryNode.textContent = '';
      contextsTry(b.tryNode);
    }

    /** A Context's card: its name and tools, When any/all of its conditions (a tap opens one), how long it stays. */
    function contextCard(r, m, i) {
      const top = el('div', 'wdb-cx-cardhead');
      const name = contextName(m, i);
      const tools = contextTools(m, i, true);
      const tag = el('span', 'wdb-cx-tag');
      tag.hidden = true;
      r.tag = tag;
      top.append(name, tag, tools);
      r.card.append(top);
      if (m.show) r.card.append(linkRow(m, m.id));
      // When any or all of these (the choice only with two or more).
      const lead = el('div', 'wdb-cx-when');
      lead.append(el('span', null, t('builderWhen')));
      if (m.conds.length > 1) lead.append(matchPick(m));
      r.card.append(lead);
      r.chips = [];
      m.conds.forEach((c, k) => {
        const chip = condChip(m, c, k);
        if (k) r.card.append(el('span', 'wdb-cx-join', t(m.match === 'all' ? 'builderAnd' : 'builderOr')));
        r.card.append(chip);
        r.chips.push(chip);
        if (b.openCond === `${m.id}:${k}`) r.card.append(condEditor(m, c, k));
      });
      if (!m.conds.length) r.card.append(el('p', 'wd-hint', t('builderNoConds')));
      r.card.append(addCond(m));
      const issue = contextIssue(m);
      if (issue === 'trigger' || issue === 'empty') r.card.append(el('p', 'wd-hint wdb-cx-issue', t(issue === 'trigger' ? 'builderContextNoTrigger' : 'builderContextEmpty')));
      setShotOpen(r, m.id);
      // Along the card's foot: as long as its trigger holds and its stay after, or for a set time; then how it comes on.
      r.stay.append(labelled(t('builderShows'), showsPick(m)), ...(m.showFor ? [] : [labelled(t('builderThenStays'), stayPick(m))]),
        ...motionPicks(m, m.id));
    }

    /** One condition opened: what it reads (any source but the time) and its test, and Remove. */
    function condEditor(m, c, k) {
      const box = el('div', 'wdb-cx-cond');
      box.append(sourcePicker(c.of, src => change(() => {
        c.of = src;
        // A yes/no picked: *is on*; a number: *is above*, typed next.
        const e = src.slot && b.state && b.state.values && b.state.values[src.slot];
        const type = e && e.capability && e.capability.type;
        if (type === 'boolean' && (!['is', 'isNot'].includes(c.op) || !(YES_WORD.test(c.value) || NO_WORD.test(c.value)))) { c.op = ['is', 'isNot'].includes(c.op) ? c.op : 'is'; c.value = 'on'; delete c.to; }
        if (type === 'number' && ['is', 'isNot'].includes(c.op) && /^(on|off)$/i.test(c.value)) { c.op = 'above'; c.value = ''; }
        settleCond(c);
      })));
      const line = el('div', 'wdb-rule');
      // A yes/no: is or is not one of its two words (it was a field to type *on* in, beside a reading that said Open).
      const words = yesNoWords(c.of);
      // A text's field suggests what the value is now (*For example Apple TV*).
      const reading = valueType(c.of) === 'string' ? sourceSummary(c.of).value : '';
      const now = reading ? t('builderRuleExample', { value: String(reading).slice(0, 40) }) : '';
      const ops = words ? RULE_OPS.filter(o => o === 'is' || o === 'isNot' || o === c.op) : RULE_OPS;
      const pickWord = words && ['is', 'isNot'].includes(c.op);
      line.append(selectOf(ops.map(o => [o, t(`builderOp_${o}`)]), c.op, v => change(() => { freshConds.delete(c); c.op = v; if (v === 'between') c.to = c.to || ''; else delete c.to; }, { preview: false })),
        ...(pickWord ? [selectOf([['on', words[0]], ['off', words[1]]], NO_WORD.test(c.value) ? 'off' : 'on', v => change(() => { freshConds.delete(c); c.value = v; }, { preview: false }))]
          : testValues(c, next => change(() => { freshConds.delete(c); c.value = next.value; if (c.op === 'between') c.to = next.to || ''; }, { preview: false }), isPercent(c.of), now)));
      box.append(line);
      box.append(button('wd-btn quiet small wdb-item-remove', t('remove'), () => change(() => { m.conds.splice(k, 1); b.openCond = null; }, { preview: false })));
      return box;
    }

    /** Default's card: shown when no context's trigger holds. */
    function otherCard(r) {
      const top = el('div', 'wdb-cx-cardhead');
      const tag = el('span', 'wdb-cx-tag');
      tag.hidden = true;
      r.tag = tag;
      top.append(el('strong', 'wdb-cx-othername', t('builderDefault')), tag);
      r.card.append(top, el('p', 'wdb-cx-otherwhen', t('builderDefaultWhen')));
      r.chips = [];
      setShotOpen(r, '');
      // Empty: said, or *Showing* beside an empty preview looked like something hadn't loaded.
      if (b.design.show) r.card.append(linkRow(b.design, ''));
      if (!canvasFull(b.design)) r.card.append(el('p', 'wd-hint wdb-cx-issue', t(b.design.height === 'fit' ? 'builderDefaultHides' : 'builderDefaultEmpty')));
      r.stay.append(...motionPicks(b.design, ''));
    }

    /** Edit, over a canvas's small widget: its canvas opens. */
    function setShotOpen(r, id) {
      if (r.shotOpen) r.shotOpen.remove();
      // A linked canvas's: its design opens (its canvas still opens from the small widget).
      const linked = linkedOf(canvasById(id));
      const embed = embedIn(canvasById(id));
      r.shotOpen = linked ? el('a', 'wd-btn small wdb-cx-open', t('builderOpen'))
        : embed ? button('wd-btn small wdb-cx-open', t('settings'), () => embedSettings(id, embedDraft(id, embed)))
          : button('wd-btn small wdb-cx-open', t('edit'), () => setMode('design', id));
      if (linked) /** @type {HTMLAnchorElement} */ (r.shotOpen).href = `#/builder/${linked.id}`;
      r.shot.append(r.shotOpen);
      // The whole small widget opens it too; the button is the keyboard's and the touch screen's way in.
      r.shot.onclick = e => { if (!(/** @type {Element} */ (e.target)).closest('.wdb-cx-open')) setMode('design', id); };
    }

    /** A canvas's small widget: the real one in a frame, with only that canvas, scaled to the row; loaded once in view. */
    function thumb(r, id) {
      const frame = /** @type {HTMLIFrameElement} */ (el('iframe', 'wdb-cx-frame'));
      frame.title = id ? t('builderContext') : t('builderDefault');
      frame.tabIndex = -1;
      frame.setAttribute('scrolling', 'no');
      frame.setAttribute('aria-hidden', 'true');
      const width = b.width;
      frame.style.width = `${width}px`;
      r.shot.prepend(frame);
      r.frame = frame;
      whenSeen(r.shot, () => { if (frame.isConnected) fillFrame(frame); });
      frame.addEventListener('load', () => {
        const win = /** @type {any} */ (frame.contentWindow);
        if (!win || !win.createCustomWidget) return;
        const doc = win.document;
        doc.documentElement.classList.toggle('homey-dark-mode', b.dark);
        doc.documentElement.style.overflow = 'hidden';
        const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), strings());
        const fit = () => queueMicrotask(() => {
          const host = doc.getElementById('root');
          const h = host ? Math.ceil(host.getBoundingClientRect().height) : 0;
          const scale = Math.min(1, (r.shot.clientWidth || 200) / width);
          frame.style.height = `${Math.max(h, 1)}px`;
          frame.style.transform = `scale(${scale})`;
          r.shot.style.setProperty('--wdb-cx-h', `${Math.max(64, Math.min(220, h * scale))}px`);
          r.shot.classList.toggle('empty', !h);
          r.shot.classList.toggle('cut', h * scale > 220);
        });
        r.widget = win.createCustomWidget(doc.getElementById('root'), {
          t: key => lookup(key) || key,
          colorStyle: b.vivid ? 'deep' : 'soft',
          preview: true,
          embedPreview: embedPicture,
          onHeight: fit,
          onImage: part => request('POST', '/web/designs/image', { device: part.image.device }),
        });
        r.canvasId = id;
        r.fit = fit;
        fillThumb(r);
      });
    }
    function fillThumb(r) {
      if (!r.widget) return;
      r.widget.showCanvas(r.canvasId); // first, so only that canvas is built
      r.widget.setState({ ...tryState(b.state || { values: {}, variables: {}, flows: {}, histories: {}, inputs: {} }), design: { ...bindSample(b.design), updatedAt: b.rev } });
      r.fit();
    }

    /** The preview beside the storyboard: the widget as the dashboard shows it now, the triggers choosing, and why. */
    function contextsSide() {
      const side = el('aside', 'wdb-cx-side');
      side.append(el('h3', 'wdb-h3', t('builderOnDashboard')));
      const box = el('div', 'wdb-cx-live');
      const frame = /** @type {HTMLIFrameElement} */ (el('iframe', 'wdb-frame'));
      frame.title = t('builderPreview');
      frame.style.width = `${b.width}px`;
      box.append(frame);
      const why = el('p', 'wdb-cx-why');
      why.setAttribute('role', 'status');
      b.whyNode = why;
      b.optsNode = el('div', 'wdb-cx-opts');
      b.optsNode.dataset.fk = 'opts';
      b.tryNode = el('div', 'wdb-cx-try');
      b.tryNode.dataset.fk = 'try';
      side.append(box, why, b.optsNode, b.tryNode);
      drawOpts();
      drawTry();
      b.frame = frame;
      fillFrame(frame);
      frame.addEventListener('load', () => {
        const win = /** @type {any} */ (frame.contentWindow);
        if (!win || !win.createCustomWidget) return;
        const doc = win.document;
        doc.documentElement.classList.toggle('homey-dark-mode', b.dark);
        const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), strings());
        // Drawn at the canvas's width and scaled down to the box (a phone's is narrower: it was cut off on the right).
        const fit = () => queueMicrotask(() => {
          const h = Math.max(24, Math.ceil(doc.body.scrollHeight));
          const room = box.clientWidth - 24;
          const scale = room > 0 ? Math.min(1, room / b.width) : 1;
          frame.style.height = `${h}px`;
          frame.style.transform = scale < 1 ? `scale(${scale})` : '';
          frame.style.marginBottom = scale < 1 ? `${Math.ceil(h * scale) - h}px` : '';
        });
        b.widget = win.createCustomWidget(doc.getElementById('root'), {
          t: key => lookup(key) || key,
          colorStyle: b.vivid ? 'deep' : 'soft',
          preview: true,
          animate: true, // each canvas's way in, as on a dashboard (1.6.0)
          ...embedHooks(win, fit),
          onHeight: fit,
          onImage: part => request('POST', '/web/designs/image', { device: part.image.device }),
        });
        if (b.widget.holdContexts) b.widget.holdContexts(b.held);
        showContextsPreview();
        fit();
        if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(box);
      });
      return side;
    }

    /** The preview and every row's small widget as the design and the tried values are now. */
    function showContextsPreview() {
      if (!b || b.mode !== 'overview') return;
      if (b.widget) {
        b.widget.setState({ ...tryState(b.state || { values: {}, variables: {}, flows: {}, histories: {}, inputs: {} }), design: { ...bindSample(b.design), updatedAt: b.rev } });
        passTried();
        b.widget.showCanvas(null);
      }
      for (const r of b.rows.values()) fillThumb(r);
      fillBarSoon();
      contextTags();
    }

    /**
     * Each row's tag (Showing, Stacked, Stays 0:42, Matches), each condition's chip lit while it holds, and the line on
     * why, from the preview's widget.
     */
    function contextTags() {
      if (!b || !b.widget || !b.widget.contexts) return;
      const now = b.widget.contexts();
      const contexts = b.design.contexts || [];
      // When each trigger last held, for the next preview's widget (the Overview's, a canvas's): a stay goes on there.
      for (const m of now.list) if (m.at != null) b.held[m.id] = m.at;
      for (const [id, r] of [...b.rows, ...(b.barNode ? b.barCards : [])]) {
        if (!r.tag || /:$/.test(id)) continue;
        const m = now.list.find(x => x.id === id);
        const at = now.shown.indexOf(id);
        const staying = !!(at >= 0 && m && m.left > 0);
        let text = '';
        let cls = '';
        if (at >= 0) { text = staying ? t('builderStaysLeft', { time: clockLeft(m.left) }) : t(!at ? 'builderShowing' : b.design.several === 'side' ? 'builderBeside' : 'builderStacked'); cls = staying && !m.timed ? 'stay' : 'on'; }
        else if (m && m.on) { text = t('builderMatches'); cls = 'also'; }
        // The bar is narrow: Now, or the time left.
        if (r.pick) text = staying ? clockLeft(m.left) : at >= 0 ? t('builderNow') : '';
        // Nothing to say about now, and it can't work yet: said, so it doesn't look finished.
        const design = contexts.find(x => x.id === id);
        if (!text && design && contextIssue(design)) { text = t('builderContextUnset'); cls = 'unset'; }
        r.tag.textContent = text;
        r.tag.hidden = !text;
        r.tag.className = `wdb-cx-tag ${cls}`;
        r.node.classList.toggle('shown', at >= 0);
        r.node.classList.toggle('staying', staying && !m.timed);
        (r.chips || []).forEach((chip, k) => chip.classList.toggle('holds', !!(m && m.conds && m.conds[k])));
      }
      // Try it's switches follow what's met.
      for (const m of now.list) { const sw = b.trySwitches && b.trySwitches.get(m.id); if (sw) sw.checked = m.on; }
      const edited = now.list.find(x => x.id === b.edit);
      if (b.mode === 'design') (b.whenChips || []).forEach((chip, k) => chip.classList.toggle('holds', !!(edited && edited.conds[k])));
      if (b.whyNode) b.whyNode.textContent = whyText(now, contexts);
    }
    function whyText(now, contexts) {
      const name = id => { const m = contexts.find(x => x.id === id); return m ? m.name : ''; };
      const shown = now.shown.filter(Boolean);
      if (!contexts.length) return t('builderWhyNone');
      // Its trigger still holds, but its set time is up.
      const over = now.list.find(x => x.timed && x.holds && !x.on);
      if (!shown.length) return over ? t('builderWhyTimeUp', { name: over.name }) : t('builderWhyDefault');
      const first = now.list.find(x => x.id === shown[0]);
      const lead = shown.length > 1 ? t(b.design.several === 'side' ? 'builderWhyBeside' : 'builderWhyStacked', { first: name(shown[0]), second: name(shown[1]) }) : t('builderWhyShowing', { name: name(shown[0]) });
      return first && first.left > 0 ? `${lead} ${t(first.timed ? 'builderWhyTimed' : 'builderWhyStays', { time: clockLeft(first.left) })}` : lead;
    }

    /** Whether the preview shows anything but the real values: a value tried, or a context switched by hand. */
    const isTrying = () => Object.keys(b.tries).length > 0 || (b.design.contexts || []).some(m => m.id in b.tried);
    /** *Trying values* with Reset: wherever the preview isn't showing the real ones (hidden while it is). */
    function tryingPill() {
      const pill = el('span', 'wdb-trying');
      pill.hidden = !isTrying();
      pill.append(el('span', null, t('builderTrying')), button('wdb-trying-reset', t('builderTryReset'), () => {
        b.tries = {};
        b.tried = {};
        showPreview();
        redrawContexts();
        redrawInspector();
      }));
      return pill;
    }
    /** The preview's widget told which contexts are switched by hand. */
    const passTried = () => { if (b.widget && b.widget.tryContexts) b.widget.tryContexts(b.tried); };

    /**
     * Try it: a row per context with a switch (on while it's met; switched by hand, over its trigger) that opens to the
     * values its trigger reads: a yes/no as Real/Yes/No, anything else typed. All in the preview only. It was every
     * trigger's values in one heap (the user, 2026-12-07: very messy).
     */
    function contextsTry(box) {
      const contexts = b.design.contexts || [];
      b.trySwitches = new Map();
      if (!contexts.length) return;
      const head = el('div', 'wdb-try-head');
      head.append(el('h3', 'wdb-h3', t('builderContextsTry')), tryingPill());
      box.append(head, el('p', 'wd-hint', t('builderContextsTryHint')));
      const card = el('div', 'wdb-try-card');
      contexts.forEach((m, i) => card.append(tryContext(m, i)));
      box.append(card);
    }
    function tryContext(m, i) {
      const item = el('div', 'wdb-try-item');
      const conds = [];
      for (const c of m.conds) {
        const k = tryKey(c.of);
        if (k && !/^s:[^:]*:?$/.test(k) && k !== 'v:' && k !== 'i:' && !conds.some(x => tryKey(x.of) === k)) conds.push(c);
      }
      const open = conds.length > 0 && b.tryOpen === m.id;
      const line = el('div', 'wdb-try-line');
      const name = button('wdb-try-name', '', () => { b.tryOpen = open ? null : m.id; redrawContexts(); });
      name.append(el('span', 'wdb-cx-n', String(i + 1)), el('span', 'wdb-try-label', m.name));
      name.disabled = !conds.length;
      if (conds.length) { name.setAttribute('aria-expanded', String(open)); name.append(icon(open ? 'up' : 'down')); }
      const sw = /** @type {HTMLInputElement} */ (el('input', 'wd-switch'));
      sw.type = 'checkbox';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-label', m.name);
      sw.addEventListener('change', () => {
        const want = sw.checked;
        // Back to what its trigger says where that's the same, so nothing is left tried.
        delete b.tried[m.id];
        passTried();
        const now = b.widget && b.widget.contexts ? b.widget.contexts().list.find(x => x.id === m.id) : null;
        if (!now || now.on !== want) b.tried[m.id] = want;
        showContextsPreview();
        redrawContexts();
      });
      b.trySwitches.set(m.id, sw);
      line.append(name, sw);
      item.append(line);
      if (open) {
        const values = el('div', 'wdb-try-values');
        for (const c of conds) values.append(tryValueRow(m, c));
        item.append(values);
      }
      return item;
    }
    /** A value a trigger reads: its device over its name on the left, what to try on the right. */
    function tryValueRow(m, c) {
      const key = tryKey(c.of);
      const sum = sourceSummary(c.of);
      const r = el('label', 'wdb-try-value');
      const label = el('span', 'wdb-try-what');
      label.append(el('span', null, sum.title));
      if (sum.sub) label.append(el('span', 'wd-muted', sum.sub));
      const e = c.of.slot && b.state && b.state.values ? b.state.values[key.slice(2)] : null;
      const yesNo = (e && e.capability && e.capability.type === 'boolean') || ['is', 'isNot'].includes(c.op) && /^(on|off|yes|no|true|false|open|closed)$/i.test(String(c.value).trim());
      const set = (v) => {
        if (v === '' || v == null) delete b.tries[key]; else b.tries[key] = v;
        delete b.tried[m.id]; // its trigger decides again, or the value would change nothing
        showContextsPreview();
        redrawContexts();
      };
      const now = b.tries[key];
      const words = yesNoWords(c.of) || [t('builderYes'), t('builderNo')];
      if (yesNo) r.append(label, segs([['', t('builderTryReal')], ['yes', words[0]], ['no', words[1]]], now === 'yes' || now === 'no' ? now : '', set));
      else {
        const field = el('input', 'wd-input');
        field.value = now != null ? now : '';
        field.placeholder = sum.value != null && sum.value !== '' ? String(sum.value) : '';
        field.addEventListener('change', () => set(field.value.trim()));
        r.append(label, unitField(field, isPercent(c.of)));
      }
      return r;
    }

    /** A new context at the end of the list, with one condition opened to pick its value. */
    function addContext() {
      const contexts = b.design.contexts || [];
      if (contexts.length >= MAX_CONTEXTS) return;
      if (b.mode !== 'overview') setMode('overview');
      const m = { id: partId(), name: t('builderContextN', { n: contexts.length + 1 }), match: 'any', conds: [freshCond()], stay: 60, parts: [] };
      change(() => { b.design.contexts = [...contexts, m]; b.openCond = `${m.id}:0`; b.focusWant = COND_FIRST; }, { preview: false });
    }

    /** A copy of a context under it, its components with new ids (references among them following). */
    function duplicateContext(i) {
      const contexts = b.design.contexts;
      const m = contexts[i];
      const copy = freshCopy({ id: m.id, parts: m.parts, conds: m.conds });
      change(() => {
        contexts.splice(i + 1, 0, { ...clone(m), id: copy.id, name: t('builderCopyOf', { name: m.name }).slice(0, 40), parts: copy.parts, conds: copy.conds });
      });
    }

    // ---- The library: parts to add, and Layers ---------------------------------------------------------------------

    function library() {
      const lib = el('aside', 'wdb-lib');
      const tabs = el('div', 'wdb-tabs');
      tabs.setAttribute('role', 'tablist');
      for (const [id, label] of [['parts', t('builderParts')], ['ready', t('builderGroup_ready')], ['layers', t('builderLayers')]]) {
        const tb = button(`wdb-tab${b.libTab === id ? ' on' : ''}`, label, () => { b.libTab = id; redrawLibrary(); });
        tb.setAttribute('role', 'tab');
        tb.setAttribute('aria-selected', String(b.libTab === id));
        tabs.append(tb);
      }
      const body = el('div', 'wdb-lib-body');
      lib.append(tabs, body);
      b.libNode = lib;
      if (b.libTab === 'layers') drawLayers(body);
      else drawParts(body, b.libTab === 'ready');
      return lib;
    }

    function redrawLibrary() {
      const old = b.libNode;
      if (!old) return;
      old.replaceWith(library());
    }

    /** The library's Components tab, or with `ready` its Ready-made tab: your own ready-mades, then the built-in ones. */
    function drawParts(body, ready) {
      const search = el('input', 'wd-input');
      search.type = 'search';
      search.placeholder = t('builderSearch');
      search.value = b.query;
      const list = el('div', 'wdb-groups');
      const draw = () => {
        list.textContent = '';
        const q = b.query.trim();
        for (const group of GROUPS) {
          if ((group === 'ready') !== ready) continue;
          if (group === 'ready') {
            // Your own first (designs saved as ready-made components), then the built-in ones.
            const mine = designs().filter(d => d.ready && d.parts[0] && d.id !== b.design.id && (!q || wd.matchesWords(q, `${d.name} ${t('builderGroup_mine')}`)));
            if (mine.length) {
              list.append(el('h3', 'wdb-h3', t('builderGroup_mine')));
              const grid = el('div', 'wdb-comps');
              for (const d of mine) {
                const c = button('wdb-comp wdb-mine', '', () => { if (!c.dataset.dragged) addMine(d); delete c.dataset.dragged; }, t('builderAdd', { name: d.name }));
                const glyph = glyphOf(d.parts[0].kind, d.parts[0].shape);
                c.append(kitIcon(glyph, 'wdb-comp-icon'), el('span', null, d.name || t('untitled')));
                dragToAdd(c, { glyph, label: d.name, size: sizeOfPart(d.parts[0]), container: d.parts[0].kind === 'container', drop: target => addMine(d, target) });
                const line = el('div', 'wdb-mine-line');
                const del = confirmButton('wd-icon wdb-mine-delete', icon('trash'), () => deleteReady(d), t('tapAgain'), t('builderDeleteReady', { name: d.name || t('untitled') }));
                line.append(c, del);
                grid.append(line);
              }
              list.append(grid);
            }
            // The tiles, then the normal widgets recreated, under their Add widget groups (settings/dashboard-settings.js).
            const readyButton = (r) => {
              const name = readyName(r);
              const c = button('wdb-comp', '', () => { if (!c.dataset.dragged) addReady(r); delete c.dataset.dragged; }, t('builderAdd', { name }));
              c.append(kitIcon(r.glyph, 'wdb-comp-icon'), el('span', null, name));
              dragToAdd(c, { glyph: r.glyph, label: name, size: { w: r.w, h: r.h }, container: true, drop: target => addReady(r, target) });
              return c;
            };
            const shelves = [[t('builderGroup_ready'), READY.filter(r => !q || wd.matchesWords(q, `${readyName(r)} ${t('builderGroup_ready')}`))]];
            for (const [key, ids] of wd.WIDGET_GROUPS || []) {
              const label = t(key);
              shelves.push([label, WIDGET_READY.filter(r => ids.includes(r.id) && (!wd.types || wd.types.has(r.id))
                && (!q || wd.matchesWords(q, `${readyName(r)} ${label} ${t('builderGroup_ready')}`)))
                .sort((a, b) => readyName(a).localeCompare(readyName(b)))]);
            }
            for (const [label, items] of shelves) {
              if (!items.length) continue;
              // The tiles' heading only under your own or over the widgets' groups.
              if (list.firstChild || label !== t('builderGroup_ready') || shelves.some(([l, x]) => l !== label && x.length)) list.append(el('h3', 'wdb-h3', label));
              const grid = el('div', 'wdb-comps');
              for (const r of items) grid.append(readyButton(r));
              list.append(grid);
            }
            continue;
          }
          // A shape is found by its form's name and by Shape.
          const items = KINDS.filter(k => k.group === group && (!q || wd.matchesWords(q, `${entryName(k)} ${k.kind === 'shape' ? kindName('shape') : ''} ${t(`builderGroup_${group}`)}`)));
          if (!items.length) continue;
          list.append(el('h3', 'wdb-h3', t(`builderGroup_${group}`)));
          const grid = el('div', 'wdb-comps');
          for (const k of items) {
            const c = button('wdb-comp', '', () => { if (!c.dataset.dragged) addPart(k.kind, undefined, k.shape); delete c.dataset.dragged; }, t('builderAdd', { name: entryName(k) }));
            c.append(kitIcon(k.glyph, 'wdb-comp-icon'), el('span', null, entryName(k)));
            dragToAdd(c, { glyph: k.glyph, label: entryName(k), size: { w: k.w, h: k.h }, container: k.kind === 'container', drop: target => addPart(k.kind, target, k.shape) });
            grid.append(c);
          }
          list.append(grid);
        }
        if (!list.firstChild) list.append(el('p', 'wd-muted', t('builderNoMatches')));
      };
      search.addEventListener('input', () => { b.query = search.value; draw(); });
      draw();
      const where = el('p', 'wd-hint wdb-where');
      const target = targetContainer();
      where.textContent = target ? t('builderAddsInto', { name: target.name || kindName('container') }) : t('builderAddsTop');
      body.append(search, list, where);
    }

    /**
     * Drag a component from the library onto the design: a ghost follows the pointer and the drop puts it there, at the
     * cell under the pointer, or inside the container under it. A tap (no drag) still adds it. By touch only its icon
     * drags: the entries fill the list, and a swipe on one scrolls.
     */
    function dragToAdd(node, what) {
      node.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        if (['touch', 'pen'].includes(e.pointerType) && !/** @type {Element} */ (e.target).closest('.wdb-comp-icon')) return;
        const start = { x: e.clientX, y: e.clientY };
        let ghost = null;
        let target = null;
        node.setPointerCapture(e.pointerId);
        const move = (ev) => {
          if (!ghost && Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) < 6) return;
          if (!ghost) {
            ghost = el('div', 'wdb-ghost');
            ghost.append(kitIcon(what.glyph, 'wdb-comp-icon'), el('span', null, what.label));
            document.body.append(ghost);
            node.dataset.dragged = '1';
          }
          ghost.style.left = `${ev.clientX + 8}px`;
          ghost.style.top = `${ev.clientY + 8}px`;
          const over = overCanvas(ev.clientX, ev.clientY);
          b.canvas.classList.toggle('dropping', over);
          // The cell (or the place in a container) it lands on, at its size there.
          target = over ? dropTarget(what.container ? 'container' : 'part', ev.clientX, ev.clientY) : null;
          showCell(target && { ...target, ...sizeIn(what.size, target.into) });
        };
        const up = (ev) => {
          node.removeEventListener('pointermove', move);
          node.removeEventListener('pointerup', up);
          node.removeEventListener('pointercancel', up);
          node.removeEventListener('lostpointercapture', up);
          showCell(null);
          if (!ghost) return;
          ghost.remove();
          b.canvas.classList.remove('dropping');
          if (ev.type === 'pointerup' && target) what.drop(target);
          // The click that follows a drag isn't a tap.
          setTimeout(() => { delete node.dataset.dragged; }, 0);
        };
        node.addEventListener('pointermove', move);
        node.addEventListener('pointerup', up);
        node.addEventListener('pointercancel', up);
        // A capture lost without a pointerup (the window left mid-drag) ends it too, or the ghost would stay.
        node.addEventListener('lostpointercapture', up);
      });
    }

    /** A size in top-grid cells (`{w, h}`) as it is in a container (`into`): fine-grid cells, or per cent free-form. */
    function sizeIn(size, into) {
      if (!into) return { w: Math.min(size.w, cols()), h: size.h };
      if (into.mode === 'free') return { w: Math.min(48, Math.round(size.w * 8)), h: 30 };
      return { w: Math.min(FINE.cols, size.w), h: fineRows(size.h) };
    }

    /** Top-grid rows as a container's fine-grid rows: a guide cell (3 rows, 64 px) is 8 of them, as before 1.4.1. */
    const fineRows = h => Math.max(1, Math.round((h * 8) / STEP));

    /** A top-level part's size in top-grid cells, for a ready-made of your own. */
    const sizeOfPart = part => ({ w: Math.max(1, part.at.w), h: Math.max(1, part.at.h) });

    /** Highlights where a drag lands: `{into, x, y, w, h}` on its grid (or per cent), or null for none. */
    function showCell(cell) {
      b.cell = cell;
      const old = b.overlay.querySelector('.wdb-cell');
      if (old) old.remove();
      if (!cell) return;
      const r = cellRect(cell);
      if (!r) return;
      const n = el('div', 'wdb-cell');
      Object.assign(n.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      b.overlay.append(n);
    }

    /** A place's box in the overlay: top-grid cells, a container's fine-grid cells, or per cent of its inner box. */
    function cellRect({ into, x, y, w, h }) {
      if (!into) {
        const g = gridOf(null);
        const cx = clamp(x, 0, cols() - w);
        return { left: cx * g.colW, top: Math.max(0, y) * g.rowH, width: w * g.colW - GRID.gap, height: h * g.rowH - GRID.gap };
      }
      const inner = nodeOf(into.id) && nodeOf(into.id).querySelector('.wb-inner');
      if (!inner) return null;
      const r = inner.getBoundingClientRect();
      if (into.mode === 'free') {
        const cx = clamp(x, 0, 100 - w);
        const cy = clamp(y, 0, 100 - h);
        return { left: r.left + (cx / 100) * r.width, top: r.top + (cy / 100) * r.height, width: (w / 100) * r.width, height: (h / 100) * r.height };
      }
      const g = gridOf(into);
      const cx = clamp(x, 0, FINE.cols - w);
      return { left: r.left + cx * g.colW, top: r.top + Math.max(0, y) * g.rowH, width: w * g.colW - FINE.gap, height: h * g.rowH };
    }

    function overCanvas(x, y) {
      const r = b.canvas.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom + GUIDE.row;
    }

    /** Where a drop at a point goes: the container under it (not for a container) and the cell or per cent there. */
    function dropTarget(kind, x, y, boxes = null) {
      const c = b.canvas.getBoundingClientRect();
      const fx = (x - c.left) / zoomOf();
      const fy = (y - c.top) / zoomOf();
      if (kind !== 'container') {
        // The last drawn (on top) first.
        for (const box of ed().parts.filter(p => p.kind === 'container').reverse()) {
          const r = boxes ? boxes.get(box.id) : innerRect(box.id);
          if (!r) continue;
          if (fx < r.left || fx > r.right || fy < r.top || fy > r.bottom) continue;
          const px = fx - r.left;
          const py = fy - r.top;
          if (box.mode === 'free') return { into: box, x: (px / r.width) * 100, y: (py / r.height) * 100, px, py };
          const g = gridOf(box);
          return { into: box, x: Math.floor(px / g.colW), y: Math.floor(py / g.rowH), px, py };
        }
      }
      const g = gridOf(null);
      return { into: null, x: Math.floor(fx / g.colW), y: Math.floor(fy / g.rowH), px: fx, py: fy };
    }

    /**
     * Where a component of `size` (top-grid cells) lands at a drop target, held at `grab` (0–1 across and down its box):
     * that point of its new box under the pointer, snapped to the target's grid (per cent free-form).
     */
    function landAt(target, size, grab) {
      const s = sizeIn(size, target.into);
      const g = gridOf(target.into);
      if (g.mode === 'free') {
        return { into: target.into, ...s, x: clamp(target.x - grab.x * s.w, 0, 100 - s.w), y: clamp(target.y - grab.y * s.h, 0, 100 - s.h) };
      }
      const x = Math.round((target.px - grab.x * (s.w * g.colW)) / g.colW);
      const y = Math.round((target.py - grab.y * (s.h * g.rowH)) / g.rowH);
      return { into: target.into, ...s, x: clamp(x, 0, g.cols - s.w), y: Math.max(0, y) };
    }

    /** A container's inner box in the frame's coordinates (the overlay's), or null. */
    function innerRect(id) {
      const inner = nodeOf(id) && nodeOf(id).querySelector('.wb-inner');
      return inner ? inner.getBoundingClientRect() : null;
    }

    /** Every top-level container's inner box now: where a drag looks for one to drop into (see startDrag()). */
    function containerRects() {
      const m = new Map();
      for (const box of ed().parts) if (box.kind === 'container') { const r = innerRect(box.id); if (r) m.set(box.id, r); }
      return m;
    }

    function drawLayers(body) {
      const list = el('div', 'wdb-layers');
      // Shown front first, as design tools list layers: the parts are drawn in their saved order, the last on top,
      // so the list runs backwards through it and ↑ moves a part later (forward).
      const row = (p, depth, siblings, i) => {
        const on = b.selected === p.id || picked().includes(p);
        const r = el('div', `wdb-layer${on ? ' on' : ''}${depth ? ' in' : ''}${b.hiddenIds.has(p.id) ? ' off' : ''}`);
        if (depth > 1) r.style.paddingLeft = `${18 * depth}px`;
        // Shift adds a component beside the selection to it, as on the canvas.
        const pick = button('wdb-layer-pick', '', (e) => { if (e.shiftKey && b.selected) toggleInSelection(p.id); else select(p.id); });
        pick.append(kitIcon(glyphOf(p.kind, p.shape), 'wdb-layer-icon'), el('span', null, partTitle(p)));
        if (p.bind && Object.keys(p.bind).length) pick.append(el('span', 'wdb-flowmark', '⚡'));
        const up = button('wd-icon small', '', () => change(() => { siblings.splice(i + 1, 0, siblings.splice(i, 1)[0]); }), t('moveUp'));
        up.append(icon('up'));
        up.disabled = i === siblings.length - 1;
        const down = button('wd-icon small', '', () => change(() => { siblings.splice(i - 1, 0, siblings.splice(i, 1)[0]); }), t('moveDown'));
        down.append(icon('down'));
        down.disabled = i === 0;
        // Hidden here only, and locked against the canvas: each shown while on, or on hover.
        const hidden = b.hiddenIds.has(p.id);
        const eye = button(`wd-icon small wdb-layer-flag${hidden ? ' set' : ''}`, '', () => toggleHidden([p]), t(hidden ? 'builderShowPart' : 'builderHidePart'));
        eye.append(icon(hidden ? 'eyeOff' : 'eye'));
        const lock = button(`wd-icon small wdb-layer-flag${p.locked ? ' set' : ''}`, '', () => toggleLocked([p]), t(p.locked ? 'builderUnlock' : 'builderLock'));
        lock.append(p.locked ? icon('lock') : toolIcon('unlock'));
        r.append(pick, eye, lock, up, down);
        list.append(r);
        if (p.kind === 'container') frontFirst(p.parts || [], depth + 1);
      };
      // A group: a row of its own (picks it whole; its eye and lock for all of it), its components under it, front first.
      const groupRow = (members, depth) => {
        const on = wholeGroup(picked()) && picked()[0].group === members[0].group;
        const hidden = members.every(x => b.hiddenIds.has(x.id));
        const locked = members.every(x => x.locked);
        const r = el('div', `wdb-layer wdb-layer-group${on ? ' on' : ''}${depth ? ' in' : ''}${hidden ? ' off' : ''}`);
        if (depth > 1) r.style.paddingLeft = `${18 * depth}px`;
        const pick = button('wdb-layer-pick', '', (e) => {
          if (e.shiftKey && b.selected) toggleInSelection(members[0].id);
          else selectMany(members.map(x => x.id), members[members.length - 1].id);
        });
        const glyph = toolIcon('group');
        glyph.classList.add('wdb-layer-icon');
        pick.append(glyph, el('span', null, `${t('builderGroup')} · ${members.length}`));
        const eye = button(`wd-icon small wdb-layer-flag${hidden ? ' set' : ''}`, '', () => toggleHidden(members), t(hidden ? 'builderShowPart' : 'builderHidePart'));
        eye.append(icon(hidden ? 'eyeOff' : 'eye'));
        const lock = button(`wd-icon small wdb-layer-flag${locked ? ' set' : ''}`, '', () => toggleLocked(members), t(locked ? 'builderUnlock' : 'builderLock'));
        lock.append(locked ? icon('lock') : toolIcon('unlock'));
        // ↑ and ↓ move the whole group a step, as Forward and Back with it picked.
        const step = (dir) => () => { selectMany(members.map(x => x.id), members[members.length - 1].id); orderParts(dir); };
        const all = members.map(x => siblingsOf(x).indexOf(x));
        const n = siblingsOf(members[0]).length;
        const up = button('wd-icon small', '', step(1), t('moveUp'));
        up.append(icon('up'));
        up.disabled = all.every(i => i >= n - members.length);
        const down = button('wd-icon small', '', step(-1), t('moveDown'));
        down.append(icon('down'));
        down.disabled = all.every(i => i < members.length);
        r.append(pick, eye, lock, up, down);
        list.append(r);
      };
      const siblingsOf = (x) => { const parent = parentOf(x.id); return parent ? parent.parts : ed().parts; };
      const frontFirst = (siblings, depth) => {
        const done = new Set();
        for (let i = siblings.length - 1; i >= 0; i--) {
          const p = siblings[i];
          if (!p.group) { row(p, depth, siblings, i); continue; }
          if (done.has(p.group)) continue;
          done.add(p.group);
          const members = siblings.filter(x => x.group === p.group);
          if (members.length < 2) { row(p, depth, siblings, i); continue; }
          groupRow(members, depth);
          for (let j = siblings.length - 1; j >= 0; j--) if (siblings[j].group === p.group) row(siblings[j], depth + 1, siblings, j);
        }
      };
      frontFirst(ed().parts, 0);
      if (!ed().parts.length) list.append(el('p', 'wd-muted', t('builderEmpty')));
      body.append(list);
      // Components may overlap anywhere (a grid only snaps them to its cells), so which is on top matters.
      if (ed().parts.length) body.append(el('p', 'wd-hint', t('builderLayersHint')));
    }

    function partTitle(p) {
      const source = p.kind === 'use' && !p.name ? sourceOf(p) : null;
      return p.name || (p.kind === 'text' && p.text ? textTitle(p) : '') || (source && source.name) || partKind(p);
    }

    /** A text's title: as typed, or with values in it (`{1}`) as the preview shows it now (`22.4 °C`). */
    function textTitle(p) {
      const n = /\{\d+\}/.test(p.text) && b && b.frame && nodeOf(p.id);
      const shown = n ? n.textContent.replace(/\s+/g, ' ').trim() : '';
      return (shown || p.text).slice(0, 30);
    }

    // ---- The stage: the design at its size --------------------------------------------------------------------

    function stage() {
      const node = el('div', 'wdb-stage');
      const tools = el('div', 'wdb-tools');
      const seg = (items, value, set) => {
        const g = el('div', 'wd-seg');
        for (const [id, label] of items) {
          const btn = button(`wd-seg-option${id === value ? ' on' : ''}`, label, () => { set(id); for (const x of g.children) x.classList.toggle('on', x === btn); });
          g.append(btn);
        }
        return g;
      };
      // Each group under its name (the editor's Columns and Column width, the widgets' Colour style: no new strings).
      const group = (label, control) => {
        const g = el('div', 'wdb-toolgroup');
        g.append(el('span', 'wdb-toollabel', label), control);
        return g;
      };
      const spanSeg = seg([1, 2, 3].map(n => [n, t('builderSpanN', { n })]), spanOf(), (n) => setSpan(n));
      b.spanSeg = spanSeg;
      // Contexts side by side: this one's layout as it is alone, or at the half it gets beside another.
      b.halfGroup = group(t('builderWidth'), seg([[false, t('builderWidthFull')], [true, t('builderWidthHalf')]], !!b.half, (v) => { b.half = v; sizeCanvas(); }));
      tools.append(
        b.halfGroup,
        // How many dashboard columns it's shown over (stretched), and a column's width here.
        group(t('columns'), spanSeg),
        group(t('columnWidth'), seg(WIDTHS.map(w => [w, `${w} px`]), b.width, (w) => { b.width = w; sizeCanvas(); })),
        group(settingTitle('values', 'colorStyle') || t('builderMuted'), seg([[false, t('builderMuted')], [true, t('builderVivid')]], b.vivid, (v) => { b.vivid = v; mountPreview(); redoBar(); })),
      );
      // A context aware widget: when this canvas shows, above the tools.
      if (isAware(b.design)) {
        b.whenNode = el('div', 'wdb-cxwhen');
        drawWhen();
        node.append(b.whenNode);
      }
      // A design that works with any device: which device the preview fills in.
      const sampleBox = el('div', 'wdb-sample');
      b.sampleNode = sampleBox;
      drawSample();
      tools.append(sampleBox);
      const canvas = el('div', 'wdb-canvas');
      const guide = el('div', 'wdb-guide');
      const frame = /** @type {HTMLIFrameElement} */ (el('iframe', 'wdb-frame'));
      frame.title = t('builderPreview');
      const overlay = el('div', 'wdb-overlay');
      canvas.append(guide, frame, overlay);
      b.canvas = canvas;
      b.guide = guide;
      b.frame = frame;
      b.overlay = overlay;
      overlay.addEventListener('pointerdown', onOverlayDown);
      overlay.addEventListener('pointermove', onOverlayHover);
      overlay.addEventListener('pointerleave', () => setMeasure(null));
      overlay.addEventListener('contextmenu', onContextMenu);
      // The zoomed canvas takes its zoomed size in the stage (a transform alone leaves its layout size).
      const sizer = el('div', 'wdb-zoom');
      sizer.append(canvas);
      b.sizer = sizer;
      if (window.ResizeObserver) new ResizeObserver(() => fitSizer()).observe(canvas);
      // Ctrl or ⌘ with the wheel (a trackpad's pinch too) zooms the canvas, not the page.
      // A tap on the stage around the canvas (not on its tools) lets go of everything, as one on the canvas's empty
      // cells does (the user's ask, 2026-11-30).
      node.addEventListener('click', (e) => {
        if (!b.selected || e.shiftKey || !(e.target instanceof Element)) return;
        if (e.target.closest('.wdb-canvas, .wdb-tools, .wdb-sample, button, input, select, textarea, a, label')) return;
        select(null);
      });
      node.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        setZoom(zoomOf() * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
      }, { passive: false });
      b.startNode = el('div', 'wdb-start');
      node.append(tools, b.startNode, sizer, el('p', 'wd-hint wdb-tip', t('builderTip')));
      drawStart();
      fillFrame(frame);
      frame.addEventListener('load', () => mountPreview());
      sizeCanvas();
      return node;
    }

    /** The preview's device, shown while the design uses the widget's device anywhere. */
    function drawSample() {
      const box = b.sampleNode;
      if (!box) return;
      box.textContent = '';
      // Its own parts, or a linked ready-made without a device of its own whose ready-made uses it.
      box.hidden = !designUsesDevice(b.design) && !everyPart().some((p) => {
        const d = p.kind === 'use' && !p.device && sourceOf(p);
        return d && usesAnyDevice(d.parts);
      }) && !canvasesOf(b.design).some((c) => { const d = !c.show || c.show.device ? null : linkedOf(c); return d && usesAnyDevice(d.parts); });
      if (box.hidden) return;
      const dev = (b.devices || []).find(d => d.id === b.design.sample);
      const pick = button('wd-btn small', '', async () => {
        try {
          const items = await request('GET', '/web/devices?type=custom');
          wd.chooseDevices({ devices: { singular: true } }, items, b.design.sample ? [b.design.sample] : [], (ids) => change(() => { if (ids[0]) b.design.sample = ids[0]; }));
        } catch (err) { failed(err); }
      }, t('builderSampleHint'));
      pick.append(icon('eye'), el('span', null, t('builderSample', { name: dev ? dev.name : t('builderNoSample') })));
      box.append(pick);
    }

    /**
     * The widget's own files, from where this page loaded the kit: the Homey serves a widget's `public/` as its folder
     * (`../widgets/spacer/kit.js`), the dev pages the repo (`../widgets/spacer/public/kit.js`). Homey's widget stylesheet
     * too where the page has it, for its tokens. `scripts` and `styles` are addresses.
     */
    function frameFiles() {
      const kit = document.querySelector('script[src*="spacer/"][src$="kit.js"]');
      const kitUrl = new URL(kit ? kit.getAttribute('src') : '../widgets/spacer/kit.js', location.href).href;
      const pub = /\/public\/kit\.js$/.test(kitUrl);
      const base = kitUrl.replace(/spacer\/(public\/)?kit\.js$/, '');
      const at = (f) => { const [id, file] = f.split('/'); return `${base}${id}/${pub ? 'public/' : ''}${file}`; };
      const homeyCss = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[href*="homey.widgets.css"]'));
      return {
        styles: [...(homeyCss ? [homeyCss.href] : []), at('spacer/kit.css'), at('custom/widget.css')],
        scripts: [at('spacer/kit.js'), at('spacer/icons.js'), at('custom/widget.js')],
        /** Another widget's file, `name` in its folder (the kit's `loadWidgets()`). */
        file: (id, name) => at(`${id}/${name}`),
      };
    }

    /**
     * A widget type's preview picture (as Add widget shows it), standing in for it on the small widgets: cut to the
     * widget itself, as the pictures are squares with the widget in the middle of a transparent margin (whole, a small
     * canvas showed a slice of its middle). The original where it can't be read. Kept per address.
     */
    const pictures = new Map();
    function embedPicture(type) {
      const src = /** @type {HTMLImageElement} */ (wd.preview(type, '')).src;
      if (!pictures.has(src)) pictures.set(src, cropPicture(src).catch(() => src));
      return pictures.get(src);
    }
    /** A picture cut to its opaque part (its soft shadow left out), as a PNG data URL. */
    function cropPicture(src) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const data = ctx.getImageData(0, 0, w, h).data;
            let top = h, bottom = -1, left = w, right = -1;
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                if (data[(y * w + x) * 4 + 3] <= 100) continue;
                if (y < top) top = y;
                if (y > bottom) bottom = y;
                if (x < left) left = x;
                if (x > right) right = x;
              }
            }
            if (bottom < 0) { resolve(src); return; }
            const out = document.createElement('canvas');
            out.width = right - left + 1;
            out.height = bottom - top + 1;
            out.getContext('2d').drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
            resolve(out.toDataURL('image/png'));
          } catch (err) { reject(err); } // another origin's picture can't be read
        };
        img.onerror = reject;
        img.src = src;
      });
    }

    /**
     * The builder's preview frames' way to show a canvas's widget for real (1.5.2): its files loaded into the frame
     * (the kit's `loadWidgets()`, from where this page has them), then its own mount with a Homey of the page's
     * making: requests through `/web/call` as a dashboard's widget's, realtime through the page's socket, its
     * instance this design's canvas's preview (`web-preview-…`, so a Timers preview isn't a dashboard's). `changed`:
     * the frame's height may have changed.
     */
    const embedSubs = [];
    function letGoEmbeds() {
      for (const [key, fn] of embedSubs.splice(0)) { const set = wd.listeners.get(key); if (set) set.delete(fn); }
    }
    function embedHooks(win, changed) {
      // A frame drawn again (Muted or Vivid, another canvas) leaves its widgets' listeners behind: gone now.
      letGoEmbeds();
      const at = frameFiles().file;
      const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), strings());
      return {
        // Other apps' widgets run here as on a web dashboard (the builder is that page).
        foreign: true,
        onEmbed: async (root, host, canvas, embed, grew) => {
          if (wd.appWidget(embed.type)) {
            host.classList.add('homey-widget-full');
            return wd.foreignEmbed({ win, host, root, embed, instance: `web-preview-${b.design.id}-${canvas || 'default'}`, changed: () => { grew(); changed(); } });
          }
          const K = win.WidgetkeeperKit;
          await K.loadWidgets([embed.type], at);
          const mount = win[K.WIDGET_MOUNTS[embed.type]];
          if (typeof mount !== 'function') throw new Error(`No widget for ${embed.type}`);
          host.classList.add(...String(mount.frameClass || 'homey-widget-full').split(/\s+/).filter(Boolean));
          const report = () => { grew(); changed(); };
          const homey = {
            api: (method, path, body) => {
              const [p, qs] = String(path).split('?');
              const query = {};
              new URLSearchParams(qs || '').forEach((v, k) => { if (k !== 'perf') query[k] = v; });
              return request('POST', '/web/call', { type: embed.type, method: String(method || 'GET').toUpperCase(), path: p, query, body: body == null ? {} : body, key: wd.key });
            },
            on: (event, fn) => {
              const key = wd.listenerKey(`homey:app:${wd.APP_ID}`, String(event));
              if (!wd.listeners.has(key)) wd.listeners.set(key, new Set());
              wd.listeners.get(key).add(fn);
              embedSubs.push([key, fn]);
            },
            __: (key, tokens) => String(lookup(key) || key).replace(/__(\w+)__/g, (m, k) => (tokens && k in tokens ? String(tokens[k]) : m)),
            getSettings: () => embed.settings || {},
            getDeviceIds: () => embed.deviceIds || [],
            getWidgetInstanceId: () => `web-preview-${b.design.id}-${canvas || 'default'}`,
            setHeight: report,
            ready: report,
            hapticFeedback: () => {},
            popup: () => {},
          };
          return mount(homey, { root, frame: host }) || {};
        },
      };
    }

    const frameDoc = head => `<!DOCTYPE html><html><head><meta charset="utf-8">${head}<style>body{margin:0;padding:0}</style></head><body class="homey-widget-full"><div id="root"></div></body></html>`;

    async function readText(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return res.text();
    }

    /** A stylesheet's text to put in a page: its imports in their place and its other addresses whole. */
    async function readCss(url, depth = 0) {
      const text = await readText(url);
      const IMPORT = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*;/g;
      const parts = depth < 3 ? await Promise.all([...text.matchAll(IMPORT)].map(m => readCss(new URL(m[1], url).href, depth + 1))) : [];
      const own = text.replace(/url\(\s*(["']?)(?!["']?(?:data:|#))([^"')]+)\1\s*\)/g, (m, q, to) => `url("${new URL(to.trim(), url).href}")`);
      let i = 0;
      const css = own.replace(IMPORT, m => (i < parts.length ? parts[i++] : m));
      // An import with a condition, or one nested too deep: not worth reading, the frames load the files themselves.
      if (/@import\s|<\/style/i.test(css)) throw new Error(`${url}: can't be put in a page`);
      return css;
    }

    let frameHtml = null; // the frames' page with the files in it (a promise), for this page's life

    /**
     * A frame's page, the widget's files in it: read once for all of them. The Homey serves them to be asked for again
     * each time (`max-age=0`), about fourteen with its own stylesheet's imports, and an Overview with eight contexts has
     * 19 frames. Where they can't be read, the frame loads them itself.
     */
    function fillFrame(frame) {
      if (!frameHtml) {
        const { styles, scripts } = frameFiles();
        frameHtml = Promise.all([Promise.all(styles.map(u => readCss(u))), Promise.all(scripts.map(readText))])
          .then(([css, js]) => frameDoc(css.map(x => `<style>${x}</style>`).join('') + js.map(x => `<script>${x.replace(/<\/(script)/gi, '<\\/$1')}<\/script>`).join('')))
          .catch((err) => {
            console.error(err);
            frameHtml = null;
            return frameDoc(styles.map(u => `<link rel="stylesheet" href="${u}">`).join('') + scripts.map(u => `<script src="${u}"><\/script>`).join(''));
          });
      }
      frameHtml.then((html) => { frame.srcdoc = html; });
    }

    function mountPreview() {
      const win = b && b.frame && b.frame.contentWindow;
      if (!win || !win.createCustomWidget) return;
      const doc = win.document;
      doc.documentElement.classList.toggle('homey-dark-mode', b.dark);
      doc.documentElement.style.colorScheme = '';
      const host = doc.getElementById('root');
      host.textContent = '';
      // Keys pressed with the preview focused count as the page's.
      if (!win.wdbKeys) { win.wdbKeys = true; doc.addEventListener('keydown', onKey); doc.addEventListener('keyup', (e) => { if (e.key === 'Alt' && b && b.measure) setMeasure(null); }); }
      const lookup = key => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), strings());
      b.widget = win.createCustomWidget(host, {
        t: key => lookup(key) || key,
        colorStyle: b.vivid ? 'deep' : 'soft',
        preview: true,
        // A canvas's widget that grows (its own height, or another app's) takes the frame with it.
        ...embedHooks(win, () => queueMicrotask(() => { fitPreview(); drawOverlay(); })),
        onHeight: () => queueMicrotask(drawOverlay),
        onImage: part => request('POST', '/web/designs/image', { device: part.image.device }),
      });
      // A stay that was running in the Overview goes on here.
      if (b.widget.holdContexts) b.widget.holdContexts(b.held);
      showPreview();
    }

    function sizeCanvas() {
      if (!b.canvas) return;
      const full = b.width * spanOf() + COLUMN_GAP * (spanOf() - 1);
      const side = !!b.edit && b.design.several === 'side';
      if (b.halfGroup) b.halfGroup.hidden = !side;
      b.canvas.style.width = `${side && b.half ? (full - GRID.gap) / 2 : full}px`;
      b.canvas.classList.toggle('outlines', !!b.outlines);
      b.guide.hidden = b.guides === false;
      fitSizer();
      b.guide.style.gridTemplateColumns = `repeat(${GUIDE.cols}, 1fr)`;
      drawOverlay();
    }

    /** The design as it is now, with the preview's values (read again a moment after a change that needs them). */
    function showPreview() {
      if (b.mode === 'overview') { showContextsPreview(); return; }
      drawSample();
      if (!b.widget) return;
      const state = tryState(b.state || { values: {}, variables: {}, flows: {}, histories: {}, inputs: {} });
      // The widget's device (`@:`) as the preview's device, as the app fills it in (lib/customDesigns.ts' bindDevice()).
      // Only the canvas being edited, whatever the triggers say (first, so only that one is built).
      if (b.widget.showCanvas) b.widget.showCanvas(b.edit || '');
      b.widget.setState({ ...state, design: { ...bindSample(b.design), updatedAt: b.rev } });
      passTried();
      if (isAware(b.design)) { fillBarSoon(); contextTags(); }
      fillShowsAs();
      drawStart();
      // The page each pages container is being edited on.
      for (const [id, page] of Object.entries(b.editPage || {})) if (b.widget.showPage) b.widget.showPage(id, page);
      // Hidden in the editor only (Layers' eye): drawn, so nothing moves, but not seen.
      for (const n of b.frame.contentDocument.querySelectorAll('[data-part]')) n.style.visibility = b.hiddenIds.has(n.dataset.part) ? 'hidden' : '';
      fitPreview();
      drawGuide();
      drawOverlay();
    }
    /** The preview frame as tall as the canvas's rows, or its content where that's taller (a canvas's widget). */
    function fitPreview() {
      const doc = b && b.frame && b.frame.contentDocument;
      if (doc && doc.body) b.frame.style.height = `${Math.max(rowsOf() * (GRID.row + GRID.gap) - GRID.gap, doc.body.scrollHeight)}px`;
    }

    async function loadPreview(now = false) {
      clearTimeout(b.previewTimer);
      const mine = b;
      const go = async () => {
        try {
          const state = await request('POST', '/web/designs/preview', { design: mine.design });
          if (b !== mine) return;
          const first = !b.state;
          b.state = state;
          if (first) redrawContexts();
          settleConds();
          showPreview();
        } catch (err) {
          console.error(err);
        }
      };
      if (now) go();
      else b.previewTimer = setTimeout(go, PREVIEW_MS);
    }

    /** A copy of the design with its `@:` values the preview device's. */
    function bindSample(design) {
      return bindTo(withLinks(design), design.sample);
    }
    /** A copy of parts or a design with the widget's device (`@`) as `dev`'s (lib/customDesigns.ts' bindDevice()). */
    function bindTo(x, dev) {
      const json = JSON.stringify(x);
      return JSON.parse(dev && /^[^\s:"\\]+$/.test(dev) ? json.replace(/"@:/g, `"${dev}:`).replace(/"device":"@"/g, `"device":"${dev}"`) : json);
    }

    // ---- A canvas showing another design, linked (1.5.2) ----------------------------------------------------------
    // The user's picks (2026-12-09, `temp/context-sources-mockup.html`): an empty canvas offers Build it here or Show a
    // widget (the web dashboards' Choose a widget, your own standard designs), shown with a short tag (*Garage widget*)
    // and Change; its canvas is the linked design's, with Open, Detach a copy and its device.

    /** The design a canvas links, or null: none, gone, or one a canvas can't show (a ready-made, context aware). */
    function linkedOf(c) {
      const d = c && c.show && c.show.design ? designs().find(x => x.id === c.show.design) : null;
      return d && !d.ready && !Array.isArray(d.contexts) ? d : null;
    }
    /** The app's widget a canvas shows (`{type, settings, deviceIds}`), or null. */
    const embedIn = c => (c && c.show && c.show.widget) || null;
    /** A widget type's name (the manifest's, or another app's list's, in Homey's language). */
    const widgetName = (type) => {
      const def = wd.typeOf(type);
      const app = wd.appWidget(type);
      return (def && def.name) || (app ? app.widgetId : type);
    };
    /**
     * The widgets a canvas may show: those the kit can host (lib/customDesigns.ts' EMBED_TYPES), and other apps' (web dashboards only: the page runs them, `foreignEmbed()`).
     */
    const embeddable = type => !!wd.appWidget(type) || Object.prototype.hasOwnProperty.call(window.WidgetkeeperKit.WIDGET_MOUNTS, type);
    /** Parts with new ids throughout (`rename`), their `{part}` references following them. */
    function renamedParts(parts, rename) {
      const ids = new Map();
      const collect = (x) => { ids.set(x.id, rename(x.id)); for (const k of x.parts || []) collect(k); };
      for (const p of parts) collect(p);
      const walk = (x, key) => {
        if (typeof x === 'string') return (key === 'id' || key === 'part') && ids.has(x) ? ids.get(x) : x;
        if (Array.isArray(x)) return x.map(y => walk(y, ''));
        if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, k)]));
        return x;
      };
      return walk(clone(parts), '');
    }
    /** A linked design's parts as copies of the canvas's own: new ids, its device filled in. */
    const copyLinked = (d, dev) => renamedParts(bindTo(d.parts, dev), () => partId());
    /**
     * A design with each linked canvas's design in its place, as the app sends it (lib/customDesigns.ts'
     * expandLinks()): its parts, ids `@<context>~<id>`, its device filled in; one that can't be shown, empty.
     */
    function withLinks(design) {
      const all = canvasesOf(design);
      if (!all.some(c => c.show)) return design;
      const partsOf = (c) => { if (!c.show) return c.parts; const d = linkedOf(c); return d ? renamedParts(bindTo(d.parts, c.show.device), id => `@${c.id}~${id}`) : []; };
      return { ...design, parts: partsOf(all[0]), ...(design.contexts ? { contexts: design.contexts.map(m => ({ ...m, parts: partsOf(m) })) } : {}) };
    }
    /** A linked canvas's tag: the link and `<name> widget`. */
    function linkTag(c) {
      const embed = embedIn(c);
      if (embed) {
        const tag = el('span', 'wdb-src wk');
        const ic = icon('squares');
        ic.classList.add('wdb-src-icon');
        tag.append(ic, el('span', null, t('builderWidgetTag', { name: widgetName(embed.type) })));
        // Another app's: the Homey app can't show it, which every place showing the canvas says.
        if (!window.WidgetkeeperKit.isWebOnly(embed.type)) return tag;
        const both = el('span', 'wdb-src-group');
        both.append(tag, el('span', 'wd-webonly', t('builderWebOnlyBadge')));
        return both;
      }
      const d = linkedOf(c);
      const tag = el('span', `wdb-src link${d ? '' : ' gone'}`);
      tag.append(kitIcon('link', 'wdb-src-icon'), el('span', null, d ? t('builderWidgetTag', { name: d.name }) : t('builderCanvasLinkedGone')));
      if (d) tag.title = t('builderLinkedTitle', { name: d.name });
      return tag;
    }
    /** Over a linked canvas: its tag and Change (nothing for one of its own). */
    function linkLine(c, id) {
      if (!c.show) return [];
      const embed = embedIn(c);
      return [linkTag(c), ...(embed ? [button('wd-btn quiet small wdb-src-change', t('settings'), () => embedSettings(id, embedDraft(id, embed)))] : []),
        button('wd-btn quiet small wdb-src-change', t('builderChangeWidget'), () => showWidget(id))];
    }
    /** The Overview card's line for a linked canvas. */
    function linkRow(c, id) {
      const line = el('div', 'wdb-src-line');
      line.append(...linkLine(c, id));
      return line;
    }

    /**
     * *Show a widget*: the web dashboards' Choose a widget with your own standard designs (not this one); the one picked
     * takes the canvas's place, its components gone (one Undo step).
     */
    function showWidget(id) {
      wd.chooseWidget({
        newDesign: false,
        webOnly: true,
        // Your standard designs but this one, and the widgets a canvas can host (other apps' too, for web dashboards).
        leaveOut: ({ def, design }) => (design ? design.id === b.design.id || design.ready || Array.isArray(design.contexts) : !(def && embeddable(def.type))),
        onPick: ({ widget, def, design, pickDevices }) => {
          const c = canvasById(id);
          if (!c) return;
          if (design) {
            change(() => { c.show = { design: design.id }; c.parts = []; });
            setMode('design', id || null);
            return;
          }
          if (def) embedSettings(id, widget, pickDevices);
        },
      });
    }

    /**
     * A canvas's widget's settings: the web dashboards' own settings dialog (its live preview too), without its title
     * and width; Save puts it on the canvas (one Undo step), Cancel leaves the canvas as it was.
     */
    function embedSettings(id, widget, pickDevices = false) {
      wd.widgetSettings(widget, {
        pickDevices,
        without: ['title', 'width'],
        onSave: ({ settings, deviceIds, scaled, trusted }) => {
          const c = canvasById(id);
          if (!c) return;
          const was = !!embedIn(c);
          const other = !!wd.appWidget(widget.type);
          change(() => { c.show = { widget: { type: widget.type, settings, deviceIds, ...(other && trusted ? { trusted: true } : {}), ...(other && scaled ? { scaled: true } : {}) } }; c.parts = []; });
          if (!was || b.mode !== 'design' || (b.edit || '') !== id) setMode('design', id || null);
        },
      });
    }
    /** A canvas's widget as the settings dialog takes it. */
    const embedDraft = (id, embed) => ({ id: `${b.design.id}-${id || 'default'}`, type: embed.type, title: '', settings: clone(embed.settings || {}), deviceIds: (embed.deviceIds || []).slice(),
      ...(embed.trusted ? { trusted: true } : {}), ...(embed.scaled ? { scaled: true } : {}) });

    /** An empty canvas: Build it here (the library, as before) or Show a widget. */
    function drawStart() {
      const box = b && b.startNode;
      if (!box) return;
      const key = b.edit || '';
      const c = ed();
      box.hidden = !isAware(b.design) || canvasFull(c) || !!(b.building && b.building[key]);
      if (box.hidden) { box.textContent = ''; return; }
      if (box.firstChild) return;
      const card = (glyph, title, hint, run) => {
        const btn = button('wdb-start-card', '', run);
        btn.append(kitIcon(glyph, 'wdb-start-icon'), el('strong', null, title), el('span', 'wd-muted', hint));
        return btn;
      };
      box.append(
        card('group', t('builderBuildHere'), t('builderBuildHereHint'), () => { (b.building || (b.building = {}))[key] = true; drawStart(); }),
        card('link', t('builderShowWidget'), t('builderShowWidgetHint'), () => showWidget(key)),
      );
    }

    /** A linked canvas's panel, in the inspector's place: what it shows, Open, Change, Detach a copy, its device. */
    function linkedPanel(node) {
      const c = ed();
      const id = b.edit || '';
      const embed = embedIn(c);
      if (embed) {
        const head = el('div', 'wdb-linked-head');
        head.append(linkTag(c));
        node.append(head, el('p', 'wd-hint', t('builderEmbedHint', { name: widgetName(embed.type) })));
        // Another app's: the web page runs it, a Homey dashboard can't (that context is skipped there).
        if (window.WidgetkeeperKit.isWebOnly(embed.type)) node.append(el('p', 'wd-hint wdb-webonly', t(id ? 'builderWebOnlyContext' : 'builderWebOnlyDefault')));
        const actions = el('div', 'wd-row wdb-linked-actions');
        actions.append(
          button('wd-btn primary', t('settings'), () => embedSettings(id, embedDraft(id, embed))),
          button('wd-btn', t('builderChangeWidget'), () => showWidget(id)),
          button('wd-btn quiet', t('remove'), () => { change(() => { delete c.show; }); setMode('design', id || null); }),
        );
        node.append(actions);
        return;
      }
      const d = linkedOf(c);
      const head = el('div', 'wdb-linked-head');
      head.append(linkTag(c));
      node.append(head, el('p', 'wd-hint', d ? t('builderCanvasLinkedHint', { name: d.name }) : t('builderCanvasLinkedGoneHint')));
      const actions = el('div', 'wd-row wdb-linked-actions');
      if (d) {
        const open = el('a', 'wd-btn', t('builderOpen'));
        open.href = `#/builder/${d.id}`;
        actions.append(open);
      }
      actions.append(button('wd-btn', t('builderChangeWidget'), () => showWidget(id)));
      if (d) {
        actions.append(button('wd-btn', t('builderDetachCopy'), () => {
          change(() => { c.parts = copyLinked(d, c.show.device); delete c.show; });
          setMode('design', id || null);
        }));
      } else {
        actions.append(button('wd-btn quiet', t('remove'), () => { change(() => { delete c.show; }); setMode('design', id || null); }));
      }
      node.append(actions);
      // Its device, where it uses the widget's: one of its own, or the widget's.
      if (d && usesAnyDevice(d.parts)) {
        const dev = (b.devices || []).find(x => x.id === c.show.device);
        const line = el('div', 'wd-row');
        line.append(button('wd-btn small', c.show.device ? (dev ? dev.name : c.show.device) : t('builderTheWidgetsDevice'), async () => {
          try {
            const items = await request('GET', '/web/devices?type=custom');
            wd.chooseDevices({ devices: { singular: true } }, items, c.show.device ? [c.show.device] : [], ids => change(() => { if (ids[0]) c.show.device = ids[0]; }));
          } catch (err) { failed(err); }
        }));
        if (c.show.device) line.append(button('wd-btn quiet small', t('clear'), () => change(() => { delete c.show.device; })));
        node.append(row(t('builderDevice'), line, t('builderLinkedDeviceHint')));
      }
    }

    /** The canvas's rows: the design's and a guide row under it, at least three guide rows, in whole guide rows. */
    const rowsOf = () => STEP * Math.ceil(Math.max(3 * STEP, ...ed().parts.map(p => p.at.y + p.at.h + STEP)) / STEP);

    /** The guides: the old grid's cells (4 columns of 64 px rows), under the finer one parts snap to. */
    function drawGuide() {
      const g = b.guide;
      g.textContent = '';
      const rows = rowsOf() / STEP;
      g.style.gridTemplateRows = `repeat(${rows}, ${GUIDE.row}px)`;
      g.style.gridTemplateColumns = `repeat(${GUIDE.cols}, 1fr)`;
      for (let i = 0; i < rows * GUIDE.cols; i++) g.append(el('i'));
      b.canvas.style.minHeight = `${rows * (GUIDE.row + GRID.gap) - GRID.gap}px`;
    }

    // ---- The overlay: select, move, resize -------------------------------------------------------------------

    function nodeOf(id) {
      const doc = b.frame.contentDocument;
      return doc ? doc.querySelector(`[data-part="${id}"]`) : null;
    }

    function drawOverlay() {
      if (!b || !b.overlay) return;
      const o = b.overlay;
      o.textContent = '';
      const many = picked().length > 1;
      const box = (p, parent) => {
        const n = nodeOf(p.id);
        if (!n || b.hiddenIds.has(p.id) || (parent && b.hiddenIds.has(parent.id))) return;
        const r = n.getBoundingClientRect();
        if (!r.width && !r.height) return; // on another page of a pages container
        const locked = p.locked || (parent && parent.locked);
        // A container's components take the pointer only once it's entered (it or one of them selected): until then a
        // tap anywhere on it is the whole container's, and the hover shows that.
        const sealed = parent && !entered(parent);
        const on = b.selected === p.id || (many && b.multi.includes(p.id));
        const node = el('div', `wdb-box${p.kind === 'container' ? ' container' : ''}${parent ? ' kid' : ''}${sealed ? ' sealed' : ''}${on ? ' on' : ''}${n.classList.contains('wb-hidden') ? ' hidden' : ''}${locked ? ' locked' : ''}`);
        Object.assign(node.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        node.style.borderRadius = n.ownerDocument.defaultView.getComputedStyle(n).borderRadius; // a pill's outline is round too
        node.title = partTitle(p);
        node.dataset.id = p.id;
        if (b.outlines) node.dataset.name = partTitle(p);
        // While it's dragged, its size in px beside it.
        if (b.dragging === p.id) node.append(el('span', 'wdb-readout', `${Math.round(r.width)} × ${Math.round(r.height)}`));
        if (b.selected === p.id && !many && !locked) {
          // Every corner and, where the box is long enough for them, every edge; centred on the outline.
          for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
            const edge = dir.length === 1;
            if (edge && ((dir === 'n' || dir === 's') ? r.width : r.height) < 48) continue;
            // A narrow container's top edge holds its placement's label (its corners still resize it).
            if (dir === 'n' && p.kind === 'container' && r.width < 280) continue;
            if (!edge && dir !== 'se' && (r.width < 24 || r.height < 24)) continue;
            const handle = el('span', `wdb-handle ${edge ? 'edge' : 'corner'} h-${dir}`);
            handle.addEventListener('pointerdown', e => startDrag(e, p, parent, dir));
            node.append(handle);
          }
          if (p.kind === 'container') {
            // Its placement, a label on its top edge.
            node.append(el('span', 'wdb-tag', t(p.mode === 'free' ? 'builderFree' : p.mode === 'pages' ? 'builderPages' : 'builderFine')));
          }
        }
        o.append(node);
      };
      for (const p of ed().parts) {
        box(p, null);
        if (p.kind === 'container') for (const k of p.parts || []) box(k, p);
      }
      groupFrame();
      if (b.cell) showCell(b.cell);
      if (b.measure) drawMeasure(b.measure);
      if (b.guided && snapOn()) drawAlignment(b.guided);
    }

    /** A whole group picked: a dashed frame round it whose corners and edges resize every one of it in step. */
    function groupFrame() {
      const list = picked();
      if (!wholeGroup(list) || list.some(p => p.locked)) return;
      const parent = parentOf(list[0].id);
      if (parent && parent.locked) return;
      const rects = list.map(p => nodeOf(p.id)).filter(Boolean).map(n => n.getBoundingClientRect()).filter(r => r.width || r.height);
      if (!rects.length) return;
      const r = {
        left: Math.min(...rects.map(q => q.left)), top: Math.min(...rects.map(q => q.top)),
        right: Math.max(...rects.map(q => q.right)), bottom: Math.max(...rects.map(q => q.bottom)),
      };
      const w = r.right - r.left;
      const h = r.bottom - r.top;
      const node = el('div', 'wdb-box wdb-groupframe on');
      Object.assign(node.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${w}px`, height: `${h}px` });
      for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
        const edge = dir.length === 1;
        if (edge && ((dir === 'n' || dir === 's') ? w : h) < 48) continue;
        const handle = el('span', `wdb-handle ${edge ? 'edge' : 'corner'} h-${dir}`);
        handle.addEventListener('pointerdown', e => groupResize(e, list, parent, dir));
        node.append(handle);
      }
      b.overlay.append(node);
    }

    /**
     * A group resized from its frame's handle `dir`: the group's box as one component's would be (snapping free-form),
     * every one of it scaled and moved within it in step (whole cells on a grid, at least one each).
     */
    function groupResize(e, list, parent, dir) {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      const node = b.overlay;
      node.setPointerCapture(e.pointerId);
      const g = gridOf(parent);
      const from = new Map(list.map(x => [x, { ...x.at }]));
      const bx = Math.min(...list.map(x => x.at.x));
      const by = Math.min(...list.map(x => x.at.y));
      const box0 = { x: bx, y: by, w: Math.max(...list.map(x => x.at.x + x.at.w)) - bx, h: Math.max(...list.map(x => x.at.y + x.at.h)) - by };
      const start = { x: e.clientX, y: e.clientY };
      let moved = false;
      let before = null;
      const move = (ev) => {
        const dx = (ev.clientX - start.x) / zoomOf();
        const dy = (ev.clientY - start.y) / zoomOf();
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved) {
          moved = true;
          before = JSON.stringify(b.design);
          b.guided = { ids: list.map(x => x.id), parent };
        }
        const at = { ...box0 };
        const free = g.mode === 'free';
        if (free) {
          resizeTo(at, box0, dir, (dx / g.w) * 100, (dy / g.h) * 100, { cols: 100, min: 4, maxH: 100, free: true });
          if (snapOn() && !ev.ctrlKey && !ev.metaKey) snapResize(at, parent, list, dir);
        } else resizeTo(at, box0, dir, Math.round(dx / g.colW), Math.round(dy / g.rowH), { cols: g.cols, min: 1, maxH: Number.POSITIVE_INFINITY });
        const sx = at.w / box0.w;
        const sy = at.h / box0.h;
        for (const [x, a] of from) {
          const n = { x: at.x + (a.x - box0.x) * sx, y: at.y + (a.y - box0.y) * sy, w: a.w * sx, h: a.h * sy };
          if (free) x.at = { x: r1(n.x), y: r1(n.y), w: Math.max(1, r1(n.w)), h: Math.max(1, r1(n.h)) };
          else {
            const w = clamp(Math.round(n.w), 1, g.cols);
            x.at = { x: clamp(Math.round(n.x), 0, g.cols - w), y: Math.max(0, Math.round(n.y)), w, h: clamp(Math.round(n.h), 1, g.mode === 'top' ? 8 * STEP : 200) };
          }
        }
        b.rev++;
        showPreview();
      };
      const up = (ev) => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('lostpointercapture', up);
        b.guided = null;
        if (!moved) return;
        if (JSON.stringify(b.design) === before) { drawOverlay(); return; }
        if (ev.type !== 'pointerup') { breakOff(before); return; }
        pushUndo(before);
        saveSoon();
        drawOverlay();
        redrawInspector();
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      node.addEventListener('lostpointercapture', up);
    }

    /** A drag or resize broken off (the browser took the touch, a call came in): everything as it was. */
    function breakOff(before) {
      b.design = JSON.parse(before);
      b.rev++;
      showPreview();
      redrawInspector();
    }

    /** A container is entered while it or one of its components is selected: then a tap picks the component under it. */
    const entered = box => !!b.selected && (b.selected === box.id || (box.parts || []).some(k => k.id === b.selected));

    /**
     * Every component under a point of the overlay, the topmost first: in the order they're drawn, a container's
     * components over the container.
     * @returns {{p: any, parent: any}[]}
     */
    function partsAt(x, y) {
      const out = [];
      const hit = (p, parent) => {
        const n = nodeOf(p.id);
        // Locked and hidden ones (and what's in them) aren't picked on the canvas: Layers still selects them.
        if (!n || p.locked || (parent && parent.locked) || b.hiddenIds.has(p.id) || (parent && b.hiddenIds.has(parent.id))) return;
        const r = n.getBoundingClientRect();
        if (!r.width && !r.height) return;
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) out.push({ p, parent });
      };
      for (const p of [...ed().parts].reverse()) {
        if (p.kind === 'container') for (const k of [...(p.parts || [])].reverse()) hit(k, p);
        hit(p, null);
      }
      return out;
    }

    /**
     * A press on the canvas: the first tap selects the whole thing under it (a container, with every component in it);
     * once a container is entered, its component under the pointer. A tap on what's selected picks the next one under
     * it (a container's component, one hidden behind another, then round again), and a drag moves what's selected. A tap
     * on a selected pages container's tab or dot shows that page.
     */
    function onOverlayDown(e) {
      if (e.button) return;
      const { x, y } = toOverlay(e.clientX, e.clientY);
      const stack = partsAt(x, y);
      if (!stack.length) { marquee(e); return; }
      // Shift: a component beside the selection (in the same place) joins it, or leaves it.
      if (e.shiftKey && b.selected) {
        const home = parentOf(b.selected);
        const beside = stack.find(s => (s.parent ? s.parent.id : null) === (home ? home.id : null));
        if (beside) { e.preventDefault(); toggleInSelection(beside.p.id); return; }
      }
      const i = stack.findIndex(s => s.p.id === b.selected);
      const inside = i < 0 && stack.find(s => s.parent && entered(s.parent));
      const pick = i >= 0 ? stack[i] : inside || stack.find(s => !s.parent) || stack[0];
      const tab = pageTabAt(stack, e.clientX, e.clientY);
      const wasSelected = i >= 0;
      // One of a group: the whole group, picked and moved together, unless one of it is picked alone (entered).
      const members = groupOf(pick.p);
      const now = picked();
      if (members.length > 1 && !(now.length === 1 && now[0].group === pick.p.group)) {
        const whole = wholeGroup(now) && now[0].group === pick.p.group;
        if (!whole) selectMany(members.map(x => x.id), pick.p.id);
        // A tap on a group already picked picks the one under it alone.
        groupDrag(e, members, pick.parent, pick.p, () => { if (whole) select(pick.p.id); });
        return;
      }
      startDrag(e, pick.p, pick.parent, 'move', () => {
        if (tab) { showEditPage(tab.box, tab.page); return; }
        if (!wasSelected || stack.length < 2) return;
        // The next one under it; one of a group is its whole group, unless that group is the one picked now.
        const next = stack[(i + 1) % stack.length].p;
        const group = groupOf(next);
        if (group.length > 1 && !(now.length === 1 && now[0].group === next.group)) selectMany(group.map(x => x.id), next.id);
        else select(next.id);
      });
    }

    /** A pages container's tab or dot under a point (the frame's coordinates are the overlay's), or null. */
    function pageTabAt(stack, cx, cy) {
      const o = b.overlay.getBoundingClientRect();
      for (const { p } of stack) {
        if (p.kind !== 'container' || p.mode !== 'pages') continue;
        const btns = [...(nodeOf(p.id) ? nodeOf(p.id).querySelectorAll('.wb-pagebtn') : [])];
        const page = btns.findIndex((btn) => {
          const r = btn.getBoundingClientRect();
          const z = zoomOf();
          return (cx - o.left) / z >= r.left && (cx - o.left) / z <= r.right && (cy - o.top) / z >= r.top && (cy - o.top) / z <= r.bottom;
        });
        if (page >= 0) return { box: p, page };
      }
      return null;
    }

    /** Shows (and edits) a pages container's page: the inspector's Editing page, or a tap on its tab in the preview. */
    function showEditPage(box, page) {
      (b.editPage || (b.editPage = {}))[box.id] = page;
      if (b.widget && b.widget.showPage) b.widget.showPage(box.id, page);
      // A component on another page lets go.
      const sel = b.selected && findPart(b.selected);
      if (sel && sel !== box && parentOf(sel.id) === box && (sel.page || 0) !== page) b.selected = box.id;
      redrawInspector();
      drawOverlay();
    }

    /** The grid a part moves on: its cell size in px, and where its box starts. */
    function gridOf(parent) {
      if (!parent) {
        const w = b.canvas.offsetWidth || b.width; // narrower than chosen on a phone; the layout's, not the zoomed
        return { mode: 'top', cols: cols(), colW: (w - (cols() - 1) * GRID.gap) / cols() + GRID.gap, rowH: GRID.row + GRID.gap };
      }
      const inner = nodeOf(parent.id) && nodeOf(parent.id).querySelector('.wb-inner');
      const r = inner ? inner.getBoundingClientRect() : { width: 100, height: 100 };
      if (parent.mode === 'free') return { mode: 'free', w: r.width, h: r.height };
      return { mode: 'grid', cols: FINE.cols, colW: (r.width - (FINE.cols - 1) * FINE.gap) / FINE.cols + FINE.gap, rowH: FINE.row, rows: Math.floor(r.height / FINE.row) };
    }

    /**
     * A drag on the canvas: `how` is `move`, or the handle a resize starts from (`n`, `ne`, `e` … `nw`). `onClick` runs
     * when the pointer comes up without having moved.
     */
    function startDrag(e, p, parent, how, onClick) {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      // A component of a selection of several moves them all.
      if (how === 'move' && picked().length > 1 && picked().includes(p)) { groupDrag(e, picked(), parent, p); return; }
      if (b.selected !== p.id) select(p.id);
      if (p.locked) { if (onClick) onClick(); return; }
      // The overlay takes the pointer, not the box: the boxes are drawn again as the part moves.
      const node = b.overlay;
      node.setPointerCapture(e.pointerId);
      const g = gridOf(parent);
      const from = { ...p.at };
      // Where everything was: put back while it's over another container, until it's dropped there.
      const siblings = parent ? parent.parts : ed().parts;
      const places = new Map(siblings.map(x => [x, { ...x.at }]));
      const start = { x: e.clientX, y: e.clientY };
      // Where in its box it was grabbed (0–1 across and down): a move into another container lands with that point
      // under the pointer, so the cells it lands on are the one marker and stay where the box would be.
      const startNode = nodeOf(p.id);
      const startBox = startNode ? startNode.getBoundingClientRect() : null;
      const at0 = toOverlay(e.clientX, e.clientY);
      const grab = startBox && startBox.width && startBox.height
        ? { x: clamp((at0.x - startBox.left) / startBox.width, 0, 1), y: clamp((at0.y - startBox.top) / startBox.height, 0, 1) }
        : { x: 0, y: 0 };
      // The containers where they were as the drag started (when the grids still pushed parts apart, a part moving onto
      // one's cells pushed it from under the pointer; kept, as a container may also grow or move meanwhile).
      const boxes = containerRects();
      const dir = how === 'move' ? '' : how;
      let moved = false;
      let before = null;
      /** A move over another container (or out of its own, to the top): where it goes when dropped. */
      let away = null;
      const move = (ev) => {
        let dx = (ev.clientX - start.x) / zoomOf();
        let dy = (ev.clientY - start.y) / zoomOf();
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved) {
          moved = true;
          before = JSON.stringify(b.design);
          b.dragging = p.id;
          b.guided = { ids: [p.id], parent };
          // Alt: a copy stays where it was, and this one moves on.
          if (how === 'move' && ev.altKey && roomFor(countOf([p]))) {
            const copy = freshCopy(p);
            delete copy.group;
            siblings.splice(siblings.indexOf(p), 0, copy);
            places.set(copy, { ...copy.at });
          }
        }
        // Shift: straight across or straight down, whichever it's gone further.
        if (how === 'move' && ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (how === 'move' && p.kind !== 'container' && !ev.shiftKey) {
          const target = dropTarget('part', ev.clientX, ev.clientY, boxes);
          if ((target.into ? target.into.id : null) !== (parent ? parent.id : null)) {
            // Over another container, or out of this one: only the place it lands on shows until it's dropped.
            // Everything back where it was meanwhile, as it will be until it's dropped there.
            if (!away) {
              b.guided = null;
              for (const [x, place] of places) x.at = { ...place };
              b.rev++;
              showPreview();
            }
            away = landAt(target, topSize(p, parent), grab);
            showCell(away);
            return;
          }
          away = null;
          b.guided = { ids: [p.id], parent };
        }
        const at = { ...from };
        if (g.mode === 'free') {
          const px = (dx / g.w) * 100;
          const py = (dy / g.h) * 100;
          if (how === 'move') {
            at.x = clamp(from.x + px, 0, 100 - at.w);
            at.y = clamp(from.y + py, 0, 100 - at.h);
            // Ctrl or ⌘ held: no snapping.
            if (snapOn() && !ev.ctrlKey && !ev.metaKey) snapFree(at, parent, p);
          } else {
            resizeTo(at, from, dir, px, py, { cols: 100, min: 4, maxH: 100, free: true });
            if (snapOn() && !ev.ctrlKey && !ev.metaKey) snapResize(at, parent, p, dir);
          }
          for (const k of ['x', 'y', 'w', 'h']) at[k] = Math.round(at[k] * 10) / 10;
        } else {
          const cx = Math.round(dx / g.colW);
          const cy = Math.round(dy / g.rowH);
          if (how === 'move') {
            at.x = clamp(from.x + cx, 0, g.cols - from.w);
            at.y = Math.max(0, from.y + cy);
          } else resizeTo(at, from, dir, cx, cy, { cols: g.cols, min: 1, maxH: g.mode === 'top' ? 8 * STEP : 200 });
        }
        if (['x', 'y', 'w', 'h'].every(k => at[k] === p.at[k])) return;
        p.at = at;
        b.rev++;
        showPreview();
        // On a grid, the cells it covers.
        b.cell = g.mode === 'free' ? null : { into: parent, ...p.at };
        if (b.cell) showCell(b.cell);
      };
      const up = (ev) => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('lostpointercapture', up);
        b.guided = null;
        b.dragging = null;
        showCell(null);
        if (!moved) {
          if (ev.type === 'pointerup' && onClick) onClick();
          return;
        }
        if (away && ev.type === 'pointerup') {
          // Into another container, or out to the top: from where it started, so nothing else moved.
          b.design = JSON.parse(before);
          const fresh = findPart(p.id);
          const from = parentOf(p.id);
          pushUndo(before);
          // The container it goes into, in the design as it was put back.
          moveTo(fresh, from, { ...away, into: away.into ? findPart(away.into.id) : null });
          tidyGroups();
          b.rev++;
          showPreview();
          loadPreview();
          saveSoon();
          redrawInspector();
          redrawLibrary();
          return;
        }
        if (away) {
          // Let go elsewhere (cancelled): everything as it was.
          breakOff(before);
          return;
        }
        // Back where it started: nothing to undo or save.
        if (JSON.stringify(b.design) === before) { drawOverlay(); return; }
        if (ev.type !== 'pointerup') { breakOff(before); return; }
        pushUndo(before);
        saveSoon();
        drawOverlay();
        redrawInspector();
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      node.addEventListener('lostpointercapture', up);
    }

    /**
     * A resize from a handle (`dir`: the edges it moves, `n`, `e`, `s`, `w` or two of them) by `dx`, `dy` cells or per
     * cent; the opposite edges stay where they were. `o`: the columns (or 100), the smallest size and the tallest.
     */
    function resizeTo(at, from, dir, dx, dy, o) {
      if (dir.includes('e')) at.w = clamp(from.w + dx, o.min, o.cols - from.x);
      if (dir.includes('s')) at.h = clamp(from.h + dy, o.min, o.free ? 100 - from.y : o.maxH);
      if (dir.includes('w')) {
        at.x = clamp(from.x + dx, 0, from.x + from.w - o.min);
        at.w = from.w - (at.x - from.x);
      }
      if (dir.includes('n')) {
        at.y = clamp(from.y + dy, Math.max(0, from.y + from.h - o.maxH), from.y + from.h - o.min);
        at.h = from.h - (at.y - from.y);
      }
    }

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    /** A part's size in top-grid cells, wherever it is: from a container's fine grid (the same columns, 8 rows a guide cell) or per cent. */
    function topSize(p, parent) {
      if (!parent) return { w: p.at.w, h: p.at.h };
      if (parent.mode === 'free') return { w: Math.max(1, Math.round((p.at.w / 100) * GRID.cols)), h: STEP };
      return { w: Math.max(1, Math.min(GRID.cols, p.at.w)), h: Math.max(1, Math.round((p.at.h * STEP) / 8)) };
    }

    /** Moves a part (not a container) into another container, or out to the top, at `to` (`{into, x, y, w, h}`). */
    function moveTo(p, from, to) {
      const list = from ? from.parts : ed().parts;
      list.splice(list.findIndex(x => x.id === p.id), 1);
      delete p.page;
      if (!to.into) {
        p.at = { x: clamp(to.x, 0, cols() - to.w), y: Math.max(0, to.y), w: to.w, h: to.h };
        ed().parts.push(p);
      } else if (to.into.mode === 'free') {
        p.at = { x: Math.round(to.x * 10) / 10, y: Math.round(to.y * 10) / 10, w: to.w, h: to.h };
        to.into.parts.push(p);
      } else {
        p.at = { x: clamp(to.x, 0, FINE.cols - to.w), y: Math.max(0, to.y), w: to.w, h: to.h };
        if (to.into.mode === 'pages') p.page = (b.editPage && b.editPage[to.into.id]) || 0;
        to.into.parts.push(p);
      }
      b.selected = p.id;
    }

    /**
     * The places a free-form part's edges snap to: its siblings' (on its page) edges and middles, and the box's
     * 0/50/100 %. `p` is the part, or a list of them moved together (none of which counts as a sibling).
     */
    function snapTargets(parent, p, axis) {
      const moving = Array.isArray(p) ? p : [p];
      const ids = new Set(moving.map(x => x.id));
      const page = moving[0].page || 0;
      const out = [0, 50, 100];
      for (const k of parent.parts || []) {
        if (ids.has(k.id) || (k.page || 0) !== page) continue;
        const kp = axis === 'x' ? k.at.x : k.at.y;
        const ks = axis === 'x' ? k.at.w : k.at.h;
        out.push(kp, kp + ks / 2, kp + ks);
      }
      return out;
    }

    /** How far the nearest of `targets` is from any of `mine` within SNAP per cent (0 for none). */
    function snapBy(mine, targets) {
      let best = null;
      for (const target of targets) {
        for (const m of mine) {
          const d = target - m;
          if (Math.abs(d) <= SNAP && (best === null || Math.abs(d) < Math.abs(best))) best = d;
        }
      }
      return best || 0;
    }

    /** Free-form: a moved part's edges and middle snap to its siblings' and the box's within SNAP per cent. */
    function snapFree(at, parent, p) {
      at.x = clamp(at.x + snapBy([at.x, at.x + at.w / 2, at.x + at.w], snapTargets(parent, p, 'x')), 0, 100 - at.w);
      at.y = clamp(at.y + snapBy([at.y, at.y + at.h / 2, at.y + at.h], snapTargets(parent, p, 'y')), 0, 100 - at.h);
    }

    /** Free-form: a resized part's moving edges snap as a move's do; the edges opposite stay, and it keeps its smallest size. */
    function snapResize(at, parent, p, dir) {
      const min = 4;
      if (dir.includes('e')) { const d = snapBy([at.x + at.w], snapTargets(parent, p, 'x')); if (at.w + d >= min) at.w += d; }
      if (dir.includes('w')) { const d = snapBy([at.x], snapTargets(parent, p, 'x')); if (at.w - d >= min) { at.x += d; at.w -= d; } }
      if (dir.includes('s')) { const d = snapBy([at.y + at.h], snapTargets(parent, p, 'y')); if (at.h + d >= min) at.h += d; }
      if (dir.includes('n')) { const d = snapBy([at.y], snapTargets(parent, p, 'y')); if (at.h - d >= min) { at.y += d; at.h -= d; } }
    }

    /**
     * Snap guides on or off (the View tab's *Snap guides*, Shift+S; the user's ask, 2026-11-30): off, no alignment lines
     * and no free-form snapping; the grids still place on their cells. Per browser, on unless turned off.
     */
    const SNAP_STORAGE = 'widgetkeeper.web.builderSnap';
    const snapOn = () => storageGet(SNAP_STORAGE) !== 'off';
    function toggleSnap() {
      storageSet(SNAP_STORAGE, snapOn() ? 'off' : 'on');
      drawOverlay();
      refreshRibbon();
    }

    /** Within this many px two edges count as lined up (free-form's per cents are kept to one decimal). */
    const ALIGN_PX = 1.5;

    /**
     * Alignment guides while components are moved or resized (`b.guided`: their ids and container), on every kind of
     * place: a pink line wherever the moved ones' left, middle or right (top, middle or bottom) lines up with a
     * sibling's on the same page, running across both, and with the middle of their container (the widget at the top);
     * free-form also with its edges, which a grid's parts always reach. Measured from the drawn widget, so it holds
     * whatever the grid.
     */
    function drawAlignment(guided) {
      const doc = b.frame.contentDocument;
      if (!doc) return;
      const rectOf = (id) => {
        if (b.hiddenIds.has(id)) return null;
        const n = nodeOf(id);
        const r = n && n.getBoundingClientRect();
        return r && (r.width || r.height) ? r : null;
      };
      const mine = guided.ids.map(rectOf).filter(Boolean);
      if (!mine.length) return;
      const box = {
        left: Math.min(...mine.map(r => r.left)), right: Math.max(...mine.map(r => r.right)),
        top: Math.min(...mine.map(r => r.top)), bottom: Math.max(...mine.map(r => r.bottom)),
      };
      const parent = guided.parent;
      const others = (parent ? parent.parts : ed().parts).filter(k => !guided.ids.includes(k.id)).map(k => rectOf(k.id)).filter(Boolean);
      const outer = parent ? nodeOf(parent.id) && nodeOf(parent.id).querySelector('.wb-inner') : doc.querySelector('.wb-grid:not(.wb-off)');
      const holder = outer ? outer.getBoundingClientRect() : null;
      const edges = (r, axis) => axis === 'x' ? [r.left, (r.left + r.right) / 2, r.right] : [r.top, (r.top + r.bottom) / 2, r.bottom];
      const lines = new Map();
      const add = (axis, at, r) => {
        const key = `${axis}${Math.round(at)}`;
        const [from, to] = axis === 'x' ? [Math.min(box.top, r.top), Math.max(box.bottom, r.bottom)] : [Math.min(box.left, r.left), Math.max(box.right, r.right)];
        const l = lines.get(key);
        if (l) { l.from = Math.min(l.from, from); l.to = Math.max(l.to, to); } else lines.set(key, { axis, at, from, to });
      };
      for (const axis of ['x', 'y']) {
        const own = edges(box, axis);
        for (const r of others) for (const t of edges(r, axis)) if (own.some(m => Math.abs(m - t) <= ALIGN_PX)) add(axis, t, r);
        // The container's edges and middle (at the top only across: the widget's height grows with the design).
        if (!holder || (!parent && axis === 'y')) continue;
        for (const t of edges(holder, axis)) if (own.some(m => Math.abs(m - t) <= ALIGN_PX)) add(axis, t, holder);
      }
      for (const l of lines.values()) {
        const line = el('div', `wdb-line ${l.axis}`);
        if (l.axis === 'x') Object.assign(line.style, { left: `${l.at}px`, top: `${l.from - 6}px`, height: `${l.to - l.from + 12}px` });
        else Object.assign(line.style, { top: `${l.at}px`, left: `${l.from - 6}px`, width: `${l.to - l.from + 12}px` });
        b.overlay.append(line);
      }
    }

    // ---- Changes, undo, saving -------------------------------------------------------------------------------

    /**
     * A change to the design: kept for Undo, drawn at once, saved soon; `preview` reads the values again; `undo: false`
     * adds no step (a run of arrow-key nudges is one).
     */
    function change(fn, { preview = true, inspector = true, undo = true } = {}) {
      if (undo) pushUndo(JSON.stringify(b.design));
      fn();
      tidyGroups();
      b.rev++;
      redrawContexts();
      showPreview();
      if (preview) loadPreview();
      saveSoon();
      if (inspector) redrawInspector();
      if (b.libTab === 'layers') redrawLibrary();
    }

    /** A step for Undo; a new change (not a Redo) clears what Redo had. */
    function pushUndo(before, redoing = false) {
      b.undo.push(before);
      if (b.undo.length > 50) b.undo.shift();
      if (!redoing) b.redo = [];
      b.nudged = null;
      undoButtons();
    }

    function undoButtons() {
      if (b.undoNode) b.undoNode.disabled = !b.undo.length;
      if (b.redoNode) b.redoNode.disabled = !(b.redo || []).length;
    }

    function undoChange() {
      const last = b.undo.pop();
      if (!last) return;
      (b.redo || (b.redo = [])).push(JSON.stringify(b.design));
      restore(last);
    }

    function redoChange() {
      const next = b.redo && b.redo.pop();
      if (!next) return;
      pushUndo(JSON.stringify(b.design), true);
      restore(next);
    }

    /** The design as an Undo or Redo step had it, drawn, saved and read again. */
    function restore(json) {
      const span = b.design.span;
      const was = isAware(b.design);
      const linkedBefore = !!ed().show;
      b.design = JSON.parse(json);
      if (span) b.design.span = span; else delete b.design.span;
      b.nudged = null;
      const edit = b.edit;
      if (b.edit && !editedContext()) b.edit = null;
      if (b.selected && !findPart(b.selected)) b.selected = null;
      undoButtons();
      b.rev++;
      // Made context aware or standard, or a context gone that was open: another page.
      if (was !== isAware(b.design) || edit !== b.edit || (b.mode === 'design' && linkedBefore !== !!ed().show)) { saveSoon(); setMode(b.mode === 'overview' && isAware(b.design) ? 'overview' : 'design', b.edit); return; }
      redrawContexts();
      if (b.mode === 'design') sizeCanvas();
      showPreview();
      loadPreview();
      saveSoon();
      redrawInspector();
      redrawLibrary();
    }

    /**
     * What of a design is saved, shared by every `b` of it (its page drawn again keeps what isn't): `edits` made and how
     * many of them are `kept`, the `base` its copy started from (the app refuses a save over a newer one), and whether
     * its last save `failed` or met a design changed elsewhere (`conflict`).
     */
    const syncOf = found => ({ edits: 0, kept: 0, base: Number(found.updatedAt) || 0, failed: false, conflict: false });
    const unsaved = mine => mine.sync.edits !== mine.sync.kept;
    /** This open page's name in its saves: one that went through without its answer isn't another browser's. */
    const PAGE = partId();

    function saveSoon() {
      const mine = b;
      mine.sync.edits++;
      setStatus('saving');
      clearTimeout(mine.saveTimer);
      mine.saveTimer = setTimeout(() => save(mine), SAVE_MS);
    }

    /** Saves a design as it is now, after the saves before it (`wd.saving`); the open one, or the one a problem is about. */
    function save(mine = b) {
      clearTimeout(mine.saveTimer);
      mine.saveTimer = null;
      mine.sync.failed = false;
      const design = clone(mine.design);
      const { edits } = mine.sync;
      wd.saving = wd.saving.then(() => send(mine, design, edits));
      return wd.saving;
    }

    async function send(mine, design, edits, keepalive = false) {
      const { sync } = mine;
      const open = () => !!b && b.sync === sync;
      if (sync.conflict) { showProblem(mine); return; } // the user's choice first
      try {
        const put = () => request('PUT', '/web/designs', { ...design, base: sync.base, by: PAGE }, keepalive);
        // No answer in time may still have saved it: sent again, as a dashboard is.
        const res = await put().catch((err) => { if (err && err.timedOut) return put(); throw err; });
        wd.designs = res.designs;
        if (res.ok === false) {
          sync.conflict = true;
          if (open()) setStatus('failed');
          showProblem(mine);
          return;
        }
        sync.base = Number(res.design.updatedAt) || 0;
        sync.kept = edits;
        if (problem && problem.sync === sync) clearProblem();
        if (open()) setStatus(unsaved(mine) ? 'saving' : 'saved');
      } catch (err) {
        sync.failed = true;
        if (open()) setStatus('failed');
        if (err && (err.unauthorized || err.handled || /turned off/.test(String(err.message)))) failed(err);
        else showProblem(mine, err);
      }
    }

    /**
     * The design's changes that aren't saved: a message that stays, as the dashboard editor's `showSaveProblem()`, also
     * once its page is left, until they are saved or given up. One changed or deleted elsewhere is never written over:
     * the newer one is loaded, or this one saved as a copy.
     */
    let problem = null;
    function showProblem(mine, err) {
      if (err) console.error(err);
      clearProblem();
      const { sync } = mine;
      const { id } = mine.design;
      const node = el('div', 'wd-toast', t(sync.conflict ? 'builderConflict' : 'builderNotSaved'));
      node.setAttribute('role', 'alert');
      const act = (label, run) => node.append(button('wd-toast-action', label, run));
      const latest = () => (b && b.sync === sync ? b : mine); // its page may have been drawn again since
      const giveUp = () => {
        clearTimeout(latest().saveTimer);
        clearProblem();
        const here = location.hash === `#/builder/${id}`;
        if (b && b.sync === sync) b = null;
        if (here && designs().some(d => d.id === id)) renderBuilder(id);
        else if (here) location.hash = '#/builder';
      };
      if (sync.conflict) {
        const stored = designs().some(d => d.id === id);
        if (stored) act(t('builderLoadNewer'), giveUp);
        act(t('builderSaveCopy'), async () => {
          const copy = { ...clone(latest().design), name: t('builderCopyOf', { name: latest().design.name }).slice(0, 40) };
          delete copy.id;
          try {
            const res = await request('PUT', '/web/designs', copy);
            wd.designs = res.designs;
            clearTimeout(latest().saveTimer);
            clearProblem();
            if (b && b.sync === sync) b = null;
            location.hash = `#/builder/${res.design.id}`;
          } catch (e) { failed(e); }
        });
        if (!stored) act(t('discard'), giveUp);
      } else {
        act(t('retry'), () => save(latest()));
        act(t('discard'), giveUp);
      }
      problem = { mine, sync, node };
      document.body.append(node);
    }
    function clearProblem() {
      if (problem) problem.node.remove();
      problem = null;
    }

    /**
     * Sends what isn't saved, before leaving or using the saved design; `capped`: waits at most 5 s for the queue (Done).
     * False where it couldn't be saved: the message on it is up, and the page stays.
     */
    async function flush(capped = false) {
      const mine = b;
      if (mine && (mine.saveTimer || mine.sync.failed)) save(mine);
      else if (mine && mine.sync.conflict) showProblem(mine);
      if (capped) await wd.saved();
      else await wd.saving;
      return !mine || !(mine.sync.failed || mine.sync.conflict);
    }

    /**
     * Reads the designs again as the builder's home or a design opens: another browser may have changed them since this
     * page loaded. Not taken when this page saved something meanwhile, as its answer is the newer one.
     */
    async function readDesigns() {
      const saves = wd.saving;
      await saves;
      const res = await request('GET', '/web/designs');
      if (wd.saving === saves && res && Array.isArray(res.designs)) wd.designs = res.designs;
    }

    function setStatus(s) {
      b.status = s;
      if (!b.statusNode) return;
      b.statusNode.textContent = t(s === 'saving' ? 'builderSaving' : s === 'failed' ? 'builderNotSaved' : 'builderSaved');
      b.statusNode.classList.toggle('bad', s === 'failed');
    }

    async function duplicateDesign() {
      if (!await flush()) return;
      try {
        const res = await request('POST', `/web/designs/${encodeURIComponent(b.design.id)}/copy`);
        wd.designs = res.designs;
        location.hash = `#/builder/${res.design.id}`;
      } catch (err) { failed(err); }
    }

    /**
     * Deletes a ready-made of your own from the library. The app turns its linked instances into copies first, in
     * every design, so this one is read again from the answer.
     */
    async function deleteReady(d) {
      if (!await flush()) return;
      try {
        const res = await request('DELETE', `/web/designs/${encodeURIComponent(d.id)}`);
        wd.designs = res.designs;
        if (refusedRepeated(res)) return;
        const fresh = res.designs.find(x => x.id === b.design.id);
        if (fresh && JSON.stringify(canvasesOf(fresh).map(c => c.parts)) !== JSON.stringify(canvasesOf(b.design).map(c => c.parts))) {
          b.design = clone(fresh);
          b.sync.base = Number(fresh.updatedAt) || 0;
          if (!editedContext()) b.edit = null;
          if (b.selected && !findPart(b.selected)) b.selected = null;
          showPreview();
          loadPreview();
          redrawInspector();
        }
        redrawLibrary();
      } catch (err) { failed(err); }
    }

    /** A ready-made a Repeater repeats isn't deleted (`remove()`): says which designs, and whether it was refused. */
    function refusedRepeated(res) {
      if (!res || res.reason !== 'repeated') return false;
      toast(t('builderReadyRepeated', { designs: (res.repeatedIn || []).join(', ') }));
      return true;
    }

    async function deleteDesign() {
      clearTimeout(b.saveTimer);
      b.saveTimer = null;
      await wd.saving;
      try {
        const res = await request('DELETE', `/web/designs/${encodeURIComponent(b.design.id)}`);
        wd.designs = res.designs;
        if (refusedRepeated(res)) { if (unsaved(b)) save(); return; }
        if (problem && problem.sync === b.sync) clearProblem();
        b = null;
        location.hash = '#/builder';
      } catch (err) { failed(err); }
    }

    /** Add to dashboard: a Widget Builder widget showing this design, at the end of a dashboard's first column. */
    async function addToDashboard() {
      if (!await flush()) return;
      const { d, body } = wd.dialog(t('builderAddTo'));
      if (!wd.dashboards.length) body.append(el('p', 'wd-muted', t('builderNoDashboards')));
      const list = el('div', 'wd-checklist');
      for (const dash of wd.dashboards) {
        const row = button('wd-btn wdb-dashpick', dash.name || t('untitled'), async () => {
          d.close();
          try {
            const next = clone(dash);
            if (!next.columns.length) next.columns.push([]);
            // As wide as it's made for, and a design for any device with its preview device to start with.
            const anyDevice = designUsesDevice(b.design);
            const widget = {
              id: wd.newId(), type: 'custom', title: b.design.name, settings: { design: { id: b.design.id, name: b.design.name } },
              deviceIds: anyDevice && b.design.sample ? [b.design.sample] : [], ...(spanOf() > 1 ? { span: spanOf() } : {}),
            };
            next.columns[0].push(widget);
            const { saved } = await wd.putDashboard(next, dash);
            wd.dashboards = wd.dashboards.map(x => (x.id === saved.id ? saved : x));
            toast(t('builderAdded', { name: dash.name || t('untitled') }), { label: t('builderOpen'), run: () => { location.hash = `#/d/${dash.id}`; } });
          } catch (err) {
            // Changed elsewhere in the same place: the next try starts from that copy.
            if (err.stored) wd.dashboards = wd.dashboards.map(x => (x.id === dash.id ? err.stored : x));
            failed(err, wd.saveProblemText(err));
          }
        });
        list.append(row);
      }
      body.append(list);
      d.showModal();
    }

    // ---- Adding and selecting parts --------------------------------------------------------------------------

    function findPart(id, parts = ed().parts) {
      for (const p of parts) {
        if (p.id === id) return p;
        if (p.kind === 'container') { const k = findPart(id, p.parts || []); if (k) return k; }
      }
      return null;
    }
    function parentOf(id) {
      return ed().parts.find(p => p.kind === 'container' && (p.parts || []).some(k => k.id === id)) || null;
    }

    /** The container a new part goes into: the selected one, or the one holding the selected part. */
    function targetContainer() {
      if (!b.selected) return null;
      const sel = findPart(b.selected);
      if (sel && sel.kind === 'container') return sel;
      return parentOf(b.selected);
    }

    /**
     * Adds a ready-made tile, asking for its device value first where it needs one: a free-form container of its parts
     * at the bottom, or, in a container (one level deep), its parts in a region of it.
     */
    async function addReady(r, drop) {
      if (r.widget) { addWidgetReady(r, drop); return; }
      // A Flow value tile follows a new Flow input of its own (`readyParts()` takes its id as the slot).
      if (r.id === 'flowvalue') {
        const input = await saveInput({ name: freeInputName(t('builderReady_flowvalue')), type: 'text', reset: 'never' });
        if (input) placeKids({ name: input.name, w: r.w, h: r.h, kids: readyParts(r.id, input.id) }, drop);
        return;
      }
      if (!r.value) { placeKids({ name: readyName(r), w: r.w, h: r.h, kids: readyParts(r.id, '') }, drop); return; }
      try {
        const devices = await wd.valueDevices('values');
        wd.chooseValue(devices, null, (item) => {
          const add = second => placeKids({ name: readyName(r), w: r.w, h: r.h, kids: readyParts(r.id, item.id, second) }, drop);
          // Device Values' second value: another of its values, asked for next.
          if (r.second) wd.chooseValue(devices, null, more => add(more.id));
          else add();
        });
      } catch (err) { failed(err); }
    }

    /** A list to pick one from (`/web/designs/pick`: a Flow, a variable, a device with a picture), opened at once. */
    function askPick(what, title) {
      return new Promise((resolve) => {
        const { d, body } = wd.dialog(title);
        let done = false;
        const picker = listPicker(what, null, (item) => { done = true; d.close(); resolve(item); });
        body.append(picker);
        d.addEventListener('close', () => { if (!done) resolve(null); });
        d.showModal();
        const open = picker.querySelector('button');
        if (open) open.click();
      });
    }

    /** A web dashboard to open, from the page's list. */
    function askDashboard() {
      return new Promise((resolve) => {
        const { d, body } = wd.dialog(t('builderAction_dashboard'));
        let done = false;
        if (!wd.dashboards.length) body.append(el('p', 'wd-muted', t('builderNoDashboards')));
        const list = el('div', 'wd-checklist');
        for (const dash of wd.dashboards) {
          list.append(button('wd-btn wdb-dashpick', dash.name || t('untitled'), () => { done = true; d.close(); resolve({ id: dash.id, name: dash.name || '' }); }));
        }
        body.append(list);
        d.addEventListener('close', () => { if (!done) resolve(null); });
        d.showModal();
      });
    }

    /**
     * Adds a normal widget recreated (settings/dashboard-readymades.js' WIDGETS), asking first for what it shows (its
     * `ask`): a device by one of its values, several devices, a variable, a Flow, a picture, a web dashboard, or a new
     * Flow input named after it. Cancelling adds nothing.
     */
    async function addWidgetReady(r, drop) {
      const ask = r.ask || {};
      const name = readyName(r);
      // The widget's own words (Locked, No alarm …) from the app's strings the page has, in Homey's language.
      const w = (ns, key) => { const x = wd.setup && wd.setup.strings && wd.setup.strings[ns]; return (x && typeof x[key] === 'string' && x[key]) || ''; };
      const ctx = { partId, t, w, name };
      try {
        if (ask.caps || ask.number || ask.devices) {
          const all = await wd.valueDevices('values');
          ctx.devices = all;
          const fits = c => (ask.number ? c.type === 'number' : RM.capMatches(c.id, ask.caps || ask.devices));
          const devices = all.map(dev => ({ ...dev, caps: dev.caps.filter(fits) })).filter(dev => dev.caps.length);
          if (ask.devices) {
            const picked = await new Promise(resolve => wd.chooseDevices({ devices: { singular: false } }, devices, [], resolve));
            if (!picked || !picked.length) return;
            ctx.group = picked.slice(0, ask.max || picked.length).map(id => all.find(x => x.id === id)).filter(Boolean);
          } else {
            const item = await new Promise(resolve => wd.chooseValue(devices, null, resolve));
            if (!item) return;
            ctx.slot = item.id;
            ctx.dev = all.find(x => x.id === item.id.slice(0, item.id.indexOf(':'))) || null;
            if (ask.second) {
              const more = await new Promise(resolve => wd.chooseValue(devices, null, resolve));
              if (!more) return;
              ctx.second = more.id;
            }
          }
        }
        if (ask.variable && !(ctx.variable = await askPick('variable', t('builderVariable')))) return;
        if (ask.flow && !(ctx.flow = await askPick('flow', t('builderAction_flow')))) return;
        if (ask.image && !(ctx.image = await askPick('image', t('builderImageFrom')))) return;
        if (ask.dashboard && !(ctx.dashboard = await askDashboard())) return;
        if (ask.input) {
          const input = await saveInput({ name: freeInputName(name), type: ask.input, reset: 'never' });
          if (!input) return;
          ctx.input = input.id;
          ctx.inputName = input.name;
        }
      } catch (err) { failed(err); return; }
      try {
        // Its temperatures are typed in the unit shown, which comes with the preview's values.
        ctx.scale = (b.state || await request('POST', '/web/designs/preview', { design: b.design })).temperatureUnit;
      } catch (err) { failed(err); return; }
      const made = RM.widgetParts(r.id, ctx);
      placeKids({ name: ctx.inputName || name, w: r.w, h: made.h || r.h, kids: made.kids, box: made.box, top: r.top || !made.kids.length, select: made.select }, drop);
    }

    /** How many components a list is, those in its containers too. */
    const countOf = parts => parts.reduce((n, x) => n + 1 + (x.parts || []).length, 0);
    /** Whether `n` more components fit on the canvas open: the app keeps `MAX_PARTS` of each and drops the rest. */
    function roomFor(n) {
      if (countOf(ed().parts) + n <= MAX_PARTS) return true;
      toast(t('builderPartsMax', { count: MAX_PARTS }));
      return false;
    }

    /**
     * A copy of a part with new ids (a container's parts too), its `{part}` references to its own parts following them
     * (lib/customDesigns.ts' renewIds()).
     */
    const freshCopy = part => renamedParts([part], () => partId())[0];

    /** The ready-made of your own a linked instance follows, or null when it's gone. */
    function sourceOf(p) {
      const d = p.kind === 'use' && designs().find(x => x.id === p.ready && x.ready);
      return d && d.parts[0] ? d : null;
    }

    /** A linked instance `p` of the ready-made `d` as a copy: its own device filled in, in its box and on its page. */
    function unlinked(p, d) {
      const copy = freshCopy(bindTo(d.parts[0], p.device));
      copy.at = { ...p.at };
      if (p.page !== undefined) copy.page = p.page;
      else delete copy.page;
      return copy;
    }

    /** A linked instance becomes a copy of its ready-made as it is now, in the same box, to change on its own. */
    function detach(p) {
      const d = sourceOf(p);
      if (!d || !roomFor(countOf(d.parts) - 1)) return;
      change(() => {
        const copy = unlinked(p, d);
        const parent = parentOf(p.id);
        const list = parent ? parent.parts : ed().parts;
        list.splice(list.indexOf(p), 1, copy);
        b.selected = copy.id;
      });
    }

    /**
     * Adds a ready-made component of your own (a design saved as one): a copy of it, at the drop's cell or at the
     * bottom; into a container, a container's parts go in a region of it (nesting is one level), anything else as itself.
     */
    function addMine(d, drop) {
      if (linkedCanvas()) return;
      const into0 = drop ? drop.into : targetContainer();
      // Linked to its source, so a change to the ready-made shows here too; a copy inside a ready-made (they don't
      // nest) and for a container dropped into a container (containers are one level deep).
      const linked = !b.design.ready && !(into0 && d.parts[0].kind === 'container');
      const part = linked
        ? { id: partId(), kind: 'use', name: '', ready: d.id, color: null, icon: null, style: 'none', rules: [], at: { ...d.parts[0].at } }
        : freshCopy(d.parts[0]);
      if (!roomFor(countOf([part]) - (into0 && part.kind === 'container' ? 1 : 0))) return;
      // Its `@` values stay the widget's device; this design then shows them with the same preview device.
      if (!b.design.sample && d.sample) b.design.sample = d.sample;
      const into = drop ? drop.into : targetContainer();
      if (!into) {
        change(() => {
          const w = Math.min(part.at.w, cols());
          const y = drop ? Math.max(0, drop.y) : ed().parts.reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
          part.at = { x: drop ? clamp(drop.x, 0, cols() - w) : 0, y, w, h: part.at.h };
          ed().parts.push(part);
          b.selected = part.id;
        });
        return;
      }
      if (part.kind === 'container') {
        // Its parts in per cent of it, then placed as a built-in ready-made's.
        const rows = fineRows(part.at.h);
        const kids = (part.parts || []).map(k => ({ ...k, at: part.mode === 'free' ? k.at : { x: (k.at.x / FINE.cols) * 100, y: Math.min(95, (k.at.y / rows) * 100), w: (k.at.w / FINE.cols) * 100, h: Math.min(100, (k.at.h / rows) * 100) } }));
        for (const k of kids) delete k.page;
        placeKids({ name: d.name, w: part.at.w, h: part.at.h, kids }, { ...drop, into });
        return;
      }
      change(() => {
        const size = sizeIn(sizeOfPart(linked ? d.parts[0] : part), into);
        part.at = { x: drop ? drop.x : 0, y: drop ? drop.y : (into.parts || []).reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0), ...size };
        if (into.mode === 'pages') part.page = (b.editPage && b.editPage[into.id]) || 0;
        into.parts.push(part);
        b.selected = part.id;
      });
    }

    /**
     * Adds a ready-made: at the top a free-form container of its parts (in per cent), at the drop's cell or at the
     * bottom; in a container (one level deep) its parts in a region of it, at the drop's place or under what's there.
     */
    function placeKids({ name, w: rw, h: rh, kids, box: own = {}, top = false, select = undefined }, drop) {
      if (linkedCanvas()) return;
      const into = top ? null : drop ? drop.into : targetContainer();
      if (!roomFor(countOf(kids) + (into ? 0 : 1))) return;
      change(() => {
        if (!into) {
          const w = Math.min(rw, cols());
          const y = drop ? Math.max(0, drop.y) : ed().parts.reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
          const box = {
            id: partId(), kind: 'container', name, color: null, icon: null, style: 'tile', rules: [],
            mode: 'free', background: { kind: 'none' }, parts: kids, at: { x: drop && !drop.into ? clamp(drop.x, 0, cols() - w) : 0, y: drop && drop.into ? ed().parts.reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0) : y, w, h: rh },
            ...own,
          };
          ed().parts.push(box);
          b.selected = select !== undefined && kids[select] ? kids[select].id : box.id;
          return;
        }
        // In a container: the parts in a region of it, as wide as half of it, under what's there (or at the drop).
        const page = into.mode === 'pages' ? ((b.editPage && b.editPage[into.id]) || 0) : undefined;
        if (into.mode === 'free') {
          const y = drop ? clamp(drop.y, 0, 70) : Math.min(70, (into.parts || []).reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0));
          const region = { x: drop ? clamp(drop.x, 0, 50) : 0, y, w: Math.min(100, Math.round((rw * 100) / GRID.cols)), h: Math.min(100 - y, rh * 10) };
          region.w = Math.min(region.w, 100 - region.x);
          for (const k of kids) k.at = { x: Math.round((region.x + (k.at.x / 100) * region.w) * 10) / 10, y: Math.round((region.y + (k.at.y / 100) * region.h) * 10) / 10, w: Math.max(1, Math.round((k.at.w / 100) * region.w * 10) / 10), h: Math.max(1, Math.round((k.at.h / 100) * region.h * 10) / 10) };
        } else {
          const y = drop ? Math.max(0, drop.y) : (into.parts || []).filter(q => (q.page || 0) === (page || 0)).reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
          const region = { x: drop ? clamp(drop.x, 0, FINE.cols - 1) : 0, y, w: Math.min(FINE.cols, rw), h: fineRows(rh) };
          region.w = Math.min(region.w, FINE.cols - region.x);
          for (const k of kids) {
            const x = Math.round((k.at.x / 100) * region.w);
            const yy = Math.round((k.at.y / 100) * region.h);
            k.at = { x: Math.min(FINE.cols - 1, region.x + x), y: region.y + yy, w: Math.max(1, Math.round((k.at.w / 100) * region.w)), h: Math.max(1, Math.round((k.at.h / 100) * region.h)) };
            if (page !== undefined) k.page = page;
          }
        }
        into.parts = [...(into.parts || []), ...kids];
        b.selected = kids[select !== undefined && kids[select] ? select : kids.length - 1].id;
      });
    }

    /**
     * Saves a top-level component as a ready-made of your own: a design holding a copy of it (`ready`), offered in the
     * library and to Repeaters. Its values of the widget's device stay so, filled in where it's used.
     */
    function saveAsReady(p) {
      const { d, body } = wd.dialog(t('builderSaveReady'));
      const name = el('input', 'wd-input');
      name.value = partTitle(p);
      name.setAttribute('aria-label', t('builderName'));
      const go = async () => {
        d.close();
        await flush();
        const part = freshCopy(p);
        part.at = { x: 0, y: 0, w: p.at.w, h: p.at.h };
        try {
          const res = await request('PUT', '/web/designs', { name: name.value.trim().slice(0, 40) || partTitle(p), ready: true, grid: GRID.cols, parts: [part], ...(b.design.sample ? { sample: b.design.sample } : {}) });
          wd.designs = res.designs;
          redrawLibrary();
          redrawInspector();
          toast(t('builderSavedReady', { name: res.design.name }));
        } catch (err) { failed(err); }
      };
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      const actions = el('div', 'wd-row wd-actions');
      actions.append(button('wd-btn quiet', t('cancel'), () => d.close()), button('wd-btn primary', t('save'), go));
      body.append(el('p', 'wd-hint', t('builderSaveReadyHint')), row(t('builderName'), name), actions);
      d.showModal();
      name.focus();
      name.select();
    }

    function addPart(kind, drop, shape) {
      if (linkedCanvas() || !roomFor(1)) return;
      const def = entryOf(kind, shape);
      const into = drop ? drop.into : kind === 'container' ? null : targetContainer();
      const p = {
        id: partId(), kind, name: '', color: null, icon: null, style: ['text', 'icon'].includes(kind) ? 'none' : 'tile', rules: [],
      };
      if (kind === 'text') { p.text = t('builderTextDefault'); p.size = 'default'; p.align = 'left'; }
      if (kind === 'container') { p.mode = 'grid'; p.background = { kind: 'none' }; p.parts = []; }
      if (kind === 'choice') p.choices = [];
      if (kind === 'stepper') p.step = 0.5;
      if (kind === 'sparkline') p.span = '24h';
      if (['sparkline', 'arc', 'bar', 'calc', 'html'].includes(kind)) p.style = 'none';
      if (kind === 'html') p.html = HTML_START;
      if (kind === 'icon') p.icon = 'star';
      if (kind === 'shape') {
        p.style = 'none'; p.shape = shape || 'rect'; p.background = { kind: 'none' }; p.opacity = 100;
        if (p.shape === 'rect') p.radius = 10;
        if (p.shape === 'line') { p.thickness = 2; p.dir = 'horizontal'; }
      }
      if (kind === 'calc') { p.inputs = []; p.op = 'sum'; p.units = ''; }
      if (kind === 'state') { p.stateType = 'toggle'; p.initial = 'false'; p.name = kindName('state'); }
      if (kind === 'image') { p.fit = 'cover'; p.refresh = 5; }
      if (kind === 'ring') { p.rings = []; p.center = 'value'; }
      if (kind === 'repeat') { p.itemStyle = 'row'; p.columns = 1; p.text = ''; }
      if (kind === 'segments') { p.segments = []; p.barStyle = 'bar'; p.scale = 'sum'; p.legend = true; p.units = ''; }
      if (kind === 'chart') { p.series = []; p.span = '24h'; p.chartStyle = 'area'; p.axis = true; p.chartLegend = 'above'; }
      if (kind === 'each') { p.style = 'none'; p.devices = []; p.columns = 1; const first = designs().find(d => d.ready); if (first) p.ready = first.id; }
      if (into && into.mode === 'pages') p.page = (b.editPage && b.editPage[into.id]) || 0;
      change(() => {
        const w = Number(def.w);
        const h = Number(def.h);
        if (!into) {
          const y = drop ? Math.max(0, drop.y) : ed().parts.reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
          p.at = { x: drop ? clamp(drop.x, 0, cols() - w) : 0, y, w, h };
          ed().parts.push(p);
        } else if (into.mode === 'free') {
          const n = (into.parts || []).length;
          const pw = Math.min(48, Math.round(w * 8));
          p.at = drop
            ? { x: Math.round(clamp(drop.x, 0, 100 - pw) * 10) / 10, y: Math.round(clamp(drop.y, 0, 70) * 10) / 10, w: pw, h: 30 }
            : { x: 4 + (n % 3) * 4, y: 4 + (n % 3) * 6, w: pw, h: 30 };
          into.parts.push(p);
        } else {
          const bottom = (into.parts || []).reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
          const pw = Math.min(FINE.cols, w);
          p.at = drop ? { x: clamp(drop.x, 0, FINE.cols - pw), y: Math.max(0, drop.y), w: pw, h: fineRows(h) } : { x: 0, y: bottom, w: pw, h: fineRows(h) };
          into.parts.push(p);
        }
        b.selected = p.id;
        b.tab = 'part';
      });
    }

    function select(id) {
      b.selected = id;
      b.multi = id ? [id] : [];
      drawOverlay();
      redrawInspector();
      redrawLibrary();
    }

    function removePart(id) {
      change(() => {
        const parent = parentOf(id);
        const list = parent ? parent.parts : ed().parts;
        list.splice(list.findIndex(p => p.id === id), 1);
        b.selected = null;
      });
    }

    // ---- The inspector ---------------------------------------------------------------------------------------

    function inspector() {
      const node = el('aside', 'wdb-insp');
      b.inspNode = node;
      drawInspector(node);
      return node;
    }

    function redrawInspector() {
      if (!b || !b.inspNode) return;
      const scroll = b.inspNode.scrollTop;
      b.inspNode.textContent = '';
      drawInspector(b.inspNode);
      b.inspNode.scrollTop = scroll;
      refreshRibbon();
    }

    function drawInspector(node) {
      if (isAware(b.design) && ed().show) { linkedPanel(node); return; }
      if (picked().length > 1) { multiPanel(node); return; }
      const p = b.selected && findPart(b.selected);
      if (!p) {
        node.append(el('p', 'wd-muted wdb-empty', t('builderNothingHint')));
        return;
      }
      const parent = parentOf(p.id);
      node.append(inspectorHead(p, parent));
      const tabs = el('div', 'wdb-tabs');
      tabs.setAttribute('role', 'tablist');
      // A calculated value is never drawn: only what it calculates.
      const ids = p.kind === 'calc' || p.kind === 'use' ? ['part'] : p.kind === 'each' ? ['part', 'look'] : ['part', 'look', 'rules'];
      if (!ids.includes(b.tab)) b.tab = 'part';
      // How many rules it has: there's something on that tab.
      const counts = { rules: (p.rules || []).length + (p.itemRules || []).length };
      for (const id of ids) {
        const tb = button(`wdb-tab${b.tab === id ? ' on' : ''}`, t(`builderTab_${id}`), () => { b.tab = id; redrawInspector(); });
        if (counts[id]) tb.append(el('span', 'wdb-tab-count', String(counts[id])));
        tb.setAttribute('role', 'tab');
        tb.setAttribute('aria-selected', String(b.tab === id));
        tabs.append(tb);
      }
      node.append(tabs);
      const body = el('div', 'wdb-form');
      node.append(body);
      if (b.tab === 'part') partTab(body, p, parent);
      else if (b.tab === 'look') lookTab(body, p);
      else rulesTab(body, p);
      sheets(body);
    }

    /**
     * Who's selected, above the tabs: its kind's icon, its name, its kind and the container it's in (a tap selects that),
     * and on every tab Save as ready-made (a top-level component's) and Delete (a second tap).
     */
    function inspectorHead(p, parent) {
      const head = el('div', 'wdb-head');
      const glyph = glyphOf(p.kind, p.shape);
      const badge = el('span', 'wdb-head-icon');
      badge.append(kitIcon(glyph, 'wdb-comp-icon'));
      const path = el('span', 'wdb-head-path');
      if (parent) {
        // The container's name as a link inside "<kind> in <name>", in each language's order.
        const [before, after = ''] = t('builderIn', { kind: partKind(p), name: '\u0000' }).split('\u0000');
        path.append(before, button('wdb-head-parent', partTitle(parent), () => select(parent.id)), after);
      } else path.append(partKind(p));
      const tools = el('span', 'wdb-head-tools');
      if (!parent && p.kind !== 'calc' && p.kind !== 'use' && !b.design.ready) {
        const keep = button('wd-icon small', '', () => saveAsReady(p), t('builderSaveReady'));
        keep.append(kitIcon('bookmark', ''));
        tools.append(keep);
      }
      const copy = button('wd-icon small', '', () => duplicatePart(p.id), t('duplicate'));
      copy.append(icon('copy'));
      tools.append(copy, confirmButton('wd-icon small wdb-head-delete', icon('trash'), () => removePart(p.id), t('tapAgain'), t('builderRemove')));
      head.append(badge, el('span', 'wdb-head-name', partTitle(p)), path, tools);
      return head;
    }

    /**
     * The tab's settings as groups, each a panel of its own: a new group at each heading (`h4.wdb-h4`, kept as the
     * group's title); a node that is already one (`.wdb-sec`, Position and size) stays as it is.
     */
    function sheets(body) {
      const kids = [...body.children];
      body.textContent = '';
      let sheet = null;
      for (const k of kids) {
        if (k.classList.contains('wdb-sec')) { body.append(k); sheet = null; continue; }
        if (!sheet || k.classList.contains('wdb-h4')) { sheet = el('div', 'wdb-sec'); body.append(sheet); }
        sheet.append(k);
      }
    }

    /**
     * One item of a list (a text's values, actions, segments, rings, series, inputs, rules) as one line: its key, what
     * it is, and its reading now; a tap opens its settings under it (`fill(body)`), one open per list.
     * @param {string} list @param {number} i @param {{key: any, title: string, sub?: string, value?: any, fill: (body: HTMLElement) => void, remove?: () => void}} o
     */
    function itemLine(list, i, o) {
      const id = `${b.selected}:${list}`;
      const open = (b.openItem || {})[id] === i;
      const node = el('div', `wdb-item${open ? ' open' : ''}`);
      const head = button('wdb-item-head', '', () => { (b.openItem || (b.openItem = {}))[id] = open ? -1 : i; redrawInspector(); });
      head.setAttribute('aria-expanded', String(open));
      const key = el('span', 'wdb-item-key');
      key.append(o.key);
      const what = el('span', 'wdb-item-what');
      what.append(el('span', 'wdb-item-title', o.title));
      if (o.sub) what.append(el('span', 'wdb-item-sub', o.sub));
      const value = el('span', 'wdb-item-value');
      if (o.value != null) value.append(o.value);
      head.append(key, what, value, icon(open ? 'up' : 'down'));
      node.append(head);
      if (open) {
        const body = el('div', 'wdb-item-body');
        o.fill(body);
        if (o.remove) body.append(button('wd-btn quiet small wdb-item-remove', t('remove'), o.remove));
        node.append(body);
      }
      return node;
    }
    /** Opens a list's item on the next draw (one just added). */
    const openItem = (list, i) => { (b.openItem || (b.openItem = {}))[`${b.selected}:${list}`] = i; };

    /** What a source (`{slot} | {variable} | {part} | {time …}`) is, for an item's line: its name, what of it, its reading. */
    function sourceSummary(src) {
      const kind = sourceKind(src);
      if (kind === 'time') {
        const which = timeRef(src);
        const input = which === 'sinceInput' && inputById(src.since.input);
        return { title: t(`builderRef_${which}`), sub: which === 'until' ? src.until : input ? input.name : '' };
      }
      if (kind === 'calc') {
        const x = everyPart().find(c => c.id === src.part);
        return { title: x ? partTitle(x) : t('chooseValue'), sub: t('builderFromComponent') };
      }
      if (kind === 'input') {
        const x = src.input && inputById(src.input);
        return x ? { title: x.name, sub: `${t('builderInput')} · ${typeName(x.type)}`, value: inputValueText(x) } : { title: t('chooseValue') };
      }
      if (kind === 'feed') {
        const f = src.feed === '@' ? null : feedById(src.feed);
        const read = src.feed !== '@' && b.state && b.state.feeds && b.state.feeds[src.feed];
        const v = read && read.values ? read.values[src.path] : undefined;
        if (src.feed !== '@' && !f) return { title: t('chooseValue') };
        return { title: f ? f.name : t('builderFeedItem'), sub: src.path || t('builderFeedWhole'), value: v == null ? '' : String(v) };
      }
      if (kind === 'variable') {
        const v = src.variable && b.state && b.state.variables && b.state.variables[src.variable];
        return src.variable ? { title: v ? v.name : src.variable, sub: t('builderVariable'), value: v && v.value != null ? String(v.value) : '' } : { title: t('chooseValue') };
      }
      const info = src && src.slot ? slotInfo(src.slot) : null;
      if (!info) return { title: t('chooseValue') };
      if (info.gone) return { title: t('builderValueGone') };
      if (info.loading) return { title: t('builderLoading') };
      return { title: info.device, sub: info.title, value: info.reading };
    }

    /** A labelled row: the label, then the control (and a hint under it). */
    function row(label, control, hint) {
      const r = el('label', 'wdb-row');
      r.append(el('span', 'wdb-label', label), control);
      if (hint) r.append(el('span', 'wd-hint', hint));
      return r;
    }
    function textInput(value, set, attrs = {}) {
      const input = el(attrs.multi ? 'textarea' : 'input', 'wd-input');
      if (!attrs.multi) input.type = attrs.type || 'text';
      input.value = value == null ? '' : String(value);
      if (attrs.placeholder) input.placeholder = attrs.placeholder;
      if (attrs.step) input.step = attrs.step;
      input.addEventListener('change', () => set(input.value));
      return input;
    }
    function segs(items, value, set) {
      const g = el('div', 'wd-seg');
      for (const [id, label] of items) {
        const btn = button(`wd-seg-option${id === value ? ' on' : ''}`, label, () => set(id));
        btn.setAttribute('aria-pressed', String(id === value));
        g.append(btn);
      }
      return g;
    }
    const numOrNull = v => (String(v).trim() === '' ? undefined : (Number.isFinite(Number(String(v).replace(',', '.'))) ? Number(String(v).replace(',', '.')) : undefined));

    /** A linked ready-made's settings: what it follows, a way there, and Detach. */
    function useRows(body, p) {
      const d = sourceOf(p);
      body.append(el('p', 'wd-hint', d ? t('builderLinkedHint', { name: d.name || t('untitled') }) : t('builderLinkedGone')));
      if (!d) return;
      const actions = el('div', 'wd-row');
      const open = el('a', 'wd-btn quiet small', t('builderEditReady'));
      open.href = `#/builder/${d.id}`;
      open.addEventListener('click', async (e) => { e.preventDefault(); if (await flush(true)) location.hash = open.getAttribute('href'); });
      actions.append(button('wd-btn small', t('builderDetach'), () => detach(p)), open);
      body.append(actions, shownRow(p));
      // Its own device, where the ready-made works with any device; without one, the widget's.
      if (!usesAnyDevice(d.parts)) return;
      const dev = p.device && (b.devices || []).find(x => x.id === p.device);
      const line = el('div', 'wd-row');
      line.append(button('wd-btn wd-choice', p.device ? (dev ? dev.name : t('missingDevice')) : t('builderAnyDevice'), async () => {
        try {
          const items = await request('GET', '/web/devices?type=custom');
          wd.chooseDevices({ devices: { singular: true } }, items, p.device ? [p.device] : [], ids => change(() => { if (ids[0]) p.device = ids[0]; }));
        } catch (err) { failed(err); }
      }));
      if (p.device) line.append(button('wd-btn quiet small', t('clear'), () => change(() => { delete p.device; })));
      body.append(row(t('builderDevice'), line, t('builderUseDeviceHint')));
    }

    /** Whether parts use the widget's device (`@`) anywhere. */
    function usesAnyDevice(parts) {
      const json = JSON.stringify(parts);
      return json.includes('"@:') || json.includes('"device":"@"');
    }
    /** The same for a whole design: every canvas's components and the contexts' conditions. */
    const designUsesDevice = d => usesAnyDevice([d.parts, ...(d.contexts || []).map(m => [m.parts, m.conds])]);
    /** How many components a design has, on every canvas, those in containers too. */
    const designPartCount = d => canvasesOf(d).flatMap(c => c.parts).reduce((n, p) => n + 1 + (p.parts ? p.parts.length : 0), 0);

    /** An HTML component's snippet, kept as typed; one too long stays in the field, unsaved, and the hint says so. */
    function htmlRow(body, p) {
      const area = textInput(p.html, (v) => {
        const long = v.length > MAX_HTML;
        hint.textContent = long ? t('builderHtmlLong', { max: MAX_HTML.toLocaleString() }) : t('builderHtmlHint');
        hint.classList.toggle('wdb-bad', long);
        if (!long) change(() => { p.html = v; }, { preview: false });
      }, { multi: true });
      area.classList.add('wdb-code');
      area.spellcheck = false;
      area.setAttribute('autocapitalize', 'off');
      const r = row(t('builderHtml'), area, t('builderHtmlHint'));
      const hint = r.querySelector('.wd-hint');
      body.append(r);
    }

    function partTab(body, p, parent) {
      const set = (fn, opts) => change(fn, opts);
      if (p.kind === 'text') {
        body.append(bolt(row(t('builderText'), textInput(p.text, v => set(() => { p.text = v.slice(0, 200); }, { preview: false }), { multi: true })), p, 'text'));
        if ((p.refs || []).length) {
          const shows = el('p', 'wd-hint wdb-shows');
          b.showsAs = { node: shows, id: p.id };
          body.append(shows);
          fillShowsAs();
        }
      } else if (p.kind !== 'use') {
        body.append(bolt(row(t('builderPartName'), textInput(p.name, v => set(() => { p.name = v.trim().slice(0, 40); }, { preview: false }), { placeholder: ownName(p) || (NAMED_KINDS.includes(p.kind) ? t('builderNameHint') : partKind(p)) })), p, 'text'));
      }
      if (SLOT_KINDS.includes(p.kind) || VARIABLE_KINDS.includes(p.kind)) sourceRows(body, p);
      if (p.kind === 'button' && !(p.actions || []).length) body.append(row(t('builderStarts'), listPicker('flow', p.flowId, item => set(() => { if (item) p.flowId = item.id; else delete p.flowId; }), t('builderTapTrigger')), t('builderStartsHint')));
      if (p.kind === 'switch') body.append(row(t('builderPress'), segs([['tap', t('builderPress_tap')], ['confirm', t('builderPress_confirm')], ['long', t('builderPress_long')]], p.press || 'tap', v => set(() => { if (v === 'tap') delete p.press; else p.press = v; }, { preview: false }))));
      if (p.kind === 'variable') body.append(checkRow(t('builderReadOnly'), p.readOnly, v => set(() => { if (v) p.readOnly = true; else delete p.readOnly; })));
      if (p.kind === 'sparkline') {
        spanRows(body, p);
        body.append(checkRow(t('builderSmooth'), p.smooth, v => change(() => { if (v) p.smooth = true; else delete p.smooth; }, { preview: false })));
      }
      if (p.kind === 'arc' || p.kind === 'bar') {
        body.append(row(t('builderValue'), sourcePicker(p.src, src => change(() => { p.src = src; }), { self: p.id })));
        if (p.kind === 'bar') body.append(row(t('builderDirection'), segs([['horizontal', t('builderHorizontal')], ['vertical', t('builderVertical')]], p.dir || 'horizontal', v => change(() => { if (v === 'vertical') p.dir = v; else delete p.dir; }, { preview: false }))));
        gaugeRows(body, p);
      }
      // A variable's range only where it's a number (or not read yet).
      const varType = p.kind === 'variable' && p.variable && b.state && b.state.variables && b.state.variables[p.variable] ? b.state.variables[p.variable].type : null;
      if (RANGE_KINDS.includes(p.kind) && !(p.kind === 'variable' && (!p.variable || (varType && varType !== 'number')))) {
        const two = el('div', 'wdb-two');
        const percent = isPercent(ownSource(p));
        two.append(row(t('builderMin'), rangeInput(p, 'min', percent, { placeholder: t('builderAuto') })),
          row(t('builderMax'), rangeInput(p, 'max', percent, { placeholder: t('builderAuto') })));
        body.append(two);
        if (p.kind === 'stepper') body.append(row(t('builderStep'), rangeInput(p, 'step', percent, {}, percent ? 5 : 0.5)));
        if (p.kind === 'slider') body.append(row(t('builderStep'), rangeInput(p, 'step', percent, { placeholder: t('builderAuto') })));
        if (p.kind === 'variable' && !p.readOnly) body.append(row(t('builderStepVariable'), textInput(p.step, v => set(() => { const n = numOrNull(v); if (n && n > 0) p.step = n; else delete p.step; }, { preview: false }), { type: 'number', step: 'any', placeholder: '1' })));
        if (p.kind === 'variable') {
          const two2 = el('div', 'wdb-two');
          two2.append(row(t('builderUnits'), textInput(p.units, v => set(() => { const u = v.trim().slice(0, 12); if (u) p.units = u; else delete p.units; }, { preview: false }))),
            row(t('builderDecimals'), selectOf([['', t('builderAuto')], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], p.decimals == null ? '' : String(p.decimals), v => set(() => { if (v === '') delete p.decimals; else p.decimals = Number(v); }, { preview: false }))));
          body.append(two2);
        }
      }
      if (p.kind === 'choice') choicesRows(body, p);
      if (p.kind === 'chart') chartRows(body, p);
      if (p.kind === 'each') eachRows(body, p);
      if (p.kind === 'use') useRows(body, p);
      if (p.kind === 'container') containerRows(body, p);
      if (p.kind === 'text') refRows(body, p);
      if (p.kind === 'shape') shapeRows(body, p);
      if (p.kind === 'calc') calcRows(body, p);
      if (p.kind === 'state') stateRows(body, p);
      if (p.kind === 'button') actionRows(body, p);
      if (p.kind === 'icon') {
        const follow = el('div', 'wd-row');
        follow.append(slotButton(p.slot, item => change(() => { p.slot = item.id; p.icon = null; })));
        if (p.slot) follow.append(button('wd-btn quiet small', t('clear'), () => change(() => { delete p.slot; p.icon = p.icon || 'star'; })));
        body.append(row(t('builderFollows'), follow, t('builderFollowsHint')));
      }
      if (p.kind === 'image') imageRows(body, p);
      if (p.kind === 'html') htmlRow(body, p);
      if (p.kind === 'ring') ringRows(body, p);
      if (p.kind === 'repeat') repeatRows(body, p);
      if (p.kind === 'segments') segmentRows(body, p);
      // What a tap does comes after what it shows.
      if (TAP_KINDS.includes(p.kind)) tapRows(body, p);
      placeRows(body, p, parent);
    }

    /** Where a part's value comes from: a device value, or (stepper, choice) a Homey variable. */
    function sourceRows(body, p) {
      const both = SLOT_KINDS.includes(p.kind) && VARIABLE_KINDS.includes(p.kind);
      const usesVariable = p.kind === 'variable' || (both && !p.slot && !!p.variable) || (both && p.source === 'variable');
      if (both) {
        body.append(row(t('builderFrom'), segs([['device', t('builderDevice')], ['variable', t('builderVariable')]], usesVariable ? 'variable' : 'device', (v) => {
          change(() => { if (v === 'variable') { delete p.slot; p.source = 'variable'; } else { delete p.variable; delete p.source; } });
        })));
      }
      if (usesVariable) {
        body.append(row(t('builderVariable'), listPicker('variable', p.variable, item => change(() => { if (item) p.variable = item.id; else delete p.variable; delete p.source; }))));
      } else {
        body.append(row(t('builderValue'), valueButton(p)));
      }
    }

    /** The picked value's device and capability, from the device list (or the preview's answer while that's on its way). */
    function slotInfo(slot) {
      if (!slot) return null;
      // The widget's device: shown with the design's preview device.
      if (slot.startsWith('@:')) {
        if (!b.design.sample) return { device: t('builderNoSample'), title: slot.slice(2) };
        slot = `${b.design.sample}${slot.slice(1)}`;
      }
      const i = slot.indexOf(':');
      const dev = (b.devices || []).find(d => d.id === slot.slice(0, i));
      const cap = dev && dev.caps.find(c => c.id === slot.slice(i + 1));
      if (dev && cap) return { cap, device: dev.name, room: dev.zone && dev.zone.name, title: cap.title, reading: window.WidgetkeeperKit.formatValue(cap, cap.value, k => t(k === 'on' ? 'valueOn' : 'valueOff')) };
      const v = b.state && b.state.values && b.state.values[slot];
      if (v && !v.missing) return { cap: v.capability, device: v.name, title: v.capability.title, reading: window.WidgetkeeperKit.formatValue(v.capability, v.value, k => t(k === 'on' ? 'valueOn' : 'valueOff')) };
      return b.devices ? { gone: true } : { loading: true };
    }

    // ---- A per cent Homey keeps as 0–1 (a dimmer's, a volume's): typed and shown in per cent ----------------------
    // What's kept is read back as lib/customDesigns.ts' `typedFractions()` does: numbers of one range, list or test are
    // per cent where one of them is above 1, else the fractions designs from before 1.6.1 hold. So per cents that are
    // all 1 or less are kept as fractions.

    /** lib/customDesigns.ts' `percentCap()`. */
    const percentCap = cap => !!cap && cap.units === '%' && cap.max === 1 && (cap.min == null || cap.min === 0);
    const above1 = list => list.some(n => n != null && Math.abs(n) > 1);
    const round6 = n => Math.round(n * 1e6) / 1e6;
    /** Numbers as kept, in per cent; and per cents typed, as they're kept. */
    const asPercents = list => (above1(list) ? list : list.map(n => (n == null ? n : round6(n * 100))));
    const keptPercents = list => (above1(list) ? list : list.map(n => (n == null ? n : round6(n / 100))));

    /** The value a component shows or sets. */
    const ownSource = p => (p.slot ? { slot: p.slot } : p.variable ? { variable: p.variable } : p.kind === 'calc' ? { part: p.id } : p.src);
    /** Whether a source is such a per cent: a device value, or a calculation of nothing else (the widget's `calcValue()`). */
    function isPercent(src) {
      if (!src) return false;
      if (src.slot) { const info = slotInfo(src.slot); return !!info && percentCap(info.cap); }
      const x = src.part && everyPart().find(c => c.id === src.part);
      if (!x || x.kind !== 'calc' || (x.units && x.units !== '%') || ['count', 'since'].includes(x.op)) return false;
      if ((x.op === 'change' && x.percent) || (x.op === 'formula' && /\d{2}/.test(x.formula || ''))) return false;
      return (x.inputs || []).length > 0 && x.inputs.every(isPercent);
    }
    /** Whether a List's items are: every device with its capability alike. */
    const itemsPercent = p => (b.devices || []).some(d => d.caps.some(c => c.id === p.capability && percentCap(c)));

    /** A field with `%` beside it where its value is one. */
    function unitField(field, percent) {
      if (!percent) return field;
      const wrap = el('span', 'wdb-unit');
      wrap.append(field, el('span', 'wd-muted', '%'));
      return wrap;
    }

    /** A number of a range (`min`, `max`, `step` of `x`) in its field; an emptied one is `empty`. */
    function rangeInput(x, key, percent, attrs = {}, empty = undefined) {
      const read = () => {
        if (!percent) return { min: x.min, max: x.max, step: x.step };
        const [min, max] = asPercents([x.min, x.max]);
        const step = x.step == null ? undefined : x.step >= 1 || above1([x.min, x.max]) ? x.step : round6(x.step * 100);
        return { min, max, step };
      };
      return unitField(textInput(read()[key], v => change(() => {
        let n = numOrNull(v);
        if (n === undefined || (key === 'step' && n <= 0)) n = empty;
        const next = { ...read(), [key]: n };
        if (percent) {
          [next.min, next.max] = keptPercents([next.min, next.max]);
          if (next.step != null && next.step < 1 && !above1([next.min, next.max])) next.step = round6(next.step / 100);
        }
        for (const k of ['min', 'max', 'step']) if (next[k] == null) delete x[k]; else x[k] = next[k];
      }, { preview: false }), { type: 'number', step: 'any', ...attrs }), percent);
    }

    /** A test's ends (`value`, `to`) as their fields and its line show them. */
    function testShown(test, percent) {
      const ends = [test.value, test.op === 'between' ? test.to : undefined];
      if (!percent) return ends;
      const shown = asPercents(ends.map(numOrNull));
      return ends.map((x, i) => (shown[i] === undefined ? x : String(shown[i])));
    }
    /** A test in words: *Is above 24*. */
    function testText(test, percent) {
      const [value, to] = testShown(test, percent);
      const unit = percent && numOrNull(value) !== undefined ? ' %' : '';
      return `${t(`builderOp_${test.op}`)} ${value === '' || value == null ? '…' : value}${test.op === 'between' ? ` – ${to || '…'}` : ''}${unit}`;
    }

    /** The name a part shows when none is typed: its device's, its variable's or its Flow's. */
    function ownName(p) {
      const info = slotInfo(p.slot);
      if (info && info.device) return info.device;
      const v = p.variable && b.state && b.state.variables && b.state.variables[p.variable];
      if (v && v.name) return v.name;
      const f = p.flowId && b.state && b.state.flows && b.state.flows[p.flowId];
      return f && f.name ? f.name : '';
    }

    /** A device value: the device over the value and its reading (as the value picker's row), a tap to change it. */
    function valueButton(p) {
      const was = isPercent(ownSource(p));
      return slotButton(p.slot, (item, devices) => change(() => {
        p.slot = item.id;
        if (!b.devices && devices.length) b.devices = devices;
        // A per cent goes in steps of 5, another value in its kind's own.
        const percent = isPercent(ownSource(p));
        if (p.kind === 'stepper' && percent !== was && p.step === (percent ? 0.5 : 5)) p.step = percent ? 5 : 0.5;
        if (p.kind === 'slider' && percent !== was) { if (percent && p.step == null) p.step = 5; else if (!percent && p.step === 5) delete p.step; }
        // A choice on a list of values starts with that list.
        if (p.kind === 'choice' && !(p.choices || []).length) {
          const [devId, capId] = item.id.split(':');
          const dev = devices.find(x => x.id === devId);
          const cap = dev && dev.caps.find(c => c.id === capId);
          if (cap && Array.isArray(cap.values)) p.choices = cap.values.slice(0, MAX_CHOICES).map(x => ({ label: String(x.title || x.id).slice(0, 24), value: String(x.id) }));
          else if (cap && cap.type === 'boolean') p.choices = [{ label: t('valueOn'), value: 'true' }, { label: t('valueOff'), value: 'false' }];
        }
      }));
    }

    /**
     * A device value's button: the picked one's device over its value and reading; `picked(item, devices)` on a pick.
     * Under it *The widget's device*: the value as `@:<capability>`, filled in with the device picked where the widget
     * is placed (or each of a Repeater's), the design's preview device standing in for it here.
     */
    function slotButton(slot, picked) {
      const wrap = el('div', 'wdb-slot');
      const any = typeof slot === 'string' && slot.startsWith('@:');
      const info = slotInfo(slot);
      const pick = button('wd-btn wd-choice wdb-valuepick', '', async () => {
        try {
          const devices = await wd.valueDevices('values');
          const sample = b.design.sample;
          const current = any && sample ? `${sample}${slot.slice(1)}` : slot || null;
          wd.chooseValue(devices, current, (item) => {
            // Still the widget's device: the picked device becomes the preview's.
            if (any) { const i = item.id.indexOf(':'); b.design.sample = item.id.slice(0, i); picked({ ...item, id: `@${item.id.slice(i)}` }, devices); } else picked(item, devices);
          });
        } catch (err) { failed(err); }
      });
      if (!info) pick.append(el('span', null, t('chooseValue')));
      else if (info.loading) pick.append(el('span', 'wd-muted', t('builderLoading')));
      else if (info.gone) pick.append(el('span', null, t('builderValueGone')));
      else {
        pick.append(el('span', 'wdb-valuepick-device', any ? t('builderAnyDeviceOf', { name: info.device }) : info.device));
        pick.append(el('span', 'wd-muted wdb-valuepick-value', [info.title, info.reading].filter(Boolean).join(' · ')));
      }
      pick.append(icon('right'));
      wrap.append(pick);
      if (slot) {
        wrap.append(checkLine(t('builderAnyDevice'), any, (on) => {
          const i = slot.indexOf(':');
          if (on) {
            if (!b.design.sample) b.design.sample = slot.slice(0, i);
            picked({ id: `@${slot.slice(i)}` }, b.devices || []);
          } else {
            const dev = b.design.sample;
            if (dev) picked({ id: `${dev}${slot.slice(i)}` }, b.devices || []);
          }
        }, t('builderAnyDeviceHint')));
      }
      return wrap;
    }

    /** A list from `/web/designs/pick` (Flows, variables): the current one's name, a search and the rows. */
    function listPicker(what, current, picked, noneLabel) {
      const known = what === 'flow' && current && b.state && b.state.flows && b.state.flows[current];
      const knownVar = what === 'variable' && current && b.state && b.state.variables && b.state.variables[current];
      const knownImage = what === 'image' && current && b.imageNames && b.imageNames[current];
      const label = known && known.name ? known.name : knownVar && knownVar.name ? knownVar.name : knownImage || (current ? current : (noneLabel || t('choose')));
      return wd.searchPicker({
        label: () => label,
        chosen: () => !!current,
        onClear: () => picked(null),
        // The app's `none` row only says something (no variables, no key).
        fetch: async query => ((await request('POST', '/web/designs/pick', { what, query })) || []).map(item => (item.id === 'none' ? { ...item, hint: true } : item)),
        onPick: item => picked(item),
        isCurrent: item => item.id === current,
        debounce: 200,
      });
    }

    /**
     * The charts' time span block (Chart · Basic's *Time span*, *Unit*, *Leave out the current period*) for `p[key]`, as
     * the kit's span ids (`24h`, `3d!`, `1w!-`); a span kept under its old name (`today`) is read as the kit reads it.
     */
    function spanRows(body, p, key = 'span', fallback = '24h') {
      const parsed = window.WidgetkeeperKit.parseSpan(p[key] || fallback) || window.WidgetkeeperKit.parseSpan(fallback);
      const unitId = `${SPAN_LETTER[parsed.unit]}${parsed.whole ? '!' : ''}`;
      const put = (count, unit, skip) => change(() => { p[key] = `${Math.max(1, Math.round(count) || 1)}${unit}${unit.endsWith('!') && skip ? '-' : ''}`; });
      const two = el('div', 'wdb-two');
      two.append(
        row(t('builderCount'), textInput(parsed.count, v => put(Number(v), unitId, parsed.skip), { type: 'number' })),
        row(t('builderUnit'), selectOf(SPAN_UNITS.map(([id, u]) => [u, t(`builderUnit_${id}`)]), unitId, u => put(parsed.count, u, parsed.skip))),
      );
      body.append(two);
      if (parsed.whole) body.append(checkRow(t('builderLeaveOut'), parsed.skip, v => put(parsed.count, unitId, v)));
    }

    function choicesRows(body, p) {
      const box = el('div', 'wdb-choices');
      const percent = isPercent(ownSource(p));
      // A per cent's values are read together, so they're kept together too.
      const shown = percent ? asPercents((p.choices || []).map(c => numOrNull(c.value))) : [];
      const keep = (list) => { if (percent) keptPercents(list).forEach((n, i) => { if (n !== undefined) p.choices[i].value = String(n); }); };
      const setValue = (i, v) => { p.choices[i].value = v.slice(0, 60); keep(shown.map((n, k) => (k === i ? numOrNull(v) : n))); };
      (p.choices || []).forEach((c, i) => {
        const r = el('div', 'wdb-choice');
        r.append(
          textInput(c.label, v => change(() => { c.label = v.slice(0, 24) || c.value; }, { preview: false }), { placeholder: t('builderLabel') }),
          unitField(textInput(shown[i] === undefined ? c.value : shown[i], v => change(() => setValue(i, v), { preview: false }), { placeholder: t('builderChoiceValue') }), percent),
          button('wd-icon small', '', () => change(() => { p.choices.splice(i, 1); keep(shown.filter((n, k) => k !== i)); }, { preview: false }), t('remove')),
        );
        r.lastChild.append(icon('close'));
        box.append(r);
      });
      const add = addButton(t('builderAddChoice'), () => change(() => { p.choices = [...(p.choices || []), { label: '', value: '' }]; }, { preview: false }));
      add.disabled = (p.choices || []).length >= MAX_CHOICES;
      body.append(row(t('builderChoices'), box, t('builderChoicesHint')), add);
    }

    function containerRows(body, p) {
      body.append(row(t('builderMode'), segs([['grid', t('builderFine')], ['free', t('builderFree')], ['pages', t('builderPages')]], p.mode, v => change(() => {
        if (v === p.mode) return;
        if (v === 'pages') { p.pages = p.pages && p.pages.length ? p.pages : [{ name: '' }, { name: '' }]; p.nav = p.nav || 'tabs'; for (const k of p.parts || []) k.page = 0; }
        else { delete p.pages; delete p.nav; delete p.pageBy; for (const k of p.parts || []) delete k.page; }
        // Pages sit on the fine grid too: only free placement turns the places into per cent and back.
        if ((v === 'free') === (p.mode === 'free')) { p.mode = v; return; }
        const n = nodeOf(p.id);
        const rows = n ? Math.max(1, Math.floor(n.querySelector('.wb-inner').getBoundingClientRect().height / FINE.row)) : p.at.h * 9;
        for (const k of p.parts || []) {
          k.at = v === 'free'
            ? { x: Math.round((k.at.x / FINE.cols) * 1000) / 10, y: Math.round((k.at.y / rows) * 1000) / 10, w: Math.round((k.at.w / FINE.cols) * 1000) / 10, h: Math.min(100, Math.round((k.at.h / rows) * 1000) / 10) }
            : { x: Math.min(FINE.cols - 1, Math.round((k.at.x / 100) * FINE.cols)), y: Math.round((k.at.y / 100) * rows), w: Math.max(1, Math.round((k.at.w / 100) * FINE.cols)), h: Math.max(1, Math.round((k.at.h / 100) * rows)) };
        }
        p.mode = v;
      }, { preview: false }))));
      if (p.mode === 'pages') pagesRows(body, p);
      // Device Values' *Fill percentages by level*, by any value of the design.
      const fill = el('div', 'wdb-fillby');
      fill.append(sourcePicker(p.fillBy, src => change(() => {
        if (src && (src.slot || src.variable || src.part)) { p.fillBy = src; if (p.redBelow == null) p.redBelow = 10; if (p.yellowBelow == null) p.yellowBelow = 20; }
      }), { self: p.id }));
      if (p.fillBy) fill.append(button('wd-btn quiet small', t('clear'), () => change(() => { delete p.fillBy; delete p.redBelow; delete p.yellowBelow; })));
      // Its own group: the container's mode and pages above it are another matter.
      body.append(el('h4', 'wdb-h4', t('builderFillBy')), fill, el('p', 'wd-hint', t('builderFillByHint')));
      if (p.fillBy) {
        const two = el('div', 'wdb-two');
        two.append(row(t('builderRedBelow'), textInput(p.redBelow, v => change(() => { p.redBelow = clampTo(v, 0, 100, 10); }, { preview: false }), { type: 'number' })),
          row(t('builderYellowBelow'), textInput(p.yellowBelow, v => change(() => { p.yellowBelow = clampTo(v, 0, 100, 20); }, { preview: false }), { type: 'number' })));
        body.append(two);
      }
    }

    /**
     * An Arc's or a Bar's Chart · Gauge options: colour by level (rising or falling, yellow at, red at), and the span's
     * lowest to highest (*Show the range*, over its own time span).
     */
    function gaugeRows(body, p) {
      body.append(row(t('builderZones'), selectOf([['', t('builderZones_none')], ['rising', t('builderZones_rising')], ['falling', t('builderZones_falling')]], p.zones || '', v => change(() => {
        if (!v) { delete p.zones; delete p.yellowAt; delete p.redAt; return; }
        p.zones = v;
        if (p.yellowAt == null) p.yellowAt = v === 'rising' ? 60 : 40;
        if (p.redAt == null) p.redAt = v === 'rising' ? 80 : 20;
      }))));
      if (p.zones) {
        const two = el('div', 'wdb-two');
        const num = key => textInput(p[key], v => change(() => { const n = numOrNull(v); if (n !== undefined) p[key] = n; }, { preview: false }), { type: 'number', step: 'any' });
        two.append(row(t('builderYellowAt'), num('yellowAt')), row(t('builderRedAt'), num('redAt')));
        body.append(two);
      }
      const ranged = !!p.rangeSpan;
      body.append(checkRow(t('builderShowRange'), ranged, v => change(() => { if (v) p.rangeSpan = '1d!'; else delete p.rangeSpan; }), t('builderShowRangeHint')));
      if (ranged) spanRows(body, p, 'rangeSpan', '1d!');
    }

    /** A container's background, or a shape's fill: none (a shape: its colour from Style), a colour, or a gradient. */
    function backgroundRows(body, p, label, noneLabel) {
      const bg = p.background || { kind: 'none' };
      // Without a label: a shape's gradient, its kind already picked.
      if (label) body.append(bolt(row(label, segs([['none', noneLabel], ['color', t('builderColour')], ['gradient', t('builderGradient')]], bg.kind, v => change(() => {
        const dim = bg.dim ? { dim: bg.dim } : {};
        p.background = v === 'none' ? { kind: 'none' } : v === 'color' ? { kind: 'color', from: bg.from || 'blue', ...dim } : { kind: 'gradient', from: bg.from || 'blue', to: bg.to || 'purple', angle: bg.angle || 135, ...dim };
      }, { preview: false }))), p, 'fill'));
      const colour = key => colourPicker(bg[key] || 'blue', v => change(() => { p.background = { ...bg, [key]: v || 'blue' }; }, { preview: false }), {
        none: false, live: (v) => { bg[key] = v; b.rev++; showPreview(); },
      });
      if (bg.kind !== 'none') {
        // A container's strength: as the normal tiles (a tint in Muted, solid in Vivid), half, or the full colour.
        if (label && p.kind === 'container') {
          body.append(row(t('builderDim'), segs([['widget', t('builderDim_widget')], ['half', t('builderDim_half')], ['full', t('builderDim_full')]], bg.dim || 'widget', v => change(() => {
            const next = { ...bg };
            if (v === 'widget') delete next.dim; else next.dim = v;
            p.background = next;
          }, { preview: false })), t('builderDimHint')));
        }
        body.append(row(bg.kind === 'gradient' ? t('builderGradientFrom') : t('builderColour'), colour('from')));
        if (bg.kind === 'gradient') body.append(row(t('builderTo'), colour('to')));
        if (bg.kind === 'gradient') body.append(row(t('builderAngle'), textInput(bg.angle, v => change(() => { p.background = { ...bg, angle: Math.round(Number(v) || 0) % 360 }; }, { preview: false }), { type: 'number' })));
      }
    }

    /** Where it is: column, row, width and height on its grid, or per cent in a free-form container. */
    function placeRows(body, p, parent) {
      const free = parent && parent.mode === 'free';
      const box = el('div', 'wdb-four');
      const field = (key, label) => row(label, textInput(p.at[key], v => change(() => {
        const n = Number(String(v).replace(',', '.'));
        if (!Number.isFinite(n)) return;
        p.at = { ...p.at, [key]: free ? Math.round(n * 10) / 10 : Math.max(key === 'w' || key === 'h' ? 1 : 0, Math.round(n) - (key === 'x' || key === 'y' ? 1 : 0)) };
        if (!free) {
          const n = parent ? FINE.cols : cols();
          p.at.w = Math.min(p.at.w, n);
          p.at.x = Math.min(p.at.x, n - p.at.w);
        }
      }, { preview: false }), { type: 'number', step: free ? '0.1' : '1' }));
      const shown = free ? p.at : { ...p.at, x: p.at.x + 1, y: p.at.y + 1 };
      for (const [k, label] of [['x', free ? t('builderLeftPc') : t('builderColumn')], ['y', free ? t('builderTopPc') : t('builderRow')], ['w', t('builderWidth')], ['h', t('builderHeight')]]) {
        const f = field(k, label);
        f.querySelector('input').value = String(shown[k]);
        box.append(f);
      }
      // Folded, as a drag sets it: its own panel, the place summed up on its line.
      const fold = el('details', 'wdb-sec wdb-fold');
      fold.open = !!b.placeOpen;
      fold.addEventListener('toggle', () => { b.placeOpen = fold.open; });
      const summary = el('summary', 'wdb-fold-head');
      const pc = free ? ' %' : '';
      summary.append(el('span', 'wdb-h4', parent ? t(free ? 'builderPlaceFree' : 'builderPlaceFine') : t('builderPlace')),
        el('span', 'wdb-fold-now', `${shown.x}${pc}, ${shown.y}${pc} · ${shown.w} × ${shown.h}${pc}`), icon('down'));
      fold.append(summary, box);
      // On a pages container: which page it's on.
      if (parent && parent.mode === 'pages') {
        fold.append(row(t('builderOnPage'), selectOf((parent.pages || []).map((pg, i) => [String(i), pg.name || t('builderPageN', { n: i + 1 })]), String(p.page || 0), v => change(() => {
          p.page = Number(v);
          (b.editPage || (b.editPage = {}))[parent.id] = p.page;
        }))));
      }
      body.append(fold);
    }

    /** Every component of every canvas (Default and each context): what a `{part}` source may name, among others. */
    const everyPart = () => canvasesOf(b.design).flatMap(c => c.parts).flatMap(p => [p, ...(p.parts || [])]);
    /** The components another may read: calculated values, widget states and repeaters (how many they show). */
    const allCalcs = () => everyPart().filter(p => SOURCE_KINDS.includes(p.kind));
    const sourceKind = src => (!src || 'slot' in src ? 'device' : 'time' in src || 'since' in src || 'until' in src ? 'time' : 'part' in src ? 'calc' : 'input' in src ? 'input' : 'feed' in src ? 'feed' : 'variable');
    const TIME_REFS = ['clock', 'seconds', 'date', 'weekday', 'since', 'sinceInput', 'until'];
    /** Which of `TIME_REFS` a time ref is: `since` a device value's change, `sinceInput` a Flow input's last set. */
    const timeRef = src => ('since' in src ? (typeof src.since === 'string' ? 'since' : 'sinceInput') : 'until' in src ? 'until' : src.time);

    /** A Flow input to pick (any type), or a new one named in place; `set(id)`. */
    function inputSelect(current, set) {
      const NEW = '+new';
      const items = [['', t('choose')], ...inputs().map(x => [x.id, `${x.name} · ${typeName(x.type)}`]), [NEW, t('builderInputNew')]];
      return selectOf(items, current || '', async (v) => {
        if (v !== NEW) { set(v); return; }
        const input = await saveInput({ name: freeInputName(t('builderInputNewName')), type: 'text', reset: 'never' });
        if (input) set(input.id);
        else redrawInspector();
      });
    }

    /**
     * Where a value comes from: a device value, a variable, a calculated value (`o.calc`, not `o.self`) or the time
     * (`o.time`, a text's). `set(source)` on a change; a new kind starts empty until one is picked.
     */
    function sourcePicker(src, set, o = {}) {
      const wrap = el('div', 'wdb-source');
      const calcs = o.calc === false ? [] : allCalcs().filter(c => c.id !== o.self);
      const kinds = [['device', t('builderDevice')], ['variable', t('builderVariable')]];
      if (calcs.length) kinds.push(['calc', t('builderFromComponent')]);
      if (o.inputs !== false) kinds.push(['input', t('builderInput')]);
      kinds.push(['feed', t('builderFeed')]);
      if (o.time) kinds.push(['time', t('builderTimeNow')]);
      const kind = sourceKind(src);
      wrap.append(selectOf(kinds, kind, (v) => {
        if (v === kind) return;
        set(v === 'device' ? { slot: '' } : v === 'variable' ? { variable: '' } : v === 'calc' ? { part: calcs[0].id } : v === 'input' ? { input: '' }
          : v === 'feed' ? { feed: itemFeed() ? '@' : (feeds()[0] || {}).id || '', path: '' } : { time: 'clock' });
      }));
      // A text's value may be the source's name instead (a device's, a variable's), or a device's room.
      const named = next => (o.time && src && (src.show === 'name' || (src.show === 'room' && 'slot' in next)) ? { ...next, show: src.show } : next);
      if (kind === 'device') wrap.append(slotButton(src && src.slot, item => set(named({ slot: item.id }))));
      else if (kind === 'variable') wrap.append(listPicker('variable', src.variable || '', item => set(named({ variable: item ? item.id : '' }))));
      else if (kind === 'input') wrap.append(inputSelect(src.input, id => set(named({ input: id }))));
      else if (kind === 'feed') wrap.append(feedPathPicker(src, next => set(named(next))));
      else if (kind === 'time') {
        const which = timeRef(src);
        wrap.append(selectOf(TIME_REFS.map(x => [x, t(`builderRef_${x}`)]), which, v => set(v === 'since' ? { since: '' } : v === 'sinceInput' ? { since: { input: '' } } : v === 'until' ? { until: '22:00' } : { time: v })));
        if (which === 'since') wrap.append(slotButton(src.since, item => set({ since: item.id })));
        if (which === 'sinceInput') wrap.append(inputSelect(src.since.input, id => set({ since: { input: id } })));
        if (which === 'until') wrap.append(textInput(src.until || '22:00', v => { if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) set({ until: v }); }, { type: 'time' }));
      } else {
        const sel = el('select', 'wd-input');
        for (const [id, label] of calcs.map(c => [c.id, partTitle(c)])) {
          const opt = el('option', null, label);
          opt.value = id;
          opt.selected = id === src.part;
          sel.append(opt);
        }
        sel.addEventListener('change', () => set(named({ part: sel.value })));
        wrap.append(sel);
      }
      if (o.time && kind !== 'time' && src) {
        wrap.append(checkLine(t('builderRefName'), src.show === 'name', (v) => {
          const next = { ...src };
          if (v) next.show = 'name'; else delete next.show;
          set(next);
        }));
        if (kind === 'device') {
          wrap.append(checkLine(t('builderRefRoom'), src.show === 'room', (v) => {
            const next = { ...src };
            if (v) next.show = 'room'; else delete next.show;
            set(next);
          }));
        }
      }
      return wrap;
    }

    function checkRow(label, on, set, hint) {
      const r = el('label', 'wdb-flowrow');
      const sw = el('input', 'wd-switch');
      sw.type = 'checkbox';
      sw.checked = !!on;
      sw.addEventListener('change', () => set(sw.checked));
      r.append(el('span', 'wdb-label', label), sw);
      if (hint) r.append(el('span', 'wd-hint', hint));
      return r;
    }

    function selectOf(items, value, set) {
      const sel = el('select', 'wd-input');
      for (const [id, label] of items) {
        const opt = el('option', null, label);
        opt.value = id;
        opt.selected = id === value;
        sel.append(opt);
      }
      sel.addEventListener('change', () => set(sel.value));
      return sel;
    }

    /** A text's values: `{1}` … `{6}`, each a device value, variable, calculated value or the time. */
    function refRows(body, p) {
      const refs = p.refs || [];
      body.append(el('h4', 'wdb-h4', t('builderRefs')));
      refs.forEach((r, i) => {
        const src = r || { slot: '' };
        const sum = sourceSummary(src);
        // Its name instead: no reading on its line.
        if (src.show === 'name' || src.show === 'room') sum.value = null;
        body.append(itemLine('refs', i, {
          key: `{${i + 1}}`, ...sum,
          remove: () => change(() => {
            // The later values move up one, and the text with them.
            p.refs.splice(i, 1);
            p.text = String(p.text || '').replace(/\{([1-6])\}/g, (m, n) => (Number(n) === i + 1 ? '' : Number(n) > i + 1 ? `{${Number(n) - 1}}` : m)).replace(/\s{2,}/g, ' ').trim();
          }),
          fill: (box) => {
            box.append(sourcePicker(r, next => change(() => { p.refs[i] = next; }), { time: true, self: p.id }));
            // How a value's number shows: its decimals, and with or without its unit.
            if (r && sourceKind(r) !== 'time' && r.show !== 'name' && r.show !== 'room') {
              const put = next => change(() => { p.refs[i] = next; }, { preview: false });
              const fmt = el('div', 'wdb-fmt');
              fmt.append(el('span', 'wdb-label', t('builderDecimals')), selectOf([['', t('builderAuto')], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], r.decimals == null ? '' : String(r.decimals), (v) => {
                const next = { ...r };
                if (v === '') delete next.decimals; else next.decimals = Number(v);
                put(next);
              }), checkLine(t('builderRefUnits'), !r.plain, (v) => {
                const next = { ...r };
                if (v) delete next.plain; else next.plain = true;
                put(next);
              }));
              box.append(fmt);
            }
            // A text without an ending it names (`.example.com`), as a feed's site names.
            if (r && sourceKind(r) !== 'time') {
              const strip = textInput(r.strip || '', (v) => {
                const next = { ...r };
                if (v) next.strip = v.slice(0, 40); else delete next.strip;
                change(() => { p.refs[i] = next; });
              }, { placeholder: '.example.com' });
              strip.spellcheck = false;
              const line = el('div', 'wdb-fmt');
              line.append(el('span', 'wdb-label', t('builderRefStrip')), strip);
              box.append(line);
            }
          },
        }));
      });
      const add = addButton(t('builderInsert'), () => change(() => {
        p.refs = [...refs, { slot: '' }];
        p.text = `${String(p.text || '').trimEnd()} {${p.refs.length}}`.trim();
        openItem('refs', p.refs.length - 1);
      }));
      add.disabled = refs.length >= MAX_REFS;
      body.append(add);
      if (!refs.length) body.append(el('p', 'wd-hint', t('builderRefsHint')));
    }

    /** A text's line *Shows as: …*, the text as the preview draws it, once it has values. */
    function fillShowsAs() {
      const s = b && b.showsAs;
      if (!s || !s.node.isConnected) return;
      const n = nodeOf(s.id);
      const text = n ? n.textContent.replace(/\s+/g, ' ').trim() : '';
      s.node.textContent = text ? t('builderShowsAs', { text }) : '';
      s.node.hidden = !text;
    }

    /** A plain checkbox and its label on one line (`title`: what it means, as a tooltip). */
    function checkLine(label, on, set, title) {
      const r = el('label', 'wdb-check');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = !!on;
      box.addEventListener('change', () => set(box.checked));
      r.append(box, el('span', null, label));
      if (title) r.title = title;
      return r;
    }

    function pagesRows(body, p) {
      const pages = p.pages || [];
      const editing = Math.min(pages.length - 1, (b.editPage && b.editPage[p.id]) || 0);
      body.append(row(t('builderEditPage'), segs(pages.map((pg, i) => [i, pg.name || String(i + 1)]), editing, i => showEditPage(p, i)), t('builderEditPageHint')));
      body.append(el('h4', 'wdb-h4', t('builderPageList')));
      pages.forEach((pg, i) => {
        const line = el('div', 'wdb-ref');
        const drop = button('wd-icon small', '', () => change(() => {
          // Its components move to the page before it.
          p.pages.splice(i, 1);
          for (const k of p.parts || []) if ((k.page || 0) >= i && (k.page || 0) > 0) k.page = (k.page || 0) - 1;
          if (b.editPage) b.editPage[p.id] = 0;
        }), t('remove'));
        drop.append(icon('close'));
        drop.disabled = pages.length <= 1;
        line.append(el('span', 'wdb-ref-key', String(i + 1)), textInput(pg.name, v => change(() => { pg.name = v.trim().slice(0, 24); }, { preview: false }), { placeholder: t('builderPageN', { n: i + 1 }) }), drop);
        body.append(line);
      });
      const add = addButton(t('builderAddPage'), () => change(() => { p.pages = [...pages, { name: '' }]; }, { preview: false }));
      add.disabled = pages.length >= MAX_PAGES;
      body.append(add);
      const states = everyPart().filter(x => x.kind === 'state');
      const navs = [['tabs', t('builderNav_tabs')], ['dots', t('builderNav_dots')]];
      if (states.length) navs.push(['state', t('builderNav_state')]);
      body.append(bolt(row(t('builderNav'), segs(navs, p.nav || 'tabs', v => change(() => {
        p.nav = v;
        if (v === 'state' && !p.pageBy) p.pageBy = { part: states[0].id };
        if (v !== 'state') delete p.pageBy;
      }, { preview: false }))), p, 'page'));
      if (p.nav === 'state' && states.length) {
        body.append(row(t('builderPageBy'), selectOf(states.map(x => [x.id, partTitle(x)]), p.pageBy && p.pageBy.part, v => change(() => { p.pageBy = { part: v }; }, { preview: false })), t('builderPageByHint')));
      }
    }

    function stateRows(body, p) {
      body.append(row(t('builderStateType'), segs([['toggle', t('builderState_toggle')], ['choice', t('builderState_choice')]], p.stateType || 'toggle', v => change(() => {
        p.stateType = v;
        if (v === 'choice') { p.choices = p.choices && p.choices.length ? p.choices : [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }]; p.initial = p.choices[0].value; } else { delete p.choices; p.initial = 'false'; }
      }, { preview: false }))));
      if (p.stateType === 'choice') {
        choicesRows(body, p);
        body.append(row(t('builderInitial'), selectOf((p.choices || []).map(c => [c.value, c.label || c.value]), p.initial, v => change(() => { p.initial = v; }, { preview: false }))));
      } else {
        body.append(checkRow(t('builderInitialOn'), p.initial === 'true', v => change(() => { p.initial = v ? 'true' : 'false'; }, { preview: false })));
      }
      body.append(el('p', 'wd-hint', t('builderStateHint')));
    }

    /** Any other component's actions when tapped: as a button's, under a heading of their own. */
    function tapRows(body, p) {
      body.append(el('h4', 'wdb-h4', t('builderWhenTapped')));
      actionRows(body, p, true);
    }

    /** A button's actions, in order, and how it's pressed (`tap`: a component's, its press only once it has some). */
    function actionRows(body, p, tap = false) {
      if (!tap || (p.actions || []).length) body.append(row(t('builderPress'), segs([['tap', t('builderPress_tap')], ['confirm', t('builderPress_confirm')], ['long', t('builderPress_long')]], p.press || 'tap', v => change(() => { p.press = v; }, { preview: false }))));
      if (!tap) body.append(el('h4', 'wdb-h4', t('builderActions')));
      const actions = p.actions || [];
      const states = everyPart().filter(x => x.kind === 'state');
      actions.forEach((a, i) => {
        const kinds = ACTION_KINDS.filter(k => k !== 'state' || states.length).map(k => [k, t(`builderAction_${k}`)]);
        const set = next => change(() => { p.actions[i] = { ...a, ...next }; });
        body.append(itemLine(tap ? 'tap' : 'actions', i, {
          key: String(i + 1), ...actionSummary(a), remove: () => change(() => { p.actions.splice(i, 1); if (!p.actions.length) delete p.actions; }),
          fill: (box) => {
            box.append(selectOf(kinds, a.do, v => change(() => {
              p.actions[i] = v === 'state' ? { do: v, part: states[0].id, value: 'toggle' } : v === 'set' || v === 'variable' || v === 'input' ? { do: v, value: '' } : { do: v };
            })));
            if (a.do === 'set') box.append(slotButton(a.slot, item => set({ slot: item.id })));
            if (a.do === 'variable') box.append(listPicker('variable', a.variable, item => set({ variable: item ? item.id : '' })));
            if (a.do === 'flow') box.append(listPicker('flow', a.flowId, item => set({ flowId: item ? item.id : '' })));
            if (a.do === 'dashboard') box.append(selectOf([['', t('choose')], ...wd.dashboards.map(d => [d.id, d.name || t('untitled')])], a.dashboard || '', v => set({ dashboard: v })));
            if (a.do === 'url') {
              box.append(textInput(a.url, v => change(() => { p.actions[i] = { ...p.actions[i], url: v.trim().slice(0, 500) }; }, { preview: false }), { type: 'url', placeholder: 'https://…' }));
              box.append(segs([['same', t('builderUrl_same')], ['new', t('builderUrl_new')]], a.same ? 'same' : 'new', v => change(() => {
                const next = { ...p.actions[i] };
                if (v === 'same') next.same = true; else delete next.same;
                p.actions[i] = next;
              }, { preview: false })));
              box.append(el('p', 'wd-hint', t('builderUrlHint')));
            }
            if (a.do === 'state') box.append(selectOf(states.map(x => [x.id, partTitle(x)]), a.part, v => set({ part: v })));
            if (a.do === 'input') box.append(inputSelect(a.input, id => set({ input: id })));
            if (a.do === 'set' || a.do === 'variable' || a.do === 'state' || a.do === 'input') {
              const percent = a.do === 'set' && isPercent({ slot: a.slot });
              const kept = (v) => { const n = percent ? numOrNull(v) : undefined; return n === undefined ? v.trim().slice(0, 60) : String(keptPercents([n])[0]); };
              box.append(unitField(textInput(actionValue(a), v => change(() => { p.actions[i] = { ...a, value: kept(v) }; }, { preview: false }), { placeholder: t(a.do === 'input' ? 'builderActionInputValue' : 'builderActionValue') }), percent));
            }
          },
        }));
      });
      const add = addButton(t('builderAddAction'), () => change(() => { p.actions = [...actions, { do: 'set', value: 'toggle' }]; openItem(tap ? 'tap' : 'actions', actions.length); }));
      add.disabled = actions.length >= MAX_ACTIONS;
      body.append(add);
      // A tap's hint once there's something it does; a button's always (it needs the key).
      if (!tap || actions.length) body.append(el('p', 'wd-hint', t(tap ? 'builderWhenTappedHint' : 'builderActionsHint')));
    }

    // The colours a ring, segment or series gets without one of its own (the widget's defaults).
    const RING_COLOURS = ['blue', 'green', 'orange'];
    const SEGMENT_COLOURS = ['blue', 'green', 'orange', 'purple', 'teal', 'pink'];
    const SERIES_COLOURS = ['blue', 'red', 'orange', 'yellow', 'green', 'purple'];
    /** An item's colour as its key: a dot in the palette's colour (as the preview's Muted or Vivid) or its own. */
    function swatchKey(colour) {
      const dot = el('span', `wk wdb-item-swatch${b.vivid ? ' wk-deep' : ''}`);
      if (colour) dot.style.setProperty('--sw', /^#/.test(colour) ? colour : `var(--wk-${colour})`);
      return dot;
    }

    /** An action's value as shown: a number for a per cent in per cent. */
    function actionValue(a) {
      const n = a.do === 'set' && isPercent({ slot: a.slot }) ? numOrNull(a.value) : undefined;
      return n === undefined ? a.value : asPercents([n])[0];
    }
    /** An action's line: what it does, on what, and to which value. */
    function actionSummary(a) {
      let sub = '';
      if (a.do === 'set') { const info = a.slot && slotInfo(a.slot); sub = info && info.device ? [info.device, info.title].filter(Boolean).join(' · ') : ''; }
      if (a.do === 'variable') { const v = a.variable && b.state && b.state.variables && b.state.variables[a.variable]; sub = v ? v.name : ''; }
      if (a.do === 'flow') { const f = a.flowId && b.state && b.state.flows && b.state.flows[a.flowId]; sub = f ? f.name : ''; }
      if (a.do === 'dashboard') { const d = wd.dashboards.find(x => x.id === a.dashboard); sub = d ? d.name || t('untitled') : ''; }
      if (a.do === 'url') { try { sub = a.url ? new URL(a.url).host : ''; } catch (e) { sub = ''; } }
      if (a.do === 'state') { const x = everyPart().find(c => c.id === a.part); sub = x ? partTitle(x) : ''; }
      if (a.do === 'input') { const x = a.input && inputById(a.input); sub = x ? x.name : ''; }
      return { title: t(`builderAction_${a.do}`), sub, value: a.value ? `→ ${actionValue(a)}${typeof actionValue(a) === 'number' ? ' %' : ''}` : null };
    }

    function imageRows(body, p) {
      const src = p.image || { kind: 'url', url: '' };
      body.append(row(t('builderImageFrom'), segs([['url', t('builderImage_url')], ['device', t('builderImage_device')]], src.kind, v => change(() => {
        p.image = v === 'url' ? { kind: 'url', url: '' } : { kind: 'device', device: '' };
        p.refresh = v === 'url' ? 0 : 5;
      }))));
      if (src.kind === 'url') {
        body.append(row(t('builderImageUrl'), textInput(src.url, v => change(() => { p.image = { kind: 'url', url: v.trim().slice(0, 500) }; }), { type: 'url', placeholder: 'https://…' }), t('builderImageUrlHint')));
      } else {
        body.append(row(t('builderImage_device'), listPicker('image', src.device, item => change(() => {
          if (item) (b.imageNames || (b.imageNames = {}))[item.id] = item.name;
          p.image = { kind: 'device', device: item ? item.id : '' };
        }))));
      }
      // A device's picture, or a web address's (a camera's still) read again.
      body.append(row(t('builderRefresh'), selectOf([['0', t('builderRefreshNever')], ...[1, 5, 15, 60].map(m => [String(m), t('builderEveryMin', { n: m })])], String(p.refresh != null ? p.refresh : src.kind === 'url' ? 0 : 5), v => change(() => { p.refresh = Number(v); }, { preview: false }))));
      body.append(row(t('builderFit'), segs([['cover', t('builderFit_cover')], ['contain', t('builderFit_contain')]], p.fit || 'cover', v => change(() => { p.fit = v; }, { preview: false }))));
    }

    function ringRows(body, p) {
      const rings = p.rings || [];
      body.append(el('h4', 'wdb-h4', t('builderRings')));
      rings.forEach((r, i) => {
        body.append(itemLine('rings', i, {
          key: swatchKey(r.color || RING_COLOURS[i]), ...sourceSummary(r.src), remove: () => change(() => { p.rings.splice(i, 1); }),
          fill: (box) => {
            box.append(sourcePicker(r.src, src => change(() => { p.rings[i] = { ...r, src }; }), { self: p.id }),
              colourPicker(r.color, v => change(() => { r.color = v || null; }, { preview: false }), { none: t('builderAuto') }));
            const two = el('div', 'wdb-two');
            two.append(...['min', 'max'].map(key => rangeInput(r, key, isPercent(r.src), { placeholder: `${t(key === 'min' ? 'builderMin' : 'builderMax')} · ${t('builderAuto')}` })));
            box.append(two);
          },
        }));
      });
      const add = addButton(t('builderAddRing'), () => change(() => { p.rings = [...rings, { src: { slot: '' }, color: null }]; openItem('rings', rings.length); }));
      add.disabled = rings.length >= MAX_RINGS;
      body.append(add, el('p', 'wd-hint', t('builderRingsHint')));
      body.append(el('h4', 'wdb-h4', t('builderGroup_show')));
      body.append(row(t('builderRingMiddle'), segs([['value', t('builderRingMiddle_value')], ['icon', t('builderIcon')], ['none', t('builderNone')]], p.center || 'value', v => change(() => { p.center = v; }, { preview: false }))));
    }

    /** A repeater: which devices (a capability, a room), which of them show, and how. */
    function repeatRows(body, p) {
      const { caps, zones } = capsAndZones();
      // Its items: devices with a capability, or a JSON feed's list (2026-12-15).
      body.append(row(t('builderItemsFrom'), segs([['devices', t('builderItemsFrom_devices')], ['feed', t('builderItemsFrom_feed')]], p.feed ? 'feed' : 'devices', v => change(() => {
        if (v === 'feed') { p.feed = p.feed || (feeds()[0] || {}).id || ''; p.path = p.path || ''; p.namePath = p.namePath || ''; p.valuePath = p.valuePath || ''; delete p.capability; delete p.zone; delete p.control; }
        else { delete p.feed; delete p.path; delete p.namePath; delete p.valuePath; }
      }))));
      if (p.feed !== undefined) {
        feedListRows(body, p, true);
        repeatLookRows(body, p);
        return;
      }
      body.append(row(t('builderRepeatCap'), selectOf([['', t('choose')], ...caps], p.capability || '', v => change(() => { if (v) p.capability = v; else delete p.capability; })), t('builderRepeatCapHint')));
      body.append(row(t('builderRepeatZone'), selectOf([['', t('builderEverywhere')], ...zones], p.zone || '', v => change(() => { if (v) p.zone = v; else delete p.zone; }))));
      body.append(checkRow(t('builderRepeatOnly'), !!p.test, v => change(() => { if (v) p.test = { op: 'is', value: 'on' }; else delete p.test; }, { preview: false })));
      if (p.test) {
        const two = el('div', 'wdb-two');
        two.append(selectOf(RULE_OPS.map(o => [o, t(`builderOp_${o}`)]), p.test.op, v => change(() => { p.test = { ...p.test, op: v }; if (v !== 'between') delete p.test.to; })),
          ...testValues(p.test, next => change(() => { p.test = next; }, { preview: false }), itemsPercent(p)));
        body.append(two);
      }
      repeatLookRows(body, p);
    }

    /** A List's test, order, limit, look and empty text: the same for devices and a feed's items. */
    function repeatLookRows(body, p) {
      if (p.feed !== undefined) {
        body.append(checkRow(t('builderRepeatOnly'), !!p.test, v => change(() => { if (v) p.test = { op: 'is', value: 'on' }; else delete p.test; }, { preview: false })));
        if (p.test) {
          const two = el('div', 'wdb-two');
          two.append(selectOf(RULE_OPS.map(o => [o, t(`builderOp_${o}`)]), p.test.op, v => change(() => { p.test = { ...p.test, op: v }; if (v !== 'between') delete p.test.to; })),
            ...testValues(p.test, next => change(() => { p.test = next; }, { preview: false })));
          body.append(two);
        }
      }
      body.append(row(t('builderRepeatSort'), segs([['name', t(p.feed ? 'builderSort_feed' : 'builderSort_name')], ['up', t('builderSort_up')], ['down', t('builderSort_down')]], p.sort || 'name', v => change(() => { p.sort = v; }, { preview: false }))));
      body.append(row(t('builderRepeatLimit'), textInput(p.limit, v => change(() => { const n = Math.round(Number(v)); if (String(v).trim() && Number.isFinite(n) && n >= 1) p.limit = Math.min(24, n); else delete p.limit; }, { preview: false }), { type: 'number', placeholder: t('builderAuto') })));
      body.append(row(t('builderItemStyle'), segs([['row', t('builderItem_row')], ['tile', t('builderItem_tile')]], p.itemStyle || 'row', v => change(() => { p.itemStyle = v; }, { preview: false }))));
      body.append(row(t('builderColumns'), segs([1, 2, 3, 4].map(n => [n, String(n)]), p.columns || 1, v => change(() => { p.columns = v; }, { preview: false }))));
      if (p.feed === undefined) body.append(checkRow(t('builderRepeatControl'), p.control, v => change(() => { if (v) p.control = true; else delete p.control; }, { preview: false }), t('builderRepeatControlHint')));
      body.append(row(t('builderRepeatEmpty'), textInput(p.text, v => change(() => { p.text = v.slice(0, 200); }, { preview: false }), { placeholder: t('builderRepeatEmptyHint') })));
      if (p.feed === undefined) body.append(el('p', 'wd-hint', t('builderRepeatHint')));
    }

    /**
     * A List's or Repeater's JSON feed and the list in it (picked from the feed's tree); a List's name and value paths
     * within each item too (`names`).
     */
    function feedListRows(body, p, names) {
      if (!feeds().length) body.append(el('p', 'wd-hint wdb-note', t('builderFeedNone')));
      body.append(row(t('builderFeed'), selectOf([['', t('choose')], ...feeds().map(f => [f.id, f.name])], p.feed || '', v => change(() => { p.feed = v; }))));
      body.append(row(t('builderFeedList'), pathField(p.path, v => change(() => { p.path = v; }), () => p.feed && pickFeedPath(p.feed, { lists: true, current: p.path }).then((v) => { if (v !== null) change(() => { p.path = v; }); })), t('builderFeedListHint')));
      if (!names) return;
      const within = which => () => p.feed && pickFeedPath(p.feed, { base: p.path || '', current: p[which] }).then((v) => { if (v !== null) change(() => { p[which] = v; }); });
      body.append(row(t('builderFeedItemName'), pathField(p.namePath, v => change(() => { p.namePath = v; }), within('namePath'))));
      body.append(row(t('builderFeedItemValue'), pathField(p.valuePath, v => change(() => { p.valuePath = v; }), within('valuePath')), t('builderFeedItemHint')));
    }

    function segmentRows(body, p) {
      const list = p.segments || [];
      body.append(el('h4', 'wdb-h4', t('builderSegments')));
      list.forEach((x, i) => {
        const sum = sourceSummary(x.src);
        body.append(itemLine('segments', i, {
          key: swatchKey(x.color || SEGMENT_COLOURS[i]), title: x.label || sum.title, sub: x.label ? [sum.title, sum.sub].filter(Boolean).join(' · ') : sum.sub, value: sum.value,
          remove: () => change(() => { p.segments.splice(i, 1); }),
          fill: (box) => {
            box.append(row(t('builderLabel'), textInput(x.label, v => change(() => { x.label = v.trim().slice(0, 24); }, { preview: false }), { placeholder: sum.title })),
              colourPicker(x.color, v => change(() => { x.color = v || null; }, { preview: false }), { none: t('builderAuto') }),
              sourcePicker(x.src, src => change(() => { p.segments[i] = { ...x, src }; }), { self: p.id }));
          },
        }));
      });
      const add = addButton(t('builderAddSegment'), () => change(() => { p.segments = [...list, { src: { slot: '' }, color: null, label: '' }]; openItem('segments', list.length); }));
      add.disabled = list.length >= MAX_SEGMENTS;
      body.append(add, el('p', 'wd-hint', t('builderSegmentsHint')));
      body.append(el('h4', 'wdb-h4', t('builderGroup_show')));
      body.append(row(t('builderBarStyle'), segs([['bar', t('builderBarStyle_bar')], ['donut', t('builderBarStyle_donut')]], p.barStyle || 'bar', v => change(() => { p.barStyle = v; }, { preview: false }))));
      body.append(row(t('builderScale'), segs([['sum', t('builderScale_sum')], ['max', t('builderScale_max')]], p.scale || 'sum', v => change(() => { p.scale = v; if (v === 'max' && !p.max) p.max = 100; }, { preview: false }))));
      if (p.scale === 'max') body.append(row(t('builderMax'), textInput(p.max, v => change(() => { const n = numOrNull(v); p.max = n && n > 0 ? n : 100; }, { preview: false }), { type: 'number' })));
      body.append(row(t('builderUnits'), textInput(p.units, v => change(() => { p.units = v.trim().slice(0, 12); }, { preview: false }), { placeholder: t('builderAuto') })));
      // A donut has its list beside it only where it's wide (the widget's `size.wide`): say so where it isn't.
      const box = parentOf(p.id);
      const wide = !box ? p.at.w >= 3 : box.mode === 'free' ? p.at.w >= 60 : p.at.w >= 8;
      const hidden = p.barStyle === 'donut' && !wide && p.legend !== false;
      body.append(checkRow(t('builderLegend'), p.legend !== false, v => change(() => { p.legend = v; }, { preview: false }), hidden ? t('builderLegendDonutHint') : undefined));
    }


    /** A Chart's series (each a device value and its colour), its span, lines or bars, its scale and its edges. */
    function chartRows(body, p) {
      const list = p.series || [];
      body.append(el('h4', 'wdb-h4', t('builderSeries')));
      list.forEach((x, i) => {
        const sum = sourceSummary({ slot: x.slot });
        body.append(itemLine('series', i, {
          key: swatchKey(x.color || SERIES_COLOURS[i]), title: x.title || sum.title, sub: x.title ? [sum.title, sum.sub].filter(Boolean).join(' · ') : sum.sub, value: sum.value,
          remove: () => change(() => { p.series.splice(i, 1); }),
          fill: (box) => {
            box.append(slotButton(x.slot, item => change(() => { p.series[i] = { ...x, slot: item.id }; })),
              row(t('builderSeriesTitle'), textInput(x.title, v => change(() => { const s2 = v.trim().slice(0, 24); if (s2) x.title = s2; else delete x.title; }, { preview: false }), { placeholder: t('builderAuto') })),
              colourPicker(x.color, v => change(() => { x.color = v || null; }, { preview: false }), { none: t('builderAuto') }));
          },
        }));
      });
      const add = addButton(t('builderAddSeries'), async () => {
        try {
          const devices = await wd.valueDevices('values');
          wd.chooseValue(devices, null, item => change(() => { p.series = [...(p.series || []), { slot: item.id, color: null }]; }));
        } catch (err) { failed(err); }
      });
      add.disabled = list.length >= MAX_SERIES;
      body.append(add);
      body.append(el('h4', 'wdb-h4', t('builderGroup_show')));
      spanRows(body, p);
      // Chart · Basic's options.
      const quiet = fn => change(fn, { preview: false });
      body.append(row(t('builderChartStyle'), segs([['area', t('builderChart_area')], ['line', t('builderChart_line')], ['bars', t('builderChart_bars')]], p.chartStyle || 'area', v => quiet(() => { p.chartStyle = v; }))));
      body.append(row(t('builderChartScale'), segs([['fit', t('builderChartScale_fit')], ['zero', t('builderChartScale_zero')]], p.chartScale || 'fit', v => quiet(() => { if (v === 'zero') p.chartScale = v; else delete p.chartScale; }))));
      body.append(row(t('builderChartLegend'), segs([['above', t('builderChartLegend_above')], ['below', t('builderChartLegend_below')], ['hidden', t('builderChartLegend_hidden')]], p.chartLegend || 'above', v => quiet(() => { p.chartLegend = v; }))));
      body.append(checkRow(t('builderHeader'), p.header, v => quiet(() => { if (v) p.header = true; else delete p.header; })));
      body.append(checkRow(t('builderSmooth'), p.smooth, v => quiet(() => { if (v) p.smooth = true; else delete p.smooth; })));
      body.append(checkRow(t('builderNegative'), p.negative, v => quiet(() => { if (v) p.negative = true; else delete p.negative; })));
      body.append(checkRow(t('builderAxis'), p.axis !== false, v => quiet(() => { p.axis = v; })));
    }

    /**
     * A Repeater: the ready-made component it repeats, and its devices (picked, or every one with a capability in a
     * room), each filling in the component's values of *the widget's device*.
     */
    function eachRows(body, p) {
      const ready = designs().filter(d => d.ready);
      if (!ready.length) body.append(el('p', 'wd-hint wdb-note', t('builderEachNoReady')));
      body.append(row(t('builderEachReady'), selectOf([['', t('choose')], ...ready.map(d => [d.id, d.name || t('untitled')])], p.ready || '', v => change(() => { if (v) p.ready = v; else delete p.ready; })), t('builderEachReadyHint')));
      const byCap = !!p.capability;
      const byFeed = p.feed !== undefined;
      body.append(row(t('builderEachDevices'), segs([['pick', t('builderEach_pick')], ['cap', t('builderEach_cap')], ['feed', t('builderEach_feed')]], byFeed ? 'feed' : byCap ? 'cap' : 'pick', v => change(() => {
        delete p.feed; delete p.path;
        if (v === 'cap') { delete p.devices; p.capability = p.capability || 'onoff'; } else if (v === 'feed') { delete p.devices; delete p.capability; delete p.zone; delete p.sort; p.feed = (feeds()[0] || {}).id || ''; p.path = ''; } else { delete p.capability; delete p.zone; delete p.sort; p.devices = p.devices || []; }
      }))));
      if (byFeed) {
        feedListRows(body, p, false);
        body.append(el('p', 'wd-hint', t('builderFeedEachHint')));
      } else if (byCap) {
        const { caps, zones } = capsAndZones();
        body.append(row(t('builderRepeatCap'), selectOf([['', t('choose')], ...caps], p.capability || '', v => change(() => { if (v) p.capability = v; else delete p.capability; }))));
        body.append(row(t('builderRepeatZone'), selectOf([['', t('builderEverywhere')], ...zones], p.zone || '', v => change(() => { if (v) p.zone = v; else delete p.zone; }))));
        // By the capability's value, as a List's: the limit then keeps the lowest or highest.
        body.append(row(t('builderRepeatSort'), segs([['name', t('builderSort_name')], ['up', t('builderSort_up')], ['down', t('builderSort_down')]], p.sort || 'name', v => change(() => { if (v === 'name') delete p.sort; else p.sort = v; }))));
      } else {
        const names = (p.devices || []).map(id => ((b.devices || []).find(d => d.id === id) || {}).name || id);
        const pick = button('wd-btn wd-choice', names.length ? names.join(', ') : t('chooseDevices'), async () => {
          try {
            const items = await request('GET', '/web/devices?type=custom');
            wd.chooseDevices({ devices: { singular: false } }, items, p.devices || [], ids => change(() => { p.devices = ids.slice(0, MAX_EACH); }));
          } catch (err) { failed(err); }
        });
        body.append(row(t('devices'), pick));
      }
      body.append(row(t('builderColumns'), segs([1, 2, 3, 4].map(n => [n, String(n)]), p.columns || 1, v => change(() => { p.columns = v; }, { preview: false }))));
      body.append(row(t('builderRepeatLimit'), textInput(p.limit, v => change(() => { const n = Math.round(Number(v)); if (String(v).trim() && Number.isFinite(n) && n >= 1) p.limit = Math.min(MAX_EACH, n); else delete p.limit; }), { type: 'number', placeholder: t('builderAuto') })));
    }

    /** The capabilities and rooms of the value picker's devices, by title (apps' logs left out). */
    function capsAndZones() {
      const caps = new Map();
      const zones = new Map();
      for (const d of b.devices || []) {
        if (d.id === 'log') continue;
        for (const c of d.caps) if (!caps.has(c.id)) caps.set(c.id, c.title || c.id);
        if (d.zone && d.zone.id) zones.set(d.zone.id, d.zone.name);
      }
      const byTitle = m => [...m].sort((x, y) => String(x[1]).localeCompare(String(y[1])));
      return { caps: byTitle(caps).map(([id, title]) => [id, `${title} (${id})`]), zones: byTitle(zones) };
    }

    /** An *Add …* button: quiet, with a plus, at the start of its line under what it adds to. */
    function addButton(label, fn) {
      const x = button('wd-btn quiet small wdb-add', '', fn);
      x.append(icon('plus'), el('span', null, label));
      return x;
    }

    /** A Line's direction. Its form is the component (Rectangle, Circle, Line), not a setting (the user, 2026-11-27). */
    function shapeRows(body, p) {
      if (p.shape === 'line') body.append(row(t('builderDirection'), segs([['horizontal', t('builderHorizontal')], ['vertical', t('builderVertical')]], p.dir || 'horizontal', v => change(() => { p.dir = v; }, { preview: false }))));
    }

    /** A test's or a rule's value: one field, or for `between` two (from, to); `percent`: of a per cent. */
    function testValues(test, put, percent = false, example = '') {
      const [value, to] = testShown(test, percent);
      const set = (key, v) => {
        const next = { value, to, [key]: v.slice(0, 60) };
        if (percent) {
          const kept = keptPercents([numOrNull(next.value), numOrNull(next.to)]);
          if (kept[0] !== undefined) next.value = String(kept[0]);
          if (kept[1] !== undefined) next.to = String(kept[1]);
        }
        put({ ...test, value: next.value, ...(test.op === 'between' ? { to: next.to } : {}) });
      };
      const from = unitField(textInput(value, v => set('value', v), { placeholder: test.op === 'between' ? t('builderMin') : example || t('builderRuleValue') }), percent);
      if (test.op !== 'between') return [from];
      return [from, unitField(textInput(to, v => set('to', v), { placeholder: t('builderMax') }), percent)];
    }

    function calcRows(body, p) {
      body.append(row(t('builderCalc'), selectOf(CALC_OPS.map(o => [o, t(`builderCalc_${o}`)]), p.op || 'sum', v => change(() => {
        p.op = v;
        if (v === 'count' && !p.test) p.test = { op: 'is', value: 'on' };
        if (v === 'formula' && p.formula == null) p.formula = '';
        if (v === 'change' && !p.span) p.span = '1h';
      }))));
      // A change (Trend's) and minutes since a change read their first value only.
      if (p.op === 'change') {
        body.append(el('h4', 'wdb-h4', t('builderTrendSpan')));
        spanRows(body, p, 'span', '1h');
        body.append(checkRow(t('builderPercent'), p.percent, v => change(() => { if (v) p.percent = true; else delete p.percent; }, { preview: false })));
        body.append(el('p', 'wd-hint', t('builderTrendHint')));
      }
      if (p.op === 'since') body.append(el('p', 'wd-hint', t('builderSinceHint')));
      body.append(el('h4', 'wdb-h4', t('builderInputs')));
      const inputs = p.inputs || [];
      inputs.forEach((src, i) => {
        body.append(itemLine('inputs', i, {
          key: p.op === 'formula' ? INPUT_NAMES[i] : String(i + 1), ...sourceSummary(src), remove: () => change(() => { p.inputs.splice(i, 1); }),
          fill: box => box.append(sourcePicker(src, next => change(() => { p.inputs[i] = next; }), { calc: false })),
        }));
      });
      const add = addButton(t('builderAddInput'), () => change(() => { p.inputs = [...inputs, { slot: '' }]; openItem('inputs', inputs.length); }));
      add.disabled = inputs.length >= MAX_INPUTS;
      body.append(add);
      if (p.op === 'count') {
        const test = p.test || { op: 'is', value: 'on' };
        const line = el('div', 'wdb-two');
        line.append(selectOf(RULE_OPS.map(o => [o, t(`builderOp_${o}`)]), test.op, v => change(() => { p.test = { ...test, op: v }; if (v !== 'between') delete p.test.to; })),
          ...testValues(test, next => change(() => { p.test = next; }, { preview: false }), inputs.some(isPercent)));
        body.append(row(t('builderCountWhen'), line));
      }
      if (p.op === 'formula') {
        const win = b.frame && b.frame.contentWindow;
        const bad = !!(p.formula && win && win.customFormula && !win.customFormula(p.formula));
        body.append(row(t('builderFormula'), textInput(p.formula, v => change(() => { p.formula = v.slice(0, 120); }, { preview: false }), { placeholder: '(a + b) / 2' }), bad ? t('builderFormulaBad') : t('builderFormulaHint')));
      }
      const two = el('div', 'wdb-two');
      two.append(row(t('builderUnits'), textInput(p.units, v => change(() => { p.units = v.trim().slice(0, 12); }, { preview: false }), { placeholder: t('builderAuto') })),
        row(t('builderDecimals'), selectOf([['', t('builderAuto')], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], p.decimals == null ? '' : String(p.decimals), v => change(() => { if (v === '') delete p.decimals; else p.decimals = Number(v); }, { preview: false }))));
      body.append(two);
      body.append(el('p', 'wd-hint', t('builderSourceOnlyHint')));
    }


    const clampTo = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

    /**
     * The Style tab: how it looks, not what it shows (that's Settings). Its background (a tile, a plain pill or none,
     * and a container's colour or gradient), its colours (an accent, a shape's fill, the text's), the text's size, weight
     * and alignment, its icon, the parts shown, and a shape's or a bar's measures.
     */
    /** *Shown: Always*, with a ⚡ for a yes/no Flow input that hides it while it's No. */
    function shownRow(p) {
      return bolt(row(t('builderShown'), el('span', 'wdb-value', t('builderShownAlways'))), p, 'shown');
    }

    function lookTab(body, p) {
      const quiet = fn => change(fn, { preview: false });
      // Always shown, unless a yes/no Flow input says no (its rules may still hide it).
      body.append(shownRow(p));
      // Background: a calculated value has none; a shape is its own.
      if (p.kind !== 'shape') {
        const style = ['tile', 'pill', 'none', 'postit'].includes(p.style) && (p.style !== 'postit' || p.kind === 'text') ? p.style : (p.tile === false || ['text', 'icon', 'html', 'sparkline', 'arc', 'bar', 'each'].includes(p.kind) ? 'none' : 'tile');
        // A Text may also be Notes' Post-it.
        const styles = [['tile', t('builderStyleTile')], ['pill', t('builderStylePill')], ['none', t('builderStyleNone')], ...(p.kind === 'text' ? [['postit', t('builderStylePostit')]] : [])];
        body.append(row(t('builderStyle'), segs(styles, style, v => quiet(() => { p.style = v; delete p.tile; })), t(p.kind === 'container' && style !== 'tile' ? `builderBoxStyleHint_${style}` : `builderStyleHint_${style}`)));
        // A Post-it's paper, in the palette's colours (yellow without one).
        if (p.kind === 'text' && style === 'postit') body.append(row(t('builderPaper'), colourPicker(p.color, v => quiet(() => { p.color = v; }), { none: t('builderAuto') })));
      }
      if (p.kind === 'container') backgroundRows(body, p, t('builderFill'), t('builderNone'));
      if (p.kind === 'shape') {
        // A shape's fill: a colour (the palette's or its own), or a gradient.
        const bg = p.background || { kind: 'none' };
        const gradient = bg.kind === 'gradient';
        body.append(bolt(row(t('builderFill'), segs([['color', t('builderColour')], ['gradient', t('builderGradient')]], gradient ? 'gradient' : 'color', v => quiet(() => {
          if (v === 'gradient') p.background = { kind: 'gradient', from: (bg.kind === 'color' && bg.from) || p.color || 'blue', to: 'purple', angle: 135 };
          else { p.background = { kind: 'none' }; if (bg.kind !== 'none' && !p.color) p.color = bg.from; }
        }))), p, 'fill'));
        if (gradient) backgroundRows(body, p, null, null);
        else body.append(colourPicker(p.color || (bg.kind === 'color' ? bg.from : null), v => quiet(() => { p.color = v; p.background = { kind: 'none' }; }), { none: t('builderShapeGrey') }));
        const two = el('div', 'wdb-two');
        two.append(row(t('builderOpacity'), textInput(p.opacity != null ? p.opacity : 100, v => quiet(() => { p.opacity = v.trim() ? clampTo(v, 0, 100, 100) : 100; }), { type: 'number' })));
        if ((p.shape || 'rect') === 'rect') two.append(row(t('builderRadius'), textInput(p.radius != null ? p.radius : 10, v => quiet(() => { p.radius = clampTo(v, 0, 32, 10); }), { type: 'number' })));
        if (p.shape === 'line') two.append(row(t('builderThickness'), textInput(p.thickness || 2, v => quiet(() => { p.thickness = clampTo(v, 1, 8, 2); }), { type: 'number' })));
        body.append(two);
      }
      // An Arc or Bar coloured by level takes its colours from the level, so its own colour would do nothing.
      if (ACCENT_KINDS.includes(p.kind) && (p.kind === 'arc' || p.kind === 'bar') && p.zones) {
        body.append(row(t('builderColour'), el('p', 'wd-hint', t('builderZonesColourHint'))));
      } else if (ACCENT_KINDS.includes(p.kind)) {
        body.append(bolt(row(t('builderColour'), colourPicker(p.color, v => quiet(() => { p.color = v; })), t('builderColourHint')), p, 'color'));
      }
      if (SCALE_KINDS.includes(p.kind) && !p.zones) colorByRows(body, p);
      if (TEXT_KINDS.includes(p.kind)) {
        body.append(bolt(row(t('builderTextColour'), colourPicker(p.textColor, v => quiet(() => { if (v) p.textColor = v; else delete p.textColor; }), { none: t('builderAuto') }), t('builderTextColourHint')), p, 'textColor'));
      }
      if (p.kind === 'text') {
        // Notes' sizes, and Big.
        const size = ({ body: 'small', heading: 'default' })[p.size] || p.size || 'small';
        body.append(row(t('builderSize'), segs([['display', t('builderSizeDisplay')], ['large', t('builderSizeLarge')], ['default', t('builderSizeDefault')], ['small', t('builderSmall')]], size, v => quiet(() => { p.size = v; }))));
        body.append(row(t('builderWeight'), segs([['', t('builderAuto')], ['regular', t('builderWeight_regular')], ['medium', t('builderWeight_medium')], ['bold', t('builderWeight_bold')]], p.weight || '', v => quiet(() => { if (v) p.weight = v; else delete p.weight; }))));
        body.append(row(t('builderAlign'), segs([['left', t('builderLeft')], ['center', t('builderCenter')], ['right', t('builderRight')]], p.align || 'left', v => quiet(() => { p.align = v; }))));
        // Notes' *Long text*; a Post-it shows three lines.
        if (p.style !== 'postit') body.append(row(t('builderOverflow'), segs([['ellipsis', t('builderOverflow_ellipsis')], ['scroll', t('builderOverflow_scroll')], ['wrap', t('builderOverflow_wrap')]], p.overflow || 'wrap', v => quiet(() => { if (v === 'wrap') delete p.overflow; else p.overflow = v; }))));
        body.append(checkRow(t('builderTextMuted'), p.muted, v => quiet(() => { if (v) p.muted = true; else delete p.muted; })));
      }
      // Quick Actions' *Active tile style*.
      if (p.kind === 'switch') body.append(row(t('builderActive'), segs([['tint', t('builderActive_tint')], ['lighter', t('builderActive_lighter')]], p.active || 'tint', v => quiet(() => { if (v === 'lighter') p.active = v; else delete p.active; }))));
      if (p.kind === 'arc' || p.kind === 'bar') {
        const thick = p.kind === 'arc' ? 12 : 6;
        body.append(row(t('builderThickness'), textInput(p.thickness || thick, v => quiet(() => { p.thickness = clampTo(v, 2, 24, thick); }), { type: 'number' })));
      }
      if (drawsIcon(p)) lookIcon(body, p);
      // The device's own icon, as the Homey app shows it: a switch's or icon's value's device, or each List item's.
      if (p.kind === 'repeat' || ((p.kind === 'switch' || p.kind === 'icon') && p.slot)) {
        body.append(checkRow(t('builderDeviceIcon'), p.deviceIcon, v => change(() => { if (v) p.deviceIcon = true; else delete p.deviceIcon; }), t(p.kind === 'repeat' ? 'builderDeviceIconItemsHint' : 'builderDeviceIconHint')));
      }
      // Under the icon, as it's its size (beside the colours it read as a fill colour; the user, 2026-11-25).
      if (p.kind === 'icon') body.append(checkRow(t('builderIconGrow'), p.grow, v => quiet(() => { if (v) p.grow = true; else delete p.grow; }), t('builderIconGrowHint')));
      if (ELEMENTS[p.kind]) {
        body.append(el('h4', 'wdb-h4', t('builderShowParts')));
        for (const e of ELEMENTS[p.kind]) {
          body.append(checkLine(t(`builderEl_${e}`), !(p.hide || []).includes(e), v => quiet(() => {
            const hide = new Set(p.hide || []);
            if (v) hide.delete(e); else hide.add(e);
            if (hide.size) p.hide = ELEMENTS[p.kind].filter(x => hide.has(x)); else delete p.hide;
          })));
        }
      }
    }

    /**
     * A colour: none (`none`'s label; `false` for no such choice), the palette's twelve as Muted or Vivid draws them (as
     * the preview), or one of its own from the browser's colour picker. `set(value)`: a palette name, `#rrggbb` or null;
     * `live(hex)` while the picker is open.
     */
    /** @param {any} value @param {(v: any) => void} set @param {{none?: any, live?: (hex: string) => void}} [o] */
    function colourPicker(value, set, { none = t('builderNoColour'), live = undefined } = {}) {
      const wrap = el('div', `wk wdb-swatches${b.vivid ? ' wk-deep' : ''}`);
      wrap.setAttribute('role', 'radiogroup');
      const custom = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
      const swatch = (id, title, paint, cls = '') => {
        const on = (value || '') === id;
        const x = button(`wdb-swatch${cls}${on ? ' on' : ''}`, '', () => set(id || null), title);
        x.setAttribute('role', 'radio');
        x.setAttribute('aria-checked', String(on));
        if (paint) x.style.setProperty('--sw', paint);
        return x;
      };
      if (none !== false) wrap.append(swatch('', none, '', ' none'));
      for (const c of window.WidgetkeeperKit.COLORS) wrap.append(swatch(c, colourName(c), `var(--wk-${c})`));
      const own = el('label', `wdb-swatch wdb-swatch-own${custom ? ' on' : ''}`);
      own.title = t('builderOwnColour');
      own.setAttribute('aria-label', t('builderOwnColour'));
      if (custom) own.style.setProperty('--sw', value);
      const input = el('input');
      input.type = 'color';
      input.value = custom ? value.toLowerCase() : '#2d4c7a';
      input.addEventListener('input', () => { own.style.setProperty('--sw', input.value); if (live) live(input.value); });
      input.addEventListener('change', () => set(input.value.toLowerCase()));
      own.append(input);
      wrap.append(own);
      return wrap;
    }

    /** The Style tab's icon, for a component that draws one. */
    function lookIcon(body, p) {
      const iconRow = el('div', 'wd-row');
      const current = wd.iconNode(p.icon);
      const pick = button('wd-btn', '', () => wd.pickIcon({ value: p.icon, noneLabel: t('builderNoIcon'), picked: v => change(() => { p.icon = v && !wd.isIconPicture(v) ? v : null; }, { preview: false }) }));
      if (current) pick.append(current);
      pick.append(el('span', null, p.icon ? t('builderChange') : t('builderNoIcon')));
      iconRow.append(pick);
      body.append(bolt(row(t('builderIcon'), iconRow, t('builderIconHint')), p, 'icon'));
    }

    function rulesTab(body, p) {
      const colours = window.WidgetkeeperKit.COLORS;
      // A clock or a date has no value either: like a shape, each rule names the one it checks.
      const valueless = VALUELESS_KINDS.includes(p.kind) && !(p.kind === 'icon' && p.slot);
      body.append(el('p', 'wd-hint', t(valueless ? 'builderRulesOtherHint' : 'builderRulesHint')));
      (p.rules || []).forEach((r, i) => {
        const then = r.look === 'hide' ? 'hide' : r.look === 'same' ? 'same' : 'colour';
        // Its line: the test (Is above 24), on what, and what it does then (a dot and its colour, or Hide it).
        const test = testText(r, isPercent(r.of || ownSource(p)));
        const of = r.of ? sourceSummary(r.of).title : t('builderRuleOfSelf');
        const look = el('span', 'wdb-item-look');
        if (then === 'colour') look.append(swatchKey(r.look), colourName(r.look) || '');
        else look.append(t(then === 'hide' ? 'builderHide' : 'builderKeepColour'));
        body.append(itemLine('rules', i, {
          key: String(i + 1), title: test, sub: of, value: look, remove: () => change(() => { p.rules.splice(i, 1); }, { preview: false }),
          fill: (box) => {
            if (!valueless) {
              box.append(row(t('builderRulesLead'), selectOf([['self', t('builderRuleOfSelf')], ['other', t('builderRuleOfOther')]], r.of ? 'other' : 'self', v => change(() => {
                if (v === 'self') delete r.of; else r.of = { slot: '' };
              }))));
            }
            if (r.of || valueless) box.append(sourcePicker(r.of, src => change(() => { r.of = src; }), { self: p.id }));
            const line = el('div', 'wdb-rule');
            const op = el('select', 'wd-input');
            for (const o of RULE_OPS) { const opt = el('option', null, t(`builderOp_${o}`)); opt.value = o; opt.selected = r.op === o; op.append(opt); }
            // Between shows a second field: redrawn.
            op.addEventListener('change', () => change(() => { r.op = op.value; if (r.op === 'between') r.to = r.to || ''; else delete r.to; }));
            line.append(op, ...testValues(r, next => change(() => { r.value = next.value; if (r.op === 'between') r.to = next.to || ''; }, { preview: false }), isPercent(r.of || ownSource(p))));
            box.append(line);
            // Then: a colour (the palette's or its own), hidden, or (with an icon) its colour kept.
            const looks = [['colour', t('builderColour')], ...(drawsIcon(p) ? [['same', t('builderKeepColour')]] : []), ['hide', t('builderHide')]];
            box.append(segs(looks, then, v => change(() => { r.look = v === 'colour' ? (colours.includes(r.look) || /^#/.test(r.look) ? r.look : 'red') : v; }, { preview: false })));
            if (then === 'colour') box.append(colourPicker(r.look, v => change(() => { r.look = v || 'red'; }, { preview: false }), { none: false }));
            // And the icon it shows meanwhile, where the component draws one.
            if (r.look !== 'hide' && drawsIcon(p)) {
              const pickIc = button('wd-btn quiet small wdb-rule-icon', '', () => wd.pickIcon({ value: r.icon || null, noneLabel: t('builderNoIcon'), picked: v => change(() => { if (v && !wd.isIconPicture(v)) r.icon = v; else delete r.icon; }, { preview: false }) }));
              const node = r.icon && wd.iconNode(r.icon);
              if (node) pickIc.append(node);
              pickIc.append(el('span', null, r.icon ? t('builderRuleIcon') : t('builderRuleIconNone')));
              box.append(pickIc);
            }
          },
        }));
      });
      if (!(p.rules || []).length) body.append(el('p', 'wd-muted', t('builderNoRules')));
      const add = addButton(t('builderAddRule'), () => change(() => {
        p.rules = [...(p.rules || []), { op: 'above', value: '', look: 'red', ...(valueless ? { of: { slot: '' } } : {}) }];
        openItem('rules', p.rules.length - 1);
      }, { preview: false }));
      add.disabled = (p.rules || []).length >= MAX_RULES;
      body.append(add);
      if (p.kind === 'repeat') itemRulesRows(body, p);
      tryRows(body, p);
    }

    /**
     * A colour scale (`colorBy`): its colour blended along a value's range, from the lowest's colour to the highest's
     * (a middle one optional); the value its own (an icon's, bar's, arc's) or another (a shape's and text's always).
     */
    function colorByRows(body, p) {
      body.append(el('h4', 'wdb-h4', t('builderColorBy')));
      const sc = p.colorBy;
      const valueless = p.kind === 'shape' || p.kind === 'text' || (p.kind === 'icon' && !p.slot);
      body.append(checkRow(t('builderColorBy'), !!sc, v => change(() => {
        if (v) p.colorBy = { stops: ['blue', 'red'], ...(valueless ? { src: { slot: '' } } : {}) }; else delete p.colorBy;
      }), t('builderColorByHint')));
      if (!sc) return;
      if (!valueless) {
        body.append(row(t('builderRulesLead'), selectOf([['self', t('builderRuleOfSelf')], ['other', t('builderRuleOfOther')]], sc.src ? 'other' : 'self', v => change(() => {
          if (v === 'self') delete sc.src; else sc.src = { slot: '' };
        }))));
      }
      if (sc.src || valueless) body.append(sourcePicker(sc.src, src => change(() => { sc.src = src; }), { self: p.id }));
      const two = el('div', 'wdb-two');
      const end = key => rangeInput(sc, key, isPercent(sc.src || ownSource(p)), { placeholder: t('builderAuto') });
      two.append(row(t('builderMin'), end('min')), row(t('builderMax'), end('max')));
      body.append(two);
      const [low, ...rest] = sc.stops;
      const high = rest[rest.length - 1];
      const mid = rest.length > 1 ? rest[0] : null;
      const put = (l, m, h) => change(() => { sc.stops = [l, ...(m ? [m] : []), h]; }, { preview: false });
      body.append(row(t('builderColorLow'), colourPicker(low, v => put(v || 'blue', mid, high), { none: false })));
      body.append(row(t('builderColorMid'), colourPicker(mid, v => put(low, v, high), { none: t('builderNone') })));
      body.append(row(t('builderColorHigh'), colourPicker(high, v => put(low, mid, v || 'red'), { none: false })));
    }

    /** A List's item colours: each item's own value checked, the first rule that holds colouring it (no other value, no hide). */
    function itemRulesRows(body, p) {
      body.append(el('h4', 'wdb-h4', t('builderItemRules')));
      body.append(el('p', 'wd-hint', t('builderItemRulesHint')));
      const rules = p.itemRules || [];
      rules.forEach((r, i) => {
        const test = testText(r, itemsPercent(p));
        const look = el('span', 'wdb-item-look');
        look.append(swatchKey(r.look), colourName(r.look) || '');
        body.append(itemLine('itemRules', i, {
          key: String(i + 1), title: test, value: look,
          remove: () => change(() => { p.itemRules.splice(i, 1); if (!p.itemRules.length) delete p.itemRules; }, { preview: false }),
          fill: (box) => {
            const line = el('div', 'wdb-rule');
            line.append(selectOf(RULE_OPS.map(o => [o, t(`builderOp_${o}`)]), r.op, v => change(() => { r.op = v; if (v === 'between') r.to = r.to || ''; else delete r.to; })),
              ...testValues(r, next => change(() => { r.value = next.value; if (r.op === 'between') r.to = next.to || ''; }, { preview: false }), itemsPercent(p)));
            box.append(line);
            box.append(colourPicker(r.look, v => change(() => { r.look = v || 'red'; }, { preview: false }), { none: false }));
          },
        }));
      });
      const add = addButton(t('builderAddRule'), () => change(() => {
        p.itemRules = [...rules, { op: 'below', value: '', look: 'red' }];
        openItem('itemRules', rules.length);
      }, { preview: false }));
      add.disabled = rules.length >= MAX_RULES;
      body.append(add);
    }

    // ------------------------------------------------------------ Flow inputs

    /** The Flow inputs (`GET /web/inputs`, kept from the setup and each answer): `{id, name, type, perDevice, reset, value, devices, usedBy}`. */
    const inputs = () => wd.inputs || (wd.inputs = (wd.setup && wd.setup.inputs) || []);
    const inputById = id => inputs().find(x => x.id === id);
    const typeName = type => t(`builderInputType_${type}`);
    /** Each input type's glyph, on its card in the builder home's *Flow inputs*. */
    const INPUT_GLYPHS = { text: 'type', number: 'hash', yesno: 'toggle', color: 'droplet', icon: 'star' };
    /** An input's value as a line: `22.5 kr`, *Yes*, a colour's name; `''` without one. */
    function inputValueText(input, v = input && input.value) {
      if (!v || v.value === undefined || v.value === null) return '';
      if (input.type === 'yesno') return v.value ? t('builderYes') : t('builderNo');
      if (input.type === 'color') return /^#/.test(v.value) ? v.value : colourName(v.value);
      return [String(v.value), v.units].filter(Boolean).join(' ');
    }

    /** Adds or changes an input (`PUT /web/inputs`); the input as kept, or null (a name that's taken says so). */
    async function saveInput(body) {
      try {
        const res = await request('PUT', '/web/inputs', body);
        if (res && res.ok === false) { toast(t('builderInputTaken')); return null; }
        wd.inputs = res.inputs;
        return res.input;
      } catch (err) { failed(err); return null; }
    }
    async function removeInput(id) {
      try {
        const res = await request('DELETE', `/web/inputs/${encodeURIComponent(id)}`);
        wd.inputs = res.inputs;
      } catch (err) { failed(err); }
    }
    /** A name no input has yet: `base`, else `base 2` … */
    function freeInputName(base) {
      const taken = new Set(inputs().map(x => x.name.toLowerCase()));
      if (!taken.has(base.toLowerCase())) return base;
      for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
    }

    /**
     * The ⚡ beside a setting's name (`r`, a row from `row()`): lit while it follows a Flow input, a line under it
     * saying which and its value now; a tap opens the popover to pick one, make one or stop following.
     */
    function bolt(r, p, prop) {
      if (!r || !bindPropsOf(p).includes(prop)) return r;
      const id = p.bind && p.bind[prop];
      const input = id && inputById(id);
      const btn = button(`wdb-bolt${id ? ' on' : ''}`, '', e => { e.preventDefault(); e.stopPropagation(); bindPopover(btn, p, prop); }, t('builderInputBolt'));
      btn.append(icon('bolt'));
      // The setting's name and the ⚡ on one line.
      const label = r.querySelector('.wdb-label');
      const line = el('span', 'wdb-labelline');
      if (label) { label.replaceWith(line); line.append(label, btn); } else { line.append(btn); r.prepend(line); }
      if (id) {
        const now = input && inputValueText(input);
        const follows = el('span', 'wd-hint wdb-follows', input
          ? `${t('builderInputFollows', { name: input.name })} · ${now ? t('builderInputNow', { value: now }) : t('builderInputNoValue')}`
          : t('builderInputGone'));
        r.append(follows);
      }
      return r;
    }

    /** The ⚡'s popover: the inputs of the types this setting takes, a new one, and (while it follows one) its options. */
    function bindPopover(anchor, p, prop) {
      closePopover();
      const types = BIND_TYPES[prop];
      const pop = el('div', 'wdb-pop');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', t('builderInputBolt'));
      const done = () => { closePopover(); redrawInspector(); };
      const bind = id => change(() => {
        const next = { ...(p.bind || {}) };
        if (id) next[prop] = id; else delete next[prop];
        if (Object.keys(next).length) p.bind = next; else delete p.bind;
      });
      const draw = () => {
        pop.textContent = '';
        pop.append(el('p', 'wdb-pop-title', t('builderInputBolt')), el('p', 'wd-hint', t(prop === 'page' ? 'builderInputPageHint' : prop === 'shown' ? 'builderInputShownHint' : 'builderInputPopHint')));
        const current = p.bind && p.bind[prop];
        const fitting = inputs().filter(x => types.includes(x.type));
        if (fitting.length) {
          const list = el('div', 'wdb-pop-list');
          for (const x of fitting) {
            const on = x.id === current;
            const item = button(`wdb-pop-item${on ? ' on' : ''}`, '', () => { bind(on ? null : x.id); done(); });
            item.setAttribute('aria-pressed', String(on));
            item.append(el('span', 'wdb-pop-name', x.name), el('span', 'wd-hint', [typeName(x.type), x.perDevice ? t('builderInputPerDevice') : '', inputValueText(x)].filter(Boolean).join(' · ')));
            list.append(item);
          }
          pop.append(list);
        }
        // A new one: its name (what the Flow cards list), and its type where the setting takes more than one.
        const make = el('div', 'wdb-pop-new');
        make.append(el('span', 'wdb-label', t('builderInputNew')));
        const name = textInput('', () => {}, { placeholder: t('builderInputNamePlaceholder') });
        name.setAttribute('aria-label', t('builderInputName'));
        make.append(name, el('span', 'wd-hint', t('builderInputNameHint')));
        let type = types[0];
        if (types.length > 1) {
          const kinds = segs(types.map(x => [x, typeName(x)]), type, (v) => { type = v; [...kinds.children].forEach((o, i) => { o.classList.toggle('on', types[i] === v); o.setAttribute('aria-pressed', String(types[i] === v)); }); });
          make.append(row(t('builderInputType'), kinds));
        }
        const add = button('wd-btn primary small', t('builderInputAdd'), async () => {
          if (!name.value.trim()) { name.focus(); return; }
          const input = await saveInput({ name: name.value.trim(), type, reset: 'never' });
          if (!input) return;
          bind(input.id);
          done();
        });
        add.disabled = true;
        name.addEventListener('input', () => { add.disabled = !name.value.trim(); });
        name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add.click(); } });
        make.append(add);
        pop.append(make);
        // The one it follows: kept per device or not, when it goes back, the card that sets it, and Stop following.
        const x = current && inputById(current);
        if (x) {
          const opts = el('div', 'wdb-pop-opts');
          opts.append(el('p', 'wdb-pop-title', x.name));
          const perDevice = checkLine(t('builderInputPerDevice'), !!x.perDevice, async (v) => { if (await saveInput({ ...x, perDevice: v })) draw(); }, t('builderInputPerDeviceHint'));
          opts.append(perDevice, el('p', 'wd-hint', t('builderInputPerDeviceHint')));
          opts.append(row(t('builderInputReset'), segs([['never', t('builderResetNever')], ['hour', t('builderResetHour')], ['midnight', t('builderResetMidnight')]], x.reset || 'never', async (v) => { if (await saveInput({ ...x, reset: v })) draw(); })));
          opts.append(el('p', 'wd-hint', t('builderInputCard', { card: t(`builderInputCard_${x.type}`) })));
          opts.append(button('wd-btn quiet small', t('builderInputUnbind'), () => { bind(null); done(); }));
          pop.append(opts);
        } else if (current) {
          pop.append(el('p', 'wd-hint', t('builderInputGone')), button('wd-btn quiet small', t('builderInputUnbind'), () => { bind(null); done(); }));
        }
      };
      draw();
      document.body.append(pop);
      // Under the ⚡, kept inside the window.
      const r = anchor.getBoundingClientRect();
      const w = Math.min(300, document.documentElement.clientWidth - 16);
      pop.style.width = `${w}px`;
      // Its right edge at the ⚡'s, as the ⚡ sits at a row's right end.
      pop.style.left = `${Math.max(8, Math.min(r.right - w, document.documentElement.clientWidth - w - 8))}px`;
      pop.style.top = `${r.bottom + 6 + window.scrollY}px`;
      const outside = (e) => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closePopover(); };
      const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePopover(); anchor.focus(); } };
      // The inspector scrolls on its own (a wide window), which would leave the popover behind: closed.
      const scrolled = (e) => { if (!pop.contains(e.target)) closePopover(); };
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('keydown', escape, true);
      document.addEventListener('scroll', scrolled, true);
      b.popover = { node: pop, close: () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true); document.removeEventListener('scroll', scrolled, true); pop.remove(); } };
      name0(pop);
    }
    /** Focus the popover's first field, so a name can be typed at once. */
    const name0 = pop => { const f = pop.querySelector('input.wd-input'); if (f && !pop.querySelector('.wdb-pop-item')) f.focus(); };
    function closePopover() {
      if (b && b.popover) { b.popover.close(); b.popover = null; }
    }

    /** The builder home's *Flow inputs*: each input's name, type, value now and where it's used; rename, options, delete. */
    function inputsSection() {
      const sec = el('section', 'wdb-inputs');
      sec.append(el('h2', 'wd-group-title', t('builderFlowInputs')), el('p', 'wd-muted wdb-home-note', t('builderInputsHint')));
      // How it works, in three steps, while there are none yet (the user, 2026-11-25: a one-line hint said nothing).
      const steps = el('ol', 'wdb-input-steps');
      for (const n of [1, 2, 3]) {
        const li = el('li', 'wdb-input-step');
        const text = el('div');
        text.append(el('b', null, t(`builderInputsStep${n}`)), el('span', 'wd-muted', t(`builderInputsStep${n}Hint`)));
        li.append(el('span', 'wdb-input-step-n', String(n)), text);
        steps.append(li);
      }
      const list = el('div', 'wdb-input-list');
      const add = button('wd-btn primary wdb-input-add', '', async () => {
        if (await saveInput({ name: freeInputName(t('builderInputNewName')), type: 'text', reset: 'never' })) draw();
      });
      add.append(icon('plus'), el('span', null, t('builderInputNew')));
      const draw = () => {
        list.textContent = '';
        steps.hidden = inputs().length > 0;
        add.className = inputs().length ? 'wd-btn quiet wdb-input-add' : 'wd-btn primary wdb-input-add';
        list.hidden = !inputs().length;
        for (const x of inputs()) {
          const card = el('div', 'wdb-input');
          // The head: the type's glyph, the name (edited in place), where it's used, and Delete.
          const head = el('div', 'wdb-input-head');
          const badge = el('span', 'wdb-input-badge');
          badge.append(kitIcon(INPUT_GLYPHS[x.type] || 'star'));
          badge.title = typeName(x.type);
          const title = el('div', 'wdb-input-title');
          const name = textInput(x.name, async (v) => { if (v.trim() && v.trim() !== x.name && await saveInput({ ...x, name: v.trim() })) draw(); else draw(); });
          name.classList.add('wdb-input-name');
          name.setAttribute('aria-label', t('builderInputName'));
          const used = (x.usedBy || []).length ? t('builderInputUsedBy', { names: x.usedBy.map(d => d.name).join(', ') }) : t('builderInputUnused');
          title.append(name, el('span', 'wdb-input-used', used));
          const del = confirmButton('wd-icon small', icon('trash'), async () => { await removeInput(x.id); draw(); }, t('tapAgain'), t('builderInputDelete'));
          head.append(badge, title, del);
          // Its value now, as a chip (a colour's with its dot), and on how many devices it has its own.
          const now = inputValueText(x);
          const value = el('div', `wdb-input-value${now ? '' : ' none'}`);
          if (now && x.type === 'color') {
            const dot = el('span', 'wk wdb-input-dot');
            dot.style.background = /^#/.test(x.value.value) ? x.value.value : `var(--wk-${x.value.value}-bright)`;
            value.append(dot);
          }
          value.append(el('span', null, now ? t('builderInputNow', { value: now }) : t('builderInputNoValue')));
          if (x.devices) value.append(el('span', 'wdb-input-devices', t('builderInputDevices', { count: x.devices })));
          // The options, a line each: the label left, the control right; Clear the value's segments under it.
          const opts = el('div', 'wdb-input-opts');
          const line = (label, control, hint) => {
            const r = el('label', 'wdb-input-opt');
            const text = el('span', 'wdb-input-opt-text');
            text.append(el('span', null, label));
            if (hint) text.append(el('span', 'wd-hint', hint));
            r.append(text, control);
            return r;
          };
          const type = selectOf(INPUT_TYPES.map(y => [y, typeName(y)]), x.type, async (v) => { if (await saveInput({ ...x, type: v })) draw(); });
          type.classList.add('wdb-input-select');
          const perDevice = el('input', 'wd-switch');
          perDevice.type = 'checkbox';
          perDevice.checked = !!x.perDevice;
          perDevice.addEventListener('change', async () => { if (await saveInput({ ...x, perDevice: perDevice.checked })) draw(); else perDevice.checked = !!x.perDevice; });
          const perLine = line(t('builderInputPerDevice'), perDevice);
          perLine.title = t('builderInputPerDeviceHint');
          const reset = el('div', 'wdb-input-opt wdb-input-opt-wide');
          const resetSegs = segs([['never', t('builderResetNever')], ['hour', t('builderResetHour')], ['midnight', t('builderResetMidnight')]], x.reset || 'never', async (v) => { if (await saveInput({ ...x, reset: v })) draw(); });
          resetSegs.classList.add('wdb-input-segs');
          reset.append(el('span', null, t('builderInputReset')), resetSegs);
          // A new type clears the values: said only while there's a value to lose.
          opts.append(line(t('builderInputType'), type, now ? t('builderInputTypeHint') : ''), perLine, reset);
          const foot = el('div', 'wdb-input-foot');
          foot.append(icon('bolt'), el('span', null, t('builderInputCard', { card: t(`builderInputCard_${x.type}`) })));
          card.append(head, value, opts, foot);
          list.append(card);
        }
      };
      draw();
      sec.append(steps, list, add);
      // Read again: a Flow may have set one since the page loaded.
      request('GET', '/web/inputs').then((res) => { if (res && Array.isArray(res.inputs)) { wd.inputs = res.inputs; draw(); } }).catch(() => {});
      return sec;
    }

    // ------------------------------------------------------------ JSON feeds (2026-12-15)

    /**
     * The JSON feeds (`GET /web/feeds`, kept from the setup and each answer): `{id, name, every, url, headers (names),
     * blank (those without a value: the address moved to another site), at, error}`. A header's value never comes back:
     * one left empty keeps it.
     */
    const feeds = () => wd.feeds || (wd.feeds = (wd.setup && wd.setup.feeds) || []);
    const feedById = id => feeds().find(x => x.id === id);
    const FEED_EVERY = [1, 5, 15, 30, 60, 180, 360, 1440];
    const everyText = n => (n >= 60 ? t('builderEveryHours', { n: n / 60 }) : t('builderEveryMin', { n }));

    /**
     * The feed a ready-made's item values come from: a Repeater over a feed's list repeating the design open now
     * (`{feed, path}`), or null. Its `{feed: '@'}` values then pick from that list's first item.
     */
    function itemFeed() {
      if (!b || !b.design || !b.design.ready) return null;
      for (const d of designs()) {
        const rep = canvasesOf(d).flatMap(c => c.parts || []).flatMap(x => [x, ...(x.parts || [])]).find(x => x.kind === 'each' && x.ready === b.design.id && x.feed);
        if (rep) return { feed: rep.feed, path: rep.path || '' };
      }
      return { feed: '', path: '' };
    }

    /** Adds or changes a feed (`PUT /web/feeds`); the feed as kept, or null (with the reason said). */
    async function saveFeed(body) {
      try {
        const res = await request('PUT', '/web/feeds', body);
        if (res && res.ok === false) { toast(t(res.reason === 'taken' ? 'builderFeedTaken' : res.reason === 'full' ? 'builderFeedFull' : 'builderFeedError_address')); return null; }
        wd.feeds = res.feeds;
        return res.feed;
      } catch (err) { failed(err); return null; }
    }

    /** A path field with *Pick* beside it (the feed's tree). */
    function pathField(value, set, pick) {
      const wrap = el('div', 'wdb-pathfield');
      const input = textInput(value, v => set(v.trim()), { placeholder: 'current.temp' });
      input.spellcheck = false;
      const btn = button('wd-btn small', t('builderFeedPick'), (e) => { e.preventDefault(); pick(); });
      wrap.append(input, btn);
      return wrap;
    }

    /** A source's feed and path: the feed (or, in a ready-made a feed Repeater repeats, *Each item*) and the path. */
    function feedPathPicker(src, set) {
      const wrap = el('div', 'wdb-feedsource');
      const item = itemFeed();
      const items = [['', t('choose')], ...(item ? [['@', t('builderFeedItem')]] : []), ...feeds().map(f => [f.id, f.name])];
      if (!feeds().length) wrap.append(el('p', 'wd-hint', t('builderFeedNone')));
      wrap.append(selectOf(items, src.feed || '', v => set({ feed: v, path: src.path || '' })));
      const pick = () => {
        if (src.feed === '@') { if (item && item.feed) pickFeedPath(item.feed, { base: item.path, current: src.path }).then((v) => { if (v !== null) set({ ...src, path: v }); }); return; }
        if (src.feed) pickFeedPath(src.feed, { current: src.path }).then((v) => { if (v !== null) set({ ...src, path: v }); });
      };
      wrap.append(pathField(src.path, v => set({ ...src, path: v }), pick), el('span', 'wd-hint', t('builderFeedPathHint')));
      return wrap;
    }

    /** A path's last step `~`: the key of what's before it (`lib/jsonFeeds.ts`' `KEY`). */
    const KEY_STEP = Object.freeze({ key: true });
    /** A path's steps written as the app writes them (`lib/jsonFeeds.ts`' `pathText()`; `~` stays last). */
    function pathText(steps) {
      let out = '';
      for (const x of steps) {
        if (x === KEY_STEP) return `${out}~`;
        if (typeof x === 'number') out += `[${x}]`;
        else if (/^[A-Za-z_][\w$-]*$/.test(x) || (out && /^\$[\w$-]*$/.test(x))) out += out ? `.${x}` : x;
        else out += `[${JSON.stringify(x)}]`;
      }
      return out;
    }
    /** What's at a path of steps in a sample. */
    const sampleAt = (data, steps) => steps.reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), data);
    /** A path's steps from its text (simple: dots, `[n]`, `["key"]`). */
    function pathSteps(text) {
      const out = [];
      const whole = String(text || '').trim();
      const wantsKey = whole.endsWith('~');
      (wantsKey ? whole.slice(0, -1).replace(/\.$/, '') : whole).replace(/^\$(?=$|[.[])\.?/, '').replace(/\[("(?:[^"\\]|\\.)*"|-?\d+)\]|([^.[\]]+)/g, (m, br, key) => {
        if (key) out.push(/^\d+$/.test(key) ? Number(key) : key);
        else out.push(br[0] === '"' ? JSON.parse(br) : Number(br));
        return m;
      });
      if (wantsKey) out.push(KEY_STEP);
      return out;
    }

    /**
     * The feed's tree in a dialog to pick a path from (`POST /web/feeds/:id/sample`): a tap on a value picks it; with
     * `lists`, a tap on a list. With `base` (a list's path) its first item's tree, and the path within the item.
     * Resolves the path, or null when closed.
     */
    function pickFeedPath(feedId, { lists = false, base = null, current = '', title = '' } = {}) {
      return new Promise((resolve) => {
        const { d, body } = wd.dialog(title || t(lists ? 'builderFeedPickList' : 'builderFeedPickTitle'));
        let done = false;
        const finish = (v) => { done = true; d.close(); resolve(v); };
        d.addEventListener('close', () => { if (!done) resolve(null); });
        const tree = el('div', 'wdb-tree');
        const status = el('p', 'wd-muted', t('builderLoading'));
        body.append(status, tree);
        d.showModal();
        const load = force => request('POST', `/web/feeds/${encodeURIComponent(feedId)}/sample`, { force }).then((res) => {
          tree.textContent = '';
          if (!res || !res.ok) { status.textContent = t(`builderFeedError_${(res && res.reason) || 'fetch'}`); return; }
          let root = res.data;
          // An item of a list is its first; of an object (its entries repeated) its first key's value.
          const listOf = base === null ? undefined : sampleAt(res.data, pathSteps(base));
          const keyed = !!listOf && typeof listOf === 'object' && !Array.isArray(listOf);
          const first = keyed ? Object.keys(listOf).find(k => k !== '$more') : 0;
          if (base !== null) root = first === undefined ? undefined : sampleAt(res.data, [...pathSteps(base), first]);
          status.textContent = base !== null && root === undefined ? t('builderFeedNoItem') : res.error ? t(`builderFeedError_${res.error}`) : ''; // an error: what's shown is from the read before
          const want = pathText(pathSteps(current));
          if (keyed && first !== undefined) {
            // The item's key (`~`): what an object's entries are named by.
            const line = el('div', 'wdb-tree-row pick');
            line.append(el('span', 'wdb-tree-key', t('builderFeedItemKey')), el('span', 'wdb-tree-value', JSON.stringify(first)));
            if (want === '~') line.classList.add('on');
            line.tabIndex = 0;
            line.setAttribute('role', 'button');
            line.title = '~';
            line.addEventListener('click', () => finish('~'));
            line.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish('~'); } });
            tree.append(line);
          }
          const node = (key, v, steps, depth) => {
            const isList = Array.isArray(v);
            const isObj = v && typeof v === 'object' && !isList && !('$more' in v && Object.keys(v).length === 1);
            const line = el('div', 'wdb-tree-row');
            line.style.paddingLeft = `${depth * 14}px`;
            const path = pathText(steps);
            // A List or Repeater repeats a list, or an object's entries.
            const pickable = lists ? isList || isObj : !isObj;
            const label = el('span', 'wdb-tree-key', key);
            const shown = isList ? `[${v.filter(x => !(x && x.$more)).length + ((v.find(x => x && x.$more) || {}).$more || 0)}]` : isObj ? '{…}' : v && v.$more ? '…' : JSON.stringify(v);
            line.append(label, el('span', 'wdb-tree-value', shown));
            if (pickable) {
              line.classList.add('pick');
              if (path === want) line.classList.add('on');
              line.tabIndex = 0;
              line.setAttribute('role', 'button');
              line.title = path || t('builderFeedWhole');
              line.addEventListener('click', () => finish(path));
              line.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(path); } });
            }
            tree.append(line);
            if (depth > 6) return;
            if (isList) {
              // A list of values: each; a list of objects: its first item opened (the rest look alike).
              v.forEach((x, i) => {
                if (x && x.$more) { tree.append(Object.assign(el('div', 'wdb-tree-row wd-muted', t('builderFeedMore', { n: x.$more })), { style: `padding-left:${(depth + 1) * 14}px` })); return; }
                if (i > 0 && x && typeof x === 'object' && !lists) return;
                node(`[${i}]`, x, [...steps, i], depth + 1);
              });
            } else if (isObj) {
              for (const [k, x] of Object.entries(v)) if (k !== '$more') node(k, x, [...steps, k], depth + 1);
            }
          };
          if (root !== undefined) node(base !== null ? t('builderFeedItem') : t('builderFeedWhole'), root, [], 0);
        }).catch((err) => { status.textContent = t('builderFeedError_fetch'); failed(err); });
        const again = button('wd-btn small quiet', t('builderFeedReadNow'), () => { status.textContent = t('builderLoading'); load(true); });
        body.append(again);
        load(false);
      });
    }

    /** The builder home's *JSON feeds*: a card per feed (name, address, interval, headers, when read), and a new one. */
    function feedsSection() {
      const sec = el('section', 'wdb-inputs wdb-feeds');
      sec.append(el('h2', 'wd-group-title', t('builderFeeds')), el('p', 'wd-muted wdb-home-note', t('builderFeedsHint')));
      const list = el('div', 'wdb-input-list');
      const add = button('wd-btn quiet wdb-input-add', '', () => newFeed());
      add.append(icon('plus'), el('span', null, t('builderFeedNew')));
      const status = (x) => {
        if (x.error) return t(`builderFeedError_${x.error}`);
        return x.at ? t('builderFeedReadAt', { time: window.WidgetkeeperKit.clockTime(x.at) }) : t('builderFeedNotRead');
      };
      const line = (label, control, hint) => {
        const r = el('label', 'wdb-input-opt wdb-input-opt-wide');
        r.append(el('span', null, label), control);
        if (hint) r.append(el('span', 'wd-hint', hint));
        return r;
      };
      /** Its headers: a name and a value each (a saved one's value left empty keeps it), sent when one changes. */
      const headerRows = (x, put) => {
        const box = el('div', 'wdb-feed-headers');
        const rows = (x.headers || []).map(n => ({ name: n, value: undefined }));
        const send = () => put(rows.filter(h => h.name.trim()).map(h => (h.value === undefined ? { name: h.name } : { name: h.name, value: h.value })));
        const draw = () => {
          box.textContent = '';
          rows.forEach((h, i) => {
            const r = el('div', 'wdb-feed-header');
            const name = textInput(h.name, (v) => { h.name = v; send(); }, { placeholder: t('builderFeedHeaderName') });
            const value = textInput('', (v) => { h.value = v; send(); }, { placeholder: h.value === undefined && !(x.blank || []).includes(h.name) ? t('builderFeedHeaderKept') : t('builderFeedHeaderValue') });
            value.type = 'password';
            value.autocomplete = 'off';
            const del = button('wd-icon small', '', () => { rows.splice(i, 1); send(); draw(); }, t('remove'));
            del.append(icon('trash'));
            r.append(name, value, del);
            box.append(r);
          });
          const more = addButton(t('builderFeedAddHeader'), () => { rows.push({ name: '', value: '' }); draw(); });
          more.disabled = rows.length >= 6;
          box.append(more);
        };
        draw();
        return box;
      };
      const draw = () => {
        list.textContent = '';
        list.hidden = !feeds().length;
        for (const x of feeds()) {
          const card = el('div', 'wdb-input');
          const head = el('div', 'wdb-input-head');
          const badge = el('span', 'wdb-input-badge');
          badge.append(kitIcon('braces'));
          const title = el('div', 'wdb-input-title');
          const name = textInput(x.name, async (v) => { if (v.trim() && v.trim() !== x.name) await saveFeed({ ...x, name: v.trim(), headers: undefined }); draw(); });
          name.classList.add('wdb-input-name');
          name.setAttribute('aria-label', t('builderFeedName'));
          title.append(name, el('span', `wdb-input-used${x.error ? ' wdb-feed-error' : ''}`, status(x)));
          const del = confirmButton('wd-icon small', icon('trash'), async () => {
            try { const res = await request('DELETE', `/web/feeds/${encodeURIComponent(x.id)}`); wd.feeds = res.feeds; } catch (err) { failed(err); }
            draw();
          }, t('tapAgain'), t('builderFeedDelete', { name: x.name }));
          head.append(badge, title, del);
          const opts = el('div', 'wdb-input-opts');
          const url = textInput(x.url, async (v) => { if (v.trim() !== x.url) await saveFeed({ ...x, url: v.trim(), headers: undefined }); draw(); }, { type: 'url', placeholder: 'https://…' });
          url.spellcheck = false;
          const every = selectOf(FEED_EVERY.map(n => [String(n), everyText(n)]), String(x.every || 15), async (v) => { await saveFeed({ ...x, every: Number(v), headers: undefined }); draw(); });
          opts.append(line(t('builderFeedAddress'), url, t('builderFeedAddressHint')), line(t('builderFeedEvery'), every),
            line(t('builderFeedHeaders'), headerRows(x, async (headers) => { if (await saveFeed({ ...x, headers })) draw(); }), t('builderFeedHeadersHint')));
          const look = button('wd-btn small', t('builderFeedLook'), () => { pickFeedPath(x.id, { title: x.name }).then(() => refresh()); });
          opts.append(look);
          const foot = el('div', 'wdb-input-foot');
          foot.append(icon('bolt'), el('span', null, t('builderFeedCards')));
          card.append(head, opts, foot);
          list.append(card);
        }
      };
      /** A new feed: its name and address first (one without an address can't be kept). */
      function newFeed() {
        const { d, body } = wd.dialog(t('builderFeedNew'));
        const name = textInput('', () => {}, { placeholder: t('builderFeedName') });
        const url = textInput('', () => {}, { type: 'url', placeholder: 'https://…' });
        const ok = button('wd-btn primary', t('save'), async () => {
          const taken = new Set(feeds().map(f => f.name.toLowerCase()));
          let n = name.value.trim() || t('builderFeed');
          for (let i = 2; taken.has(n.toLowerCase()); i++) n = `${name.value.trim() || t('builderFeed')} ${i}`;
          if (await saveFeed({ name: n, url: url.value.trim(), every: 15 })) { d.close(); draw(); }
        });
        body.append(row(t('builderFeedName'), name), row(t('builderFeedAddress'), url, t('builderFeedAddressHint')), ok);
        d.showModal();
        name.focus();
      }
      const refresh = () => request('GET', '/web/feeds').then((res) => { if (res && Array.isArray(res.feeds)) { wd.feeds = res.feeds; draw(); } }).catch(() => {});
      draw();
      sec.append(list, add);
      refresh();
      return sec;
    }

    // Leaving the builder, or for another design, sends what waits (before the page's own listener, which waits for the
    // saves queued by then), and an embedded widget's listeners go.
    window.addEventListener('hashchange', () => {
      if (b && b.saveTimer) save();
      if (b && location.hash !== `#/builder/${b.design.id}`) letGoEmbeds();
    });
    window.addEventListener('pagehide', () => {
      const mine = b && unsaved(b) ? b : problem && problem.mine;
      if (!mine || mine.sync.conflict) return;
      clearTimeout(mine.saveTimer);
      mine.saveTimer = null;
      // Sent now, not after the queue, as nothing after this is sure to run; the browser finishes it with the page gone
      // (`keepalive`, for at most 64 KB).
      const design = clone(mine.design);
      const small = new TextEncoder().encode(JSON.stringify(design)).length < 60e3;
      const sent = send(mine, design, mine.sync.edits, small);
      wd.saving = wd.saving.then(() => sent);
    });

    /**
     * The canvas' keys, not while typing in a field (`SHORTCUTS` lists them for the `?` sheet): Delete (or Backspace)
     * removes the selection, Escape goes up to its container and then lets go, the arrows move it a cell (1 % free-form)
     * and with Shift resize it; with Ctrl or ⌘: Z undoes, Shift+Z (or Y) redoes, D duplicates, C, X and V copy, cut and
     * paste (with Alt the look), A selects all, G groups (Shift ungroups), ] and [ bring forward and back, Shift+L locks,
     * Shift+H hides, + − 0 zoom; Alt with A D H W S V aligns, Alt+Shift with H or V distributes; Shift+1 fits, Shift+O
     * outlines, ? the shortcuts.
     */
    function onKey(e) {
      if (!b || !b.node || !b.node.isConnected || e.defaultPrevented) return;
      const target = /** @type {HTMLElement} */ (e.target);
      if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && closeMenu()) { e.preventDefault(); return; }
      const sel = b.selected && findPart(b.selected);
      const key = e.key.toLowerCase();
      const code = e.code || '';
      // The Overview has no canvas: only Undo, Redo and the list of keys.
      if (b.mode === 'overview' && e.key !== '?' && !((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(key))) return;
      const run = (id) => { const c = COMMANDS[id]; if (c && (!c.can || c.can())) { e.preventDefault(); c.run(); } else e.preventDefault(); };
      if (e.ctrlKey || e.metaKey) {
        if (e.altKey && code === 'KeyC') run('copyLook');
        else if (e.altKey && code === 'KeyV') run('pasteLook');
        else if (e.altKey) return;
        else if (key === 'z' && !e.shiftKey) { e.preventDefault(); undoChange(); }
        else if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); redoChange(); }
        else if (key === 'd' && sel) run('duplicate');
        else if (key === 'c' && sel) run('copy');
        else if (key === 'x' && sel) run('cut');
        else if (key === 'v') run('paste');
        else if (key === 'a') run('selectAll');
        else if (key === 'g') run(e.shiftKey ? 'ungroup' : 'group');
        else if (key === ']' || code === 'BracketRight') run('forward');
        else if (key === '[' || code === 'BracketLeft') run('backward');
        else if (key === 'l' && e.shiftKey) run('lock');
        else if (key === 'h' && e.shiftKey) run('hide');
        else if (key === '=' || key === '+') run('zoomIn');
        else if (key === '-') run('zoomOut');
        else if (key === '0') run('zoom100');
        return;
      }
      if (e.altKey) {
        const align = { KeyA: 'alignLeft', KeyD: 'alignRight', KeyH: 'alignCenter', KeyW: 'alignTop', KeyS: 'alignBottom', KeyV: 'alignMiddle' };
        if (e.shiftKey && code === 'KeyH') run('distributeH');
        else if (e.shiftKey && code === 'KeyV') run('distributeV');
        else if (!e.shiftKey && align[code]) run(align[code]);
        return;
      }
      if (e.key === '?') { run('shortcuts'); return; }
      if (e.shiftKey && code === 'Digit1') { run('zoomFit'); return; }
      if (e.shiftKey && code === 'KeyO') { run('outlines'); return; }
      if (e.shiftKey && code === 'KeyS') { run('snapGuides'); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) run('delete');
      else if (e.key === 'Escape' && sel) {
        e.preventDefault();
        const parent = parentOf(sel.id);
        // A whole group goes up to its container; one of a group alone goes back up to its group.
        if (wholeGroup(picked())) { select(parent ? parent.id : null); return; }
        if (picked().length > 1) { select(sel.id); return; }
        if (groupOf(sel).length > 1) { selectMany(groupOf(sel).map(x => x.id), sel.id); return; }
        select(parent ? parent.id : null);
      } else if (sel && ARROWS[e.key]) {
        e.preventDefault();
        const list = picked().filter(x => !x.locked);
        if (list.length > 1) nudgeMany(list, ...ARROWS[e.key], e.shiftKey);
        else if (list.length) nudge(list[0], ...ARROWS[e.key], e.shiftKey);
      }
    }
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

    /**
     * Moves the selected component a cell (1 % free-form), or with `resize` makes it a cell larger or smaller, over
     * whatever is there. A run of nudges to one component within a second is one Undo step.
     */
    function nudge(p, dx, dy, resize) {
      const parent = parentOf(p.id);
      const free = !!parent && parent.mode === 'free';
      const n = free ? 100 : parent ? FINE.cols : cols();
      const min = free ? 4 : 1;
      const tallest = free ? 100 : parent ? 200 : 8 * STEP;
      const now = Date.now();
      const same = b.nudged && b.nudged.id === p.id && now - b.nudged.at < 1000;
      const at = { ...p.at };
      if (resize) {
        at.w = clamp(at.w + dx, min, n - at.x);
        at.h = clamp(at.h + dy, min, free ? 100 - at.y : tallest);
      } else {
        at.x = clamp(at.x + dx, 0, n - at.w);
        at.y = free ? clamp(at.y + dy, 0, 100 - at.h) : Math.max(0, at.y + dy);
      }
      if (free) for (const k of ['x', 'y', 'w', 'h']) at[k] = Math.round(at[k] * 10) / 10;
      if (['x', 'y', 'w', 'h'].every(k => at[k] === p.at[k])) return;
      flashGuides([p.id], parent);
      change(() => {
        p.at = at;
      }, { preview: false, undo: !same });
      b.nudged = { id: p.id, at: now };
    }

    /** The alignment guides for a second after an arrow key moved or sized components, as a drag shows them. */
    function flashGuides(ids, parent) {
      const guided = { ids, parent };
      b.guided = guided;
      clearTimeout(b.guideTimer);
      b.guideTimer = setTimeout(() => { if (b && b.guided === guided) { b.guided = null; drawOverlay(); } }, 1000);
    }

    /**
     * A copy of a component (a container with its components), with new ids, right after it: under it on a grid (over
     * whatever is there), a little down and right free-form; selected.
     */
    function duplicatePart(id) {
      const p = findPart(id);
      if (!p || !roomFor(countOf([p]))) return;
      const parent = parentOf(id);
      change(() => {
        const list = parent ? parent.parts : ed().parts;
        const copy = freshCopy(p);
        list.splice(list.indexOf(p) + 1, 0, copy);
        if (parent && parent.mode === 'free') {
          copy.at = { ...p.at, x: Math.round(clamp(p.at.x + 4, 0, 100 - p.at.w) * 10) / 10, y: Math.round(clamp(p.at.y + 4, 0, 100 - p.at.h) * 10) / 10 };
        } else {
          copy.at = { ...p.at, y: p.at.y + p.at.h };
        }
        b.selected = copy.id;
      });
    }

    // ---- The editor's tools (1.4.1, the user's pick of Figma's and Photoshop's): the selection of several, the
    // clipboard, arranging, lock and hide, zoom, the rule tester, devices, sharing, and the ribbon they're all on. -----

    const r1 = v => Math.round(v * 10) / 10;
    const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    const MOD = MAC ? '⌘' : 'Ctrl';
    const ALT = MAC ? '⌥' : 'Alt';
    const CLIP_STORAGE = 'widgetkeeper.web.builderClip';
    const RIBBON_STORAGE = 'widgetkeeper.web.builderRibbon';
    /** A component's look, copied and pasted (Ctrl+Alt+C, V): for the page's life, across designs. */
    let lookClip = null;

    /** The selection: the components picked together (siblings), or the one selected, or none. */
    function picked() {
      if (!b || !b.selected) return [];
      if (b.multi && b.multi.length > 1 && b.multi.includes(b.selected)) return b.multi.map(id => findPart(id)).filter(Boolean);
      const p = findPart(b.selected);
      return p ? [p] : [];
    }
    const hasSel = () => picked().length > 0;

    // ---- Selection groups (2026-11-30, the user's pick over containers in containers): siblings sharing `group` are
    // picked, moved, resized and copied together; a tap on one of a group already picked picks it alone, Escape goes
    // back up to the group. The widget ignores them.

    /** A component's group: the siblings sharing its `group`, in their saved order; just it without one. */
    function groupOf(p) {
      if (!p || !p.group) return p ? [p] : [];
      const parent = parentOf(p.id);
      return (parent ? parent.parts : ed().parts).filter(x => x.group === p.group);
    }
    /** Whether a list is one whole group, all of it. */
    const wholeGroup = list => list.length > 1 && !!list[0].group && list.every(x => x.group === list[0].group) && groupOf(list[0]).length === list.length;
    /** A group left with fewer than two (one deleted, moved into a container, copied alone) is no group. */
    function tidyGroups() {
      const lists = [ed().parts, ...ed().parts.filter(p => p.kind === 'container').map(p => p.parts || [])];
      for (const list of lists) {
        const count = new Map();
        for (const x of list) if (x.group) count.set(x.group, (count.get(x.group) || 0) + 1);
        for (const x of list) if (x.group && count.get(x.group) < 2) delete x.group;
      }
    }
    /** Copies made together form groups of their own, as their originals did; one copied alone joins none. */
    function regroup(copies) {
      const count = new Map();
      for (const x of copies) if (x.group) count.set(x.group, (count.get(x.group) || 0) + 1);
      const fresh = new Map();
      for (const x of copies) {
        if (!x.group) continue;
        if (count.get(x.group) < 2) { delete x.group; continue; }
        if (!fresh.has(x.group)) fresh.set(x.group, partId());
        x.group = fresh.get(x.group);
      }
    }
    /** With several picked: the ids with every group among them made whole. */
    const withGroups = ids => [...new Set(ids.flatMap(id => groupOf(findPart(id)).map(x => x.id)))];
    /** The selection in the order they're drawn (the saved order), for copies that keep it. */
    function inOrder(list) {
      const parent = list[0] && parentOf(list[0].id);
      const all = parent ? parent.parts : ed().parts;
      return [...list].sort((x, y) => all.indexOf(x) - all.indexOf(y));
    }
    /** Where a component sits: the top grid, a container's fine grid, or free-form. */
    const whereOf = parent => (!parent ? 'top' : parent.mode === 'free' ? 'free' : 'grid');

    function selectMany(ids, primary) {
      const list = [...new Set(ids)].filter(id => findPart(id));
      if (!list.length) { select(null); return; }
      b.multi = list;
      b.selected = primary && list.includes(primary) ? primary : list[list.length - 1];
      drawOverlay();
      redrawInspector();
      redrawLibrary();
    }

    /** Shift and a tap: a component beside the selection joins it, or leaves it. */
    function toggleInSelection(id) {
      const ids = picked().map(x => x.id);
      const home = b.selected ? parentOf(b.selected) : null;
      const there = parentOf(id);
      // Only beside each other: in the same container, or all at the top.
      if ((home ? home.id : null) !== (there ? there.id : null)) { select(id); return; }
      // One of a group goes in or out with its whole group.
      const members = groupOf(findPart(id)).map(x => x.id);
      const next = ids.includes(id) ? ids.filter(x => !members.includes(x)) : [...new Set([...ids, ...members])];
      if (!next.length) select(null);
      else selectMany(next, ids.includes(id) ? (b.selected === id ? next[next.length - 1] : b.selected) : id);
    }

    /** Ctrl+A: everything beside the selection (in its container, on the page shown), else every top-level component. */
    function selectAll() {
      const home = b.selected ? (findPart(b.selected).kind === 'container' && picked().length === 1 ? null : parentOf(b.selected)) : null;
      const page = home && home.mode === 'pages' ? ((b.editPage && b.editPage[home.id]) || 0) : null;
      const list = (home ? home.parts : ed().parts).filter(x => !x.locked && !b.hiddenIds.has(x.id) && (page === null || (x.page || 0) === page));
      selectMany(list.map(x => x.id));
    }

    /** A drag on the canvas where there's nothing: a box that selects the top-level components it touches. */
    function marquee(e) {
      if (e.button) return;
      e.preventDefault();
      const node = b.overlay;
      node.setPointerCapture(e.pointerId);
      const a = toOverlay(e.clientX, e.clientY);
      const keep = e.shiftKey ? picked().filter(x => !parentOf(x.id)).map(x => x.id) : [];
      let box = null;
      let hits = [];
      const move = (ev) => {
        const c = toOverlay(ev.clientX, ev.clientY);
        if (!box && Math.abs(c.x - a.x) + Math.abs(c.y - a.y) < 4) return;
        if (!box) { box = el('div', 'wdb-marquee'); node.append(box); }
        const r = { left: Math.min(a.x, c.x), top: Math.min(a.y, c.y), right: Math.max(a.x, c.x), bottom: Math.max(a.y, c.y) };
        Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
        hits = ed().parts.filter((p) => {
          const n = nodeOf(p.id);
          if (!n || p.locked || b.hiddenIds.has(p.id)) return false;
          const q = n.getBoundingClientRect();
          return (q.width || q.height) && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top;
        }).map(p => p.id);
        for (const x of node.querySelectorAll('.wdb-box')) x.classList.toggle('hit', hits.includes(x.dataset.id));
      };
      const up = () => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('lostpointercapture', up);
        if (box) box.remove();
        if (!box) { if (!keep.length && b.selected) select(null); return; }
        if (hits.length || keep.length) selectMany(withGroups([...keep, ...hits]));
        else select(null);
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      node.addEventListener('lostpointercapture', up);
    }

    /** A drag of a selection of several: they move together (Alt leaves copies, Shift goes straight), over whatever is there. */
    function groupDrag(e, parts, parent, p, onTap) {
      const node = b.overlay;
      node.setPointerCapture(e.pointerId);
      const g = gridOf(parent);
      const siblings = parent ? parent.parts : ed().parts;
      const moving = parts.filter(x => !x.locked);
      const from = new Map(moving.map(x => [x, { ...x.at }]));
      const bounds = {
        x: Math.min(...moving.map(x => x.at.x)), y: Math.min(...moving.map(x => x.at.y)),
        r: Math.max(...moving.map(x => x.at.x + x.at.w)), b: Math.max(...moving.map(x => x.at.y + x.at.h)),
      };
      const start = { x: e.clientX, y: e.clientY };
      let moved = false;
      let before = null;
      const move = (ev) => {
        let dx = (ev.clientX - start.x) / zoomOf();
        let dy = (ev.clientY - start.y) / zoomOf();
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moving.length) return;
        if (!moved) {
          moved = true;
          before = JSON.stringify(b.design);
          b.guided = { ids: moving.map(x => x.id), parent };
          if (ev.altKey && roomFor(countOf(moving))) {
            const copies = moving.map((x) => {
              const copy = freshCopy(x);
              siblings.splice(siblings.indexOf(x), 0, copy);
              return copy;
            });
            regroup(copies);
          }
        }
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        let mx;
        let my;
        if (g.mode === 'free') {
          mx = clamp((dx / g.w) * 100, -bounds.x, 100 - bounds.r);
          my = clamp((dy / g.h) * 100, -bounds.y, 100 - bounds.b);
          // Their box snaps as one part's would, to the others' edges and middles and the container's.
          if (snapOn() && !ev.ctrlKey && !ev.metaKey) {
            const w = bounds.r - bounds.x;
            const h = bounds.b - bounds.y;
            const x = bounds.x + mx;
            const y = bounds.y + my;
            mx = clamp(mx + snapBy([x, x + w / 2, x + w], snapTargets(parent, moving, 'x')), -bounds.x, 100 - bounds.r);
            my = clamp(my + snapBy([y, y + h / 2, y + h], snapTargets(parent, moving, 'y')), -bounds.y, 100 - bounds.b);
          }
        } else {
          mx = clamp(Math.round(dx / g.colW), -bounds.x, g.cols - bounds.r);
          my = Math.max(Math.round(dy / g.rowH), -bounds.y);
        }
        for (const [x, at] of from) x.at = { ...at, x: g.mode === 'free' ? r1(at.x + mx) : at.x + mx, y: g.mode === 'free' ? r1(at.y + my) : at.y + my };
        b.rev++;
        showPreview();
      };
      const up = (ev) => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('lostpointercapture', up);
        b.guided = null;
        // A tap on one of them: that one alone (a group's tap says itself what it does).
        if (!moved) { if (ev.type === 'pointerup') { if (onTap) onTap(); else select(p.id); } return; }
        if (JSON.stringify(b.design) === before) { drawOverlay(); return; }
        if (ev.type !== 'pointerup') { breakOff(before); return; }
        pushUndo(before);
        saveSoon();
        drawOverlay();
        redrawInspector();
        if (b.libTab === 'layers') redrawLibrary();
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      node.addEventListener('lostpointercapture', up);
    }

    /** The arrows with several selected: all of them a cell (1 % free-form), or each a cell larger or smaller. */
    function nudgeMany(list, dx, dy, resize) {
      const parent = parentOf(list[0].id);
      const free = !!parent && parent.mode === 'free';
      const n = free ? 100 : parent ? FINE.cols : cols();
      const now = Date.now();
      const key = list.map(x => x.id).join();
      const same = b.nudged && b.nudged.id === key && now - b.nudged.at < 1000;
      const minX = Math.min(...list.map(x => x.at.x));
      const maxR = Math.max(...list.map(x => x.at.x + x.at.w));
      const minY = Math.min(...list.map(x => x.at.y));
      const maxB = Math.max(...list.map(x => x.at.y + x.at.h));
      if (!resize && (minX + dx < 0 || maxR + dx > n || minY + dy < 0 || (free && maxB + dy > 100))) return;
      flashGuides(list.map(x => x.id), parent);
      change(() => {
        for (const p of list) {
          const at = { ...p.at };
          if (resize) {
            at.w = clamp(at.w + dx, free ? 4 : 1, n - at.x);
            at.h = clamp(at.h + dy, free ? 4 : 1, free ? 100 - at.y : parent ? 200 : 8 * STEP);
          } else { at.x += dx; at.y += dy; }
          if (free) for (const k of ['x', 'y', 'w', 'h']) at[k] = r1(at[k]);
          p.at = at;
        }
      }, { preview: false, undo: !same });
      b.nudged = { id: key, at: now };
    }

    function deleteParts(list) {
      if (!list.length) return;
      change(() => {
        for (const p of list) {
          const parent = parentOf(p.id);
          const all = parent ? parent.parts : ed().parts;
          const i = all.indexOf(p);
          if (i >= 0) all.splice(i, 1);
        }
        b.selected = null;
        b.multi = [];
      });
    }

    // ---- The clipboard: components, and a look ---------------------------------------------------------------

    function readClip() {
      try {
        const c = JSON.parse(storageGet(CLIP_STORAGE) || 'null');
        return c && Array.isArray(c.parts) && c.parts.length && ['top', 'grid', 'free'].includes(c.where) ? c : null;
      } catch (e) { return null; }
    }

    /** Ctrl+C: the selection, kept in this browser (so it pastes into another design too). */
    function copyParts() {
      const list = inOrder(picked());
      if (!list.length) return;
      const parts = clone(list);
      for (const x of parts) delete x.page;
      storageSet(CLIP_STORAGE, JSON.stringify({ where: whereOf(parentOf(list[0].id)), parts }));
      toast(t('builderCopied', { n: list.length }));
      refreshRibbon();
    }

    function cutParts() {
      const list = picked();
      if (!list.length) return;
      copyParts();
      deleteParts(list);
    }

    /** A linked ready-made as a copy of its source, where linking can't be (a ready-made, a container). */
    function inlineUses(parts, intoContainer) {
      const out = [];
      for (const x of parts) {
        const src = x.kind === 'use' && (b.design.ready || intoContainer) ? sourceOf(x) : null;
        if (!src) {
          out.push(x.parts && b.design.ready ? { ...x, parts: inlineUses(x.parts, true) } : x);
          continue;
        }
        // A container's ready-made can't go into a container (one level deep).
        if (intoContainer && src.parts[0].kind === 'container') continue;
        out.push(unlinked(x, src));
      }
      return out;
    }

    /** A size as top-grid cells, from where it was copied (as `topSize()`). */
    function topSizeFrom(where, p) {
      if (where === 'top') return { w: p.at.w, h: p.at.h };
      if (where === 'free') return { w: Math.max(1, Math.round((p.at.w / 100) * GRID.cols)), h: STEP };
      return { w: Math.max(1, Math.min(GRID.cols, p.at.w)), h: Math.max(1, Math.round((p.at.h * STEP) / 8)) };
    }

    /** Ctrl+V: into the selected container (or the selected component's), else the top; a container always at the top. */
    function pasteParts() {
      const clip = readClip();
      if (!clip) { toast(t('builderNothingToPaste')); return; }
      let into = targetContainer();
      if (clip.parts.some(x => x.kind === 'container')) into = null;
      placeCopies(clip, into);
    }

    /**
     * Copies (with new ids) put in a place: where they're of the same kind of place, as they were laid out (under what's
     * there on a grid, 4 % down and right free-form); elsewhere each at its size there, one under the other. Selected.
     */
    function placeCopies(clip, into) {
      if (linkedCanvas()) return;
      const parts = inlineUses(freshCopy({ id: partId(), parts: clone(clip.parts) }).parts, !!into);
      if (!parts.length || !roomFor(countOf(parts))) return;
      regroup(parts);
      const where = whereOf(into);
      change(() => {
        const list = into ? into.parts : ed().parts;
        const page = into && into.mode === 'pages' ? ((b.editPage && b.editPage[into.id]) || 0) : undefined;
        const bottom = list.filter(q => (q.page || 0) === (page || 0)).reduce((m, q) => Math.max(m, q.at.y + q.at.h), 0);
        if (where !== clip.where) {
          let y = where === 'free' ? 4 : bottom;
          for (const x of parts) {
            const s = sizeIn(topSizeFrom(clip.where, x), into);
            x.at = where === 'free' ? { x: 4, y: clamp(y, 0, 100 - s.h), ...s } : { x: 0, y, ...s };
            y += where === 'free' ? 6 : s.h;
          }
        } else if (where === 'free') {
          for (const x of parts) x.at = { ...x.at, x: r1(clamp(x.at.x + 4, 0, 100 - x.at.w)), y: r1(clamp(x.at.y + 4, 0, 100 - x.at.h)) };
        } else {
          const n = where === 'top' ? cols() : FINE.cols;
          const top = Math.min(...parts.map(x => x.at.y));
          for (const x of parts) {
            const w = Math.min(x.at.w, n);
            x.at = { ...x.at, w, x: clamp(x.at.x, 0, n - w), y: x.at.y - top + bottom };
          }
        }
        for (const x of parts) {
          delete x.page;
          if (page !== undefined) x.page = page;
          list.push(x);
        }
        b.multi = parts.map(x => x.id);
        b.selected = parts[parts.length - 1].id;
      });
    }

    /** Ctrl+D with several: copies of them all, under them on a grid (4 % down and right free-form). */
    function duplicateSelection() {
      const list = inOrder(picked());
      if (list.length === 1) { duplicatePart(list[0].id); return; }
      const parent = parentOf(list[0].id);
      placeCopies({ where: whereOf(parent), parts: list }, parent);
    }

    /** What a look is: its colours, box, text style, fill, rules and the parts it shows. */
    const LOOK_KEYS = ['color', 'textColor', 'style', 'size', 'weight', 'align', 'muted', 'overflow', 'background', 'opacity', 'radius', 'thickness', 'rules', 'itemRules', 'colorBy', 'active', 'grow', 'hide', 'deviceIcon'];

    function copyLook() {
      const p = picked()[0];
      if (!p) return;
      const look = {};
      for (const k of LOOK_KEYS) if (p[k] !== undefined) look[k] = clone(p[k]);
      lookClip = { kind: p.kind, shape: p.shape, look };
      toast(t('builderLookCopied'));
      refreshRibbon();
    }

    /** Ctrl+Alt+V: the copied look on the selection; on another kind only what it has (its colours, box, rules, scale). */
    function pasteLook() {
      const list = picked();
      if (!lookClip || !list.length) return;
      change(() => {
        for (const x of list) {
          const same = x.kind === lookClip.kind && (x.kind !== 'shape' || x.shape === lookClip.shape);
          for (const k of same ? LOOK_KEYS : ['color', 'textColor', 'style', 'rules', 'colorBy']) {
            if (!same) {
              if (k === 'color' && !(ACCENT_KINDS.includes(x.kind) || ['container', 'shape'].includes(x.kind))) continue;
              if (k === 'textColor' && !TEXT_KINDS.includes(x.kind)) continue;
              if (k === 'style' && (['shape', 'calc'].includes(x.kind) || (lookClip.look.style === 'postit' && x.kind !== 'text'))) continue;
              if (k === 'rules' && ['calc', 'use'].includes(x.kind)) continue;
              if (k === 'colorBy' && !SCALE_KINDS.includes(x.kind)) continue;
            }
            if (lookClip.look[k] === undefined) delete x[k];
            else x[k] = clone(lookClip.look[k]);
          }
        }
      });
    }

    // ---- Arranging: align, distribute, size, group, order, lock and hide -------------------------------------

    /** The selection's place: its container, whether free-form, how wide its grid is. */
    function placeInfo(list) {
      const parent = parentOf(list[0].id);
      const free = !!parent && parent.mode === 'free';
      return { parent, free, n: free ? 100 : parent ? FINE.cols : cols(), all: parent ? parent.parts : ed().parts };
    }
    const VERTICAL = ['top', 'middle', 'bottom'];
    /** Aligning one alone goes by its box (its container's, the widget's width); up and down only free-form, where it has a height. */
    function canAlign(how) {
      const list = picked().filter(x => !x.locked);
      if (list.length > 1) return true;
      if (!list.length) return false;
      return !VERTICAL.includes(how) || placeInfo(list).free;
    }
    function alignParts(how) {
      const list = picked().filter(x => !x.locked);
      if (!list.length || !canAlign(how)) return;
      const { free, n } = placeInfo(list);
      const round = v => (free ? r1(v) : Math.round(v));
      const box = list.length > 1
        ? { x: Math.min(...list.map(p => p.at.x)), y: Math.min(...list.map(p => p.at.y)), r: Math.max(...list.map(p => p.at.x + p.at.w)), b: Math.max(...list.map(p => p.at.y + p.at.h)) }
        : { x: 0, y: 0, r: n, b: 100 };
      change(() => {
        for (const p of list) {
          const at = { ...p.at };
          if (how === 'left') at.x = box.x;
          if (how === 'right') at.x = box.r - at.w;
          if (how === 'center') at.x = round(box.x + (box.r - box.x - at.w) / 2);
          if (how === 'top') at.y = box.y;
          if (how === 'bottom') at.y = box.b - at.h;
          if (how === 'middle') at.y = round(box.y + (box.b - box.y - at.h) / 2);
          at.x = clamp(at.x, 0, n - at.w);
          at.y = Math.max(0, at.y);
          p.at = at;
        }
      }, { preview: false });
    }

    /** Three or more spread out evenly between the first and the last, across or down. */
    function distributeParts(axis) {
      const list = picked().filter(x => !x.locked);
      if (list.length < 3) return;
      const { free } = placeInfo(list);
      const [pos, size] = axis === 'x' ? ['x', 'w'] : ['y', 'h'];
      const sorted = [...list].sort((p, q) => p.at[pos] - q.at[pos]);
      const span = Math.max(...sorted.map(p => p.at[pos] + p.at[size])) - sorted[0].at[pos];
      const gap = (span - sorted.reduce((s, p) => s + p.at[size], 0)) / (sorted.length - 1);
      change(() => {
        let at = sorted[0].at[pos];
        for (const p of sorted) {
          p.at = { ...p.at, [pos]: free ? r1(at) : Math.round(at) };
          at += p.at[size] + gap;
        }
      }, { preview: false });
    }

    /** The selection as wide (or as tall) as the one selected last. */
    function sameSize(dim) {
      const list = picked().filter(x => !x.locked);
      const main = findPart(b.selected);
      if (list.length < 2 || !main) return;
      const { free, n } = placeInfo(list);
      change(() => {
        for (const p of list) {
          if (p === main) continue;
          const at = { ...p.at };
          if (dim === 'w') { at.w = Math.min(main.at.w, n); at.x = clamp(at.x, 0, n - at.w); }
          else { at.h = main.at.h; if (free) at.y = clamp(at.y, 0, 100 - at.h); }
          p.at = at;
        }
      }, { preview: false });
    }

    /** Group: top-level components (not containers) into a new free-form container where they were, the same size. */
    /** Group: the components picked (siblings, anywhere) tied into a selection group; groups among them join it. */
    const canGroup = () => { const list = picked(); return list.length > 1 && !wholeGroup(list); };
    function groupParts() {
      if (!canGroup()) return;
      const list = picked();
      const id = partId();
      change(() => { for (const p of list) p.group = id; });
    }

    /**
     * Ungroup: a group picked (or one of it) untied; else a top-level container's components to the top grid where
     * they were, the container gone.
     */
    const canUngroup = () => {
      const list = picked();
      return list.some(p => p.group) || (list.length === 1 && list[0].kind === 'container' && !parentOf(list[0].id));
    };
    function ungroupPart() {
      if (!canUngroup()) return;
      if (picked().some(p => p.group)) {
        const list = picked();
        change(() => { for (const p of list) delete p.group; });
        return;
      }
      const box = picked()[0];
      const { x: bx, y: by, w: bw, h: bh } = box.at;
      const row = GRID.row + GRID.gap;
      change(() => {
        const kids = (box.parts || []).map((k) => {
          const c = { ...k };
          delete c.page;
          const at = box.mode === 'free'
            ? { x: bx + Math.round((k.at.x / 100) * bw), y: by + Math.round((k.at.y / 100) * bh), w: Math.max(1, Math.round((k.at.w / 100) * bw)), h: Math.max(1, Math.round((k.at.h / 100) * bh)) }
            : { x: bx + Math.round((k.at.x / FINE.cols) * bw), y: by + Math.round((k.at.y * FINE.row) / row), w: Math.max(1, Math.round((k.at.w / FINE.cols) * bw)), h: Math.max(1, Math.round((k.at.h * FINE.row) / row)) };
          at.w = Math.min(at.w, cols());
          at.x = clamp(at.x, 0, cols() - at.w);
          at.h = Math.min(at.h, 8 * STEP);
          c.at = at;
          return c;
        });
        ed().parts.splice(ed().parts.indexOf(box), 1, ...kids);
        b.multi = kids.map(k => k.id);
        b.selected = kids.length ? kids[kids.length - 1].id : null;
      });
    }

    /** Forward (drawn later, on top) or back, a step among its siblings; Layers' ↑ and ↓. */
    function orderParts(step) {
      const list = picked();
      if (!list.length) return;
      const { all } = placeInfo(list);
      change(() => {
        const idx = list.map(p => all.indexOf(p)).sort((x, y) => (step > 0 ? y - x : x - y));
        for (const i of idx) {
          const j = i + step;
          if (j < 0 || j >= all.length || list.includes(all[j])) continue;
          [all[i], all[j]] = [all[j], all[i]];
        }
      }, { preview: false });
    }
    const canOrder = (step) => {
      const list = picked();
      if (!list.length) return false;
      const { all } = placeInfo(list);
      return list.some(p => { const j = all.indexOf(p) + step; return j >= 0 && j < all.length && !list.includes(all[j]); });
    };

    /** Locked against the canvas (kept with the design): unlocked again when all of them were locked. */
    function toggleLocked(list) {
      if (!list.length) return;
      const all = list.every(p => p.locked);
      change(() => { for (const p of list) { if (all) delete p.locked; else p.locked = true; } }, { preview: false });
    }

    /** Hidden in the editor only (not kept, not on the dashboard): shown again when all of them were hidden. */
    function toggleHidden(list) {
      if (!list.length) return;
      const all = list.every(p => b.hiddenIds.has(p.id));
      for (const p of list) { if (all) b.hiddenIds.delete(p.id); else b.hiddenIds.add(p.id); }
      showPreview();
      redrawLibrary();
      refreshRibbon();
    }

    // ---- Zoom, outlines and measuring -------------------------------------------------------------------------

    const zoomOf = () => (b && b.zoom) || 1;
    /** A pointer's place in the overlay (the frame's own px), whatever the zoom. */
    function toOverlay(cx, cy) {
      const o = b.overlay.getBoundingClientRect();
      return { x: (cx - o.left) / zoomOf(), y: (cy - o.top) / zoomOf() };
    }
    const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3];
    function setZoom(z) {
      b.zoom = Math.round(clamp(z, 0.25, 3) * 100) / 100;
      if (Math.abs(b.zoom - 1) < 0.04) b.zoom = 1;
      fitSizer();
      drawOverlay();
      refreshRibbon();
    }
    const zoomStep = up => setZoom(up ? (ZOOMS.find(z => z > zoomOf() + 0.001) || 3) : ([...ZOOMS].reverse().find(z => z < zoomOf() - 0.001) || 0.25));
    /** Fit: the whole design in the stage's width and the window's height. */
    function zoomFit() {
      const stage = b.canvas.closest('.wdb-stage');
      const w = b.canvas.offsetWidth || 1;
      const h = b.canvas.offsetHeight || 1;
      const room = stage ? stage.clientWidth - 36 : w;
      const tall = Math.max(200, window.innerHeight - (stage ? Math.max(0, stage.getBoundingClientRect().top) : 0) - 140);
      setZoom(Math.min(room / w, tall / h));
    }
    /** The canvas scaled from its top left corner, its holder taking the scaled size so the stage scrolls round it. */
    function fitSizer() {
      if (!b || !b.sizer) return;
      const z = zoomOf();
      const c = b.canvas;
      c.style.setProperty('--wdb-z', String(z));
      if (z === 1) {
        Object.assign(c.style, { transform: '', position: '', left: '', top: '', maxWidth: '' });
        Object.assign(b.sizer.style, { width: '', height: '' });
        return;
      }
      Object.assign(c.style, { transform: `scale(${z})`, transformOrigin: '0 0', position: 'absolute', left: '0', top: '0', maxWidth: 'none' });
      Object.assign(b.sizer.style, { width: `${c.offsetWidth * z}px`, height: `${c.offsetHeight * z}px` });
    }

    /** Alt held over the canvas: the distances from the selected component to the one under the pointer (or the widget's edges). */
    function onOverlayHover(e) {
      if (!e.altKey || b.dragging || !b.selected || e.buttons) { if (b.measure) setMeasure(null); return; }
      const { x, y } = toOverlay(e.clientX, e.clientY);
      const other = partsAt(x, y).find(s => s.p.id !== b.selected);
      setMeasure({ to: other ? other.p.id : null });
    }
    function setMeasure(m) {
      if (!b) return;
      if (JSON.stringify(m) === JSON.stringify(b.measure || null)) return;
      b.measure = m;
      drawOverlay();
    }
    function drawMeasure(m) {
      const sel = b.selected && nodeOf(b.selected);
      if (!sel) return;
      const a = sel.getBoundingClientRect();
      const other = m.to && nodeOf(m.to);
      const q = other ? other.getBoundingClientRect() : { left: 0, top: 0, right: b.canvas.offsetWidth, bottom: b.frame.offsetHeight };
      const o = b.overlay;
      if (other) {
        const outline = el('div', 'wdb-measure-box');
        Object.assign(outline.style, { left: `${q.left}px`, top: `${q.top}px`, width: `${q.right - q.left}px`, height: `${q.bottom - q.top}px` });
        o.append(outline);
      }
      const line = (x1, y1, x2, y2) => {
        const len = Math.round(Math.abs(x2 - x1) + Math.abs(y2 - y1));
        if (len < 1) return;
        const across = y1 === y2;
        const n = el('div', `wdb-mline ${across ? 'x' : 'y'}`);
        Object.assign(n.style, across
          ? { left: `${Math.min(x1, x2)}px`, top: `${y1}px`, width: `${Math.abs(x2 - x1)}px` }
          : { left: `${x1}px`, top: `${Math.min(y1, y2)}px`, height: `${Math.abs(y2 - y1)}px` });
        n.append(el('span', 'wdb-mlabel', String(len)));
        o.append(n);
      };
      const midY = (Math.max(a.top, q.top) + Math.min(a.bottom, q.bottom)) / 2;
      const midX = (Math.max(a.left, q.left) + Math.min(a.right, q.right)) / 2;
      const ay = (a.top + a.bottom) / 2;
      const ax = (a.left + a.right) / 2;
      const inside = q.left <= a.left && q.right >= a.right && q.top <= a.top && q.bottom >= a.bottom;
      if (inside) {
        line(q.left, ay, a.left, ay); line(a.right, ay, q.right, ay);
        line(ax, q.top, ax, a.top); line(ax, a.bottom, ax, q.bottom);
        return;
      }
      const yRow = a.bottom > q.top && a.top < q.bottom ? midY : ay;
      const xCol = a.right > q.left && a.left < q.right ? midX : ax;
      if (q.right <= a.left) line(q.right, yRow, a.left, yRow);
      if (q.left >= a.right) line(a.right, yRow, q.left, yRow);
      if (q.bottom <= a.top) line(xCol, q.bottom, xCol, a.top);
      if (q.top >= a.bottom) line(xCol, a.bottom, xCol, q.top);
    }

    // ---- A right click: the commands for what's under it -------------------------------------------------------

    function onContextMenu(e) {
      e.preventDefault();
      const { x, y } = toOverlay(e.clientX, e.clientY);
      const stack = partsAt(x, y);
      if (stack.length && !stack.some(s => picked().includes(s.p))) {
        const inside = stack.find(s => s.parent && entered(s.parent));
        select((inside || stack.find(s => !s.parent) || stack[0]).p.id);
      }
      openMenu(e.clientX, e.clientY, ['cut', 'copy', 'paste', '-', 'copyLook', 'pasteLook', '-', 'duplicate', 'delete', '-', 'group', 'ungroup', 'forward', 'backward', '-', 'lock', 'hide', '-', 'selectAll']);
    }

    function openMenu(cx, cy, ids) {
      closeMenu();
      const menu = el('div', 'wdb-menu');
      menu.setAttribute('role', 'menu');
      for (const id of ids) {
        if (id === '-') { if (menu.lastChild && !menu.lastChild.classList.contains('wdb-menu-sep')) menu.append(el('div', 'wdb-menu-sep')); continue; }
        const c = COMMANDS[id];
        const item = button('wdb-menu-item', '', () => { closeMenu(); c.run(); });
        item.setAttribute('role', 'menuitem');
        item.disabled = !!c.can && !c.can();
        item.append(toolIcon(iconOf(c)), el('span', null, labelOf(c)), el('span', 'wdb-menu-keys', c.keys || ''));
        menu.append(item);
      }
      document.body.append(menu);
      const r = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(4, Math.min(cx, window.innerWidth - r.width - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(cy, window.innerHeight - r.height - 4))}px`;
      const away = (ev) => { if (!menu.contains(ev.target)) closeMenu(); };
      setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
      window.addEventListener('blur', closeMenu, { once: true });
      b.menu = { node: menu, away };
    }
    /** Closes the right click's menu; whether one was open. */
    function closeMenu() {
      if (!b || !b.menu) return false;
      document.removeEventListener('pointerdown', b.menu.away, true);
      b.menu.node.remove();
      b.menu = null;
      return true;
    }

    // ---- The rule tester: a value tried in the preview only ----------------------------------------------------

    /** A tried value's key: a device value, a variable or a Flow input (as the preview's state has them). */
    function tryKey(src) {
      if (!src) return null;
      if (src.slot) return `s:${/^@:/.test(src.slot) && b.design.sample ? b.design.sample + src.slot.slice(1) : src.slot}`;
      if (src.variable) return `v:${src.variable}`;
      if (src.input) return `i:${src.input}`;
      return null;
    }
    /** The values a component's look follows: its own, its rules' others, its colour scale's and fill's. */
    function trySources(p) {
      const own = p.slot ? { slot: p.slot } : p.variable ? { variable: p.variable } : p.src;
      const all = [own, ...(p.rules || []).map(r => r.of), p.colorBy && p.colorBy.src, p.fillBy];
      const seen = new Set();
      return all.filter((src) => {
        const k = tryKey(src);
        if (!k || /^s:[^:]*:$/.test(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    /** A typed value as its kind: a yes/no's words, a number (a decimal comma read), else the text. */
    function tryValue(raw, type) {
      const s = String(raw).trim();
      if (type === 'boolean' || /^(true|false|on|off|yes|no|open|closed)$/i.test(s)) return /^(true|on|yes|open|1)$/i.test(s);
      if (type !== 'string' && /^-?\d+([.,]\d+)?$/.test(s)) return Number(s.replace(',', '.'));
      return s;
    }
    /** The preview's state with the tried values over the real ones. */
    function tryState(state) {
      const tries = Object.entries(b.tries || {});
      if (!tries.length) return state;
      const s = { ...state, values: { ...state.values }, variables: { ...state.variables }, inputs: { ...state.inputs } };
      for (const [key, raw] of tries) {
        const id = key.slice(2);
        if (key[0] === 's') {
          const e = s.values[id];
          let value = tryValue(raw, e && e.capability && e.capability.type);
          if (typeof value === 'number' && e && percentCap(e.capability)) value /= 100;
          const type = typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string';
          s.values[id] = { ...(e && !e.missing ? e : { capability: { type }, capabilityId: id.split(':')[1] }), value, offline: false };
          delete s.values[id].missing;
        } else if (key[0] === 'v') {
          const e = s.variables[id];
          s.variables[id] = { ...(e && !e.missing ? e : { name: id }), value: tryValue(raw, e && e.type) };
          delete s.variables[id].missing;
        } else {
          const e = s.inputs[id];
          if (e) s.inputs[id] = { ...e, perDevice: false, all: { value: tryValue(raw, e.type === 'yesno' ? 'boolean' : e.type === 'number' ? 'number' : 'string'), at: Date.now() } };
        }
      }
      return s;
    }
    /** The Rules tab's *Try a value*: each value its look follows, a field over its reading; the preview only. */
    function tryRows(body, p) {
      const list = trySources(p);
      if (!list.length) return;
      body.append(el('h4', 'wdb-h4', t('builderTry')));
      body.append(el('p', 'wd-hint', t('builderTryHint')));
      for (const src of list) {
        const key = tryKey(src);
        const sum = sourceSummary(src);
        const field = el('input', 'wd-input');
        field.value = b.tries[key] != null ? b.tries[key] : '';
        field.placeholder = sum.value != null && sum.value !== '' ? String(sum.value) : '';
        field.addEventListener('input', () => {
          if (field.value.trim()) b.tries[key] = field.value; else delete b.tries[key];
          showPreview();
          clearTry.hidden = !isTrying();
        });
        body.append(row(sum.sub ? `${sum.title} · ${sum.sub}` : sum.title, unitField(field, isPercent(src))));
      }
      const clearTry = tryingPill();
      clearTry.hidden = !isTrying();
      body.append(clearTry);
    }

    // ---- Several selected: the inspector's panel -------------------------------------------------------------

    function multiPanel(node) {
      const list = picked();
      const head = el('div', 'wdb-head');
      const badge = el('span', 'wdb-head-icon');
      badge.append(toolIcon('selectAll'));
      head.append(badge, el('span', 'wdb-head-name', t('builderSelectedN', { n: list.length })));
      const path = el('span', 'wdb-head-path');
      const parent = parentOf(list[0].id);
      if (parent) path.append(t('builderIn', { kind: '', name: partTitle(parent) }).trim());
      const tools = el('span', 'wdb-head-tools');
      tools.append(commandButton('duplicate', 'wd-icon small'), commandButton('delete', 'wd-icon small wdb-head-delete'));
      head.append(path, tools);
      node.append(head);
      const body = el('div', 'wdb-form');
      // Each of them: a tap selects that one alone.
      const names = el('div', 'wdb-multi-names');
      for (const p of inOrder(list)) {
        const chip = button('wdb-multi-name', '', () => select(p.id));
        chip.append(kitIcon(glyphOf(p.kind, p.shape), 'wdb-layer-icon'), el('span', null, partTitle(p)));
        names.append(chip);
      }
      body.append(names, el('p', 'wd-hint', t('builderMultiHint')));
      const tools2 = (ids) => { const r = el('div', 'wdb-multi-tools'); for (const id of ids) r.append(commandButton(id, 'wd-icon')); return r; };
      body.append(el('h4', 'wdb-h4', t('builderRg_align')), tools2(['alignLeft', 'alignCenter', 'alignRight', 'alignTop', 'alignMiddle', 'alignBottom']));
      body.append(el('h4', 'wdb-h4', t('builderRg_distribute')), tools2(['distributeH', 'distributeV', 'sameWidth', 'sameHeight']));
      body.append(el('h4', 'wdb-h4', t('builderRg_arrange')), tools2(['group', 'ungroup', 'forward', 'backward', 'lock', 'hide', 'copyLook', 'pasteLook']));
      // One accent colour for all that take one.
      if (list.some(p => ACCENT_KINDS.includes(p.kind))) {
        body.append(el('h4', 'wdb-h4', t('builderColour')));
        body.append(colourPicker(null, v => change(() => { for (const p of list) if (ACCENT_KINDS.includes(p.kind)) p.color = v; }, { preview: false })));
      }
      sheets(body);
      node.append(body);
    }

    // ---- The design: its devices, and sharing it -----------------------------------------------------------------

    /**
     * Every device id a design names (a value's `<device>:<capability>`, a time since one, a picture's, a linked
     * ready-made's or a linked design's `device`, a Repeater's `devices`, a canvas's widget's `deviceIds`), each through `f`: counted, or replaced. The widget's own (`@`) stays.
     */
    function mapDevices(x, f, key = '') {
      if (typeof x === 'string') {
        if ((key === 'slot' || key === 'since') && x.includes(':')) {
          const i = x.indexOf(':');
          const dev = x.slice(0, i);
          return dev && dev !== '@' ? f(dev) + x.slice(i) : x;
        }
        if (key === 'device') return x && x !== '@' && x !== '*' ? f(x) : x;
        return x;
      }
      if (Array.isArray(x)) return x.map(y => mapDevices(y, f, ['devices', 'deviceIds'].includes(key) ? 'device' : ''));
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, mapDevices(y, f, k)]));
      return x;
    }

    /** Replace device: each device the design names, how often, and another picked for it, everywhere at once. */
    function replaceDevice() {
      const uses = new Map();
      const count = (d) => { uses.set(d, (uses.get(d) || 0) + 1); return d; };
      // A Context's conditions name devices too.
      for (const c of canvasesOf(b.design)) mapDevices([c.parts, c.show || null, c.conds || []], count);
      const { d, body } = wd.dialog(t('builderReplaceDevice'));
      body.append(el('p', 'wd-hint', t('builderReplaceHint')));
      if (!uses.size) body.append(el('p', 'wd-muted', t('builderReplaceNone')));
      const list = el('div', 'wdb-replace');
      // Its name from the value picker's devices, else from a value of it the preview read.
      const named = (id) => {
        const dev = (b.devices || []).find(x => x.id === id);
        if (dev) return dev.name;
        const v = Object.entries((b.state && b.state.values) || {}).find(([slot, e]) => slot.startsWith(`${id}:`) && e && !e.missing && e.name);
        return v ? v[1].name : t('builderUnknownDevice');
      };
      for (const [id, n] of [...uses].sort((x, y) => named(x[0]).localeCompare(named(y[0])))) {
        const line = el('div', 'wdb-replace-line');
        line.append(el('span', 'wdb-replace-name', named(id)), el('span', 'wd-hint', `× ${n}`));
        line.append(button('wd-btn small', t('builderReplaceWith'), async () => {
          try {
            const items = await request('GET', '/web/devices?type=custom');
            wd.chooseDevices({ devices: { singular: true } }, items, [], (ids) => {
              const to = ids[0];
              if (!to || to === id) return;
              d.close();
              change(() => {
                const swap = dev => (dev === id ? to : dev);
                for (const c of [b.design, ...(b.design.contexts || [])]) {
                  for (const key of ['parts', 'show', 'conds']) if (c[key]) c[key] = mapDevices(c[key], swap);
                }
                if (b.design.sample === id) b.design.sample = to;
              });
              toast(t('builderReplaced', { n }));
            });
          } catch (err) { failed(err); }
        }));
        list.append(line);
      }
      body.append(list);
      d.showModal();
    }

    /** A design to share: its components with linked ready-mades as copies, the ready-mades its Repeaters repeat with it. */
    function exportCode() {
      const inline = list => list.map((p) => {
        const src = p.kind === 'use' ? sourceOf(p) : null;
        const x = src ? unlinked(p, src) : clone(p);
        if (x.kind === 'container') x.parts = inline(x.parts || []);
        return x;
      });
      // A linked canvas goes as a copy of what it shows (its device filled in), as a linked ready-made does.
      const own = (c) => { const d = c.show ? linkedOf(c) : null; return c.show ? (d ? copyLinked(d, c.show.device) : []) : c.parts; };
      const parts = inline(own(b.design));
      // A canvas's widget goes as it is, but for Trust, which is each user's own to give.
      const contexts = (b.design.contexts || []).map(m => { const x = { ...clone(m), parts: inline(own(m)) }; if (!embedIn(m)) delete x.show; return x; });
      const readies = [];
      const walk = (list) => {
        for (const p of list) {
          if (p.kind === 'each' && p.ready && !readies.some(r => r.id === p.ready)) {
            const r = designs().find(x => x.id === p.ready);
            if (r) readies.push({ id: r.id, name: r.name, grid: r.grid, parts: clone(r.parts) });
          }
          if (p.parts) walk(p.parts);
        }
      };
      walk(parts);
      for (const m of contexts) walk(m.parts);
      const { several, height, enter, highlight, highlightColor } = b.design;
      return untrusted({
        widgetkeeper: 'design', version: 1, name: b.design.name, grid: b.design.grid || GRID.cols, ...(b.design.span ? { span: b.design.span } : {}), parts,
        ...(isAware(b.design) ? { contexts, ...(embedIn(b.design) ? { show: clone(b.design.show) } : {}), several, height, enter, highlight, highlightColor } : {}),
        ...(readies.length ? { readies } : {}),
      });
    }

    /** A shared design without Trust on another app's widget: whoever imports it ticks that themselves. */
    function untrusted(design) {
      for (const c of [design, ...(Array.isArray(design.contexts) ? design.contexts : [])]) if (embedIn(c)) delete c.show.widget.trusted;
      return design;
    }

    function exportDesign() {
      const code = JSON.stringify(exportCode());
      const { d, body } = wd.dialog(t('builderExport'));
      body.append(el('p', 'wd-hint', t('builderExportHint')));
      const area = /** @type {HTMLTextAreaElement} */ (el('textarea', 'wd-input wdb-code'));
      area.readOnly = true;
      area.value = code;
      const actions = el('div', 'wd-row wd-actions');
      actions.append(
        button('wd-btn', t('builderExportDownload'), () => {
          const a = el('a');
          a.href = URL.createObjectURL(new Blob([code], { type: 'application/json' }));
          a.download = `${(b.design.name || 'design').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'design'}.widgetkeeper.json`;
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }),
        button('wd-btn primary', t('builderExportCopy'), async () => {
          try { await navigator.clipboard.writeText(code); } catch (e) { area.select(); document.execCommand('copy'); }
          toast(t('builderCodeCopied'));
        }),
      );
      body.append(area, actions);
      d.showModal();
      area.select();
    }

    /** Import: a shared design's code or file as a new design (its ready-mades new ones too), then opened. */
    function importDesign() {
      const { d, body } = wd.dialog(t('builderImport'));
      body.append(el('p', 'wd-hint', t('builderImportHint')));
      const area = /** @type {HTMLTextAreaElement} */ (el('textarea', 'wd-input wdb-code'));
      area.setAttribute('aria-label', t('builderImport'));
      const file = /** @type {HTMLInputElement} */ (el('input'));
      file.type = 'file';
      file.accept = '.json,application/json';
      file.hidden = true;
      file.addEventListener('change', async () => { if (file.files && file.files[0]) area.value = await file.files[0].text(); });
      const go = button('wd-btn primary', t('builderImport'), async () => {
        let code;
        try { code = JSON.parse(area.value); } catch (e) { code = null; }
        const design = code && (code.widgetkeeper === 'design' || Array.isArray(code.parts)) && Array.isArray(code.parts) ? code : null;
        if (!design) { toast(t('builderImportBad')); return; }
        untrusted(design);
        const lists = [design, ...(Array.isArray(design.contexts) ? design.contexts : []), ...(Array.isArray(design.readies) ? design.readies : [])];
        if (lists.some(c => c && Array.isArray(c.parts) && countOf(c.parts.filter(Boolean)) > MAX_PARTS)) { toast(t('builderPartsMax', { count: MAX_PARTS })); return; }
        go.disabled = true;
        try {
          if (b) await flush();
          const ids = {};
          for (const r of Array.isArray(design.readies) ? design.readies : []) {
            if (!r || !Array.isArray(r.parts)) continue;
            const res = await request('PUT', '/web/designs', { name: r.name, ready: true, grid: r.grid, parts: r.parts });
            wd.designs = res.designs;
            ids[r.id] = res.design.id;
          }
          const remap = x => (Array.isArray(x) ? x.map(remap) : x && typeof x === 'object'
            ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, k === 'ready' && typeof y === 'string' && ids[y] ? ids[y] : remap(y)])) : x);
          const res = await request('PUT', '/web/designs', {
            name: design.name, grid: design.grid, span: design.span, parts: remap(design.parts),
            ...(Array.isArray(design.contexts) ? { contexts: remap(design.contexts), several: design.several, height: design.height, show: design.show, enter: design.enter, highlight: design.highlight, highlightColor: design.highlightColor } : {}),
          });
          wd.designs = res.designs;
          d.close();
          toast(t('builderImported', { name: res.design.name }));
          location.hash = `#/builder/${res.design.id}`;
        } catch (err) { go.disabled = false; failed(err); }
      });
      const actions = el('div', 'wd-row wd-actions');
      actions.append(button('wd-btn', t('builderImportFile'), () => file.click()), go);
      body.append(area, file, actions);
      d.showModal();
      area.focus();
    }

    /** The shortcuts, each with what it does (`?`). */
    function shortcutSheet() {
      const { d, body } = wd.dialog(t('builderShortcuts'));
      const list = el('div', 'wdb-keys');
      const keyOf = id => COMMANDS[id].keys;
      const rows = [
        [`${MOD}+Z`, t('undo')], [`${MOD}+Shift+Z`, t('redo')],
        ...['copy', 'cut', 'paste', 'copyLook', 'pasteLook', 'duplicate', 'delete', 'selectAll'].map(id => [keyOf(id), labelOf(COMMANDS[id])]),
        [`Shift+${t('builderKeyClick')}`, t('builderKeyShiftClick')],
        [t('builderKeyArrows'), t('builderKeyNudge')], [`Shift+${t('builderKeyArrows')}`, t('builderKeyResize')], ['Esc', t('builderKeyEscape')],
        ...['group', 'ungroup', 'forward', 'backward', 'lock', 'hide'].map(id => [keyOf(id), labelOf(COMMANDS[id])]),
        // Aligning's names are short on the ribbon, under Align: here they say so.
        ...['alignLeft', 'alignCenter', 'alignRight', 'alignTop', 'alignMiddle', 'alignBottom'].map(id => [keyOf(id), `${t('builderRg_align')}: ${labelOf(COMMANDS[id])}`]),
        ...['distributeH', 'distributeV'].map(id => [keyOf(id), labelOf(COMMANDS[id])]),
        [`${ALT}+${t('builderKeyDrag')}`, t('builderKeyAltDrag')], [`Shift+${t('builderKeyDrag')}`, t('builderKeyShiftDrag')],
        [`${MOD}+${t('builderKeyDrag')}`, t('builderKeyCtrlDrag')], [ALT, t('builderKeyAltHover')],
        [`${MOD}+${t('builderKeyWheel')}`, t('builderRg_zoom')],
        ...['zoomIn', 'zoomOut', 'zoom100', 'zoomFit', 'outlines', 'snapGuides', 'shortcuts'].map(id => [keyOf(id), id === 'zoom100' ? t('builderZoomActual') : labelOf(COMMANDS[id])]),
      ];
      for (const [keys, what] of rows) list.append(el('kbd', 'wdb-key', keys), el('span', null, what));
      body.append(list);
      d.showModal();
    }

    // ---- The commands, and the ribbon ---------------------------------------------------------------------------

    /** Each tool: its icon, its name (a string's key, or a function), its keys, whether it can now, what it does. */
    const COMMANDS = {
      cut: { icon: 'cut', label: 'builderCut', keys: `${MOD}+X`, can: hasSel, run: cutParts },
      copy: { icon: 'copy', label: 'copy', keys: `${MOD}+C`, can: hasSel, run: copyParts },
      paste: { icon: 'paste', label: 'builderPaste', keys: `${MOD}+V`, can: () => !!readClip(), run: pasteParts },
      copyLook: { icon: 'pipette', label: 'builderCopyLook', keys: `${MOD}+${ALT}+C`, can: () => picked().length === 1, run: copyLook },
      pasteLook: { icon: 'brush', label: 'builderPasteLook', keys: `${MOD}+${ALT}+V`, can: () => !!lookClip && hasSel(), run: pasteLook },
      duplicate: { icon: 'duplicate', label: 'duplicate', keys: `${MOD}+D`, can: hasSel, run: duplicateSelection },
      delete: { icon: 'trash', label: 'codeDelete', keys: 'Del', can: hasSel, run: () => deleteParts(picked()) },
      selectAll: { icon: 'selectAll', label: 'selectAll', keys: `${MOD}+A`, can: () => ed().parts.length > 0, run: selectAll },
      alignLeft: { icon: 'alignLeft', label: 'builderAlignLeft', keys: `${ALT}+A`, can: () => canAlign('left'), run: () => alignParts('left') },
      alignCenter: { icon: 'alignCenter', label: 'builderAlignCenter', keys: `${ALT}+H`, can: () => canAlign('center'), run: () => alignParts('center') },
      alignRight: { icon: 'alignRight', label: 'builderAlignRight', keys: `${ALT}+D`, can: () => canAlign('right'), run: () => alignParts('right') },
      alignTop: { icon: 'alignTop', label: 'builderAlignTop', keys: `${ALT}+W`, can: () => canAlign('top'), run: () => alignParts('top') },
      alignMiddle: { icon: 'alignMiddle', label: 'builderAlignMiddle', keys: `${ALT}+V`, can: () => canAlign('middle'), run: () => alignParts('middle') },
      alignBottom: { icon: 'alignBottom', label: 'builderAlignBottom', keys: `${ALT}+S`, can: () => canAlign('bottom'), run: () => alignParts('bottom') },
      distributeH: { icon: 'distributeH', label: 'builderDistributeH', keys: `${ALT}+Shift+H`, can: () => picked().filter(p => !p.locked).length > 2, run: () => distributeParts('x') },
      distributeV: { icon: 'distributeV', label: 'builderDistributeV', keys: `${ALT}+Shift+V`, can: () => picked().filter(p => !p.locked).length > 2, run: () => distributeParts('y') },
      sameWidth: { icon: 'sameWidth', label: 'builderSameWidth', can: () => picked().length > 1, run: () => sameSize('w') },
      sameHeight: { icon: 'sameHeight', label: 'builderSameHeight', can: () => picked().length > 1, run: () => sameSize('h') },
      group: { icon: 'group', label: 'builderGroup', keys: `${MOD}+G`, can: canGroup, run: groupParts },
      ungroup: { icon: 'ungroup', label: 'builderUngroup', keys: `${MOD}+Shift+G`, can: canUngroup, run: ungroupPart },
      forward: { icon: 'forward', label: 'builderForward', keys: `${MOD}+]`, can: () => canOrder(1), run: () => orderParts(1) },
      backward: { icon: 'backward', label: 'builderBackward', keys: `${MOD}+[`, can: () => canOrder(-1), run: () => orderParts(-1) },
      lock: {
        icon: () => (picked().length && picked().every(p => p.locked) ? 'lock' : 'unlock'),
        label: () => (picked().length && picked().every(p => p.locked) ? 'builderUnlock' : 'builderLock'),
        keys: `${MOD}+Shift+L`, can: hasSel, pressed: () => picked().length > 0 && picked().every(p => p.locked), run: () => toggleLocked(picked()),
      },
      hide: {
        icon: () => (picked().length && picked().every(p => b.hiddenIds.has(p.id)) ? 'eyeOff' : 'eye'),
        label: () => (picked().length && picked().every(p => b.hiddenIds.has(p.id)) ? 'builderShowPart' : 'builderHidePart'),
        keys: `${MOD}+Shift+H`, can: hasSel, pressed: () => picked().length > 0 && picked().every(p => b.hiddenIds.has(p.id)), run: () => toggleHidden(picked()),
      },
      zoomOut: { icon: 'zoomOut', label: 'builderZoomOut', keys: `${MOD}+−`, can: () => zoomOf() > 0.25, run: () => zoomStep(false) },
      zoom100: { icon: 'zoom', label: () => `${Math.round(zoomOf() * 100)} %`, title: 'builderZoomActual', keys: `${MOD}+0`, run: () => setZoom(1) },
      zoomIn: { icon: 'zoomIn', label: 'builderZoomIn', keys: `${MOD}++`, can: () => zoomOf() < 3, run: () => zoomStep(true) },
      zoomFit: { icon: 'fullScreen', label: 'builderZoomFit', keys: 'Shift+1', run: zoomFit },
      outlines: { icon: 'outlines', label: 'builderOutlines', keys: 'Shift+O', pressed: () => !!b.outlines, run: () => { b.outlines = !b.outlines; sizeCanvas(); refreshRibbon(); } },
      snapGuides: { icon: 'snap', label: 'builderSnapGuides', keys: 'Shift+S', pressed: snapOn, run: toggleSnap },
      guides: { icon: 'columns', label: 'builderGuides', pressed: () => b.guides !== false, run: () => { b.guides = b.guides === false; sizeCanvas(); refreshRibbon(); } },
      replaceDevice: { icon: 'swap', label: 'builderReplaceDevice', run: replaceDevice },
      exportDesign: { icon: 'export', label: 'builderExport', run: exportDesign },
      importDesign: { icon: 'import', label: 'builderImport', run: importDesign },
      shortcuts: { icon: 'keyboard', label: 'builderShortcuts', keys: '?', run: shortcutSheet },
      // What the bar above the ribbon held until it was folded into it (the user's ask, 2026-11-28).
      theme: { icon: () => (b.dark ? 'sun' : 'moon'), label: () => (b.dark ? 'builderLightMode' : 'builderDarkMode'), run: toggleTheme },
      duplicateDesign: { icon: 'copy', label: 'duplicate', run: () => duplicateDesign() },
      addToDashboard: { icon: 'plus', label: 'builderAddTo', run: () => addToDashboard() },
      deleteDesign: { icon: 'trash', label: 'builderDelete', confirm: true, run: () => deleteDesign() },
      makeAware: { icon: 'contexts', label: 'builderMakeAware', run: () => makeAware() },
      makeStandard: { icon: 'standard', label: 'builderMakeStandard', confirm: true, confirmLabel: 'builderMakeStandardConfirm', run: () => makeStandard() },
    };
    const labelOf = (c) => { const l = typeof c.label === 'function' ? c.label() : c.label; return /\s/.test(l) ? l : t(l); };
    const iconOf = c => (typeof c.icon === 'function' ? c.icon() : c.icon);

    /** What the Overview's ribbon can do: the whole design's tools. The rest work on a canvas's components. */
    const ANYWHERE = new Set(['theme', 'duplicateDesign', 'addToDashboard', 'deleteDesign', 'makeStandard', 'replaceDevice', 'exportDesign', 'importDesign', 'shortcuts']);

    /** The ribbon's tabs, each of groups of tools (Office's way: the tools under the tab, the group's name under them). */
    const RIBBON = [
      ['home', [['clipboard', ['paste', 'cut', 'copy', 'copyLook', 'pasteLook']], ['edit', ['duplicate', 'delete', 'selectAll']]]],
      ['arrange', [['align', ['alignLeft', 'alignCenter', 'alignRight', 'alignTop', 'alignMiddle', 'alignBottom']], ['distribute', ['distributeH', 'distributeV', 'sameWidth', 'sameHeight']], ['group', ['group', 'ungroup']], ['order', ['forward', 'backward']], ['layer', ['lock', 'hide']]]],
      ['view', [['zoom', ['zoomOut', 'zoom100', 'zoomIn', 'zoomFit']], ['canvas', ['outlines', 'snapGuides', 'guides']], ['theme', ['theme']]]],
      ['design', [['design', ['duplicateDesign', 'addToDashboard', 'deleteDesign']], ['kind', []], ['devices', ['replaceDevice']], ['share', ['exportDesign', 'importDesign']], ['help', ['shortcuts']]]],
    ];

    /** A group's caption: its own string, or one the page has already (View's Theme). */
    const captionOf = group => t(group === 'theme' ? 'theme' : group === 'kind' ? 'builderAware' : `builderRg_${group}`);

    /**
     * A tool's button: its icon and name (`wdb-rbtn`), or only its icon with the name as its tooltip. A `confirm` tool
     * (Delete design) takes a second tap within 3 s, its name saying so meanwhile, as the page's `confirmButton()`.
     */
    function commandButton(id, cls = 'wdb-rbtn') {
      const c = COMMANDS[id];
      const node = button(cls, '', () => {
        if (c.confirm && !(Date.now() - (node.armedAt || 0) < CONFIRM_MS)) {
          node.armedAt = Date.now();
          fillCommand(node, c);
          setTimeout(() => { if (node.isConnected) { node.armedAt = 0; fillCommand(node, c); } }, CONFIRM_MS);
          return;
        }
        node.armedAt = 0;
        c.run();
        refreshRibbon();
      });
      node.dataset.cmd = id;
      fillCommand(node, c);
      (b.cmdButtons || (b.cmdButtons = new Set())).add(node);
      return node;
    }
    function fillCommand(node, c) {
      const armed = !!node.armedAt;
      node.classList.toggle('armed', armed);
      const label = armed ? t(c.confirmLabel || 'tapAgain') : labelOf(c);
      const title = `${c.title ? t(c.title) : label}${c.keys ? ` (${c.keys})` : ''}`;
      node.title = title;
      node.setAttribute('aria-label', title);
      node.replaceChildren(toolIcon(iconOf(c)));
      if (node.classList.contains('wdb-rbtn')) node.append(el('span', 'wdb-rlabel', label));
      node.disabled = (b.mode === 'overview' && !ANYWHERE.has(node.dataset.cmd)) || (!!c.can && !c.can());
      if (c.pressed) node.setAttribute('aria-pressed', String(!!c.pressed()));
    }
    /** Every tool's button as things are now: what can be done, what's on, the zoom. */
    function refreshRibbon() {
      if (!b || !b.cmdButtons) return;
      for (const node of [...b.cmdButtons]) {
        if (!node.isConnected) { b.cmdButtons.delete(node); continue; }
        fillCommand(node, COMMANDS[node.dataset.cmd]);
      }
    }

    /**
     * The ribbon, the builder's whole bar (the user's ask, 2026-11-28: the bar above it folded into it): its head is back,
     * the name, the tabs, then the save status, Undo, Redo and Done; under it the open tab's groups of tools. Returns
     * the two, the head sticky as the page's other bars.
     */
    function ribbon() {
      const saved = storageGet(RIBBON_STORAGE) || 'home';
      const state = { collapsed: saved === 'collapsed', tab: RIBBON.some(([id]) => id === saved) ? saved : 'home' };
      const tabs = el('div', 'wdb-rtabs');
      tabs.setAttribute('role', 'tablist');
      const head = wd.bar(...barStart(), tabs, el('span', 'wd-spacer'), barEnd());
      head.classList.add('wdb-bar', 'wdb-rhead');
      const panel = el('div', 'wdb-rpanel');
      panel.setAttribute('role', 'tabpanel');
      // The Overview has no components to work on: only the tabs and tools for the whole design (Home's and Arrange's
      // were a panel of greyed-out buttons where a context aware widget opens). The tab kept is the canvas's.
      const over = b.mode === 'overview';
      const toolsOf = (group, ids) => (group === 'kind' ? (b.design.ready ? [] : [isAware(b.design) ? 'makeStandard' : 'makeAware']) : ids).filter(id => !over || ANYWHERE.has(id));
      const shown = RIBBON.filter(([, groups]) => /** @type {any[]} */ (groups).some(([group, ids]) => toolsOf(group, ids).length));
      const draw = () => {
        tabs.textContent = '';
        const open = shown.some(([id]) => id === state.tab) ? state.tab : 'design';
        for (const [id] of shown) {
          const on = id === open && !state.collapsed;
          const tb = button(`wdb-rtab${on ? ' on' : ''}`, t(`builderRibbon_${id}`), () => {
            state.tab = id;
            state.collapsed = false;
            if (!over) storageSet(RIBBON_STORAGE, id);
            draw();
          });
          // A double click on a tab folds the ribbon away, as Office's.
          tb.addEventListener('dblclick', () => { state.collapsed = true; storageSet(RIBBON_STORAGE, 'collapsed'); draw(); });
          tb.setAttribute('role', 'tab');
          tb.setAttribute('aria-selected', String(on));
          tabs.append(tb);
        }
        const fold = button('wd-icon small wdb-rfold', '', () => {
          state.collapsed = !state.collapsed;
          storageSet(RIBBON_STORAGE, state.collapsed ? 'collapsed' : state.tab);
          draw();
        }, t(state.collapsed ? 'builderRibbonShow' : 'builderRibbonHide'));
        fold.append(icon(state.collapsed ? 'down' : 'up'));
        tabs.append(fold);
        panel.textContent = '';
        panel.hidden = state.collapsed;
        if (state.collapsed) return;
        for (const [group, ids] of RIBBON.find(([id]) => id === open)[1]) {
          // Standard or context aware (a ready-made is one component: neither).
          const tools = toolsOf(group, ids);
          if (!tools.length) continue;
          const g = el('div', 'wdb-rgroup');
          const btns = el('div', 'wdb-rbtns');
          for (const id of tools) btns.append(commandButton(id));
          g.append(btns, el('span', 'wdb-rcap', captionOf(group)));
          panel.append(g);
        }
        // Where it's seen while building: the same at the end of Home.
        if (open === 'home' && !b.design.ready && !isAware(b.design)) {
          const make = button('wd-btn small wdb-make', '', () => makeAware(), t('builderMakeAware'));
          make.append(toolIcon('contexts'), el('span', null, t('builderMakeAware')));
          panel.append(make);
        }
      };
      draw();
      return [head, panel];
    }

    /** The tools' own icons (24 px, stroked as the page's), beside the page's (`icon()`). */
    const TOOL_ICONS = {
      contexts: 'M5.5 7h8A2.5 2.5 0 0 1 16 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 17.5v-8A2.5 2.5 0 0 1 5.5 7zM7 4h10.5A2.5 2.5 0 0 1 20 6.5V17',
      standard: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4z',
      overview: 'M4 4h5v5H4zM4 15h5v5H4zM13 4h7v5h-7zM13 15h7v5h-7zM9 6.5h4M9 17.5h4',
      cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
      paste: 'M9 3h6v4H9zM9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2',
      pipette: 'M14 6 5.5 14.5 4.5 19.5 9.5 18.5 18 10M13 5l6 6M16.5 3.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L18 10l-4-4z',
      brush: 'M5 3h12v5H5zM17 5.5h2v5h-7v3M11 13.5h2V21h-2z',
      duplicate: 'M9 9h11v11H9zM15 4H5a1 1 0 0 0-1 1v10M14.5 12v5M12 14.5h5',
      selectAll: 'M4 7V4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4',
      alignLeft: 'M4 3v18M8 6h11v4H8zM8 14h6v4H8z',
      alignCenter: 'M12 3v18M5 6h14v4H5zM8 14h8v4H8z',
      alignRight: 'M20 3v18M5 6h11v4H5zM10 14h6v4h-6z',
      alignTop: 'M3 4h18M6 8h4v11H6zM14 8h4v6h-4z',
      alignMiddle: 'M3 12h18M6 5h4v14H6zM14 8h4v8h-4z',
      alignBottom: 'M3 20h18M5 5h4v11H5zM14 10h4v6h-4z',
      distributeH: 'M4 3v18M20 3v18M9.5 7h5v10h-5z',
      distributeV: 'M3 4h18M3 20h18M7 9.5h10v5H7z',
      sameWidth: 'M4 5v14M20 5v14M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5',
      sameHeight: 'M5 4h14M5 20h14M12 8v8M9.5 10.5 12 8l2.5 2.5M9.5 13.5 12 16l2.5-2.5',
      group: 'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8h5v5H8zM11 11h5v5h-5z',
      ungroup: 'M4 4h7v7H4zM13 13h7v7h-7z',
      forward: 'M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h10',
      backward: 'M4 4h11v11H4zM19 9v10a1 1 0 0 1-1 1H8',
      unlock: 'M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-7A1.5 1.5 0 0 1 6.5 11zM8 11V7.5a4 4 0 0 1 7.7-1.5',
      zoomIn: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8M10.5 7.5v6M7.5 10.5h6',
      zoomOut: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8M7.5 10.5h6',
      zoom: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8',
      outlines: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
      snap: 'M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4zM6 8h4M14 8h4',
      swap: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5',
      export: 'M12 15V3M7.5 7.5 12 3l4.5 4.5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5',
      import: 'M12 3v12M7.5 10.5 12 15l4.5-4.5M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5',
      keyboard: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
    };
    const toolIcon = name => (TOOL_ICONS[name] ? window.WidgetkeeperKit.svgIcon({ d: TOOL_ICONS[name] }, 'wdb-ricon') : icon(name));
    document.addEventListener('keyup', (e) => { if (e.key === 'Alt' && b && b.measure) setMeasure(null); });
    document.addEventListener('keydown', onKey);

    Object.assign(wd, { builderPromo, renderBuilderHome, renderBuilder, flushBuilder: flush, designArt, designUsesDevice, designPartCount });
  });
})();
