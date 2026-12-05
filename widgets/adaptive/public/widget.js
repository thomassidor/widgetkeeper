/*
 * Adaptive Shortcuts: square buttons for the devices whose quick action is likely wanted now (the app ranks them from
 * every change on the Homey, by time of day), pinned devices first, under a greeting. A tap sets the quick action, as
 * Device Quick Actions' tiles do. The order is calm: a new ranking only refills the places of devices leaving, and
 * never while the widget is in use.
 * Plain browser JS (served as-is).
 */
(function () {
  const { el, applyColors, onTap, touchGuard, messageLine, markOffline, pressGuard } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const OPTIMISTIC_MS = 10e3; // how long a tapped button shows its new state while waiting for the device
  const CALM_MS = 2 * 60e3; // no new order this long after the widget was last touched
  const SECURE = ['locked', 'garagedoor_closed']; // the quick actions `pressFor: locks` guards, and whose rest is `true`
  const COUNTS = [3, 6, 9];

  const DEFAULT_STRINGS = {
    error: 'Could not load the devices.',
    failed: 'Could not change __name__.',
    empty: 'No devices used yet.',
    unavailable: 'Unavailable',
    tapAgain: 'Tap again',
    hold: 'Hold',
    on: 'On',
    unlocked: 'Unlocked',
    open: 'Open',
    playing: 'Playing',
    pinned: 'Pinned',
    usuallyNow: 'Usually now',
    often: 'Often',
    justUsed: 'Just used',
    minutesAgo: '__count__ min ago',
    hoursAgo: '__count__ h ago',
    yesterday: 'Yesterday',
    daysAgo: '__count__ days ago',
    morning: 'Good morning — usually now:',
    afternoon: 'This afternoon — usually now:',
    evening: 'This evening — usually now:',
    night: 'Tonight — usually now:',
    learning: 'Recently used — still learning',
  };

  // Quick Actions' glyphs, for a device without an icon of its own (copied: Homey has no shared folder for them).
  const svg = (viewBox, body) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke="#000" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`)}`;
  const LOCK_BOX = '4.4 2.4 15.2 19.2';
  const GLYPHS = {
    power: svg('3.4 2.4 17.2 18.6', '<path d="M12 3v9"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>'),
    locked: svg(LOCK_BOX, '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    unlocked: svg(LOCK_BOX, '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>'),
    play: svg('7.4 4.4 12.2 15.2', '<path d="M8 5v14l11-7z" fill="#000"/>'),
  };
  const PIN = svg('0 0 10 10', '<path d="M3 0h4l-.6 3.4L8.5 5.5v1h-3V10h-1V6.5h-3v-1L3.6 3.4z" fill="#000" stroke="none"/>');

  const baseOf = capabilityId => String(capabilityId).split('.')[0];

  /** The quick action's value at rest: off, paused, but locked and closed. */
  const restOf = capabilityId => SECURE.includes(baseOf(capabilityId));

  /** The state line of a quick action away from rest (On, Unlocked, Open, Playing), else null. */
  function awayKey(capabilityId, value) {
    if (value === restOf(capabilityId) || typeof value !== 'boolean') return null;
    const base = baseOf(capabilityId);
    if (base === 'locked') return 'unlocked';
    if (base === 'garagedoor_closed') return 'open';
    if (base === 'speaker_playing') return 'playing';
    return 'on';
  }

  function glyph(capabilityId, value) {
    const base = baseOf(capabilityId);
    if (base === 'locked') return value ? GLYPHS.locked : GLYPHS.unlocked;
    if (base === 'speaker_playing') return GLYPHS.play;
    return GLYPHS.power;
  }

  /** The greeting's key for a local hour (0–23). */
  function greetingKey(hour) {
    if (hour >= 5 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 17) return 'afternoon';
    if (hour >= 17 && hour < 23) return 'evening';
    return 'night';
  }

  /**
   * The learnt devices to show, calmly: those of `current` still `wanted` keep their places, the places of the others
   * go to the newly wanted ones in rank order, and any room left is filled after them. At most `slots`.
   * @param {string[]} current
   * @param {string[]} wanted the ranked ids, best first
   * @param {number} slots
   */
  function adaptiveSlots(current, wanted, slots) {
    const base = current.slice(0, Math.max(0, slots));
    const want = new Set(wanted.slice(0, Math.max(0, slots)));
    const incoming = wanted.slice(0, Math.max(0, slots)).filter(id => !base.includes(id));
    const out = base.map(id => (want.has(id) ? id : incoming.shift() || null));
    while (out.length < slots && incoming.length) out.push(/** @type {string} */ (incoming.shift()));
    return /** @type {string[]} */ (out.filter(Boolean));
  }

  /**
   * @param {HTMLElement} root
   * @param {{ t?: (key: string, tokens?: object) => string, count?: number|string, greeting?: boolean,
   *   color?: string, colorStyle?: string, press?: 'single' | 'double' | 'long', pressFor?: 'all' | 'locks',
   *   onTrigger?: (deviceId: string, value: boolean) => Promise<any>, onHaptic?: () => void,
   *   now?: () => number, onHeight?: (h: number) => void }} opts
   */
  function createAdaptiveWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('adaptive', DEFAULT_STRINGS, opts);
    const now = opts.now || (() => Date.now());
    const count = COUNTS.includes(Number(opts.count)) ? Number(opts.count) : 6;

    /** @type {Map<string, any>} */
    const devices = new Map(); // id → Quick Actions' device
    /** @type {Map<string, {why: string, last: number | null}>} */
    const reasons = new Map();
    let pinned = [];
    let order = []; // the learnt devices shown, in their places
    let enough = false;
    let answered = false;
    let latest = null; // the last answer, applied once the widget is left alone
    let touchedAt = -Infinity;
    let calmTimer = null;
    const optimistic = new Map(); // deviceId → { value, until }
    const guard = pressGuard({ render: () => render(), onHaptic: opts.onHaptic });
    const message = messageLine(() => render(), { clear: () => { devices.clear(); order = []; pinned = []; } });

    root.classList.add('ad');
    applyColors(root, { style: opts.colorStyle, color: opts.color, fallback: 'blue' });
    root.style.setProperty('--ad-hold', `${guard.holdMs}ms`);
    const greetingEl = el('div', { class: 'ad-greeting', dir: 'auto' }, root);
    const grid = el('div', { class: 'ad-grid' }, root);
    const messageEl = el('div', { class: 'ad-message', dir: 'auto' }, root);
    const touches = touchGuard();
    /** @type {Map<string, {button: HTMLButtonElement, icon: HTMLElement, pin: HTMLElement, name: HTMLElement, line: HTMLElement}>} */
    const tiles = new Map();

    // Any touch, click or key on the widget holds the order for a while.
    const touched = () => { touchedAt = now(); };
    for (const type of ['touchstart', 'mousedown', 'keydown']) root.addEventListener(type, touched, { passive: true });

    /** Whether the order is held: the widget was touched within `CALM_MS`. */
    const calm = () => now() - touchedAt < CALM_MS;

    /** The answer's new order, unless the widget is in use: then it's applied once it has been left alone. */
    function apply(res) {
      latest = res;
      if (calmTimer) { clearTimeout(calmTimer); calmTimer = null; }
      if (answered && calm()) {
        calmTimer = setTimeout(() => { calmTimer = null; if (latest) apply(latest); render(); }, Math.max(0, touchedAt + CALM_MS - now()) + 50);
        return false;
      }
      const ranked = Array.isArray(res.ranked) ? res.ranked : [];
      pinned = Array.isArray(res.pinned) ? res.pinned : [];
      const slots = Math.max(0, count - pinned.length);
      order = adaptiveSlots(order, ranked.map(r => r.id), slots);
      enough = !!res.enough;
      return true;
    }

    /** `{state, ranked, pinned, enough}` (the app's `/state`). */
    function setState(res) {
      const list = res && Array.isArray(res.state) ? res.state : [];
      for (const d of list) devices.set(d.id, d);
      if (res && Array.isArray(res.ranked)) for (const r of res.ranked) reasons.set(r.id, { why: r.why, last: r.last ?? null });
      apply(res || {});
      answered = true;
      message.reset();
      render();
    }

    /** Forgets the order (the learning was reset): the next answer is shown as it comes. */
    function resetOrder() {
      order = [];
      touchedAt = -Infinity;
      reasons.clear();
    }

    function pushChange({ deviceId, capabilityId, value }) {
      const d = devices.get(deviceId);
      if (!d || !d.quickAction || d.quickAction.capabilityId !== capabilityId) return;
      d.quickAction.value = value;
      const o = optimistic.get(deviceId);
      if (o && o.value === value) optimistic.delete(deviceId);
      if (guard.asking(deviceId) && guard.askedFrom(deviceId) !== value) guard.drop(deviceId);
      const r = reasons.get(deviceId);
      if (r) r.last = now();
      render();
    }

    function setMessage(text, transient) {
      message.set(text, transient);
    }

    function shownValue(d) {
      const o = optimistic.get(d.id);
      if (o && Date.now() < o.until) return o.value;
      optimistic.delete(d.id);
      return d.quickAction.value;
    }

    const guarded = qa => opts.pressFor !== 'locks' || SECURE.includes(baseOf(qa.capabilityId));
    const asksConfirm = qa => opts.press === 'double' && guarded(qa);
    function holds(id) {
      const d = devices.get(id);
      return opts.press === 'long' && !!d && !!d.quickAction && d.quickAction.actionable && guarded(d.quickAction);
    }

    function tap(id) {
      if (!holds(id)) {
        press(id);
        return;
      }
      guard.hint(id);
    }

    async function press(id) {
      const d = devices.get(id);
      if (!d || !d.quickAction || !d.quickAction.actionable || !opts.onTrigger) return;
      if (asksConfirm(d.quickAction) && guard.ask(id, shownValue(d))) return;
      const value = !shownValue(d);
      optimistic.set(id, { value, until: Date.now() + OPTIMISTIC_MS });
      setTimeout(render, OPTIMISTIC_MS + 50);
      render();
      try {
        await opts.onTrigger(id, value);
      } catch (err) {
        console.error(err);
        optimistic.delete(id);
        const tile = tiles.get(id);
        if (tile) window.WidgetkeeperKit.shake(tile.button);
        setMessage(t('failed', { name: d.name }), true);
      }
    }

    function tileFor(id) {
      let tile = tiles.get(id);
      if (!tile) {
        const button = el('button', { type: 'button', class: 'ad-tile', 'data-device': id });
        tile = {
          button,
          pin: el('span', { class: 'ad-pin' }, button),
          icon: el('span', { class: 'ad-icon' }, button),
          name: el('span', { class: 'ad-name', dir: 'auto' }, button),
          line: el('span', { class: 'ad-line', dir: 'auto' }, button),
        };
        window.WidgetkeeperKit.setMask(tile.pin, PIN, '--ad-mask');
        // A new button fades in where the leaving one was (none on the first answer: nothing moves either way).
        if (grid.childElementCount) button.classList.add('ad-new');
        onTap(button, () => tap(id), { keys: false, guard: touches, hold: guard.hold(id, () => holds(id), () => press(id)) });
        tiles.set(id, tile);
      }
      return tile;
    }

    /** Why a learnt device is shown, or how long ago it was last used. */
    function reasonText(id) {
      const r = reasons.get(id);
      if (!r) return '';
      if (enough && r.why === 'now') return t('usuallyNow');
      if (enough && r.why === 'often') return t('often');
      if (r.last === null || r.last === undefined) return '';
      const min = Math.floor((now() - r.last) / 60e3);
      if (min < 5) return t('justUsed');
      if (min < 60) return t('minutesAgo', { count: min });
      const h = Math.floor(min / 60);
      if (h < 24) return t('hoursAgo', { count: h });
      if (h < 48) return t('yesterday');
      return t('daysAgo', { count: Math.floor(h / 24) });
    }

    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);
    function render() {
      const ids = [...pinned, ...order].filter(id => devices.has(id));
      const shown = new Set(ids);
      for (const [id, tile] of tiles) {
        if (!shown.has(id)) { tile.button.remove(); tiles.delete(id); }
      }
      let placed = null;
      for (const id of ids) {
        const d = devices.get(id);
        const tile = tileFor(id);
        const want = placed ? placed.nextSibling : grid.firstChild;
        if (tile.button !== want) grid.insertBefore(tile.button, want);
        placed = tile.button;
        const missing = 'missing' in d;
        const qa = missing ? null : d.quickAction;
        const value = qa ? shownValue(d) : null;
        const confirm = !!qa && guard.asking(id);
        const hint = !!qa && guard.hinting(id);
        const isPinned = pinned.includes(id);
        const away = qa ? awayKey(qa.capabilityId, value) : null;
        tile.name.textContent = missing ? t('unavailable') : hint ? t('hold') : confirm ? t('tapAgain') : d.name;
        tile.line.textContent = missing || hint || confirm ? '' : away ? t(away) : isPinned ? t('pinned') : reasonText(id);
        tile.pin.style.display = isPinned ? '' : 'none';
        window.WidgetkeeperKit.setMask(tile.icon, missing ? null : (d.icon || (qa ? glyph(qa.capabilityId, value) : null)), '--ad-mask');
        tile.icon.classList.toggle('fallback', missing || (!d.icon && !qa));
        tile.button.classList.toggle('missing', missing);
        tile.button.classList.toggle('confirm', confirm);
        tile.button.classList.toggle('active', !!away && !confirm);
        markOffline(tile.button, !missing && d.offline, t('unavailable'));
        tile.button.disabled = !qa || !qa.actionable;
        tile.button.dataset.capability = qa ? qa.capabilityId : '';
      }
      const empty = answered && !ids.length && !message.text;
      const greet = opts.greeting !== false && answered && ids.length > 0;
      greetingEl.textContent = greet ? (enough ? t(greetingKey(new Date(now()).getHours())) : t('learning')) : '';
      greetingEl.style.display = greet ? '' : 'none';
      grid.style.display = ids.length ? '' : 'none';
      const text = message.text || (empty ? t('empty') : '');
      messageEl.textContent = text;
      messageEl.style.display = text ? '' : 'none';
      messageEl.classList.toggle('error', !!message.text && ids.length > 0);
      reportHeight();
    }

    return {
      setState, pushChange, setMessage, render, resetOrder, t,
      /** The learnt devices shown now, for the next request (`shown`), so their states come along while the order is held. */
      shownIds: () => order.slice(),
      /** Every device shown now, pinned or learnt: the realtime changes to take. */
      watches: id => pinned.includes(id) || order.includes(id),
    };
  }

  window.createAdaptiveWidget = createAdaptiveWidget;
  window.adaptiveSlots = adaptiveSlots;
  window.adaptiveGreeting = greetingKey;
})();
