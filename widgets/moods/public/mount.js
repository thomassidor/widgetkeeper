/*
 * Wires createMoodsWidget to Homey: the settings and the app's API. index.html calls it with the frame's own Homey
 * and body; a web dashboard's frame does the same. `frame` is the element whose height Homey gets.
 */
window.mountMoodsWidget = function (Homey, { root, frame }) {
  const haptic = window.WidgetkeeperKit.wireHaptic(Homey); // a tap that starts a Mood vibrates
  const REFRESH_MS = 5 * 60e3; // picks up new, renamed and deleted Moods

  const { wireFrame, wireLoad } = window.WidgetkeeperKit;
  // Homey's frame: ready, the height, and the load marks sent with the first request.
  const link = wireFrame(Homey, frame);
  window.WidgetkeeperKit.wireTileShadow(Homey); // the app's Tile shadows (kit.css)

  const settings = Homey.getSettings() || {};
  // The picked rooms (autocomplete items whose id is the zone's; `none` empties one). None: every room with Moods.
  const zones = [1, 2, 3, 4]
    .map(n => settings[`room${n}`] && settings[`room${n}`].id)
    .filter(id => typeof id === 'string' && id && id !== 'none');

  const widget = window.createMoodsWidget(root, {
    layout: settings.layout,
    t: (key, tokens) => Homey.__(key, tokens),
    onMood: async (id) => {
      // No usable API key: the widget says what to do (see the app settings).
      window.WidgetkeeperKit.refused(await Homey.api('POST', '/mood', { id }));
    },
    onHaptic: haptic,
    onHeight: link.setHeight,
  });

  const { load } = wireLoad(() => Homey.api('GET', `/state?zones=${zones.map(encodeURIComponent).join(',')}${link.perfParam()}`), {
    widget,
    // `{state, tileShadow}`: the rooms with their Moods, and the app's Tile shadows (kit.css).
    show: (res) => {
      window.WidgetkeeperKit.takeTileShadow(res);
      widget.setState(res && res.state);
    },
    ready: () => link.ready({ fonts: true }),
    every: REFRESH_MS,
  });

  window.WidgetkeeperKit.onDeviceNames(Homey, load); // room names follow the app settings' Names
  load();
};
/** The classes index.html puts on its body. */
window.mountMoodsWidget.frameClass = 'homey-widget-full';
