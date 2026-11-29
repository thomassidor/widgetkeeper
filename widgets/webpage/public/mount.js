/*
 * Wires createWebPageWidget to Homey: the settings, Homey's location for an address with {lat} or {lon}, and the
 * app's check of whether a page's site refuses frames. On a web dashboard (a frame of settings/dashboard.html, whose
 * widget instances are `web-<dashboard>-<widget>`) a page that may be tapped can open another one, as Dashboard
 * Shortcuts does: the page takes `popup('#/d/<id>')`. In the Homey app that would open a browser, so nothing happens.
 * index.html calls it with the frame's own Homey and body. `frame` is the element whose height Homey gets.
 */
window.mountWebPageWidget = function (Homey, { root, frame }) {
  const { wireFrame } = window.WidgetkeeperKit;
  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = wireFrame(Homey, frame);

  const settings = Homey.getSettings() || {};
  const buttons = [1, 2, 3, 4].map(n => ({ name: settings[`b${n}Name`], url: settings[`b${n}Url`] }));

  let instance = '';
  try { instance = typeof Homey.getWidgetInstanceId === 'function' ? Homey.getWidgetInstanceId() : ''; } catch (e) { /* not on the web */ }
  const web = Promise.resolve(instance).then(id => typeof id === 'string' && id.startsWith('web-'), () => false);

  const widget = window.createWebPageWidget(root, {
    t: (key, tokens) => Homey.__(key, tokens),
    url: settings.url,
    pageWidth: settings.pageWidth,
    pageHeight: settings.pageHeight,
    interactive: settings.interactive === true,
    refresh: settings.refresh,
    buttons,
    check: url => Homey.api('GET', `/check?url=${encodeURIComponent(url)}${link.perfParam('&')}`),
    onOpen: (id) => {
      web.then((yes) => {
        if (!yes) return;
        try { Homey.popup(`#/d/${encodeURIComponent(id)}`); } catch (e) { console.error(e); }
      });
    },
    onHeight: link.setHeight,
  });

  // The page's own loading isn't waited for: a slow site doesn't hold up the dashboard.
  if (!widget.needsLocation) {
    link.ready();
    return;
  }
  Homey.api('GET', `/location${link.perfParam('?')}`)
    .then(loc => widget.setLocation(loc), (err) => {
      console.error(err);
      widget.setLocation(null);
    })
    .then(() => link.ready());
};
/** The classes index.html puts on its body. */
window.mountWebPageWidget.frameClass = 'homey-widget-full';
