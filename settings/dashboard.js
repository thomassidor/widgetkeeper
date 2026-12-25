/*
 * The web dashboards page (`settings/dashboard.html`): our widgets in any browser on the home network, laid out
 * on the page itself. Served by the Homey at `/app/<appId>/settings/dashboard.html`, with no login; everything it
 * reads or changes goes through the app's API with the personal API key the user pastes (kept in this browser).
 * When the app settings set a password, the browser also signs in with it, and every request carries the session
 * token that gives (`?session=`).
 *
 * Each widget runs in an iframe of its own, unchanged `index.html` (`../widgets/<id>/index.html`, into which the
 * Homey puts its widget SDK, as on a Homey dashboard). The SDK talks to its parent frame with Homey's crossframe
 * messages (`CF2_MESSAGE` + UTF-16 hex JSON, `{type: 'tx', event, data, callbackId}`, answered by
 * `{type: 'cb', args: [err, result], callbackId}`), so this page answers them as Homey's dashboard does:
 * `getInitialData` (the widget's settings, devices, strings, dark mode), `api` (through the app's `/web/call`, to
 * the widget's own API), `registerRealtimeListener` (our app's realtime events, from Homey's realtime socket),
 * `ready`/`setHeight` (the frame's height), `popup` and `shortPressHapticFeedback`.
 *
 * Other apps' widgets (`homey:app:<appId>:<widgetId>`) run the same way from `/app/<appId>/widgets/<id>/`, but talk to
 * Homey directly with this page's key: Homey's list of them, their own API, autocompletes, strings and realtime.
 * Their frames are sandboxed (an opaque origin: they can't read this page's `localStorage`, where the key is) unless
 * the user trusts one.
 */
