/*
 * Wires createCalendarWidget to Homey: the settings and the app's API. index.html calls it with the frame's own Homey
 * and body; a web dashboard's frame does the same. `frame` is the element whose height Homey gets.
 */
window.mountCalendarWidget = function (Homey, { root, frame }) {
  // The app reads a feed again every 15 min; this picks that up.
  const REFRESH_MS = 5 * 60e3;

  const { wireFrame, wireTimeFormat, wireLoad } = window.WidgetkeeperKit;
  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey); // the app's Tile shadows (kit.css)

  const settings = Homey.getSettings() || {};
  const feeds = window.calendarFeeds(settings);

  const widget = window.createCalendarWidget(root, {
    view: settings.view,
    days: settings.days,
    hidePast: settings.hidePast === true,
    showLocation: settings.showLocation !== false,
    listStyle: settings.listStyle,
    weekStart: settings.weekStart,
    weekNumbers: settings.weekNumbers === true,
    colorStyle: settings.colorStyle,
    feeds: feeds.map(({ n, name, color }) => ({ n, name, color })),
    // A link in an event's description opens in Homey's in-app browser (a web dashboard opens a tab).
    onOpen: (url) => { try { Homey.popup(url); } catch { window.open(url, '_blank', 'noopener'); } },
    onRange: () => load(),
    t: (key, tokens) => Homey.__(key, tokens),
    onHeight: link.setHeight,
  });

  // The feeds' addresses go in the body, never in a request's address. A failed refresh keeps what's shown. The days
  // are this screen's (the widget draws them in its own zone), so the app reads them in that zone too.
  let timeZone;
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* the Homey's */ }
  const reading = wireLoad(() => {
    const { from, to } = widget.range();
    return Homey.api('POST', `/events${link.perfParam('?')}`, { feeds: feeds.map(f => f.url), from, to, timeZone });
  }, { widget, show: (data) => { widget.setState(data); }, ready: () => link.ready(), every: REFRESH_MS, empty: () => (feeds.length ? null : 'noFeeds') });
  const { load } = reading;

  // The app's time format (the settings page's): the times drawn again when it changes.
  wireTimeFormat(Homey, () => widget.render());
  load();
};
/** The classes index.html puts on its body. */
window.mountCalendarWidget.frameClass = 'homey-widget-full';
