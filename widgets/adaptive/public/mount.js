/*
 * Wires createAdaptiveWidget to Homey: the settings, the app's API and its realtime events. index.html calls it with the
 * frame's own Homey and body; a web dashboard's frame the same. `frame` is the element whose height Homey gets.
 */
window.mountAdaptiveWidget = function (Homey, { root, frame }) {
  const haptic = window.WidgetkeeperKit.wireHaptic(Homey); // a tap that acts vibrates
  const { wireFrame, wireDeviceState, takeTileShadow } = window.WidgetkeeperKit;
  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey); // the app's Tile shadows (kit.css)

  const settings = Homey.getSettings() || {};
  const widget = window.createAdaptiveWidget(root, {
    t: (key, tokens) => Homey.__(key, tokens),
    count: settings.count,
    tileStyle: settings.tileStyle,
    details: settings.details !== false,
    press: settings.press,
    pressFor: settings.pressFor,
    color: settings.color,
    colorStyle: settings.colorStyle,
    onTrigger: (deviceId, value) => Homey.api('POST', '/trigger', { deviceId, value }),
    onHaptic: haptic,
    onHeight: link.setHeight,
  });

  // The pinned devices (the `devices` setting, none is fine), the ranked ones and those shown now, every 5 min and when
  // the page is back; realtime changes of the shown ones (Quick Actions' event).
  const state = wireDeviceState(Homey, link, widget, {
    event: 'quickactions:state',
    devicesOptional: true,
    query: () => `&count=${encodeURIComponent(settings.count || '6')}&shown=${widget.shownIds().map(encodeURIComponent).join(',')}`,
    watches: id => widget.watches(id),
    setState: (res) => {
      takeTileShadow(res);
      widget.setState(res);
    },
  });

  // The learning was forgotten (the app settings): the new order at once.
  Homey.on('adaptive:reset', () => {
    widget.resetOrder();
    state.reload();
  });
};
/** The classes index.html puts on its body. */
window.mountAdaptiveWidget.frameClass = 'homey-widget-full';
