/*
 * Calendar: the events of up to ten iCal feeds (read by the app), each feed in its own colour. Views: a month with a
 * dot per feed on each day and the picked day's events below (`month`), a week strip and the day (`week`), the coming
 * days' events grouped by day (`list`, with day headings or the date beside), the current or next event large with two
 * more (`next`), and a wall calendar with the titles in the cells (`wall`, wide only: narrower it draws `month`). A tap
 * on an event opens its details in the card. Plain browser JS (served as-is).
 */
(function () {
  const { el, applyColors, messageLine, clockTime, onTap, paintColor } = window.WidgetkeeperKit; // ../spacer/kit.js, loaded first
  'use strict';

  const DEFAULT_STRINGS = {
    noFeeds: 'Add an iCal address in the widget settings.',
    error: 'Could not load the calendar.',
    feedFailed: '__name__ could not be read.',
    feedAddress: '__name__: the address is not valid.',
    feedFormat: '__name__ is not an iCal feed.',
    feedName: 'Calendar __n__',
    today: 'Today',
    tomorrow: 'Tomorrow',
    nothing: 'Nothing planned',
    nothingAhead: 'Nothing planned in the coming days.',
    allDay: 'All day',
    until: 'Until __date__',
    now: 'Now',
    left: '__min__ min left',
    leftHours: '__hours__ h left',
    inMin: 'in __min__ min',
    next: 'Next',
    week: 'Week __n__',
    more: '+__count__ more',
    back: 'Back',
    previous: 'Previous',
    following: 'Next',
  };

  const DAY = 864e5;
  /** Narrower than this, Month with titles draws Month: the titles would get five letters. */
  const WALL_MIN_WIDTH = 480;
  /** The wall calendar's events per cell, the last a `+N more` when there are more. */
  const WALL_PER_CELL = 3;
  const VIEWS = ['month', 'week', 'list', 'next', 'wall'];

  const pad2 = n => String(n).padStart(2, '0');
  /** `YYYY-MM-DD` of a local date. */
  const keyOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  /** A local date's midnight from `YYYY-MM-DD`. */
  function dateOf(k) {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const addDays = (k, n) => { const d = dateOf(k); return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
  const startOf = k => dateOf(k).getTime();
  /** ISO week number of a local date. */
  function isoWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const n = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - n);
    return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
  }

  /** Whether event `e` is on day `k`: an all-day one by its dates, a timed one by overlapping the day (an instant inside it). */
  function isOn(e, k) {
    if (e.allDay) return e.startDate <= k && k < e.endDate;
    const s = startOf(k), x = startOf(addDays(k, 1));
    return e.end > e.start ? e.start < x && e.end > s : e.start >= s && e.start < x;
  }

  /** Each feed's colour until another is picked (the manifest's defaults); as many as a widget takes. */
  const FEED_COLORS = ['blue', 'purple', 'orange', 'green', 'pink', 'red', 'teal', 'yellow', 'brown', 'indigo'];

  /** The widget's feeds from its settings: those with an address, each with its number, typed name and colour. */
  function calendarFeeds(settings) {
    const out = [];
    for (let n = 1; n <= FEED_COLORS.length; n++) {
      const url = settings && typeof settings[`feed${n}`] === 'string' ? settings[`feed${n}`].trim() : '';
      if (!url) continue;
      const name = typeof settings[`feed${n}Name`] === 'string' ? settings[`feed${n}Name`].trim() : '';
      out.push({ n, url, name, color: settings[`feed${n}Color`] || FEED_COLORS[n - 1] });
    }
    return out;
  }

  /**
   * @param {HTMLElement} root
   * @param {{ view?: string, days?: number|string, hidePast?: boolean, showLocation?: boolean, listStyle?: string,
   *   weekStart?: string, weekNumbers?: boolean, colorStyle?: string, feeds?: { n: number, name?: string, color?: string }[],
   *   locale?: string, now?: () => number, onRange?: () => void, onOpen?: (url: string) => void,
   *   t?: (key: string, tokens?: object) => string, onHeight?: (h: number) => void }} opts
   */
  function createCalendarWidget(root, opts = {}) {
    const t = window.WidgetkeeperKit.translator('calendar', DEFAULT_STRINGS, opts);
    const now = () => (opts.now ? opts.now() : Date.now());
    const view = VIEWS.includes(opts.view) ? opts.view : 'month';
    const days = [1, 3, 7, 14, 30].includes(Number(opts.days)) ? Number(opts.days) : 7;
    const sunday = opts.weekStart === 'sunday';
    const feeds = Array.isArray(opts.feeds) ? opts.feeds : [];

    let answer = null; // { language, feeds: [{name, ok, reason}], events: [...] }
    let today = keyOf(new Date(now()));
    let picked = today; // the day whose events show (Month, Week)
    let shown = dateOf(today); // the month or week drawn
    let detail = null; // the event whose details are open
    let lastRange = null;
    const message = messageLine(() => render(), { clear: () => { answer = null; } });

    root.classList.add('cl');
    root.dataset.view = view;
    applyColors(root, { style: opts.colorStyle });
    const body = el('div', { class: 'cl-body' }, root);
    const messageEl = el('div', { class: 'cl-message', dir: 'auto' }, root);

    const language = () => (answer && answer.language) || opts.locale || undefined;
    const formats = new Map();
    function fmt(o) {
      const id = `${language() || ''}|${JSON.stringify(o)}`;
      if (!formats.has(id)) {
        let f;
        try { f = new Intl.DateTimeFormat(language(), o); } catch { f = new Intl.DateTimeFormat('en', o); }
        formats.set(id, f);
      }
      return formats.get(id);
    }
    const time = ms => clockTime(ms, { locale: language(), pad: false });
    const dayLabel = k => fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(dateOf(k));

    /** A feed's name: the typed one, else the feed's own, else `Calendar N`. */
    function feedName(i) {
      const f = feeds[i] || /** @type {any} */ ({});
      return f.name || (answer && answer.feeds[i] && answer.feeds[i].name) || t('feedName', { n: f.n || i + 1 });
    }
    const feedColor = i => (feeds[i] && feeds[i].color) || 'blue';
    function paint(node, e) { paintColor(node, feedColor(e.feed), 'wk-color'); }

    const events = () => (answer && Array.isArray(answer.events) ? answer.events : []);
    /** Day `k`'s events: the all-day ones first, then by start. */
    function eventsOn(k) {
      return events().filter(e => isOn(e, k))
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.feed - b.feed);
    }
    const ended = e => e.end <= now();
    const running = e => !e.allDay && e.start <= now() && e.end > now();

    /** The first day the widget needs and the last: the month's grid, the week, or the coming days. */
    function range() {
      if (view === 'list' || view === 'next') return { from: today, to: addDays(today, days - 1) };
      if (view === 'week') { const first = weekStartOf(keyOf(shown)); return { from: first, to: addDays(first, 6) }; }
      const grid = monthGrid(shown);
      return { from: grid[0], to: grid[grid.length - 1] };
    }
    function weekStartOf(k) {
      const d = dateOf(k);
      return addDays(k, -((d.getDay() + (sunday ? 0 : 6)) % 7));
    }
    /** A month's days, whole weeks from the first week holding the 1st to the last holding its last day. */
    function monthGrid(date) {
      const first = keyOf(new Date(date.getFullYear(), date.getMonth(), 1));
      const last = keyOf(new Date(date.getFullYear(), date.getMonth() + 1, 0));
      const out = [];
      for (let k = weekStartOf(first); k <= last || out.length % 7; k = addDays(k, 1)) out.push(k);
      return out;
    }
    /** Tells the mount when the days it needs changed (it reads them anew). */
    function rangeChanged() {
      const r = range();
      const id = `${r.from} ${r.to}`;
      if (id !== lastRange) { lastRange = id; if (opts.onRange) opts.onRange(); }
    }

    function setState(data) {
      answer = data && typeof data === 'object' ? data : null;
      message.reset();
      render();
    }

    // Headers: a title, a Today button away from today, and the arrows.
    function header(parent, title, sub, step, away) {
      const head = el('div', { class: 'cl-head' }, parent);
      const ttl = el('div', { class: 'cl-title', dir: 'auto', text: title }, head);
      if (sub) el('span', { class: 'cl-sub', text: sub }, ttl);
      if (away) {
        const back = el('button', { class: 'cl-today', type: 'button', text: t('today') }, head);
        onTap(back, () => { picked = today; shown = dateOf(today); detail = null; render(); rangeChanged(); });
      }
      for (const [dir, label, d] of [[-1, t('previous'), 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z'], [1, t('following'), 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z']]) {
        const b = el('button', { class: 'cl-arrow', type: 'button', 'aria-label': label }, head);
        const svg = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, b, 'http://www.w3.org/2000/svg');
        el('path', { d }, svg, 'http://www.w3.org/2000/svg');
        onTap(b, () => { step(dir); render(); rangeChanged(); });
      }
    }

    /** A day cell with its number and a dot per feed with events (Month, Week). */
    function dayCell(parent, k, { out = false, weekday = null } = {}) {
      const d = dateOf(k);
      const cls = ['cl-day'];
      if (out) cls.push('out');
      if (d.getDay() === 0 || d.getDay() === 6) cls.push('weekend');
      if (k === today) cls.push('today');
      if (k === picked) cls.push('picked');
      if (k < today) cls.push('past');
      const cell = el('button', { class: cls.join(' '), type: 'button', 'data-day': k, 'aria-label': dayLabel(k) }, parent);
      if (weekday) el('span', { class: 'cl-wd', text: weekday }, cell);
      el('span', { class: 'cl-num', text: String(d.getDate()) }, cell);
      const dots = el('span', { class: 'cl-dots' }, cell);
      const seen = [];
      for (const e of eventsOn(k)) if (!seen.includes(e.feed)) seen.push(e.feed);
      for (const f of seen.slice(0, 4)) paintColor(el('i', null, dots), feedColor(f), 'wk-color');
      onTap(cell, () => { picked = k; render(); });
      return cell;
    }

    /** The weekday letters over a grid, from the week's first day. */
    function weekdayNames(style) {
      const first = weekStartOf(today);
      return Array.from({ length: 7 }, (_, i) => fmt({ weekday: style }).format(dateOf(addDays(first, i))));
    }

    function drawMonth(card) {
      const y = shown.getFullYear(), m = shown.getMonth();
      const away = picked !== today || y !== new Date(now()).getFullYear() || m !== new Date(now()).getMonth();
      header(card, fmt({ month: 'long' }).format(shown), String(y), (dir) => {
        shown = new Date(y, m + dir, 1);
        const cur = dateOf(today);
        picked = shown.getFullYear() === cur.getFullYear() && shown.getMonth() === cur.getMonth() ? today : keyOf(shown);
      }, away);
      const grid = el('div', { class: `cl-grid${opts.weekNumbers ? ' weeks' : ''}` }, card);
      if (opts.weekNumbers) el('span', { class: 'cl-dn' }, grid);
      for (const n of weekdayNames('narrow')) el('span', { class: 'cl-dn', text: n }, grid);
      monthGrid(shown).forEach((k, i) => {
        if (opts.weekNumbers && i % 7 === 0) el('span', { class: 'cl-wn', text: String(isoWeek(dateOf(addDays(k, sunday ? 1 : 0)))) }, grid);
        dayCell(grid, k, { out: dateOf(k).getMonth() !== m });
      });
      dayBlock(card, picked);
    }

    function drawWeek(card) {
      const first = weekStartOf(keyOf(shown));
      const last = addDays(first, 6);
      const a = dateOf(first), b = dateOf(last);
      const dm = fmt({ day: 'numeric', month: 'short' });
      // `Oct 5 – 11` in the language's own order, where Intl can write a range.
      const span = typeof dm.formatRange === 'function' ? dm.formatRange(a, b) : `${dm.format(a)} – ${dm.format(b)}`;
      const away = first !== weekStartOf(today) || picked !== today;
      header(card, opts.weekNumbers ? t('week', { n: isoWeek(dateOf(addDays(first, sunday ? 1 : 0))) }) : fmt({ month: 'long' }).format(a), span, (dir) => {
        shown = dateOf(addDays(first, 7 * dir));
        const k = keyOf(shown);
        picked = weekStartOf(today) === weekStartOf(k) ? today : weekStartOf(k);
      }, away);
      const strip = el('div', { class: 'cl-strip' }, card);
      const names = weekdayNames('narrow');
      for (let i = 0; i < 7; i++) dayCell(strip, addDays(first, i), { weekday: names[i] });
      dayBlock(card, picked);
    }

    /** The picked day: its date, then its events (or Nothing planned). */
    function dayBlock(card, k) {
      const block = el('div', { class: 'cl-dayblock' }, card);
      const rel = k === today ? t('today') : k === addDays(today, 1) ? t('tomorrow') : null;
      el('div', { class: 'cl-dayhead', dir: 'auto', text: rel ? `${rel} · ${dayLabel(k)}` : dayLabel(k) }, block);
      if (!dayEvents(block, k)) el('div', { class: 'cl-none', dir: 'auto', text: t('nothing') }, block);
    }

    /** Day `k`'s events in `parent`: the all-day ones as chips, then a row each. Whether there were any. */
    function dayEvents(parent, k, { ends = true } = {}) {
      let list = eventsOn(k);
      if (opts.hidePast && k === today) list = list.filter(e => !ended(e));
      const all = list.filter(e => e.allDay || (e.start < startOf(k) && e.end >= startOf(addDays(k, 1))));
      const timed = list.filter(e => !all.includes(e));
      if (all.length) {
        const chips = el('div', { class: 'cl-chips' }, parent);
        for (const e of all) chip(chips, e);
      }
      for (const e of timed) row(parent, e, k, { ends });
      return list.length > 0;
    }

    function chip(parent, e) {
      const lastDay = e.allDay ? addDays(e.endDate, -1) : keyOf(new Date(e.end - 1));
      const firstDay = e.allDay ? e.startDate : keyOf(new Date(e.start));
      const text = lastDay !== firstDay ? `${e.title} · ${t('until', { date: fmt({ day: 'numeric', month: 'short' }).format(dateOf(lastDay)) })}` : e.title;
      const c = el('button', { class: 'cl-chip', type: 'button', dir: 'auto', text }, parent);
      paint(c, e);
      if (ended(e)) c.classList.add('done');
      onTap(c, () => open(e));
    }

    /** An event's row: the feed's bar, the start (and end) time, the title and the location; now tinted with how far it's got. */
    function row(parent, e, k, { ends = true } = {}) {
      const node = el('button', { class: 'cl-ev', type: 'button' }, parent);
      paint(node, e);
      const isNow = running(e);
      if (isNow) node.classList.add('now');
      else if (ended(e)) node.classList.add('done');
      el('span', { class: 'cl-bar' }, node);
      const tm = el('span', { class: 'cl-tm' }, node);
      const startsHere = e.start >= startOf(k);
      const endsHere = e.end <= startOf(addDays(k, 1));
      el('b', { text: startsHere ? time(e.start) : '→' }, tm);
      if (ends && e.end > e.start) el('span', { text: endsHere ? time(e.end) : '→' }, tm);
      const tx = el('span', { class: 'cl-tx' }, node);
      el('span', { class: 'cl-ti', dir: 'auto', text: e.title || '–' }, tx);
      const where = opts.showLocation !== false && e.location ? e.location : '';
      if (isNow) {
        const mins = Math.max(1, Math.ceil((e.end - now()) / 60e3));
        const left = mins >= 120 ? t('leftHours', { hours: Math.round(mins / 60) }) : t('left', { min: mins });
        el('span', { class: 'cl-lo left', dir: 'auto', text: where ? `${left} · ${where}` : left }, tx);
        const prog = el('span', { class: 'cl-prog' }, tx);
        el('i', { style: `width:${Math.round(Math.min(1, (now() - e.start) / (e.end - e.start)) * 100)}%` }, prog);
      } else if (where) {
        el('span', { class: 'cl-lo', dir: 'auto', text: where }, tx);
      }
      onTap(node, () => open(e));
      return node;
    }

    /** The coming days (today and `days - 1` more) with events, grouped by day. */
    function drawList(card) {
      let any = false;
      for (let i = 0; i < days; i++) {
        const k = addDays(today, i);
        const group = el('div', { class: `cl-group${opts.listStyle === 'date' ? ' side' : ''}` }, card);
        if (opts.listStyle === 'date') {
          const d = dateOf(k);
          const big = el('div', { class: `cl-big${k === today ? ' today' : ''}` }, group);
          el('span', { class: 'cl-big-wd', text: fmt({ weekday: 'short' }).format(d) }, big);
          el('span', { class: 'cl-big-d', text: String(d.getDate()) }, big);
          const rest = el('div', { class: 'cl-rest' }, group);
          if (dayEvents(rest, k, { ends: false })) any = true;
          else group.remove();
        } else {
          const head = el('div', { class: 'cl-gh', dir: 'auto' }, group);
          const rel = k === today ? t('today') : k === addDays(today, 1) ? t('tomorrow') : null;
          el('b', { text: rel || dayLabel(k) }, head);
          if (rel) el('span', { text: dayLabel(k) }, head);
          if (dayEvents(group, k)) any = true;
          else group.remove();
        }
      }
      if (!any) el('div', { class: 'cl-none', dir: 'auto', text: t('nothingAhead') }, card);
    }

    /** The current or next event large (an all-day one only when nothing timed is on or ahead today), then two more. */
    function drawNext(card) {
      const until = startOf(addDays(today, days));
      const ahead = events().filter(e => e.end > now() && e.start < until && !(opts.hidePast && ended(e)));
      const timed = ahead.filter(e => !e.allDay);
      const lead = timed.find(running) || timed[0] || ahead[0];
      if (!lead) { el('div', { class: 'cl-none', dir: 'auto', text: t('nothingAhead') }, card); return; }
      const box = el('button', { class: 'cl-lead', type: 'button' }, card);
      paint(box, lead);
      el('span', { class: 'cl-bar' }, box);
      const tx = el('span', { class: 'cl-tx' }, box);
      let when;
      if (running(lead)) {
        const mins = Math.max(1, Math.ceil((lead.end - now()) / 60e3));
        when = `${t('now')} · ${mins >= 120 ? t('leftHours', { hours: Math.round(mins / 60) }) : t('left', { min: mins })}`;
      } else when = t('next');
      el('span', { class: 'cl-when', dir: 'auto', text: when }, tx);
      el('span', { class: 'cl-lead-ti', dir: 'auto', text: lead.title || '–' }, tx);
      el('span', { class: 'cl-lo', dir: 'auto', text: [opts.showLocation !== false ? lead.location : null, whenText(lead, true)].filter(Boolean).join(' · ') }, tx);
      onTap(box, () => open(lead));
      const rest = ahead.filter(e => e !== lead && !e.allDay).slice(0, 2);
      if (!rest.length) return;
      const then = el('div', { class: 'cl-then' }, card);
      for (const e of rest) {
        const r = el('button', { class: 'cl-ev compact', type: 'button' }, then);
        paint(r, e);
        el('span', { class: 'cl-bar' }, r);
        const k = keyOf(new Date(e.start));
        const mins = Math.round((e.start - now()) / 60e3);
        const rel = running(e) ? t('now') : k === today ? (mins < 60 ? t('inMin', { min: Math.max(1, mins) }) : time(e.start))
          : `${k === addDays(today, 1) ? t('tomorrow') : fmt({ weekday: 'short' }).format(dateOf(k))} ${time(e.start)}`;
        el('span', { class: 'cl-tm wide', dir: 'auto', text: rel }, r);
        const tx2 = el('span', { class: 'cl-tx' }, r);
        el('span', { class: 'cl-ti', dir: 'auto', text: e.title || '–' }, tx2);
        onTap(r, () => open(e));
      }
    }

    /** The wall calendar: each cell lists its events, the ones over several days as a bar across them. */
    function drawWall(card) {
      const y = shown.getFullYear(), m = shown.getMonth();
      const away = y !== new Date(now()).getFullYear() || m !== new Date(now()).getMonth();
      header(card, fmt({ month: 'long' }).format(shown), String(y), (dir) => { shown = new Date(y, m + dir, 1); }, away);
      const grid = el('div', { class: 'cl-wall' }, card);
      for (const n of weekdayNames('short')) el('span', { class: 'cl-dn', text: n }, grid);
      monthGrid(shown).forEach((k, i) => {
        const d = dateOf(k);
        const cls = ['cl-cell'];
        if (d.getMonth() !== m) cls.push('out');
        if (k === today) cls.push('today');
        const cell = el('div', { class: cls.join(' ') }, grid);
        el('span', { class: 'cl-num', text: String(d.getDate()) }, cell);
        // The ones over several days first, so their bars line up across a week.
        const list = eventsOn(k).sort((a, b) => Number(spans(b)) - Number(spans(a)) || Number(b.allDay) - Number(a.allDay) || a.start - b.start);
        const fits = list.length > WALL_PER_CELL ? WALL_PER_CELL - 1 : WALL_PER_CELL;
        for (const e of list.slice(0, fits)) {
          const first = (e.allDay ? e.startDate : keyOf(new Date(e.start))) === k || i % 7 === 0;
          const cls2 = ['cl-w'];
          if (spans(e)) cls2.push('span', first ? 'first' : 'cont');
          else if (!e.allDay) cls2.push('timed');
          const w = el('button', { class: cls2.join(' '), type: 'button', dir: 'auto', text: spans(e) || e.allDay ? e.title : `${time(e.start)} ${e.title}` }, cell);
          paint(w, e);
          onTap(w, () => open(e));
        }
        if (list.length > fits) el('span', { class: 'cl-more', text: t('more', { count: list.length - fits }) }, cell);
      });
    }
    /** Whether an event runs over more than one day. */
    function spans(e) {
      if (e.allDay) return addDays(e.startDate, 1) < e.endDate;
      return keyOf(new Date(e.start)) !== keyOf(new Date(Math.max(e.start, e.end - 1)));
    }

    /** When an event is: `14:00–15:00`, `All day`, `Until 3 Jan`; with `day`, its day first unless it's today. */
    function whenText(e, day) {
      const sk = e.allDay ? e.startDate : keyOf(new Date(e.start));
      const lastDay = e.allDay ? addDays(e.endDate, -1) : keyOf(new Date(Math.max(e.start, e.end - 1)));
      const dayPart = !day || sk === today ? '' : sk === addDays(today, 1) ? t('tomorrow') : dayLabel(sk);
      let span;
      if (e.allDay) span = lastDay !== sk ? `${t('allDay')} · ${t('until', { date: dayLabel(lastDay) })}` : t('allDay');
      else if (lastDay !== sk) span = `${time(e.start)} – ${dayLabel(lastDay)} ${time(e.end)}`;
      else span = e.end > e.start ? `${time(e.start)}–${time(e.end)}` : time(e.start);
      return [dayPart, span].filter(Boolean).join(' · ');
    }

    function open(e) { detail = e; render(); }

    /** An event's details in the card: back, the title, when, where, the calendar and the description, its links tappable. */
    function drawDetail(card, e) {
      const back = el('button', { class: 'cl-back', type: 'button', text: `‹ ${t('back')}` }, card);
      onTap(back, () => { detail = null; render(); });
      const box = el('div', { class: 'cl-detail' }, card);
      paint(box, e);
      el('div', { class: 'cl-d-ti', dir: 'auto', text: e.title || '–' }, box);
      el('div', { class: 'cl-d-when', dir: 'auto', text: whenText(e, true) || dayLabel(today) }, box);
      if (e.location) el('div', { class: 'cl-d-lo', dir: 'auto', text: e.location }, box);
      const cal = el('div', { class: 'cl-d-cal', dir: 'auto' }, box);
      el('i', null, cal);
      cal.append(feedName(e.feed));
      if (e.description) {
        const desc = el('div', { class: 'cl-d-desc', dir: 'auto' }, box);
        // Links as buttons that open through Homey (an in-app browser); the rest as text.
        for (const part of String(e.description).split(/(https?:\/\/[^\s<>"]+)/)) {
          if (/^https?:\/\//.test(part)) {
            const url = part.replace(/[).,;]+$/, '');
            const a = el('a', { href: url, class: 'cl-link', text: url, target: '_blank', rel: 'noopener' }, desc);
            if (opts.onOpen) {
              // Opened through Homey (its in-app browser), never in the widget's own frame.
              a.addEventListener('click', ev => ev.preventDefault());
              onTap(a, () => opts.onOpen(url));
            }
            if (url !== part) desc.append(part.slice(url.length));
          } else if (part) desc.append(part);
        }
      }
    }

    /** The feeds that couldn't be read, by name. */
    function feedProblems() {
      if (!answer || !Array.isArray(answer.feeds)) return '';
      return answer.feeds.map((f, i) => {
        if (!f || f.ok !== false) return '';
        const name = feedName(i);
        return t(f.reason === 'address' ? 'feedAddress' : f.reason === 'format' ? 'feedFormat' : 'feedFailed', { name });
      }).filter(Boolean).join(' ');
    }

    const reportHeight = window.WidgetkeeperKit.heightReporter(root, opts);

    function render() {
      body.textContent = '';
      if (!feeds.length) {
        message.reset();
        messageEl.textContent = t('noFeeds');
        messageEl.style.display = '';
        messageEl.classList.remove('error');
        reportHeight();
        return;
      }
      if (answer || !message.text) {
        const card = el('div', { class: 'cl-card' }, body);
        const wall = view === 'wall' && root.getBoundingClientRect().width >= WALL_MIN_WIDTH;
        root.classList.toggle('cl-wide', wall);
        if (detail) drawDetail(card, detail);
        else if (view === 'week') drawWeek(card);
        else if (view === 'list') drawList(card);
        else if (view === 'next') drawNext(card);
        else if (wall) drawWall(card);
        else drawMonth(card);
      }
      const shownMessage = message.text || feedProblems();
      messageEl.textContent = shownMessage;
      messageEl.style.display = shownMessage ? '' : 'none';
      messageEl.classList.toggle('error', !!shownMessage);
      reportHeight();
    }

    /** Every minute: what's on now, and a new day (today moves on; a picked today with it). */
    function tick() {
      const k = keyOf(new Date(now()));
      if (k !== today) {
        if (picked === today) picked = k;
        if (keyOf(shown) === today || (view !== 'month' && view !== 'wall')) shown = dateOf(k);
        today = k;
        rangeChanged();
      }
      render();
    }
    const timer = setInterval(tick, 60e3);

    if (typeof ResizeObserver === 'function') {
      let width = 0;
      new ResizeObserver(() => {
        const w = Math.round(root.getBoundingClientRect().width);
        // Month with titles draws Month below its width: drawn again when the width crosses it.
        if (view === 'wall' && (w >= WALL_MIN_WIDTH) !== (width >= WALL_MIN_WIDTH)) { width = w; render(); return; }
        width = w;
        reportHeight();
      }).observe(root);
    }

    lastRange = `${range().from} ${range().to}`;
    render();

    return {
      setState,
      setMessage: (text, transient) => message.set(text, transient),
      render,
      range,
      tick,
      stop: () => clearInterval(timer),
      t,
    };
  }

  window.createCalendarWidget = createCalendarWidget;
  window.calendarFeeds = calendarFeeds;
})();
