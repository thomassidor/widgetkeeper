/*
 * Wires createDevicePanelWidget to Homey: the settings, the app's API and its realtime events. index.html calls it
 * with the frame's own Homey and body; a web dashboard's frame does the same. `frame` is the element whose height
 * Homey gets.
 */
window.mountDevicePanelWidget = function (Homey, { root, frame }) {
  const haptic = window.WidgetkeeperKit.wireHaptic(Homey); // a tap that acts vibrates
  const { wireFrame, wireTileNames, wireDeviceState } = window.WidgetkeeperKit;
  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey); // the app's Tile shadows (kit.css)

  const settings = Homey.getSettings() || {};

  const tileNames = wireTileNames(Homey, names => widget.setNames(names));
  const widget = window.createDevicePanelWidget(root, {
    renameTiles: settings.renameTiles === true,
    onRename: (key, name) => tileNames.rename(key, name),
    chooseButtons: settings.chooseButtons === true,
    showPickers: settings.showPickers === true,
    showAlarms: settings.showAlarms !== false,
    layout: settings.layout,
    columns: settings.columns,
    color: settings.color,
    colorStyle: settings.colorStyle,
    onSet: (deviceId, capabilityId, value) => Homey.api('POST', '/set', { deviceId, capabilityId, value }),
    onHaptic: haptic,
    t: (key, tokens) => Homey.__(key, tokens),
    onHeight: link.setHeight,
  });

  // The device's panel with its tile names, now and every 5 min, and its realtime changes.
  wireDeviceState(Homey, link, widget, { event: 'devicepanel:state', tileNames });
};
/** The classes index.html puts on its body. */
window.mountDevicePanelWidget.frameClass = 'homey-widget-full';