(function () {
  'use strict';

  /**
   * The page's parts, each in `settings/dashboard-<name>.js` (loaded after this file), in the order
   * mountWebDashboards() runs them. A part registers itself with `WidgetkeeperWeb.part(name, fn)`; `fn(wd)` is
   * the code that was once in mountWebDashboards() itself, sharing the page's state and functions through `wd`.
   */
  const PARTS = ['realtime', 'frames', 'views', 'front', 'editing', 'pages', 'settings', 'pickers', 'popups', 'sync', 'screen', 'icons', 'app', 'builder', 'nav'];
  window.WidgetkeeperWeb = {
    /** @type {Map<string, (wd: any) => void>} */
    parts: new Map(),
    part(name, fn) { this.parts.set(name, fn); },
  };

  /** English, also the fallback while the app's strings haven't loaded (they're `web.*` in locales/<lang>.json). */
  const DEFAULT_STRINGS = {
    title: 'Web Dashboards',
    keyText: 'Enter this screen\'s sign-in code. Make one in the Widgetkeeper app settings under Web dashboards → Screens and browsers.',
    keyModeText: 'Paste a personal API key from the Homey web app (Settings → API Keys) with the Devices and Control Apps permissions. It stays in this browser.',
    keyPlain: 'This address isn\'t encrypted: anything watching your home network could read the key. The Remote access address is encrypted.',
    keyPlaceholder: 'API key',
    keyUse: 'Use an API key instead',
    codeUse: 'Use a sign-in code instead',
    signInCode: 'Sign-in code',
    keyRejected: 'Homey didn\'t accept this key.',
    keyNoApps: 'Homey turned this key down: it lacks Control Apps, which the web dashboards need. Make a key with Devices and Control Apps.',
    screenCodeWrong: 'That sign-in code doesn\'t work. It may have been removed or replaced in the Widgetkeeper app settings.',
    screenCodeKey: 'This screen\'s API key lacks Control Apps. In the Widgetkeeper app settings, give the screen a new code with a new key.',
    screenCodeLocked: 'Too many wrong codes. Try again in __seconds__ s.',
    forgetKey: 'Sign out',
    signedIn: 'Signed in',
    loadFailed: 'Could not reach Widgetkeeper on your Homey.',
    retry: 'Try again',
    off: 'Web dashboards are turned off. Turn them on in the Widgetkeeper app settings in the Homey app.',
    offAway: 'Remote access is turned off. Turn it on in the Widgetkeeper app settings in the Homey app, or open this page on your home network.',
    newDashboard: 'New dashboard',
    untitled: 'Dashboard',
    widgetCount: '__count__ widgets',
    dashboards: 'Dashboards',
    missing: 'This dashboard no longer exists.',
    edit: 'Edit',
    done: 'Done',
    fullScreen: 'Full screen',
    noLive: 'No live updates',
    name: 'Name',
    columns: 'Columns',
    theme: 'Theme',
    themeAuto: 'Automatic',
    themeDark: 'Dark',
    themeLight: 'Light',
    columnWidth: 'Column width',
    columnNarrow: 'Narrow',
    columnNormal: 'Normal',
    columnWide: 'Wide',
    columnFit: 'Fit to window',
    code: 'Code',
    codeTitle: 'A Keypad code for editing this dashboard and going back to the dashboards',
    codeNone: 'No code',
    codeAny: 'Any code',
    enterCode: 'Enter the code',
    enterCodeLeave: 'Enter the code to leave this dashboard',
    codeOk: 'OK',
    codeDelete: 'Delete',
    wrongCode: 'Wrong code',
    triesLeft: 'Wrong code. Tries left: __n__',
    codeLocked: 'Too many tries. Try again in __s__ s.',
    darkLight: 'Dark or light',
    darkLightText: "Automatic follows each dashboard's theme.",
    brandTitle: 'Header',
    brandNameText: "At the top of the front page and in the browser's title, in every browser.",
    brandIcon: 'Icon',
    brandIconText: "Beside the name. One of the app's icons or a picture of your own.",
    iconDashboard: "Dashboard's icon",
    iconChoose: 'Choose an icon',
    iconNone: 'No icon',
    iconDefault: 'Default',
    iconUpload: 'Your own picture',
    iconBad: "That picture couldn't be read.",
    background: 'Background',
    bgDefault: 'Default',
    bgBlack: 'Black/White',
    bgSlate: 'Slate',
    bgOcean: 'Ocean',
    bgForest: 'Forest',
    bgPlum: 'Plum',
    bgBerry: 'Berry',
    bgSand: 'Sand',
    bgCustom: 'Custom colour',
    bgHardToRead: 'Text may be hard to read on this colour.',
    widgetBackground: 'Widget background',
    arrangeHint: 'Drag the dashboards to change their order or section.',
    arrangeHintNone: 'Drag to change the order. Add sections to group your dashboards.',
    addSection: 'Add section',
    newSection: 'New section',
    sectionName: 'Section name',
    deleteSection: 'Delete section',
    sectionEmpty: 'Drag dashboards here',
    showWidgets: 'Show on the front page',
    duplicate: 'Duplicate',
    copyName: '__name__ (copy)',
    tooManyDashboards: 'At most __max__ dashboards.',
    pages: 'Pages',
    page: 'Page',
    pageNumber: 'Page __n__',
    pageCount: '__count__ pages',
    pageName: 'Page name',
    pageLeft: 'Move the page left',
    pageRight: 'Move the page right',
    addPage: 'Add page',
    addPageHint: 'A dashboard\'s widgets are copied onto the new page; the dashboard itself stays.',
    emptyPage: 'Empty page',
    pageAdded: '__name__ added as a page',
    pageRemoved: 'Page removed',
    removePage: 'Remove page',
    moveToPage: 'Move to page',
    pageNoRoom: 'Doesn\'t fit',
    copyWidget: 'Copy to…',
    copyTitle: 'Copy to dashboard',
    copy: 'Copy',
    copyColumn: 'Column',
    copiedTo: 'Copied to __name__',
    thisDashboard: 'This dashboard',
    dashboardFull: 'Full',
    tooManyWidgets: 'At most __max__ widgets on a dashboard.',
    sync: 'Sync',
    syncTitle: 'Sync with a Homey dashboard',
    syncText: 'Keeps this dashboard and one in the Homey app the same, both ways: on demand, when it\'s opened and every night. Homey\'s own widgets stay on Homey.',
    syncPick: 'Homey dashboard',
    syncNew: 'New Homey dashboard',
    syncTaken: '__name__ (already synced)',
    syncStart: 'The first time',
    syncFromHomey: 'Homey\'s to here',
    syncFromWeb: 'This one to Homey',
    syncPrefer: 'On a conflict, keep',
    syncPreferText: 'When the same thing was changed differently on both since the last sync.',
    syncKeepHomey: 'Homey',
    syncKeepWeb: 'This one',
    syncLink: 'Start syncing',
    syncNow: 'Sync now',
    syncStop: 'Stop syncing',
    syncWith: 'Synced with __name__',
    syncedAt: 'Synced __time__',
    syncNever: 'Not synced yet',
    syncing: 'Syncing…',
    syncConflicts: '__count__ conflicts, kept: __side__',
    syncFailed: 'Sync failed: __reason__',
    syncNoKey: 'no API key saved',
    syncKeyScope: 'the API key needs full access',
    syncKeyInvalid: 'Homey no longer accepts the API key',
    syncHomeyGone: 'the Homey dashboard was deleted',
    syncTooMany: 'more than 60 widgets',
    syncError: 'Homey didn\'t answer',
    syncPageKey: 'Syncing with a Homey dashboard needs an API key with full access (Homey) in this browser.',
    syncKeyNeeded: 'Syncing needs a personal API key with full access (Homey) saved in the Widgetkeeper app settings.',
    syncUpdated: 'Updated from Homey',
    syncSettings: 'Sync with Homey dashboards',
    syncNightly: 'Sync every night',
    syncNightlyText: 'Every synced dashboard, at this time on the Homey.',
    syncTime: 'Time',
    syncAll: 'Sync all now',
    syncCount: '__count__ synced dashboards',
    pageSettings: 'Web dashboard settings',
    thisBrowser: 'This browser',
    allBrowsers: 'All browsers',
    browserOnly: 'Only for this browser: other browsers and screens keep their own.',
    appSettings: 'App settings',
    appOnly: 'For the whole app, Homey\'s own dashboards included.',
    tabSync: 'Sync',
    tabScreen: 'Screen',
    tabKiosk: 'Kiosk',
    tabSignIn: 'Sign-in',
    forgetKeyText: 'Signs this browser out: it asks for a sign-in code again.',
    keepAwake: 'Keep screen on',
    keepAwakeLock: 'The screen stays on while this page is open.',
    keepAwakeVideo: 'Uses a silent video to keep the screen on. If it still sleeps, turn off sleep in the device\'s settings.',
    dim: 'Dim',
    dimOff: 'Off',
    dimText: 'Darkens the whole page, as if the screen were turned down.',
    dimSchedule: 'Dim at set times',
    dimScheduleText: "By this device's clock. A Flow can dim too: the card Dim the web dashboards.",
    dimFrom: 'From',
    dimTo: 'To',
    dimThen: 'Dim in that time',
    dimFlowNow: 'A Flow has set __level__ % for now. Moving a slider takes over.',
    rotate: 'Rotate dashboards',
    rotateText: 'Shows the dashboards you tick in turn. A touch pauses it for a minute.',
    rotateEvery: 'Seconds on each',
    rotateEveryText: "At least 10: a dashboard's widgets load again each time it shows.",
    rotateNeedTwo: 'Tick at least two dashboards.',
    goBack: 'Go back after a while',
    goBackText: 'Returns to the dashboard you pick when nobody has touched the screen for a while.',
    goBackTo: 'Go back to',
    goBackAfter: 'Minutes without a touch',
    goBackAfterText: 'From 1 to 120.',
    goBackRotating: 'Rotate dashboards is on, so it decides what shows.',
    backupTitle: 'Backup',
    backupText: 'The dashboards you choose in one file: their layouts, widgets, settings, the names typed on tiles and the Widget Builder designs they show. A restore brings back the ones you tick, with their designs, and leaves the others.',
    backupDownload: 'Download backup',
    backupRestore: 'Restore backup',
    backupSummary: '__dashboards__ dashboards, __widgets__ widgets, saved __date__.',
    backupConfirm: 'Tap again to restore',
    backupRestored: 'Restored: __dashboards__ dashboards, __widgets__ widgets.',
    backupDesignsSkipped: 'No room for __count__ Widget Builder designs: delete some and restore again.',
    backupInvalid: 'This file is not a Widgetkeeper web dashboards backup.',
    backupDownloadCount: 'Download __count__',
    backupRestoreCount: 'Restore __count__',
    backupReplaces: 'Replaces yours',
    backupNew: 'New',
    backupTooMany: 'At most 64 dashboards: untick __count__ new ones',
    deleteDashboard: 'Delete dashboard',
    tapAgain: 'Tap again to confirm',
    addWidget: 'Add widget',
    chooseWidget: 'Choose a widget',
    settings: 'Settings',
    moveUp: 'Move up',
    moveDown: 'Move down',
    moveLeft: 'Move left',
    moveRight: 'Move right',
    drag: 'Drag to move',
    remove: 'Remove',
    undo: 'Undo',
    redo: 'Redo',
    columnRemoved: 'Column removed',
    dashboardDeleted: 'Dashboard deleted',
    discard: 'Discard',
    discardEdits: 'Tap again to discard',
    widgetRemoved: 'Widget removed',
    widgetMoved: 'Widget moved',
    widgetTitle: 'Title',
    widgetTitleHint: 'Shown above the widget. Leave it empty for none.',
    preview: 'Preview',
    width: 'Width',
    widthHint: 'How many columns it spans.',
    resize: 'Drag to change the width',
    devices: 'Devices',
    device: 'Device',
    search: 'Search',
    noDevices: 'No matching devices.',
    choose: 'Choose…',
    clear: 'Clear',
    nothingFound: 'Nothing found.',
    save: 'Save',
    cancel: 'Cancel',
    saveConflict: 'Not saved: this was also changed elsewhere.',
    saveGone: 'Not saved: this dashboard was deleted elsewhere.',
    saveAnyway: 'Save anyway',
    saveFailed: 'Could not save the dashboard.',
    passwordText: 'Enter the web dashboards password from the Widgetkeeper app settings.',
    passwordPlaceholder: 'Password',
    signIn: 'Sign in',
    passwordWrong: 'Wrong password.',
    passwordLocked: 'Too many tries. Try again in __seconds__ s.',
    sessionEnded: 'You were signed out. The password may have changed.',
    yourDashboards: 'Your dashboards',
    navKeepOpen: 'Keep open',
    navStopKeeping: 'Stop keeping open',
    navClose: 'Close',
    navAll: 'All dashboards',
    navCustomize: 'Customize this list',
    navHeld: 'This browser stays on this dashboard. Switching to another takes its code.',
    navShowHere: 'Show in this browser',
    navHiddenCount: '__count__ hidden',
    navNote: 'Drag the grips to change the order here. Hidden dashboards stay on the front page, and new ones show up here by themselves.',
    navReset: 'Reset to the front page',
    navShowHide: 'Show or hide __name__',
    navMove: 'Move __name__',
    navHiddenHere: 'Hidden in the side pane',
    navTint: 'Tint with the dashboard\'s background',
    navFootHide: 'Fold these away',
    navFootShow: 'Show more',
    kioskHelp: 'For a kiosk browser: add ?kiosk=1 to the address to hide the bar, and &nav=1 as well to keep the side pane.',
    kioskTaps: 'Or tap an empty spot five times quickly to enter or leave kiosk mode. ?softkiosk=1 starts in it; with ?kiosk=1 the taps can\'t leave it.',
    kioskOn: 'Kiosk mode. Tap five times to leave it.',
    widgetsTitle: 'Widgets',
    widgetsText: 'Everything you can put on a dashboard.',
    previous: 'Previous',
    next: 'Next',
    chooseDevices: 'Choose devices',
    chooseDevice: 'Choose a device',
    changeDevices: 'Change devices',
    changeDevice: 'Change device',
    noneChosen: 'None chosen yet.',
    missingDevice: 'Device not found',
    allRooms: 'All rooms',
    chosen: 'Chosen',
    noRoom: 'No room',
    selectAll: 'Select all',
    clearAll: 'Clear all',
    chosenCount: '__count__ chosen',
    dragToOrder: 'Drag to change the order.',
    chooseValue: 'Choose a value',
    changeValue: 'Change the value',
    allDevices: 'All devices',
    noValues: 'No matching values.',
    valueOn: 'On',
    valueOff: 'Off',
    missingValue: 'Value not found',
    otherApps: 'Other apps',
    noWidgets: 'No matching widgets.',
    allWidgets: 'All',
    groupControl: 'Lights and control',
    groupSecurity: 'Security and sensors',
    groupClimate: 'Climate and weather',
    groupEnergy: 'Energy',
    groupValues: 'Values',
    groupCharts: 'Charts',
    groupFlows: 'Flows and variables',
    groupTime: 'Time and notes',
    groupLayout: 'Layout and navigation',
    otherAppsKey: 'Other apps\' widgets need an API key with full access (Homey) in this browser.',
    otherAppsFailed: 'Could not read other apps\' widgets.',
    notInstalled: '__name__ isn\'t installed.',
    trustTitle: 'Trust this widget',
    trustHint: 'Runs it outside the sandbox, for a widget that doesn\'t work in it. A trusted widget can read this browser\'s API key.',
    scaleTitle: 'Size as on Homey',
    scaleHint: 'Lays it out at a phone\'s width and scales it to fill the column, so it wraps and sizes as on Homey\'s dashboard.',
    popupElsewhere: 'Answered on another screen: __button__',
    popupClose: 'Close',
    popupLive: 'Live',
    popupPictureFailed: 'The picture could not be loaded',
    popupAnswerFailed: 'The answer didn\'t reach Homey',
    about: {
      electricity: 'Live power, the day\'s prices and your usage in charts.',
      thermostat: 'Three preset buttons for a thermostat or an aircon.',
      quickactions: 'Small tiles that switch a device with one tap.',
      groupaction: 'One tile that switches several devices at once: every light in a room, every lock.',
      sensoralarms: 'Tiles that turn red when a sensor raises an alarm.',
      sensordots: 'Motion, doors and cameras as a grid of dots.',
      roomhealth: "Each room's temperature, humidity and air at a glance, yellow to red when one is off.",
      valuematrix: 'Devices or rooms against chosen values, green, orange or red by their range.',
      adaptive: 'Quick actions that learn what you use when: the coffee machine in the morning, the TV at night.',
      battery: "Each device's battery in one tile, lowest first, yellow and red when low.",
      devicepanel: "One device's buttons and options in a card, as its page in the Homey app.",
      calendar: 'Your iCal calendars as a month, a week, a list or what’s next.',
      moods: "Your rooms' Homey Moods as buttons, a card per room.",
      valueboard: 'Every value of the picked devices, by room or by device, as tiles or compact lines.',
      weather: 'The forecast, hour by hour, up to 9 days ahead.',
      pollen: "Today's pollen and the UV peak, for Europe.",
      heatmap: 'A week of any value as a weekday × hour heatmap.',
      cameras: 'Camera snapshots, with live video on a tap.',
      values: 'Any device value as a compact tile.',
      combined: 'One value of several devices as one: the average, the sum, the lowest or the highest.',
      flowtiles: 'Tiles your Flows write: a text or number, an icon, a colour and a fill.',
      lights: 'Light tiles with brightness and colour at hand.',
      lightrooms: "Every room's lights on a card: switch a room, or open it for its lights and Moods.",
      sparklines: 'Values with a small chart of their recent history.',
      charts: 'How did it go? One value over any span, or against the period before or a second value.',
      totals: 'How much a value went up per hour, day or month: kWh, rain, hours of TV.',
      scatter: "One value against another, a dot per hour: does the heat pump work harder when it's colder?",
      typicalday: "Today's line over the usual day and its spread: is today unusual?",
      dailyrange: "Each day's lowest to highest as a bar: how much did it swing?",
      compare: "One value across devices, now and its range today, sorted: which room is warmest?",
      timeline: 'When was it on, open or moving? A row per value over the day.',
      stacked: 'Several values stacked on one time axis, the rest of a total as Other: who uses the power?',
      lines: 'Up to six values over time on one chart, a line each: every room\'s temperature side by side.',
      gauge: 'One value now on a bar or dial, green to red by level if you like: is the air still good?',
      variables: 'Variables as rows you can switch or change.',
      varpresets: 'Buttons that set a variable to preset values.',
      keypad: 'Buttons behind an optional code that start Flows or set a state.',
      flows:'Start flows with a tap, in your colours and icons.',
      price: 'The electricity price now and in the coming hours.',
      timers: 'Kitchen timers that keep running on your Homey.',
      locks: 'Every lock and door at a glance.',
      curtains: 'Open, close or set curtains and blinds.',
      media: 'A speaker\'s music, volume and sources in one card.',
      clock: 'The time and date, with the weather now if you like.',
      textline: 'A note on a tile or a Post-it, typed in or written by your Flows.',
      spacer: 'Empty space to line up widgets in columns.',
      dayssince: "Days since a chore was done, turning red when it's due.",
      stack: 'Widgets from another dashboard, taking turns.',
      shortcuts: 'Jump to your other web dashboards, in your colours and icons.',
      custom: 'Your own widget from components: values, switches, sliders, gauges and more, Flows included.',
      webpage: 'Any web page, scaled to fill the widget.',
      popups: 'Shows the popups that Flows send to its screen name here too.',
    },
    // The Widget Builder (dashboard-builder.js).
    builderTitle: "Widget Builder",
    groupBuilder: "Widget Builder",
    builderPromoTitle: "New: build your own widgets",
    builderPromoText: "Put values, switches, charts and Flows together in the Widget Builder, then place the widget on any dashboard.",
    builderPromoOpen: "Open Widget Builder",
    builderPromoHide: "Hide",
    builderHomeHint: "Build your own widgets from components.",
    builderGroup_mine: "Your ready-mades",
    builderMineHint: "Components you saved to reuse, in any design or a Repeater.",
    builderSpanN: "__n__ col.",
    builderSample: "Preview with: __name__",
    builderSampleHint: "The device the preview uses as the widget's device",
    builderNoSample: "no device yet",
    builderSaveReady: "Save as ready-made",
    builderSaveReadyHint: "Keeps a copy to add again in any design, or to repeat per device in a Repeater.",
    builderSavedReady: "Saved __name__ as a ready-made",
    builderLinkedHint: "Follows the ready-made “__name__”: a change to it shows here too. Detach it to change this one on its own.",
    builderLinkedGone: "The ready-made it followed is gone.",
    builderEditReady: "Edit the ready-made",
    builderDetach: "Detach",
    builderDeleteReady: "Delete __name__",
    builderReadyRepeated: "A Repeater in __designs__ repeats it: remove that Repeater first.",
    builderUseDeviceHint: "Shown wherever the ready-made uses the widget's device. Empty: the widget's own.",
    builderAnyDevice: "The widget's device",
    builderAnyDeviceHint: "Uses the device picked where the widget is placed, or each device of a Repeater.",
    builderAnyDeviceOf: "Widget's device (here __name__)",
    builderSeries: "Values",
    builderAddSeries: "Add value",
    builderChartStyle: "Draw as",
    builderChart_line: "Lines",
    builderChart_bars: "Bars",
    builderAxis: "Show axes",
    builderEachNoReady: "First save a component as a ready-made (Settings → Save as ready-made). The Repeater shows it once per device.",
    builderEachReady: "Repeats",
    builderEachReadyHint: "Each device takes the place of the widget's device.",
    builderEachDevices: "Devices",
    builderEach_pick: "Picked",
    builderEach_cap: "Every device with",
    builderShapeGrey: "Grey",
    builderTextColour: "Text colour",
    builderTextColourHint: "Automatic is dark or light, to suit the background.",
    builderOwnColour: "Your own colour",
    builderGroupHint: "Your designs from the Widget Builder.",
    builderNewAbout: "Opens the Widget Builder.",
    builderBoxStyleHint_pill: "A pill has no edge.",
    builderBoxStyleHint_none: "No edge: only its fill shows.",
    builderNew: "New design",
    builderUntitled: "New design",
    builderPartCount: "__count__ components",
    builderName: "Design name",
    builderSaved: "Saved",
    builderSaving: "Saving…",
    builderNotSaved: "Not saved",
    builderDelete: "Delete design",
    builderAddTo: "Add to dashboard",
    builderAdded: "Added to __name__",
    builderOpen: "Open",
    builderNoDashboards: "You don't have any web dashboards yet.",
    builderParts: "Components",
    builderLayers: "Layers",
    builderLayersHint: "Components higher in the list are drawn on top.",
    builderSearch: "Search components",
    builderNoMatches: "No components found.",
    builderGroup_layout: "Layout",
    builderGroup_show: "Display",
    builderGroup_control: "Controls",
    builderAdd: "Add __name__",
    builderAddsTop: "Tap to add at the bottom, or drag into place.",
    builderAddsInto: "Tap to add to __name__, or drag into place.",
    builderEmpty: "No components yet.",
    builderPreview: "Preview",
    builderMuted: "Muted",
    builderVivid: "Vivid",
    builderDarkMode: "Dark mode",
    builderLightMode: "Light mode",
    builderTip: "Tap to select, tap again for what's inside or underneath. Drag to move, drag an edge or corner to resize. Changes are saved automatically.",
    builderFine: "Grid",
    builderFree: "Free",
    builderNothingHint: "Add a component from the list, or select one in the preview to edit it.",
    builderTab_part: "Settings",
    builderTab_look: "Style",
    builderTab_rules: "Rules",
    builderIn: "__kind__ in __name__",
    builderText: "Text",
    builderTextDefault: "Text",
    builderSize: "Text size",
    builderSmall: "Small",
    builderAlign: "Alignment",
    builderLeft: "Left",
    builderCenter: "Centre",
    builderRight: "Right",
    builderPartName: "Label",
    builderNameHint: "Device name",
    builderFrom: "Source",
    builderDevice: "Device",
    builderVariable: "Variable",
    builderValue: "Device value",
    builderLoading: "Loading…",
    builderValueGone: "Device not found. Choose another.",
    builderStarts: "Flow to start",
    builderTapTrigger: "None (Flow card only)",
    builderStartsHint: "Starting a Flow needs an API key. With None, a tap only triggers the card “A Widget Builder button was tapped”.",
    builderMin: "Minimum",
    builderMax: "Maximum",
    builderAuto: "Automatic",
    builderStep: "Step size",
    builderChoices: "Options",
    builderChoicesHint: "Each option has a label and the value it sets. Choosing a device fills these in from its values.",
    builderLabel: "Label",
    builderChoiceValue: "Value",
    builderAddChoice: "Add option",
    builderUnits: "Unit",
    builderMode: "Placement",
    builderNone: "None",
    builderColour: "Colour",
    builderGradient: "Gradient",
    builderGradientFrom: "Start colour",
    builderTo: "End colour",
    builderAngle: "Angle (°)",
    builderPlace: "Position and size",
    builderPlaceFine: "Position and size (12-column grid)",
    builderPlaceFree: "Position and size (% of the container)",
    builderColumn: "Column",
    builderRow: "Row",
    builderLeftPc: "X (%)",
    builderTopPc: "Y (%)",
    builderWidth: "Width",
    builderHeight: "Height",
    builderRemove: "Delete component",
    builderNoColour: "Default",
    builderColourHint: "Colours the icon, switch, bar or graph. A colour from a rule fills the whole background.",
    builderZonesColourHint: "Its colours follow the level. To pick one, set Settings → Colour by level to One colour.",
    builderIcon: "Icon",
    builderNoIcon: "No icon",
    builderChange: "Change",
    builderIconHint: "Without an icon, a device value shows its own.",
    builderIconGrow: "Size to fit the box",
    builderDeviceIcon: "The device’s own icon",
    builderDeviceIconHint: "As in the Homey app, instead of the value’s icon. A picked icon still wins.",
    builderDeviceIconItemsHint: "Each item shows its device’s icon, as in the Homey app.",
    builderIconGrowHint: "Off, it's 34 px at most.",
    builderStyle: "Box",
    builderStyleTile: "Tile",
    builderStylePill: "Pill",
    builderStyleNone: "None",
    builderStyleHint_tile: "A thin edge, and a shadow in light mode.",
    builderStyleHint_pill: "No edge, the icon beside the name and state.",
    builderStyleHint_none: "Straight on the widget's background.",
    builderStyleHint_postit: "A sticky note in the paper colour below.",
    builderOp_above: "Is above",
    builderOp_below: "Is below",
    builderOp_between: "Is between",
    builderOp_is: "Is",
    builderOp_isNot: "Is not",
    builderRuleValue: "For example 25 or open",
    builderRuleExample: "For example __value__",
    builderHide: "Hide it",
    builderRulesLead: "Checks",
    builderNoRules: "No rules yet.",
    builderColorBy: "Colour by value",
    builderColorByHint: "Blends from the lowest colour to the highest along the value’s range. A rule’s colour still wins.",
    builderColorLow: "At the lowest",
    builderColorMid: "In the middle",
    builderColorHigh: "At the highest",
    builderItemRules: "Each item’s colour",
    builderItemRulesHint: "Checks each item’s own value; the first rule that matches colours it.",
    builderAddRule: "Add rule",
    builderRulesHint: "A rule colours or hides the component by its value; the first rule that matches wins. For on/off values, type on, off, open or closed.",
    builderResetNever: "Never",
    builderResetHour: "After 1 hour",
    builderResetMidnight: "At midnight",
    builderInput: "Flow input",
    builderFlowInputs: "Flow inputs",
    builderInputsHint: "Let your Flows change what your widgets show: a message, a number, a colour, an icon, or whether something is shown.",
    builderInputsStep1: "Make an input",
    builderInputsStep1Hint: "Give it a name and a type, such as Parcel (a text) or Away (a yes/no).",
    builderInputsStep2: "Use it in a design",
    builderInputsStep2Hint: "Tap ⚡ beside a component's setting, such as its text or colour, and pick the input.",
    builderInputsStep3: "Set it from a Flow",
    builderInputsStep3Hint: "Add a card like Set a Widget Builder text input to a Flow. Every widget using the input changes at once.",
    builderInputBolt: "Set by a Flow",
    builderInputPopHint: "Pick a Flow input, or make one. A Flow card then sets this setting; without a value it shows its own.",
    builderInputShownHint: "A yes/no Flow input: No hides the component; Yes, or no value, shows it.",
    builderInputPageHint: "A number from 1, or a page's name: a Flow setting it turns to that page, and a tap still turns it.",
    builderInputFollows: "Follows __name__",
    builderInputNow: "now __value__",
    builderInputNoValue: "no value yet",
    builderInputGone: "Its Flow input was deleted: the setting's own shows.",
    builderInputNew: "New Flow input",
    builderInputNameHint: "Flow cards list it by this name.",
    builderInputNamePlaceholder: "A name, such as Parcel",
    builderInputNewName: "Flow input",
    builderInputName: "Name",
    builderInputAdd: "Create",
    builderInputType: "Type",
    builderInputTypeHint: "A new type clears its values.",
    builderInputType_text: "Text",
    builderInputType_number: "Number",
    builderInputType_yesno: "Yes/no",
    builderInputType_color: "Colour",
    builderInputType_icon: "Icon",
    builderInputPerDevice: "Per device",
    builderInputPerDeviceHint: "A value for each device a design shows (a design for any device, a Repeater's copies); where a device has none, the one for every device.",
    builderInputReset: "Clear the value",
    builderInputCard: "Flow card: __card__",
    builderInputUnbind: "Stop following",
    builderInputTaken: "Another Flow input has that name.",
    builderFeed: "JSON feed",
    builderFeeds: "JSON feeds",
    builderFeedsHint: "Values from any web address that answers in JSON, such as a weather station, departures or your own server. Your Homey reads them, so addresses on your home network work too.",
    builderFeedNew: "New JSON feed",
    builderFeedName: "Name",
    builderFeedAddress: "Address",
    builderFeedAddressHint: "An http or https address. Your Homey reads it, so a key in it never reaches a browser.",
    builderFeedEvery: "Read",
    builderEveryHours: "Every __n__ h",
    builderFeedHeaders: "Headers",
    builderFeedHeadersHint: "Sent with each read, e.g. Authorization. Their values stay on your Homey and aren't shown again.",
    builderFeedHeaderName: "Header",
    builderFeedHeaderValue: "Value",
    builderFeedHeaderKept: "Kept on your Homey",
    builderFeedAddHeader: "Add header",
    builderFeedDelete: "Delete __name__",
    builderFeedLook: "Look inside",
    builderFeedReadNow: "Read now",
    builderFeedReadAt: "Read at __time__",
    builderFeedNotRead: "Not read yet",
    builderFeedError_address: "The address isn't an http or https address.",
    builderFeedError_fetch: "Couldn't reach the address.",
    builderFeedError_status: "The address answered with an error.",
    builderFeedError_large: "The answer is over 2 MB.",
    builderFeedError_json: "The answer isn't JSON.",
    builderFeedError_missing: "This feed was deleted.",
    builderFeedTaken: "Another JSON feed has that name.",
    builderFeedFull: "At most 20 JSON feeds.",
    builderFeedCards: "Flow cards: A Widget Builder JSON feed changed · Read a Widget Builder JSON feed again",
    builderFeedPick: "Pick",
    builderFeedPickTitle: "Pick a value",
    builderFeedPickList: "Pick a list",
    builderFeedPathHint: "Where the value is in the feed, e.g. current.temp or items[0].name.",
    builderFeedItem: "Each item",
    builderFeedWhole: "The whole feed",
    builderFeedNone: "Add a JSON feed on the Widget Builder's home page first.",
    builderFeedNoItem: "The list has no items now.",
    builderFeedMore: "__n__ more",
    builderFeedList: "List",
    builderFeedListHint: "The list in the feed, e.g. forecast or data.items; an object's entries work too.",
    builderFeedItemName: "Name from",
    builderFeedItemValue: "Value from",
    builderFeedItemHint: "Paths within each item, e.g. day or temp.max; ~ is an object's key.",
    builderFeedItemKey: "Its key",
    builderFeedEachHint: "In the ready-made, pick JSON feed → Each item for what each copy shows.",
    builderItemsFrom: "Items from",
    builderItemsFrom_devices: "Devices",
    builderItemsFrom_feed: "JSON feed",
    builderEach_feed: "JSON list",
    builderSort_feed: "As in the feed",
    builderInputDevices: "own value on __count__ devices",
    builderInputUsedBy: "Used in __names__",
    builderInputUnused: "Not used yet",
    builderInputDelete: "Delete this Flow input",
    builderShown: "Shown",
    builderShownAlways: "Always",
    builderYes: "Yes",
    builderNo: "No",
    builderAction_input: "Set a Flow input",
    builderInputCard_text: "Set a Widget Builder text input",
    builderInputCard_number: "Set a Widget Builder number input",
    builderInputCard_yesno: "Set a Widget Builder yes/no input",
    builderInputCard_color: "Set a Widget Builder colour input",
    builderInputCard_icon: "Set a Widget Builder icon input",
    builderTimeNow: "Time",
    builderRef_clock: "The time",
    builderRef_date: "The date",
    builderRef_weekday: "The weekday",
    builderRefs: "Values in the text",
    builderInsert: "Insert value",
    builderRefsHint: "Each value shows where its {1}, {2}… stands in the text.",
    builderShowsAs: "Shows as: __text__",
    builderShape_rect: "Rectangle",
    builderShape_circle: "Circle",
    builderShape_line: "Line",
    builderFill: "Fill",
    builderOpacity: "Opacity (%)",
    builderRadius: "Corner radius (px)",
    builderThickness: "Thickness (px)",
    builderDirection: "Direction",
    builderHorizontal: "Horizontal",
    builderVertical: "Vertical",
    builderCalc: "Calculation",
    builderCalc_sum: "Sum",
    builderCalc_avg: "Average",
    builderCalc_median: "Median",
    builderCalc_min: "Lowest",
    builderCalc_max: "Highest",
    builderCalc_diff: "Difference (1 − 2)",
    builderCalc_count: "Count",
    builderCalc_formula: "Formula",
    builderInputs: "Values",
    builderAddInput: "Add value",
    builderCountWhen: "Count the values that…",
    builderFormula: "Formula",
    builderFormulaBad: "Can't read this formula.",
    builderFormulaHint: "The values are a, b, c… as listed above. For example (a + b) / 2 or max(a, b) − c. Use a point for decimals.",
    builderDecimals: "Decimals",
    builderSourceOnlyHint: "Hidden on the dashboard: use it in a text or in rules.",
    builderSinceHint: "Shows how long ago the value last changed. Rules compare minutes.",
    builderRuleOfSelf: "Its own value",
    builderRuleOfOther: "Another value",
    builderRulesOtherHint: "This component has no value of its own: each rule checks a value you pick. The first rule that matches wins.",
    builderFromComponent: "Component",
    builderPages: "Pages",
    builderEditPage: "Editing page",
    builderEditPageHint: "The preview shows this page. New components go on it.",
    builderPageList: "Pages",
    builderPageN: "Page __n__",
    builderAddPage: "Add page",
    builderNav: "Switch pages with",
    builderNav_tabs: "Tabs",
    builderNav_dots: "Dots",
    builderNav_state: "A widget state",
    builderPageBy: "Widget state",
    builderPageByHint: "Off shows page 1, on page 2. A choice shows the page in its option's place.",
    builderOnPage: "Page",
    builderStateType: "Type",
    builderState_toggle: "On or off",
    builderState_choice: "Choice",
    builderInitial: "Starts as",
    builderInitialOn: "Starts on",
    builderStateHint: "Kept by this widget, on this screen only. Use it in rules, texts and buttons, or to switch pages.",
    builderPress: "Press",
    builderPress_tap: "Tap",
    builderPress_confirm: "Tap twice",
    builderPress_long: "Hold",
    builderActions: "Actions",
    builderAddAction: "Add action",
    builderActionValue: "Value: on, off, toggle, 21 …",
    builderActionInputValue: "Value: toggle, +1, now …",
    builderActionsHint: "Done in order when the button is pressed. Setting a variable or starting a Flow needs an API key.",
    builderAction_set: "Set a device value",
    builderAction_variable: "Set a variable",
    builderAction_flow: "Start a Flow",
    builderAction_dashboard: "Open a dashboard",
    builderAction_url: "Open a web address",
    builderUrl_same: "This window",
    builderUrl_new: "New tab",
    builderUrlHint: "Starts with https:// or http://. This window replaces the web dashboard; the Homey app opens it in its own browser.",
    builderAction_state: "Set a widget state",
    builderImageFrom: "Image from",
    builderHtml: "Your HTML",
    builderHtmlHint: "HTML, CSS and SVG, with animations. Scripts and links don’t work.",
    builderHtmlLong: "Not saved: it’s over __max__ characters.",
    builderImage_url: "Web address",
    builderImage_device: "Device",
    builderImageUrl: "Address",
    builderImageUrlHint: "Starts with https://.",
    builderRefresh: "Refresh",
    builderRefreshNever: "Never",
    builderEveryMin: "Every __n__ min",
    builderFit: "Fit",
    builderFit_cover: "Fill",
    builderFit_contain: "Whole image",
    builderRings: "Rings",
    builderAddRing: "Add ring",
    builderRingsHint: "Up to three, outermost first. Rules check the first ring's value.",
    builderRingMiddle: "In the middle",
    builderRingMiddle_value: "First ring's value",
    builderRepeatCap: "Devices with",
    builderRepeatCapHint: "Lists every device that has this value.",
    builderRepeatZone: "Room",
    builderEverywhere: "Everywhere",
    builderRepeatOnly: "Only those that…",
    builderItemStyle: "Show as",
    builderItem_row: "Rows",
    builderItem_tile: "Tiles",
    builderRepeatSort: "Order",
    builderSort_name: "By name",
    builderSort_up: "Lowest first",
    builderSort_down: "Highest first",
    builderRepeatLimit: "Show at most",
    builderColumns: "Columns",
    builderRepeatControl: "Tap to switch",
    builderRepeatControlHint: "Where the device allows it.",
    builderRepeatEmpty: "Text when empty",
    builderRepeatEmptyHint: "Nothing to show",
    builderRepeatHint: "As a value elsewhere, it's the number of devices listed.",
    builderSegments: "Segments",
    builderAddSegment: "Add segment",
    builderSegmentsHint: "Each value's share, in its own colour. Rules check the sum.",
    builderBarStyle: "Shape",
    builderBarStyle_bar: "Bar",
    builderBarStyle_donut: "Donut",
    builderScale: "100 % is",
    builderScale_sum: "The sum",
    builderScale_max: "A maximum",
    builderLegend: "Show the values",
    builderLegendDonutHint: "A donut shows them from 3 columns wide.",
    builderTrendSpan: "Compared with",
    builderPercent: "As a percentage",
    builderTrendHint: "The change since the start of the period. Rules check the change.",
    builderSizeDisplay: "Extra large",
    builderDim: "Colour strength",
    builderDim_widget: "Standard",
    builderDim_half: "Half",
    builderDim_full: "Full",
    builderDimHint: "Standard matches the other tiles: a tint in Muted, solid in Vivid (a colour of your own is always solid). Full is the bright colour in both.",
    builderSizeDefault: "Normal",
    builderSizeLarge: "Large",
    builderOverflow: "Long text",
    builderOverflow_ellipsis: "Cut off with …",
    builderOverflow_scroll: "Scroll",
    builderOverflow_wrap: "Show on more lines",
    builderStylePostit: "Post-it note",
    builderPaper: "Paper colour",
    builderChart_area: "Line with area",
    builderSmooth: "Smooth chart lines",
    builderChartScale: "Scale",
    builderChartScale_fit: "Fit to the values",
    builderChartScale_zero: "Start at zero",
    builderNegative: "Below zero in yellow",
    builderChartLegend: "Legend",
    builderChartLegend_above: "Above the chart",
    builderChartLegend_below: "Below the chart",
    builderChartLegend_hidden: "Hidden",
    builderHeader: "Show the values at the top",
    builderSeriesTitle: "Title",
    builderCount: "Time span",
    builderUnit: "Unit",
    builderLeaveOut: "Leave out the current period",
    builderZones: "Colour by level",
    builderZones_none: "One colour",
    builderZones_rising: "Higher is worse",
    builderZones_falling: "Lower is worse",
    builderYellowAt: "Yellow at",
    builderRedAt: "Red at",
    builderShowRange: "Show the range",
    builderActive: "When on",
    builderActive_tint: "Tint",
    builderActive_lighter: "Lighter",
    builderReadOnly: "Read only",
    builderStepVariable: "Step for − and +",
    builderFillBy: "Fill by a percentage",
    builderRedBelow: "Red below (%)",
    builderYellowBelow: "Yellow below (%)",
    builderUnit_minutes: "Minutes",
    builderUnit_hours: "Hours",
    builderUnit_days: "Days",
    builderUnit_weeks: "Weeks",
    builderUnit_months: "Months",
    builderUnit_years: "Years",
    builderUnit_calDays: "Days from midnight",
    builderUnit_calWeeks: "Weeks from Monday",
    builderUnit_calMonths: "Months from the 1st",
    builderUnit_calYears: "Years from 1 January",
    builderTextMuted: "Dimmed text",
    builderReady_value2: "Two values",
    builderFillByHint: "Fills it from the left up to the value's percentage: red or yellow below these levels, else green.",
    builderShowRangeHint: "The lowest to the highest value over its time span. Only for a device value.",
    builderWeight: "Weight",
    builderWeight_regular: "Regular",
    builderWeight_medium: "Medium",
    builderWeight_bold: "Bold",
    builderFollows: "Follows a value",
    builderFollowsHint: "Shows the value's own icon, such as a lock open or closed. Rules can swap it.",
    builderWhenTapped: "When tapped",
    builderWhenTappedHint: "Done in order when it's tapped.",
    builderShowParts: "Show",
    builderEl_icon: "Icon",
    builderEl_name: "Label",
    builderEl_value: "Value",
    builderEl_graph: "Graph",
    builderKeepColour: "Same colour",
    builderRuleIcon: "Icon while it matches",
    builderRuleIconNone: "Also change the icon",
    builderRefName: "Its name instead",
    builderRefRoom: "Its room instead",
    builderRefUnits: "With unit",
    builderRefStrip: "Without ending",
    builderGroup_ready: "Ready-made",
    builderReady_value: "Value tile",
    builderReady_chart: "Chart tile",
    builderReady_gauge: "Gauge tile",
    builderReady_level: "Level tile",
    builderReady_status: "Status tile",
    builderReady_slider: "Slider tile",
    builderReady_trend: "Trend tile",
    builderReady_clock: "Clock",
    builderReady_flowvalue: "Flow value tile",
    builderRef_seconds: "The time with seconds",
    builderRef_since: "Time since a change",
    builderRef_sinceInput: "Time since a Flow input was set",
    builderRef_until: "Time until",
    builderCalc_change: "Change over time",
    builderCalc_since: "Minutes since a change",
    builderRibbon_home: "Home",
    builderRibbon_arrange: "Arrange",
    builderRibbon_view: "View",
    builderRibbon_design: "Design",
    builderRibbonHide: "Fold the ribbon",
    builderRibbonShow: "Unfold the ribbon",
    builderRg_clipboard: "Clipboard",
    builderRg_edit: "Edit",
    builderRg_align: "Align",
    builderRg_distribute: "Spacing and size",
    builderRg_group: "Group",
    builderRg_order: "Order",
    builderRg_layer: "Lock and hide",
    builderRg_zoom: "Zoom",
    builderRg_canvas: "Canvas",
    builderRg_devices: "Devices",
    builderRg_share: "Share",
    builderRg_help: "Help",
    builderRg_design: "This design",
    builderRg_arrange: "Arrange",
    builderCut: "Cut",
    builderPaste: "Paste",
    builderCopyLook: "Copy look",
    builderPasteLook: "Paste look",
    builderCopied: "__n__ copied",
    builderLookCopied: "Look copied",
    builderNothingToPaste: "Nothing copied yet",
    builderSelectedN: "__n__ selected",
    builderMultiHint: "Shift and a tap adds one or takes it away. Escape keeps only the last one.",
    builderAlignLeft: "Left",
    builderAlignCenter: "Centre",
    builderAlignRight: "Right",
    builderAlignTop: "Top",
    builderAlignMiddle: "Middle",
    builderAlignBottom: "Bottom",
    builderDistributeH: "Space across",
    builderDistributeV: "Space down",
    builderSameWidth: "Same width",
    builderSameHeight: "Same height",
    builderGroup: "Group",
    builderUngroup: "Ungroup",
    builderForward: "Forward",
    builderBackward: "Back",
    builderLock: "Lock",
    builderUnlock: "Unlock",
    builderHidePart: "Hide",
    builderShowPart: "Show",
    builderZoomIn: "Zoom in",
    builderZoomOut: "Zoom out",
    builderZoomFit: "Fit",
    builderZoomActual: "Actual size",
    builderOutlines: "Outlines",
    builderGuides: "Guides",
    builderSnapGuides: "Snap guides",
    builderReplaceDevice: "Replace device",
    builderReplaceHint: "Every value of a device moves to the one you pick. A value the new device doesn’t have shows as missing.",
    builderReplaceNone: "This design uses no devices of its own.",
    builderReplaceWith: "Replace…",
    builderReplaced: "Replaced in __n__ places",
    builderUnknownDevice: "Device not found",
    builderExport: "Export",
    builderExportHint: "Copy the code or download the file to share this design. Its devices are this Homey’s: after importing it on another Homey, use Replace device.",
    builderExportCopy: "Copy code",
    builderExportDownload: "Download",
    builderCodeCopied: "Code copied",
    builderImport: "Import",
    builderImportDesign: "Import design",
    builderArrangeHint: "Drag the designs to change their order.",
    builderImportHint: "Paste a design’s code, or open its file. It’s added as a new design.",
    builderImportFile: "Open file",
    builderImportBad: "That isn’t a Widgetkeeper design.",
    builderImported: "Imported __name__",
    builderShortcuts: "Shortcuts",
    builderKeyClick: "click",
    builderKeyDrag: "drag",
    builderKeyArrows: "arrows",
    builderKeyWheel: "scroll",
    builderKeyShiftClick: "Add to the selection, or take away",
    builderKeyNudge: "Move a step",
    builderKeyResize: "Resize a step",
    builderKeyEscape: "Up to the container, then let go",
    builderKeyAltDrag: "Drag a copy",
    builderKeyShiftDrag: "Drag straight",
    builderKeyCtrlDrag: "Drag without snapping",
    builderKeyAltHover: "Held over a component: the distances",
    builderTry: "Try a value",
    builderTryHint: "See how the rules look with another value. Only in this preview: nothing is sent or saved.",
    builderTrying: "Trying values",
    builderTryReset: "Reset",
    builderContexts: "Contexts",
    builderContextsHint: "The widget shows the first context whose trigger is met, and Default when none is.",
    builderContextsIntro: "Add a context, pick what starts it, then build what it shows: the TV’s controls while it’s on, the speaker’s while it plays.",
    builderContext: "Context",
    builderContextN: "Context __n__",
    builderDefault: "Default",
    builderDefaultWhen: "When no trigger is met",
    builderDefaultHides: "Empty, so the widget is hidden the rest of the time",
    builderContextUnset: "Not set up",
    builderContextNoTrigger: "Its trigger isn’t set up yet, so it never shows.",
    builderContextEmpty: "Its layout is empty, so the widget is blank while it shows.",
    builderDefaultEmpty: "Empty. Add what the widget shows the rest of the time.",
    builderBuildHere: "Build it here",
    builderBuildHereHint: "Add components from the library.",
    builderShowWidget: "Show a widget",
    builderShowWidgetHint: "One of yours, linked: changes to it show here too.",
    builderWidgetTag: "__name__ widget",
    builderLinkedTitle: "Linked: edits to __name__ show here",
    builderCanvasLinkedHint: "Linked: edits to __name__ show here. To change it here only, detach a copy.",
    builderCanvasLinkedGone: "Widget not available",
    builderCanvasLinkedGoneHint: "The linked widget can no longer be shown here: it was made context aware or a ready-made. Pick another, or remove it.",
    builderChangeWidget: "Change",
    builderDetachCopy: "Detach a copy",
    builderTheWidgetsDevice: "The widget's device",
    builderLinkedDeviceHint: "The device its values are read from. Empty: the widget's own.",
    builderEmbedHint: "The __name__ widget as on a dashboard, with its own settings.",
    builderWebOnlyContext: "Web dashboards only. The Homey app can't show this widget here, so on a Homey dashboard this context is skipped.",
    builderWebOnlyDefault: "Web dashboards only. The Homey app can't show this widget here, so a Homey dashboard shows a note instead.",
    builderWebOnlyBadge: "Web only",
    builderOtherAppsWebOnly: "Web dashboards only: other apps' widgets don't show in the Homey app.",
    builderContextsMax: "At most __count__ contexts",
    builderMadeStandard: "It’s a standard widget now. Its contexts were removed.",
    builderPartsMax: "At most __count__ components",
    builderConflict: "This design was changed or deleted somewhere else.",
    builderLoadNewer: "Load the newer one",
    builderSaveCopy: "Save as a copy",
    builderStandardNoWidget: "It’s a standard widget now. The widget in Default was removed: only a context aware one can show it.",
    builderMakeStandardConfirm: "Tap again to remove its contexts",
    builderHeightFitHint: "Grows and shrinks with what’s shown. An empty Default takes no space.",
    builderAddContext: "Add a context",
    builderDeleteContext: "Delete this context",
    builderWhyNone: "No contexts yet, so the widget shows Default.",
    builderWhyDefault: "No trigger is met, so Default shows.",
    builderContextsTry: "Try it",
    builderContextsTryHint: "Switch a context on to see it, or open it to set the values its trigger reads. Only in this preview; nothing is sent or saved.",
    builderAware: "Context aware",
    builderStandard: "Standard",
    builderAwareTitle: "Context aware widgets",
    builderAwareHint: "They change with what’s going on: the TV’s controls while it’s on, your usual tiles the rest of the time.",
    builderStandardTitle: "Standard widgets",
    builderStandardHint: "Always the same layout.",
    builderNewAware: "New context aware widget",
    builderNewStandard: "New standard widget",
    builderNewWidget: "New widget",
    builderAwareOne: "Context aware widget",
    builderStandardOne: "Standard widget",
    builderAwareText: "Shows a different layout depending on what’s going on, and a default the rest of the time.",
    builderStandardText: "One layout that’s always shown.",
    builderKindLater: "You can make a standard widget context aware later.",
    builderCreate: "Create",
    builderMakeAware: "Make it context aware",
    builderMakeStandard: "Make it standard",
    builderContextCount: "Contexts: __count__",
    builderNow: "Now",
    builderOverview: "Overview",
    builderOverviewAbout: "Order and timing",
    builderBarShow: "Show the previews",
    builderBarHide: "Hide the previews",
    builderSeveral: "When several are met",
    builderSeveralTop: "First only",
    builderSeveralStack: "Top and bottom",
    builderSeveralSide: "Side by side",
    builderSeveralTopHint: "Only the first one in the order is shown.",
    builderSeveralStackHint: "The first two are shown, one above the other.",
    builderSeveralSideHint: "Each gets half the width. Switch to Half when you edit a context to see its layout that way.",
    builderBeside: "Beside",
    builderWhyBeside: "Showing __first__ and __second__ side by side.",
    builderWidthFull: "Full",
    builderWidthHalf: "Half",
    builderHeightSteady: "Fixed",
    builderHeightFit: "Fits what’s shown",
    builderHeightSteadyHint: "As tall as the tallest layout, so the dashboard doesn’t move.",
    builderMoveUp: "Move up",
    builderMoveDown: "Move down",
    builderWhen: "When",
    builderMatchAny: "any of these",
    builderMatchAll: "all of these",
    builderAnd: "and",
    builderOr: "or",
    builderNoConds: "No conditions yet, so it never shows.",
    builderAddCond: "Add a condition",
    builderShows: "Shows",
    builderShowsHolds: "While it’s met",
    builderShowsFor: "For __time__",
    builderWhyTimed: "It shows for __time__ more.",
    builderWhyTimeUp: "__name__ has shown for its set time, so Default shows.",
    builderStays: "Stays",
    builderStayNone: "No extra time",
    builderEnter: "Comes in",
    builderEnterFade: "Fade",
    builderEnterSlide: "Slide up",
    builderEnterZoom: "Zoom",
    builderEnterNone: "At once",
    builderMotionRipple: "Ripple",
    builderHighlight: "Highlight",
    builderHighlightNone: "None",
    builderHighlightPulse: "Pulse",
    builderHighlightFlash: "Flash",
    builderHighlightGlow: "Keep glowing",
    builderPlay: "Play",
    builderThenStays: "then stays",
    builderStaysHint: "after its trigger stops",
    builderOnDashboard: "On the dashboard",
    builderShowing: "Showing",
    builderStacked: "Below",
    builderStaysLeft: "Stays __time__",
    builderMatches: "Also met",
    builderWhyShowing: "Showing __name__.",
    builderWhyStacked: "Showing __first__ above __second__.",
    builderWhyStays: "Its trigger has stopped. It stays __time__ longer.",
    builderTryReal: "Real",
    builderCopyOf: "__name__ (copy)",
  };

  const KEY_STORAGE = 'widgetkeeper.web.key';
  /** The session token from signing in with the web dashboards password (when one is set), on top of the key. */
  const SESSION_STORAGE = 'widgetkeeper.web.session';
  /** This browser's own dark or light (Settings, This browser), over the dashboard's theme; none follows the dashboard. */
  const THEME_STORAGE = 'widgetkeeper.web.theme';
  /** Keep screen on (`'1'`), this browser's choice in Settings; absent lets the screen sleep. */
  const AWAKE_STORAGE = 'widgetkeeper.web.awake';
  /** Dim, this browser's choice in Settings: a percentage (5 … `MAX_DIM`); absent is off. */
  const DIM_STORAGE = 'widgetkeeper.web.dim';
  /** Dim at set times, this browser's choice in Settings: `{from: 'HH:MM', to: 'HH:MM', level}`; absent is off. */
  const DIM_SCHEDULE_STORAGE = 'widgetkeeper.web.dimSchedule';
  /** When this browser's Dim was last changed by hand (ms): a Flow's level from before that no longer counts. */
  const DIM_CHANGED_STORAGE = 'widgetkeeper.web.dimChanged';
  /** A dashboard with a code this browser stays on (its id): going back to the dashboards takes its code first. */
  const STAY_STORAGE = 'widgetkeeper.web.stay';
  /** The most the page dims: never black, so the bar's pen and Settings stay findable. */
  const MAX_DIM = 80;
  const CONFIRM_MS = 3000;
  /** How long a request to the app may take before it counts as failed. */
  const REQUEST_MS = 30000;
  /** The same for a backup's restore, which may carry many dashboards and designs to a busy Homey. */
  const RESTORE_MS = 120000;
  /** How often a screen that couldn't reach the app, or found the web dashboards off, tries again by itself. */
  const START_AGAIN_MS = 45e3;
  /** How long the page waits for Homey's list of other apps' widgets before it shows without them. */
  const FOREIGN_WAIT_MS = 4000;
  /** How long leaving an editor waits for its queued saves. */
  const SAVE_WAIT_MS = 5000;
  /** How long a step back may take to leave an editor, before the page leaves it itself. */
  const LEAVE_MS = 400;
  /** A press on a widget's bar that moves this far is a drag. */
  const DRAG_SLOP = 6;
  /** Near the window's top or bottom edge, a drag scrolls the page. */
  const EDGE_PX = 64;
  /** Wide widgets' columns (settings/dashboard-layout.js, loaded first). */
  const LAYOUT = window.WidgetkeeperLayout;

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }

  /** The same for what lasts as long as the tab, reloads included. */
  function sessionGet(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function sessionSet(key, value) {
    try { if (value == null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }
  /** In kiosk mode by five taps. */
  const SOFT_KIOSK_STORAGE = 'widgetkeeper.web.kiosk';

  /** An element with a class and text. */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text, onClick, label) {
    const b = el('button', className, text);
    b.type = 'button';
    if (label) { b.title = label; b.setAttribute('aria-label', label); }
    b.addEventListener('click', onClick);
    return b;
  }

  /**
   * A button that needs a second tap within 3 s (no browser dialog, which would block a wall tablet). `text` may be an
   * icon (an element): it stays, and only the button's class and label say it's armed.
   */
  function confirmButton(className, text, onConfirm, confirmText, label) {
    let armed = 0;
    const iconOnly = typeof text !== 'string';
    const say = (words) => {
      if (!iconOnly) { b.textContent = words; return; }
      b.title = words;
      b.setAttribute('aria-label', words);
    };
    const b = button(className, iconOnly ? '' : text, () => {
      if (Date.now() - armed < CONFIRM_MS) { onConfirm(); return; }
      armed = Date.now();
      b.classList.add('armed');
      say(confirmText);
      if (iconOnly) b.dataset.armed = confirmText; // a touch screen shows no tooltip: dashboard.css draws it beside the icon
      setTimeout(() => {
        if (!b.isConnected) return;
        b.classList.remove('armed');
        delete b.dataset.armed;
        say(iconOnly ? label : text);
      }, CONFIRM_MS);
    }, label);
    if (iconOnly) b.append(text);
    return b;
  }

  /** The bar's icons: 24 px paths, stroked in the text colour. */
  const ICONS = {
    bolt: 'M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z',
    pen: 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16v4zM13.5 6.5l4 4',
    image: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM20 15l-3.1-3.1a1.5 1.5 0 0 0-2.1 0L6 20',
    lock: 'M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-7A1.5 1.5 0 0 1 6.5 11zM8 11V7a4 4 0 0 1 8 0v4',
    backspace: 'M9 6h10.5A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-6-6 6-6zM12 9.5l5 5M17 9.5l-5 5',
    fullScreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    fullScreenExit: 'M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5',
    plus: 'M12 5v14M5 12h14',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    page: 'M5 5h9v14H5zM17 7.5h2.5v9H17',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    close: 'M6 6l12 12M18 6L6 18',
    home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
    panel: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16',
    pin: 'M12 17v5M9 3h6l-1 7 3 3.5V17H7v-3.5L10 10z',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    eyeOff: 'M3 3l18 18M10.6 5.1A9 9 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.5 6.6A17 17 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4.5-1.2',
    squares: 'M5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5v-4A1.5 1.5 0 0 1 5.5 4zM14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5v-4A1.5 1.5 0 0 1 14.5 4zM5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-4A1.5 1.5 0 0 1 5.5 13zM14.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z',
    down: 'M6 9l6 6 6-6',
    up: 'M6 15l6-6 6 6',
    columns: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9.5 4v16M14.5 4v16',
    width: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
    minus: 'M5 12h14',
    // The Theme pill's: Automatic (a half-filled circle: `fill`), Dark, Light.
    contrast: { d: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z', fill: 'M12 4a8 8 0 0 1 0 16z' },
    moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
    sliders: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
    undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    copy: 'M10 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
    // Syncing with a Homey dashboard: two arrows round a circle.
    sync: 'M19.5 10A8 8 0 0 0 5.6 7.2L4 9M4 4.5V9h4.5M4.5 14a8 8 0 0 0 13.9 2.8L20 15M20 19.5V15h-4.5',
  };

  /**
   * A dashboard's backdrops (`background`; the ids are `WEB_BACKGROUNDS` in lib/WebDashboardService.ts): calm tints,
   * each [light, dark], so the dashboard's theme still decides and transparent widgets' text stays readable. Default
   * is the page's own `--wd-bg` (dashboard.css).
   */
  const BACKGROUNDS = {
    default: ['#F4F4FA', '#111217'],
    black: ['#FFFFFF', '#000000'],
    slate: ['#E6EBF2', '#141A24'],
    ocean: ['#E1ECF9', '#0B1A2E'],
    forest: ['#E4F0E6', '#0F1C14'],
    plum: ['#EEE6F5', '#1C1226'],
    berry: ['#F6E6EA', '#24121A'],
    sand: ['#F3EEE4', '#1F1A13'],
  };

  /** A backdrop of the user's own instead of one of those: the same colour in both modes (lower case, as stored). */
  const CUSTOM_BACKGROUND = /^#[0-9a-f]{6}$/;

  /** Whether the page's text, in this mode (Homey's tokens), falls short of 4.5:1 on a backdrop colour. */
  function hardToRead(colour, dark) {
    const luminance = (hex) => [1, 3, 5].reduce((sum, at, i) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
    const [a, b] = [luminance(colour), luminance(dark ? '#E4E4E7' : '#1F2029')];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 4.5;
  }

  /**
   * A dashboard's Widget background (`surface`, 0–95; none is the widgets as they are): their fill, the tile's colour in
   * this mode blended into the backdrop, solid, as charts cut their dots out with it. Below `OUTLINE_FROM` a faint line
   * eases in (squared, up to `OUTLINE_MAX`), dark or light against the fill, so tiles keep their edges without it showing. `{colour, line}`, or null at 100.
   */
  function surfaceColours(backdrop, surface, dark) {
    if (!(surface >= 0 && surface < 100)) return null;
    const OUTLINE_FROM = 25;
    const OUTLINE_MAX = 0.08;
    const channels = (hex) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
    const tile = channels(dark ? '#181920' : '#FFFFFF');
    const mixed = channels(backdrop).map((c, i) => Math.round(tile[i] * (surface / 100) + c * (1 - surface / 100)));
    const colour = `#${mixed.map(c => c.toString(16).padStart(2, '0')).join('')}`;
    const ink = 0.299 * mixed[0] + 0.587 * mixed[1] + 0.114 * mixed[2] > 128 ? 0 : 255;
    const alpha = Math.round(Math.max(0, 1 - surface / OUTLINE_FROM) ** 2 * OUTLINE_MAX * 1000) / 1000;
    return { colour, line: alpha ? `rgb(${ink} ${ink} ${ink} / ${alpha})` : '' };
  }

  /** A widget's width on Homey's dashboard on a phone, which other apps' widgets are designed at (wk-089). */
  const HOMEY_WIDTH = 358;

  /** What another app's widget frame may do: no `allow-same-origin`, so it can't read this page or its key. */
  const SANDBOX = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox';

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const def = ICONS[name];
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', typeof def === 'string' ? def : def.d);
    svg.append(path);
    if (typeof def !== 'string' && def.fill) {
      const solid = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      solid.setAttribute('d', def.fill);
      solid.setAttribute('fill', 'currentColor');
      solid.setAttribute('stroke', 'none');
      svg.append(solid);
    }
    return svg;
  }

  /**
   * A dashboard's revision, from the copy the app sent: a hash of what it holds, the same as `revisionOf()` in
   * lib/WebDashboardService.ts, which refuses or merges a save made from an older one.
   */
  function revisionOf(dashboard) {
    const text = JSON.stringify(dashboard);
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const clone = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));

  /** The app id from this page's path (`/app/<appId>/settings/dashboard.html`). */
  const APP_ID = (location.pathname.match(/\/app\/([^/]+)\//) || [])[1] || 'com.thomassidor.widgetkeeper';
  /** Opened away from home, through Homey's cloud relay: the app only answers then with Remote access on. */
  const AWAY = /\.connect\.athom\.com$/i.test(location.hostname);

  /**
   * Another app's widget type (`homey:app:<appId>:<widgetId>`, its id on Homey's dashboards), split; null for ours. As
   * the server's `FOREIGN`: no app id starting with a dot, as `.` or `..` would make `widgetFolder()` leave `/app/`.
   */
  function appWidget(type) {
    const m = /^homey:app:([A-Za-z0-9][A-Za-z0-9._-]{0,99}):([A-Za-z0-9_-]{1,60})$/.exec(String(type));
    return m && m[1] !== APP_ID ? { appId: m[1], widgetId: m[2] } : null;
  }

  /** A text from another app's manifest: a string, or one per language. */
  function appText(text, language) {
    if (typeof text === 'string') return text;
    if (text && typeof text === 'object') return text[language] || text.en || '';
    return '';
  }

  /** `settings[device][id]=…`: settings as bracketed query keys, as Homey's autocomplete route reads them. */
  function bracketQuery(params, value, prefix) {
    for (const k of Object.keys(value || {})) {
      const v = value[k];
      const name = prefix ? `${prefix}[${k}]` : k;
      if (v == null) continue;
      if (typeof v === 'object') bracketQuery(params, v, name);
      else params.append(name, String(v));
    }
    return params;
  }

  /**
   * A 2-second black 16 × 16 H.264 video, played muted on a loop where the browser has no Wake Lock (it only has one
   * over HTTPS; the home address is http://). Made with ffmpeg 9: `-f lavfi -i color=black:s=16x16:r=1 -t 2 -c:v libx264
   * -profile:v baseline -pix_fmt yuv420p -an -movflags +faststart -map_metadata -1 -fflags +bitexact -flags:v +bitexact`.
   */
  const KEEP_AWAKE_VIDEO = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMGbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAlV0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAAAAABAAAAAAHNbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAgABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABeG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAThzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABDExhdmMgbGlieDI2NAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAK/+EAFmdCwArZHsBEAAADAAQAAAMACDxImSABAAVoy4PLIAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAApAAAAAAAAAABhzdHRzAAAAAAAAAAEAAAACAABAAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAACAAAAAQAAABxzdHN6AAAAAAAAAAAAAAACAAAChgAAAAoAAAAUc3RjbwAAAAAAAAABAAADNgAAAD11ZHRhAAAANW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAACGlsc3QAAAAIZnJlZQAAAphtZGF0AAACcAYF//9s3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NSByMzIyMyAwNDgwY2IwIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyNSAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MToweDExMSBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MCBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF9taW49MSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAA5liIQFv///D0UAAU9/gAAAAAZBmjgK+oA=';

  /**
   * Keep screen on (this browser's choice in Settings): the Screen Wake Lock where the browser has it (HTTPS: away from
   * home through Homey's cloud), else a silent video playing on a loop, the NoSleep.js idea, which iOS and some others
   * keep the screen on for. The lock goes while the page is hidden, or when the system takes it, so it's asked for
   * again; a refused lock (a battery saver, a policy) falls back to the video. A video the browser won't start without
   * a tap (iOS in Low Power Mode) starts on the next tap or key, in the page or in a widget's frame (`watch()`).
   */
  const keepAwake = (() => {
    const nav = /** @type {any} */ (navigator);
    /** 'lock' or 'video', how it's kept on here. */
    let how = nav.wakeLock && typeof nav.wakeLock.request === 'function' ? 'lock' : 'video';
    let on = false;
    let lock = null;
    let asking = false;
    let video = null;
    /** A refused `play()` waits for a tap. */
    let waiting = false;

    async function holdLock() {
      if (!on || lock || asking || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        // Released by the system while the page shows (hidden is `visibilitychange`'s): asked for again.
        sentinel.addEventListener('release', () => { if (lock === sentinel) { lock = null; holdLock(); } });
        lock = sentinel;
        if (!on) release();
      } catch (e) {
        how = 'video';
        if (on) playVideo();
      }
      asking = false;
    }

    function release() {
      if (lock) { const held = lock; lock = null; held.release().catch(() => {}); }
      if (video) { video.pause(); video.remove(); video = null; }
    }

    function retry() {
      if (!waiting) return;
      waiting = false;
      if (on) playVideo();
    }

    /**
     * Retries a refused video on a tap or key in `win`: the page, or a widget's frame (same origin), where most taps
     * land and never reach the page. The events a browser counts as a user's.
     */
    function watch(win) {
      for (const type of ['pointerup', 'touchend', 'keydown']) win.addEventListener(type, retry, true);
    }
    watch(window);

    function playVideo() {
      if (!video) {
        video = document.createElement('video');
        video.className = 'wd-awake';
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('aria-hidden', 'true');
        video.src = KEEP_AWAKE_VIDEO;
        document.body.append(video);
      }
      const played = video.play();
      if (played && played.catch) played.catch(() => { waiting = true; });
    }

    document.addEventListener('visibilitychange', () => {
      if (!on || document.visibilityState !== 'visible') return;
      if (how === 'lock') holdLock(); else if (video && video.paused) playVideo();
    });

    return {
      /** How it's kept on here: 'lock' or 'video' (after a refused lock too). */
      get how() { return how; },
      get on() { return on; },
      /** Turns it on or off; the promise settles once a lock is held or refused. */
      async set(value) {
        on = !!value;
        if (!on) { release(); return; }
        if (how === 'lock') await holdLock(); else playVideo();
      },
      watch,
      retry,
    };
  })();

  /** This browser's Dim (0 is off), in steps of 5. */
  function dimLevel() {
    const v = Math.round(Number(storageGet(DIM_STORAGE)) / 5) * 5;
    return Number.isFinite(v) ? Math.min(MAX_DIM, Math.max(0, v)) : 0;
  }

  /** A stored schedule as `{from, to, level}` (minutes after midnight, a level of 0 … `MAX_DIM`), or null. */
  function dimScheduleOf(raw) {
    let value = raw;
    try { if (typeof raw === 'string') value = JSON.parse(raw); } catch (e) { return null; }
    if (!value || typeof value !== 'object') return null;
    const minutes = (text) => {
      const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text));
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const from = minutes(value.from);
    const to = minutes(value.to);
    const level = Math.round(Number(value.level) / 5) * 5;
    if (from === null || to === null || from === to || !Number.isFinite(level)) return null;
    return { from, to, level: Math.min(MAX_DIM, Math.max(0, level)) };
  }

  /** Whether a schedule holds at `now` (a Date; it may run past midnight), and when (ms) that last changed. */
  function scheduleAt(schedule, now) {
    if (!schedule) return { active: false, since: -Infinity };
    const minute = now.getHours() * 60 + now.getMinutes();
    const { from, to } = schedule;
    const active = from < to ? minute >= from && minute < to : minute >= from || minute < to;
    const edge = active ? from : to;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(edge / 60), edge % 60).getTime();
    return { active, since: at > now.getTime() ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, Math.floor(edge / 60), edge % 60).getTime() : at };
  }

  /**
   * How much the page dims. The set times decide between the two sliders; a Flow's level (`flow`: `{level, at}` on this
   * browser's clock) goes over them until the set times next start or end, or a slider is moved (`changedAt`).
   */
  function dimWanted({ manual, schedule, flow, changedAt, now }) {
    if (dimFlowHolds({ schedule, flow, changedAt, now })) return flow.level;
    return scheduleAt(schedule, now).active ? schedule.level : manual;
  }

  /** Whether a Flow's level still goes over this browser's own choice. */
  function dimFlowHolds({ schedule, flow, changedAt, now }) {
    return !!flow && flow.at >= scheduleAt(schedule, now).since && flow.at >= (changedAt || 0);
  }

  /** This browser's stored choices for `dimWanted()`. */
  function dimChoices() {
    return { manual: dimLevel(), schedule: dimScheduleOf(storageGet(DIM_SCHEDULE_STORAGE)), changedAt: Number(storageGet(DIM_CHANGED_STORAGE)) || 0 };
  }

  /**
   * Dims the page as if the screen were turned down: a black layer over everything, the widgets' frames included, that
   * lets taps through. Outside the page's root, so a redraw keeps it; the dialogs are in the top layer, above it.
   */
  let dimLayer = null;
  function applyDim(level) {
    if (!dimLayer) {
      if (!level) return;
      dimLayer = document.createElement('div');
      dimLayer.className = 'wd-dim';
      dimLayer.setAttribute('aria-hidden', 'true');
      document.body.append(dimLayer);
    }
    dimLayer.hidden = !level;
    dimLayer.style.opacity = String(level / 100);
  }

  /**
   * `opts.mountWidget(widget, wrap)`, when given, draws a widget into `wrap` in place of its iframe (the dev renders,
   * `dev/web-showcase.html`, mount the widgets with made-up data; `dashboard.html` never passes it).
   */
  window.mountWebDashboards = function (root, opts = {}) {
    /** What the page's parts share: the state that changes (`wd.current` …) and the functions they call. */
    /** @type {any} */
    const wd = {};
    wd.key = storageGet(KEY_STORAGE);
    wd.session = storageGet(SESSION_STORAGE);
    wd.setup = null; // `/web/setup`: {appId, homeyId, language, strings, widgets, dashboards, front, maxDashboards, maxWidgets, maxPages, maxSections, popups}
    // The most dashboards, widgets on one and front page sections the app keeps (`/web/setup`'s, from lib/WebDashboardService.ts).
    wd.maxDashboards = 64;
    wd.maxSections = 20;
    wd.maxWidgets = 120; // per dashboard, its pages together
    wd.maxPages = 10;
    wd.types = new Map(); // widget id → its type (name, settings, devices …)
    wd.foreign = new Map(); // another app's widget (`homey:app:<appId>:<id>`) → its type, from Homey's list
    wd.foreignState = null; // that list: 'ok', 'noScope' (this key may not read it) or 'failed'
    const appLocales = new Map(); // app id → Promise of its strings
    const typeOf = (type) => wd.types.get(type) || wd.foreign.get(type);
    wd.dashboards = [];
    wd.frontPage = { widgets: true, sections: [] }; // the front page's choices (`/web/setup`'s `front`), made in its edit mode
    // {dashboard, editing, grid, widgets: Map<widget id, {el, sig}>, covers: Map<`<id>@<column>`, el>}; for the saves,
    // `base` (the copy the one on screen was made from, as the app has it) and `sent` (the last one the app took)
    wd.current = null;
    const unlocked = new Set(); // dashboards whose code was typed for their editor, until it's left
    wd.live = false;
    wd.socketStarted = false;
    const frames = new Set(); // {widget, iframe, subs: Map<callbackId, event>}
    const listeners = new Map(); // realtime event → Set<fn>
    const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function t(name, tokens) {
      const strings = wd.setup && wd.setup.strings && wd.setup.strings.web;
      let s = (strings && typeof strings[name] === 'string' && strings[name]) || DEFAULT_STRINGS[name] || name;
      for (const k in tokens || {}) s = s.split(`__${k}__`).join(String(tokens[k]));
      return s;
    }

    // ---- The app's API, with the key ------------------------------------------------------------------------

    async function request(method, path, body, keepalive = false, ms = REQUEST_MS) {
      const params = [];
      if (wd.session) params.push(`session=${encodeURIComponent(wd.session)}`);
      if (AWAY) params.push('away=1');
      const url = params.length ? `${path}${path.includes('?') ? '&' : '?'}${params.join('&')}` : path;
      return fetchJson(method, `/api/app/${APP_ID}${url}`, body, true, keepalive, ms);
    }

    /**
     * Homey's own API (`/api<path>`) with the key: other apps' widget lists, routes, autocompletes and strings. A 403
     * there is a permission this key lacks (`scope`), not a rejected key.
     */
    function homeyRequest(method, path, body, ms = 0) {
      return fetchJson(method, `/api${path}`, body, false, false, ms);
    }

    /**
     * `ms`: how long the app's answer may take. A request that never answers (a busy Homey, a tablet's connection gone
     * dead in its sleep) would otherwise hold up every save queued after it, and Done with them.
     */
    async function fetchJson(method, url, body, ours, keepalive = false, ms = 0) {
      const headers = { Authorization: `Bearer ${wd.key}` };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const abort = ms && typeof AbortController === 'function' ? new AbortController() : null;
      const timer = abort ? setTimeout(() => abort.abort(), ms) : null;
      let res, text;
      try {
        res = await fetch(url, {
          method, headers, body: body === undefined ? undefined : JSON.stringify(body), ...(keepalive ? { keepalive } : {}),
          ...(abort ? { signal: abort.signal } : {}),
        });
        text = await res.text();
      } catch (err) {
        if (abort && abort.signal.aborted) throw Object.assign(new Error(`No answer in ${ms / 1000} s`), { timedOut: true });
        throw err;
      } finally {
        clearTimeout(timer);
      }
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (res.status === 401 || (ours && res.status === 403)) {
        // A 403 `Missing Scopes` on the app's own API: Homey wants Control Apps of a key before it may call an app at all.
        const missingScopes = ours && res.status === 403 && /missing scopes/i.test(String(data && data.error));
        throw Object.assign(new Error((data && data.error) || `HTTP ${res.status}`), { unauthorized: true, missingScopes });
      }
      if (res.status === 403) throw Object.assign(new Error((data && data.error) || `HTTP ${res.status}`), { scope: true });
      if (!res.ok) {
        const err = new Error((data && (data.error || data.message)) || (typeof data === 'string' && data) || `HTTP ${res.status}`);
        // Signed out of the password (it changed, or was set meanwhile): ask for it again.
        if (/password required/.test(err.message)) { passwordLost(); throw Object.assign(err, { handled: true }); }
        throw err;
      }
      return data;
    }

    /** The password's session no longer counts: the socket stops, and the page asks for the password. */
    function passwordLost() {
      if (wd.setup && wd.setup.passwordRequired) return; // already asking (several frames' requests fail at once)
      const had = !!wd.session;
      wd.session = null;
      storageSet(SESSION_STORAGE, null);
      wd.stopSocket();
      wd.setLive(false);
      wd.setup = wd.setup && Object.assign({}, wd.setup, { passwordRequired: true });
      wd.renderPassword(had ? t('sessionEnded') : '');
    }

    async function loadSetup() {
      wd.setup = await request('GET', '/web/setup');
      wd.types = new Map((wd.setup.widgets || []).map(w => [w.type, w]));
      wd.dashboards = wd.setup.dashboards || [];
      wd.designs = wd.setup.designs || []; // the Widget Builder's library (dashboard-builder.js)
      wd.frontPage = { widgets: true, sections: [], ...wd.setup.front };
      wd.syncLinks = wd.setup.sync || {}; // the dashboards synced with Homey dashboards (dashboard-sync.js)
      if (wd.setup.maxDashboards > 0) wd.maxDashboards = wd.setup.maxDashboards;
      if (wd.setup.maxSections > 0) wd.maxSections = wd.setup.maxSections;
      if (wd.setup.maxWidgets > 0) wd.maxWidgets = wd.setup.maxWidgets;
      if (wd.setup.maxPages > 0) wd.maxPages = wd.setup.maxPages;
      if (wd.setup.language) document.documentElement.lang = wd.setup.language;
      if (wd.setup.disabled || wd.setup.passwordRequired) return; // turned off, or the password first: `route()` says so
      wd.setPopups(wd.setup.popups && wd.setup.popups.popups, wd.setup.popups && wd.setup.popups.now);
      wd.setDimFlows(wd.setup.dim);
      if (!wd.socketStarted) {
        wd.socketStarted = true;
        wd.connectSocket();
      }
    }

    /**
     * Other apps' widgets, from Homey's list of every app's (`getAppWidgets()`, which needs `homey.dashboard.readonly`:
     * only a key with full access). Without it the dashboards still show them; only adding and editing them can't.
     */
    async function loadAll() {
      // Asked at once, read once the setup (with Homey's language) is in.
      const list = homeyRequest('GET', '/manager/dashboards/appwidget', undefined, REQUEST_MS).then(all => ({ all, err: null }), err => ({ all: null, err }));
      await loadSetup();
      const answer = await Promise.race([list, new Promise(r => setTimeout(r, FOREIGN_WAIT_MS, null))]);
      if (answer) { takeForeign(answer); return; }
      // The page is fine without it: shown now, the list taken when it comes.
      wd.foreign = new Map();
      wd.foreignState = 'failed';
      list.then((late) => { if (!late.err) takeForeign(late); });
    }

    function takeForeign({ all, err }) {
      wd.foreign = new Map();
      if (err) {
        if (err.unauthorized) throw err;
        wd.foreignState = err.scope ? 'noScope' : 'failed';
        return;
      }
      const language = (wd.setup && wd.setup.language) || 'en';
      for (const w of Object.values(all || {})) {
        const at = w && appWidget(w.id);
        if (at) wd.foreign.set(w.id, foreignType(w, at, language));
      }
      wd.foreignState = 'ok';
    }

    /** Another app's widget as the editor offers it, like ours from `/web/setup` (`widgetTypes()`). */
    function foreignType(w, at, language) {
      const settings = (Array.isArray(w.settings) ? w.settings : []).filter(s => s && typeof s.id === 'string' && s.id).map((s) => {
        const title = appText(s.title, language) || s.id;
        const units = appText(s.units, language);
        return {
          id: s.id,
          type: s.type,
          title,
          // A number's unit goes after its field, from the label's `(…)` (`splitUnit()`).
          label: s.type === 'number' && units ? `${title} (${units})` : title,
          hint: appText(s.hint, language) || null,
          value: s.value === undefined ? null : s.value,
          min: typeof s.min === 'number' ? s.min : undefined,
          max: typeof s.max === 'number' ? s.max : undefined,
          values: Array.isArray(s.values) ? s.values.map(v => ({ id: String(v.id), title: appText(v.title, language) || String(v.id) })) : undefined,
        };
      });
      const filter = (w.devices && w.devices.filter) || {};
      const anyOf = (v) => (Array.isArray(v) ? v.join('|') : v == null ? '' : String(v));
      return {
        type: w.id,
        app: at,
        name: appText(w.name, language) || at.widgetId,
        ownerName: appText(w.ownerName, language) || at.appId,
        // A number, or a percentage of the width (`'100%'` is square: WidgetBoard's clocks, Network Visualizer).
        height: typeof w.height === 'number' || (typeof w.height === 'string' && /^\d+(\.\d+)?%$/.test(w.height)) ? w.height : null,
        transparent: w.transparent === true,
        devices: w.devices ? { singular: w.devices.singular === true, app: w.devices.type === 'app', class: anyOf(filter.class), capabilities: anyOf(filter.capabilities) } : null,
        settings,
        // Other apps' titles don't follow ours (CLAUDE.md, *Widget settings*): one card of them.
        sections: settings.length ? [{ kind: 'plain', ids: settings.map(s => s.id) }] : [],
        deprecated: w.deprecated === true,
      };
    }

    /** Another app's strings in Homey's language, as Homey gives its widget frames (`Homey.__`); `{}` when they can't be read. */
    function stringsOf(appId) {
      let p = appLocales.get(appId);
      if (!p) {
        p = homeyRequest('GET', `/manager/apps/app/${encodeURIComponent(appId)}/locale`).then(s => (s && typeof s === 'object' ? s : {}), () => {
          appLocales.delete(appId); // tried again by the next frame
          return {};
        });
        appLocales.set(appId, p);
      }
      return p;
    }


    wd.saving = Promise.resolve();
    /** The queued saves, but waited for at most `ms`: leaving an editor never hangs on a save that doesn't answer. */
    wd.saved = (ms = SAVE_WAIT_MS) => Promise.race([wd.saving.catch(() => {}), new Promise(r => setTimeout(r, ms))]);
    /** A button whose tap waits for the saves (Done): says so at once, and takes no second tap meanwhile. */
    wd.waitButton = (node, on) => {
      if (on && !node.classList.contains('busy')) {
        node.dataset.label = node.textContent || '';
        node.textContent = t('builderSaving');
      } else if (!on && node.classList.contains('busy')) {
        node.textContent = node.dataset.label || '';
        delete node.dataset.label;
      }
      node.classList.toggle('busy', on);
      if (on) node.setAttribute('aria-busy', 'true');
      else node.removeAttribute('aria-busy');
    };
    const deleted = new Set(); // dashboards being deleted, or deleted: never saved again
    /**
     * Saves the dashboard as it is now (one save at a time, in order). When nothing changed meanwhile, the editor
     * takes the app's copy, so a value it corrected (a clamped number, a new widget id) shows and is sent on, as does
     * what changed elsewhere since (`putDashboard()`). `undo`: puts back what was there before the last change, so what
     * the app merged in after that isn't seen as taken away here. `force`: this screen's side, whatever changed elsewhere.
     */
    function persist({ undo = false, force = false } = {}) {
      if (wd.dismissUndo) wd.dismissUndo(); // what an Undo would put back is out of date now
      const view = wd.current;
      const snapshot = wd.stored(view.dashboard);
      view.latest = snapshot;
      wd.saving = wd.saving.then(async () => {
        if (deleted.has(snapshot.id)) return;
        try {
          const { saved, merged } = await wd.putDashboard(snapshot, (undo && view.sent) || view.base, force);
          if (wd.clearSaveProblem) wd.clearSaveProblem(); // each save is the whole dashboard, so this one covers a failed one
          if (deleted.has(saved.id)) return;
          // What's on screen was made from this save, not from what the app merged into it.
          view.base = view.sent = merged ? snapshot : saved;
          // Deleted, with its Undo still on offer: Undo brings this copy back.
          if (wd.pendingDelete && wd.pendingDelete.id === saved.id) { wd.pendingDelete.dashboard = saved; return; }
          const i = wd.dashboards.findIndex(d => d.id === saved.id);
          if (i >= 0) wd.dashboards[i] = saved; else wd.dashboards.push(saved);
          // Not under a widget's open settings, whose Save sets all of them from when they were opened.
          if (wd.current === view && view.latest === snapshot && !document.querySelector('dialog.wd-settings')
            && JSON.stringify(wd.stored(view.dashboard)) === JSON.stringify(snapshot)) {
            view.base = saved;
            if (JSON.stringify(saved) !== JSON.stringify(snapshot)) wd.takeSaved(saved);
          }
        } catch (err) {
          // Still in its editor, the change is only on this screen: say so until it's saved or given up.
          const lasting = err && !err.handled && !err.unauthorized && !/turned off/.test(String(err.message))
            && wd.current && wd.current.editing && wd.current.dashboard.id === snapshot.id;
          if (lasting && wd.showSaveProblem) wd.showSaveProblem(err);
          else failed(err, saveProblemText(err));
        }
      });
      return wd.saving;
    }

    /**
     * Sends a dashboard to be saved, with the revision of the copy it was made from (`base`): changed elsewhere since
     * (another browser, a sync), the app asks for that copy too and keeps both sides' changes (`merged`). It throws with
     * `stale` when both changed the same thing (`conflict`) or it was deleted (`gone`), and nothing is saved.
     */
    wd.putDashboard = async (snapshot, base, force = false) => {
      const send = (extra) => {
        // A save with no answer in time may still have gone through: sent again (the whole dashboard, so twice is
        // harmless), its answer says whether it's saved; only a second silence is a failure.
        const put = () => request('PUT', '/web/dashboards', { ...snapshot, ...extra });
        return put().catch((err) => { if (err && err.timedOut) return put(); throw err; });
      };
      const from = base ? { rev: revisionOf(base), ...(force ? { force } : {}) } : {};
      let saved = await send(from);
      const merged = saved.stale === 'base';
      if (merged) saved = await send({ ...from, base });
      if (saved.stale) throw Object.assign(new Error(`Not saved (${saved.stale})`), { stale: saved.stale, stored: saved.dashboard });
      return { saved, merged };
    };

    function saveProblemText(err) {
      if (err && err.stale) return t(err.stale === 'gone' ? 'saveGone' : 'saveConflict');
      return /At most/.test(String(err && err.message)) ? t('tooManyWidgets', { max: wd.maxWidgets }) : t('saveFailed');
    }

    /**
     * A screen's code (Web dashboards, Screens, in the app settings), from the address or typed on the key screen: the
     * app swaps it for the screen's key, and its password session while the password it was added with is set. The
     * route is public, as the screen has no key yet. Answers null once the key is in, else why not, `{text, passing}`:
     * `passing` when it may work later (the app doesn't answer, too many wrong codes). A code that doesn't work
     * (removed, or its key can't open the page) forgets what this browser stored, as that came from it. A screen set to
     * open on a dashboard goes there, unless the address names a dashboard of its own.
     */
    async function useCode(code) {
      let res;
      const abort = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = abort ? setTimeout(() => abort.abort(), REQUEST_MS) : null;
      try {
        const r = await fetch(`/api/app/${APP_ID}/web/screen-code${AWAY ? '?away=1' : ''}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }), ...(abort ? { signal: abort.signal } : {}),
        });
        res = await r.json().catch(() => null);
        if (!r.ok) return { text: /turned off/.test(String(res && (res.error || res.message))) ? t(AWAY ? 'offAway' : 'off') : t('loadFailed'), passing: true };
      } catch (err) {
        return { text: t('loadFailed'), passing: true };
      } finally {
        clearTimeout(timer);
      }
      if (res && res.ok && typeof res.key === 'string') {
        wd.key = res.key;
        storageSet(KEY_STORAGE, wd.key);
        if (res.session) { wd.session = res.session; storageSet(SESSION_STORAGE, wd.session); }
        // The dashboard the screen opens on (the settings page's Opens on), unless the address names one itself.
        if (typeof res.dashboard === 'string' && /^[\w-]+$/.test(res.dashboard) && !/^#\/d\//.test(location.hash)) {
          history.replaceState(null, '', `${location.pathname}${location.search}#/d/${res.dashboard}`);
        }
        return null;
      }
      if (res && res.reason === 'locked') return { text: t('screenCodeLocked', { seconds: res.retryAfter || 30 }), passing: true };
      forgetKey();
      wd.session = null;
      storageSet(SESSION_STORAGE, null);
      return { text: t(res && res.reason === 'keyApps' ? 'screenCodeKey' : 'screenCodeWrong'), passing: false };
    }

    /** Whether typed text is a screen's code (8 letters and digits, a dash between the fours), not an API key. */
    const isScreenCode = (text) => /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(text.replace(/\s/g, ''));

    /**
     * A screen's code in the address, `#code=ABCD-EFGH` (or after a route: `#/d/<id>?code=…`), taken out of it, so it
     * isn't left in the address bar or a bookmark. The cast or bookmarked address keeps it, so every load uses it.
     */
    function takeCode() {
      const m = location.hash.match(/^#(\/[^?]*)?\??code=([A-Za-z0-9-]{1,20})$/);
      if (!m) return null;
      history.replaceState(null, '', `${location.pathname}${location.search}${m[1] ? `#${m[1]}` : ''}`);
      return m[2];
    }

    /**
     * Kiosk mode (`?kiosk=1`, for a kiosk browser such as Fully Kiosk that fills the screen itself, set up remotely): a
     * dashboard's bar loses the back link, title, pen and full screen button (`wd-kiosk` on html, dashboard.css). Read
     * from the address's query, or from the hash's (`#/d/<id>?kiosk=1`, `#code=…&kiosk=1`), which is moved to the query,
     * so the routes and a screen's code read the hash as before and kiosk mode holds while the hash changes.
     */
    function takeKiosk() {
      const ADDRESS_OPTIONS = ['kiosk', 'softkiosk', 'nav', 'scale'];
      const m = location.hash.match(/^#(\/[^?]*)?\??(.*)$/);
      const query = new URLSearchParams(m ? m[2] : '');
      if (m && (ADDRESS_OPTIONS.some(name => query.has(name)))) {
        const search = new URLSearchParams(location.search);
        for (const name of ADDRESS_OPTIONS) {
          if (!query.has(name)) continue;
          search.set(name, query.get(name) || '');
          query.delete(name);
        }
        const rest = query.toString();
        const path = m[1] || '';
        history.replaceState(null, '', `${location.pathname}?${search}#${path}${rest ? `${path ? '?' : ''}${rest}` : ''}`);
      }
      return /^(1|true|yes|on)$/i.test(new URLSearchParams(location.search).get('kiosk') || '');
    }

    /**
     * The kiosk mode five taps go into and out of (`watchTaps()`, dashboard-screen.js): null until the page starts, and
     * after an address names kiosk mode again, when it's what the address's `softkiosk=1` says, or the taps before a
     * reload (an app update's). `?kiosk=1` is above it: kiosk mode that the taps can't leave.
     */
    let softKiosk = null;

    /** Kiosk mode from the address and the taps, as classes on html. */
    function applyKiosk() {
      const flag = (name) => /^(1|true|yes|on)$/i.test(new URLSearchParams(location.search).get(name) || '');
      wd.kioskLocked = takeKiosk();
      if (softKiosk === null) softKiosk = flag('softkiosk') || sessionGet(SOFT_KIOSK_STORAGE) === '1';
      document.documentElement.classList.toggle('wd-kiosk', wd.kioskLocked || softKiosk);
      document.documentElement.classList.toggle('wd-kiosk-nav', flag('nav'));
    }

    /** Five taps: into kiosk mode, or out of it. Not with `?kiosk=1`. */
    function toggleKiosk() {
      if (wd.kioskLocked) return;
      softKiosk = !softKiosk;
      sessionSet(SOFT_KIOSK_STORAGE, softKiosk ? '1' : null);
      applyKiosk();
      if (wd.current) wd.applyNav(); else route(); // the front page is drawn again; a dashboard's frames mustn't reload
      if (softKiosk) toast(t('kioskOn'));
    }

    /**
     * How large a dashboard's widgets are drawn (`?scale=0.8`; `80` and `80%` too): 0.25 to 4, and 1 without one or for
     * anything else. Read from the address's query, where `takeKiosk()` has moved the hash's.
     */
    function pageScale() {
      const m = /^(\d+(?:[.,]\d+)?|[.,]\d+)%?$/.exec((new URLSearchParams(location.search).get('scale') || '').trim());
      const n = m ? Number(m[1].replace(',', '.')) : 1;
      const scale = m && (m[0].endsWith('%') || n >= 10) ? n / 100 : n;
      return scale > 0 ? Math.min(4, Math.max(0.25, scale)) : 1;
    }

    /** A key Homey no longer accepts: not kept, and the socket that used it stops. */
    function forgetKey() {
      wd.key = null;
      storageSet(KEY_STORAGE, null);
      wd.stopSocket();
      wd.setLive(false);
    }

    /** What the sign-in screen says about a key Homey refused: a missing Control Apps is named, as that's the fix. */
    function rejected(err) {
      return t(err && err.missingScopes ? 'keyNoApps' : 'keyRejected');
    }

    function failed(err, message) {
      console.error(err);
      if (err && err.handled) return; // the password screen is up
      if (err && err.unauthorized) { if (wd.key) { forgetKey(); wd.renderKey(rejected(err)); } return; } // once for several frames
      if (err && /turned off/.test(String(err.message))) { start(); return; } // turned off meanwhile
      toast(message || t('loadFailed'));
    }

    /** A passing message, with a button when `action` (`{label, run, ms}`) is given. */
    function toast(text, action) {
      const node = el('div', 'wd-toast', text);
      if (action) node.append(button('wd-toast-action', action.label, action.run));
      document.body.append(node);
      setTimeout(() => node.remove(), (action && action.ms) || 4000);
      return node;
    }

    /** `#/d/<id>`, one of its pages `#/d/<id>/p/<page>`, its editor `#/d/<id>/edit`: `{id, page, editing}`, else null. */
    function parseView(hash) {
      const m = /^#\/d\/([A-Za-z0-9_-]+)(?:\/(edit)|\/p\/([A-Za-z0-9_-]+))?$/.exec(hash || '');
      return m && { id: m[1], page: m[3] || '', editing: !!m[2] };
    }
    const viewHash = (id, page) => `#/d/${id}${page ? `/p/${page}` : ''}`;

    // ---- The parts (settings/dashboard-<part>.js), each run once with `wd` ------------------------------------------
    Object.assign(wd, { rejected, APP_ID, AWAY, RESTORE_MS, SANDBOX, leaveEditor, applyDim, appWidget, AWAKE_STORAGE, BACKGROUNDS, CUSTOM_BACKGROUND, hardToRead, surfaceColours, bracketQuery, button, clone, CONFIRM_MS,
      confirmButton, darkQuery, DEFAULT_STRINGS, deleted, DIM_CHANGED_STORAGE, dimChoices, dimFlowHolds, DIM_SCHEDULE_STORAGE, DIM_STORAGE, dimLevel, dimScheduleOf, dimWanted, DRAG_SLOP, EDGE_PX, el, failed,
      frames, HOMEY_WIDTH, homeyRequest, icon, isScreenCode, keepAwake, KEY_STORAGE, LAYOUT, saveProblemText, listeners, loadAll, loadSetup, MAX_DIM,
      newId, opts, parseView, persist, request, root, route, SESSION_STORAGE, start, STAY_STORAGE, storageGet, storageSet,
      stringsOf, t, THEME_STORAGE, toast, toggleKiosk, typeOf, unlocked, useCode, viewHash });
    for (const name of PARTS) {
      const part = window.WidgetkeeperWeb.parts.get(name);
      if (!part) throw new Error(`settings/dashboard-${name}.js isn't loaded`);
      part(wd);
    }

    // ---- Routing: #/ the list, #/d/<id> a dashboard (#/d/<id>/p/<page> one of its pages), #/d/<id>/edit editing it, #/builder/<id> a Widget Builder design ----

    function route() {
      queueMicrotask(wd.syncPopups); // once this view is drawn: its popups show, another view's close
      queueMicrotask(wd.syncDim); // a Flow may have dimmed this dashboard's screen name
      if (!wd.key) { wd.renderKey(); return; }
      if (!wd.setup) { start(); return; }
      if (wd.setup.disabled) { wd.renderOff(); return; }
      if (wd.setup.passwordRequired) { wd.renderPassword(); return; }
      const at = parseView(location.hash);
      // A browser on a dashboard with a code stays there: the dashboards, and its editor, take the code first.
      const stay = wd.dashboards.find(d => d.id === storageGet(STAY_STORAGE) && wd.lockOf(d));
      if (!stay && storageGet(STAY_STORAGE)) storageSet(STAY_STORAGE, null);
      if (!at && stay) {
        // Asked only for the dashboards themselves: a page opened without an address just shows its dashboard.
        const to = ['#/', '#/edit'].includes(location.hash) ? location.hash : null;
        history.replaceState(null, '', `#/d/${stay.id}`);
        wd.renderDashboard(stay, false);
        if (to) wd.askCode(stay, () => { storageSet(STAY_STORAGE, null); location.hash = to; }, 'enterCodeLeave');
        return;
      }
      if (location.hash === '#/edit') { wd.renderList(true); return; }
      if (location.hash === '#/builder') { wd.renderBuilderHome(); return; }
      if (location.hash === '#/builder/edit') { wd.renderBuilderHome(true); return; }
      const design = location.hash.match(/^#\/builder\/([A-Za-z0-9_-]+)$/);
      if (design) { wd.renderBuilder(design[1]); return; }
      if (!at) { wd.renderList(); return; }
      const dashboard = wd.dashboards.find(d => d.id === at.id);
      if (!dashboard) { wd.renderMissing(); return; }
      if (at.editing && wd.lockOf(dashboard) && !unlocked.has(dashboard.id)) {
        history.replaceState(null, '', `#/d/${dashboard.id}`);
        storageSet(STAY_STORAGE, dashboard.id);
        wd.renderDashboard(dashboard, false);
        wd.askCode(dashboard, () => { unlocked.add(dashboard.id); location.hash = `#/d/${dashboard.id}/edit`; });
        return;
      }
      if (!at.editing) {
        unlocked.delete(dashboard.id); // leaving its editor: the next time takes the code again
        if (wd.lockOf(dashboard)) storageSet(STAY_STORAGE, dashboard.id);
      }
      wd.renderDashboard(dashboard, at.editing);
    }

    /**
     * Out of an editor to the view it was opened from: a step back, or Back would open the editor again; else in its
     * place. A widget's frame that went to another page added a step of its own, and then back only moves that frame
     * (Done did nothing, once per step), so a page still here a moment later goes there itself.
     */
    function leaveEditor(hash) {
      // Any page of the dashboard is the view it was opened from.
      if (wd.cameFrom !== hash && !String(wd.cameFrom).startsWith(`${hash}/p/`)) { location.replace(hash); return; }
      const from = location.hash;
      history.back();
      setTimeout(() => { if (location.hash === from) location.replace(hash); }, LEAVE_MS);
    }

    /**
     * The screens that say the app can't be reached, or is turned off, try again by themselves: a wall tablet that loaded
     * the page while the Homey was starting has nobody to tap. `wd.waiting` while one shows (`clearRoot()` takes it
     * away), with the screen's `code` when that's what didn't get through; never while something is typed there.
     */
    let starting = 0;
    const typing = () => { const field = /** @type {HTMLInputElement | null} */ (root.querySelector('input')); return !!field && !!field.value; };
    function startAgain() {
      if (wd.waiting && !starting && !typing()) start(wd.waiting.code);
    }
    setInterval(startAgain, START_AGAIN_MS);
    window.addEventListener('online', startAgain);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) startAgain(); });

    async function start(lastCode) {
      starting += 1;
      try { await load(lastCode); } finally { starting -= 1; }
    }

    async function load(lastCode) {
      applyKiosk();
      wd.scale = pageScale();
      document.documentElement.classList.toggle('wd-scale', wd.scale !== 1);
      document.documentElement.style.setProperty('--wd-scale', String(wd.scale));
      const code = takeCode() || (typeof lastCode === 'string' ? lastCode : null);
      const problem = code && await useCode(code);
      // One that may pass leaves a browser that has its key signed in.
      if (problem && !(problem.passing && wd.key)) {
        if (lastCode && typing()) return; // someone began to sign in while this tried again
        wd.renderKey(problem.text);
        if (problem.passing) wd.waiting = { code };
        return;
      }
      if (!wd.key) { wd.renderKey(); return; }
      try {
        await loadAll();
        route();
      } catch (err) {
        if (err.unauthorized) {
          forgetKey();
          wd.renderKey(rejected(err));
          if (problem) wd.waiting = { code };
        } else {
          wd.renderFailed();
          if (problem) wd.waiting = { code };
        }
      }
    }

    window.addEventListener('hashchange', async (e) => {
      wd.cameFrom = new URL(e.oldURL).hash || '#/';
      if (/kiosk=/.test(location.hash)) { softKiosk = null; sessionSet(SOFT_KIOSK_STORAGE, null); }
      if (/(kiosk|scale)=/.test(location.hash)) { start(); return; } // kiosk mode or the scale changed in an open page
      // A screen's code opened in a page already open: used as at a load.
      if (/code=/.test(location.hash)) { start(); return; }
      // Leaving the editor: wait for the last save, so the view shows what was saved (not for ever: a save that
      // hangs mustn't keep the page in the editor, as happened leaving one with a Widget Builder widget).
      await wd.saved();
      if (wd.showAddress()) return; // only another page of the dashboard on screen
      route();
    });
    keepAwake.set(storageGet(AWAKE_STORAGE) === '1');
    applyDim(dimWanted({ ...dimChoices(), flow: null, now: new Date() }));
    start();
  };
})();
