/*
 * Moods: the Homey Moods of the picked rooms (or of every room with Moods) as pills, a card per room titled with the
 * room and how many Moods it has, or compact, a row per room whose pills scroll sideways. A tap starts the Mood
 * (through the app's personal API key); its dot turns into a check for a moment. Homey has no "current Mood", so
 * nothing stays marked. Plain browser JS (served as-is).
 */
(function () {
  const { el, applyColors, KEY_PROBLEMS, onTap, touchGuard, messageLine, shake } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  const { moodDot } = window.WidgetkeeperKit.lights;
  'use strict';

  const DONE_MS = 1500; // how long a started Mood shows its check

  const DEFAULT_STRINGS = {
    title: 'Moods',
    noRoomMoods: 'No Moods in these rooms.',
    error: 'Could not load the Moods.',
    count: '__count__ Moods',
    countOne: '1 Mood',
    moodFailed: 'Could not start __name__.',
    started: '__name__ started',
    noMoods: 'No Moods on this Homey',
    noKey: 'To start Moods, add an API key in the app settings.',
    keyScope: 'The API key may not start Moods: it needs Set Moods.',
    keyInvalid: 'The API key was not accepted.',
  };

  /**
   * @param {HTMLElement} root
   * @param {{ layout?: string, t?: (key: string, tokens?: object) => string, onMood?: (moodId: string) => Promise<any>,
   *   onHaptic?: () => void, onHeight?: (h: number) => void }} opts `layout`: `cards` (the default, a card per room) or
   *   `rows` (compact, a row per room).
   */
  function createMoodsWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('moods', DEFAULT_STRINGS, opts);
    const compact = opts.layout === 'rows';

    /** @type {{zone: {id: string, name: string}, moods: {id: string, name: string, colors: object[]}[]}[]} */
    let rooms = [];
    let loaded = false;
    /** Mood ids that just started (a check for `DONE_MS`), and those on their way. */
    const done = new Set();
    const busy = new Set();
    const message = messageLine(() => render(), { clear: () => { rooms = []; } });
    const touches = touchGuard();

    root.classList.add('mo');
    root.classList.toggle('compact', compact);
    applyColors(root, {});
    const list = el('div', { class: 'mo-list' }, root);
    const messageEl = el('div', { class: 'mo-message', dir: 'auto' }, root);

    /** `/state`'s rooms. */
    function setState(state) {
      rooms = Array.isArray(state) ? state.filter(r => r && r.zone && Array.isArray(r.moods)) : [];
      loaded = true;
      message.reset();
      render();
    }

    /** A lasting message (an error that replaces the rooms) or a transient one. */
    function setMessage(text, transient) {
      message.set(text, transient);
    }

    async function start(mood, pill) {
      if (!opts.onMood || busy.has(mood.id)) return;
      busy.add(mood.id);
      render();
      if (opts.onHaptic) opts.onHaptic();
      try {
        await opts.onMood(mood.id);
        done.add(mood.id);
        pill.setAttribute('aria-label', t('started', { name: mood.name }));
        setTimeout(() => { done.delete(mood.id); render(); }, DONE_MS);
      } catch (err) {
        console.error(err);
        shake(pill);
        const reason = err && err.reason;
        setMessage(KEY_PROBLEMS.includes(reason) ? t(reason) : t('moodFailed', { name: mood.name }), true);
      } finally {
        busy.delete(mood.id);
        render();
      }
    }

    /** Each pill by Mood id, kept between renders so a press and a shake aren't cut off. */
    const pills = new Map();
    function pillFor(mood) {
      let p = pills.get(mood.id);
      if (!p) {
        const node = el('button', { type: 'button', class: 'mo-pill' });
        const dot = el('span', { class: 'mo-dot' }, node);
        const name = el('span', { class: 'mo-name', dir: 'auto' }, node);
        p = { node, dot, name, mood };
        onTap(node, () => start(p.mood, node), { keys: false, guard: touches });
        pills.set(mood.id, p);
      }
      p.mood = mood;
      if (p.name.textContent !== mood.name) p.name.textContent = mood.name;
      const color = moodDot(mood.colors);
      p.dot.style.setProperty('--mo-swatch', color || '');
      p.dot.classList.toggle('none', !color);
      p.node.classList.toggle('done', done.has(mood.id));
      p.node.classList.toggle('busy', busy.has(mood.id));
      if (!done.has(mood.id)) p.node.removeAttribute('aria-label');
      return p.node;
    }

    /** Each room's card or row by zone id. */
    const cards = new Map();
    function cardFor(room) {
      let c = cards.get(room.zone.id);
      if (!c) {
        const node = el('div', { class: compact ? 'mo-row' : 'mo-card' });
        const head = el('div', { class: 'mo-head' }, node);
        const name = el('div', { class: 'mo-room', dir: 'auto' }, head);
        const count = compact ? null : el('div', { class: 'mo-count', dir: 'auto' }, head);
        const box = el('div', { class: 'mo-pills' }, node);
        c = { node, name, count, box };
        cards.set(room.zone.id, c);
      }
      c.name.textContent = room.zone.name;
      if (c.count) c.count.textContent = room.moods.length === 1 ? t('countOne') : t('count', { count: room.moods.length });
      let prev = null;
      for (const mood of room.moods) {
        const pill = pillFor(mood);
        if ((prev ? prev.nextSibling : c.box.firstChild) !== pill) c.box.insertBefore(pill, prev ? prev.nextSibling : c.box.firstChild);
        prev = pill;
      }
      while (prev && prev.nextSibling) prev.nextSibling.remove();
      return c.node;
    }

    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);
    function render() {
      const zones = new Set(rooms.map(r => r.zone.id));
      for (const [id, c] of cards) if (!zones.has(id)) { c.node.remove(); cards.delete(id); }
      const ids = new Set(rooms.flatMap(r => r.moods.map(m => m.id)));
      for (const id of pills.keys()) if (!ids.has(id)) pills.delete(id);
      let prev = null;
      for (const room of rooms) {
        const node = cardFor(room);
        if ((prev ? prev.nextSibling : list.firstChild) !== node) list.insertBefore(node, prev ? prev.nextSibling : list.firstChild);
        prev = node;
      }
      list.style.display = rooms.length ? '' : 'none';
      const text = message.text || (loaded && !rooms.length ? t('noRoomMoods') : '');
      messageEl.textContent = text;
      messageEl.style.display = text ? '' : 'none';
      messageEl.classList.toggle('failed', !!message.text && rooms.length > 0);
      reportHeight();
    }

    render();
    return { setState, setMessage, render, t };
  }

  window.createMoodsWidget = createMoodsWidget;
})();
