import Homey from 'homey';
import { HEAP_SAMPLING_SETTING, startHeapSampling } from './lib/heapSampling.js';
import Diagnostics, { DEBUG_LOG_SETTING } from './lib/Diagnostics.js';
import { getAppApi } from './lib/appApi.js';
import { finishList } from './lib/autocomplete.js';
import { logged } from './lib/widgetApi.js';
import CameraService, { CAMERAS_REFRESH_CARD } from './lib/CameraService.js';
import CurtainService from './lib/CurtainService.js';
import CustomWidgetService, {
  CUSTOM_CHOICE_CARD, CUSTOM_INPUT_CARDS, CUSTOM_INPUT_CUSTOM_COLOR_CARD, CUSTOM_INPUT_IS_CARD, CUSTOM_INPUT_RESET_CARD, CUSTOM_TAPPED_CARD, type CardArg,
} from './lib/CustomWidgetService.js';
import DaysSinceService, {
  DAYS_SINCE_IS_OVERDUE_CARD, DAYS_SINCE_OVERDUE_CARD, DAYS_SINCE_RESET_CARD, DAYS_SINCE_SET_CARD, type CounterArg, type OverdueCounter,
} from './lib/DaysSinceService.js';
import ElectricityService from './lib/ElectricityService.js';
import FlowService from './lib/FlowService.js';
import FlowTileService, {
  FLOWTILES_CLEAR_CARD, FLOWTILES_REMOVE_CARD, FLOWTILES_REMOVE_FILL_CARD, FLOWTILES_SET_FILL_CARD, FLOWTILES_SET_LOOK_CARD, FLOWTILES_SET_CUSTOM_COLOR_CARD,
  FLOWTILES_SET_NUMBER_CARD, FLOWTILES_SET_SECOND_CARD, FLOWTILES_SET_TEXT_CARD, FLOWTILES_TAPPED_CARD, FLOWTILES_TILE_CARDS,
  type FlowTileArg, type TapListener,
} from './lib/FlowTileService.js';
import FrameCheck from './lib/frameCheck.js';
import JsonFeedService, { JSON_FEED_CHANGED_CARD, JSON_FEED_REFRESH_CARD } from './lib/JsonFeedService.js';
import HeatmapService from './lib/HeatmapService.js';
import KeypadService, { KEYPAD_TAPPED_CARD, KEYPAD_WRONG_CARD, type PressArg, type PressState } from './lib/KeypadService.js';
import LightService from './lib/LightService.js';
import LockService from './lib/LockService.js';
import MediaService from './lib/MediaService.js';
import PersonalApiKey from './lib/PersonalApiKey.js';
import PollenService from './lib/PollenService.js';
import PopupService, {
  POPUP_ASK_CARD, POPUP_ASK_IMAGE_CARD, POPUP_CLOSE_CARD, POPUP_SHOW_CARD, POPUP_SHOW_IMAGE_CARD,
} from './lib/PopupService.js';
import QuickActionService from './lib/QuickActionService.js';
import AdaptiveService from './lib/AdaptiveService.js';
import RoomHealthService from './lib/RoomHealthService.js';
import ValueBoardService from './lib/ValueBoardService.js';
import BatteryService from './lib/BatteryService.js';
import DevicePanelService from './lib/DevicePanelService.js';
import CalendarService, { CALENDAR_ENDS_CARD, CALENDAR_NOW_CARD, CALENDAR_STARTS_CARD, type CalendarArgs, type CalendarState } from './lib/CalendarService.js';
import CombinedService from './lib/CombinedService.js';
import ValueMatrixService from './lib/ValueMatrixService.js';
import SensorAlarmService from './lib/SensorAlarmService.js';
import SparklineService from './lib/SparklineService.js';
import StackService, { STACK_RESUME_CARD, STACK_SHOW_CARD } from './lib/StackService.js';
import TextLineService, { TEXTLINE_CLEAR_CARD, TEXTLINE_SET_CARD, TEXTLINE_SET_COLOR_CARD, TEXTLINE_SET_CUSTOM_COLOR_CARD } from './lib/TextLineService.js';
import ThermostatPresetService, {
  THERMOSTAT_ACTIVE_CARD, THERMOSTAT_RUN_CARD, THERMOSTAT_TAPPED_CARD, type ButtonArg,
} from './lib/ThermostatPresetService.js';
import ThermostatService from './lib/ThermostatService.js';
import TileNameService from './lib/TileNameService.js';
import TimerService, { TIMER_FINISHED_CARD, timerDurationText, type Timer } from './lib/TimerService.js';
import { postUpdateNotice, ranBefore } from './lib/UpdateNotice.js';
import { watchTileShadow } from './lib/tileShadow.js';
import { watchTemperatureUnit } from './lib/temperatureUnit.js';
import ValueService from './lib/ValueService.js';
import VariableService from './lib/VariableService.js';
import WeatherService from './lib/WeatherService.js';
import WebDashboardService, { watchWebDashboards } from './lib/WebDashboardService.js';
import WebSyncService from './lib/WebSyncService.js';
import WebDim, { WEB_DIM_CARD } from './lib/WebDim.js';
import WebPassword, { WEB_PASSWORD_REMOVE_CARD } from './lib/WebPassword.js';
import WebScreens from './lib/WebScreens.js';
import { widgetAutocompletes } from './lib/widgetAutocompletes.js';
import { parseCustomColor, parseTileColor } from './lib/tileColors.js';

export default class WidgetkeeperApp extends Homey.App {

  diagnostics!: Diagnostics;
  electricity!: ElectricityService;
  thermostat!: ThermostatService;
  /** Thermostat Presets' Flow cards: run a button, whether it's lit, and its taps. */
  thermostatPresets!: ThermostatPresetService;
  keypad!: KeypadService;
  quickActions!: QuickActionService;
  sensorAlarms!: SensorAlarmService;
  roomHealth!: RoomHealthService;
  valueMatrix!: ValueMatrixService;
  valueBoard!: ValueBoardService;
  battery!: BatteryService;
  /** Device Panel: one device's buttons, lists, state and alarms, as its sheet in Homey's app. */
  devicePanel!: DevicePanelService;
  /** Combined Value: one value of several devices folded into one (Value Matrix's cells). */
  combined!: CombinedService;
  weather!: WeatherService;
  /** Calendar: the widget's iCal feeds, read and kept for every widget and Flow. */
  calendar!: CalendarService;
  pollen!: PollenService;
  /** Whether a Web Page widget's page refuses to be shown in a frame. */
  frameCheck!: FrameCheck;
  heatmap!: HeatmapService;
  /** Adaptive Shortcuts: which devices' quick actions are likely wanted now, from the heatmap's recordings. */
  adaptive!: AdaptiveService;
  cameras!: CameraService;
  values!: ValueService;
  lights!: LightService;
  sparklines!: SparklineService;
  variables!: VariableService;
  flows!: FlowService;
  timers!: TimerService;
  locks!: LockService;
  curtains!: CurtainService;
  media!: MediaService;
  stack!: StackService;
  textLines!: TextLineService;
  /** The Flow Tiles widget's tiles, which Flow cards write on named boards. */
  flowTiles!: FlowTileService;
  /** The Widget Builder's designs and what Flows set on their parts. */
  custom!: CustomWidgetService;
  /** The Widget Builder's JSON feeds, read by the app for the designs' values, Lists and Repeaters. */
  feeds!: JsonFeedService;
  /** The Days Since widget's counters, shared by name. */
  daysSince!: DaysSinceService;
  /** The names typed on the device widgets' tiles (`renameTiles`). */
  tileNames!: TileNameService;
  web!: WebDashboardService;
  webSync!: WebSyncService;
  /** The web dashboards' optional password and the browsers signed in with it. */
  webPassword!: WebPassword;
  webDim!: WebDim;
  webScreens!: WebScreens;
  /** Messages and questions that Flows show on web dashboards and Popups widgets. */
  popups!: PopupService;
  /** The user's personal API key, shared by Variables, Flow Buttons, Media and the Smart Stack (the app's token may only read). */
  apiKey!: PersonalApiKey;

  async onInit() {
    // First, so the profile has everything the app allocates (Diagnostics' `memory.sampling`).
    if (this.homey.settings.get(HEAP_SAMPLING_SETTING) === true) startHeapSampling();
    this.diagnostics = new Diagnostics(this.homey);
    const log = this.log.bind(this);
    // Read before any service writes a setting or the secrets file, so a fresh install isn't taken for an update.
    const updateNotice = postUpdateNotice(this.homey, log, { ranBefore: ranBefore(this.homey) });
    const debug = this.debug.bind(this);
    watchTileShadow(this.homey);
    watchTemperatureUnit(this.homey);
    watchWebDashboards(this.homey);
    this.electricity = new ElectricityService(this.homey, log, debug);
    this.electricity.start();
    // Connect to Homey's API and fetch the prices now, not when the first widget asks.
    getAppApi(this.homey).catch(err => this.log('Could not connect to the Homey API', err));
    this.electricity.warmUp();
    this.thermostat = new ThermostatService(this.homey, log, debug);
    this.thermostat.start();
    this.quickActions = new QuickActionService(this.homey, log, debug);
    this.quickActions.start();
    this.sensorAlarms = new SensorAlarmService(this.homey, log, debug);
    this.sensorAlarms.start();
    this.roomHealth = new RoomHealthService(this.homey, log, debug);
    this.roomHealth.start();
    this.valueMatrix = new ValueMatrixService(this.homey, log, debug);
    this.valueMatrix.start();
    this.valueBoard = new ValueBoardService(this.homey, log, debug);
    this.valueBoard.start();
    this.battery = new BatteryService(this.homey, log, debug);
    this.battery.start();
    this.devicePanel = new DevicePanelService(this.homey, log, debug);
    this.devicePanel.start();
    this.combined = new CombinedService(this.homey, this.valueMatrix, log, debug);
    this.weather = new WeatherService(this.homey, log, debug);
    this.weather.start();
    this.calendar = new CalendarService(this.homey, log, debug, {
      onStart: (tokens, state) => this.homey.flow.getTriggerCard(CALENDAR_STARTS_CARD).trigger(tokens, state),
      onEnd: (tokens, state) => this.homey.flow.getTriggerCard(CALENDAR_ENDS_CARD).trigger(tokens, state),
    });
    this.calendar.start();
    this.registerCalendarFlows();
    this.pollen = new PollenService(this.homey, log, debug);
    this.pollen.start();
    this.frameCheck = new FrameCheck(this.homey, log, debug);
    this.heatmap = new HeatmapService(this.homey, log, debug);
    this.heatmap.start();
    this.adaptive = new AdaptiveService(this.homey, this.quickActions, this.heatmap, log, debug);
    this.cameras = new CameraService(this.homey, log, debug);
    this.values = new ValueService(this.homey, log, debug);
    this.values.start();
    this.registerValueFlows();
    this.registerFlowButtonFlows();
    this.lights = new LightService(this.homey, log, debug);
    this.lights.start();
    this.sparklines = new SparklineService(this.homey, this.values, log, debug);
    this.sparklines.start();
    this.apiKey = PersonalApiKey.for(this.homey, log);
    this.variables = new VariableService(this.homey, log, debug, this.apiKey);
    this.variables.start();
    this.flows = new FlowService(this.homey, log, debug, this.apiKey);
    this.timers = new TimerService(this.homey, log, debug, timer => this.timerFinished(timer));
    this.timers.start();
    this.locks = new LockService(this.homey, log, debug);
    this.locks.start();
    this.curtains = new CurtainService(this.homey, log, debug);
    this.curtains.start();
    this.media = new MediaService(this.homey, this.flows, log, debug, this.apiKey);
    this.keypad = new KeypadService(this.homey, {
      flows: this.flows,
      values: this.values,
      variables: this.variables,
      onPress: (tokens, state) => this.homey.flow.getTriggerCard(KEYPAD_TAPPED_CARD).trigger(tokens, state),
      onWrong: tokens => this.homey.flow.getTriggerCard(KEYPAD_WRONG_CARD).trigger(tokens),
    }, log, debug);
    this.registerKeypadFlows();
    this.media.start();
    this.stack = new StackService(this.homey, log, debug, this.apiKey);
    this.registerStackFlows();
    this.registerCameraFlows();
    this.textLines = new TextLineService(this.homey, debug);
    this.registerTextLineFlows();
    this.flowTiles = new FlowTileService(this.homey, log, debug,
      (tokens, state) => this.homey.flow.getTriggerCard(FLOWTILES_TAPPED_CARD).trigger(tokens, state));
    this.registerFlowTileFlows();
    this.feeds = new JsonFeedService(this.homey, log, debug, {
      onChange: (tokens, state) => this.homey.flow.getTriggerCard(JSON_FEED_CHANGED_CARD).trigger(tokens, state),
    });
    this.feeds.start();
    this.registerFeedFlows();
    this.custom = new CustomWidgetService(this.homey,
      { values: this.values, variables: this.variables, flows: this.flows, sparklines: this.sparklines, feeds: this.feeds }, log, debug,
      (card, tokens, state) => this.homey.flow.getTriggerCard(card).trigger(tokens, state));
    this.registerCustomFlows();
    this.custom.start();
    this.daysSince = new DaysSinceService(this.homey, log, debug, counter => this.daysSinceOverdue(counter));
    this.registerDaysSinceFlows();
    this.daysSince.start();
    this.tileNames = new TileNameService(this.homey, debug);
    this.web = new WebDashboardService(this.homey, log, widgetAutocompletes(this), this.tileNames, this.custom);
    this.adoptOldTileNames();
    this.webSync = new WebSyncService(this.homey, { web: this.web, tileNames: this.tileNames, key: this.apiKey }, log, debug);
    this.webSync.start();
    this.thermostatPresets = new ThermostatPresetService(this.homey, {
      thermostat: this.thermostat,
      stack: this.stack,
      web: this.web,
      onTap: (tokens, state) => this.homey.flow.getTriggerCard(THERMOSTAT_TAPPED_CARD).trigger(tokens, state),
    }, log, debug);
    this.registerThermostatFlows();
    this.webPassword = new WebPassword(this.homey, log);
    this.homey.flow.getActionCard(WEB_PASSWORD_REMOVE_CARD).registerRunListener(async () => this.webPassword.clear());
    this.webScreens = new WebScreens(this.homey, this.webPassword, log);
    this.webDim = new WebDim(this.homey);
    this.homey.flow.getActionCard(WEB_DIM_CARD).registerRunListener(async (args: { screen?: { id?: string }, level: number }) => this.webDim.set(args.screen?.id, args.level));
    this.popups = new PopupService(this.homey, { cameras: this.cameras, web: this.web }, log, debug);
    this.registerPopupFlows();
    this.registerAutocompletes();
    await updateNotice;
    this.debug('Widgetkeeper has been initialized');
  }

  /**
   * Web dashboards' Variables widgets lose their old row names (`nameN`) when the saved dashboards are read, so they're
   * taken over here; once per widget (`TileNameService.adopt()`), so this is harmless on every start.
   */
  private adoptOldTileNames() {
    try {
      for (const { instance, names } of this.web.oldVariableNames()) this.tileNames.adopt(instance, names);
    } catch (err) {
      this.log('Old tile names not taken over:', err);
    }
  }

  /** Everything logged also goes to the in-memory diagnostics log (app settings page). */
  log(...args: any[]) {
    super.log(...args);
    this.diagnostics?.add(args.some(a => a instanceof Error) ? 'error' : 'info', args);
  }

  /**
   * Routine detail (tracking, timings, applies): logged only while the `debugLog` app setting is on.
   * `npm run diagnostics -- --debug on` turns it on.
   */
  debug(...args: any[]) {
    if (this.homey.settings.get(DEBUG_LOG_SETTING) === true) this.log(...args);
  }

  error(...args: any[]) {
    super.error(...args);
    this.diagnostics?.add('error', args);
  }

  /**
   * The services that keep something (a debounced write) stop first, so it's written before anything waits on the
   * network (Variables lets go of its Logic subscription); each group stops at once, and one that throws doesn't keep
   * the others from stopping.
   */
  async onUninit() {
    await this.stopAll({
      timers: this.timers, daysSince: this.daysSince, popups: this.popups, heatmap: this.heatmap, electricity: this.electricity,
      webSync: this.webSync, flowTiles: this.flowTiles, custom: this.custom,
    });
    await this.stopAll({
      thermostat: this.thermostat, quickActions: this.quickActions, sensorAlarms: this.sensorAlarms, roomHealth: this.roomHealth,
      valueMatrix: this.valueMatrix, valueBoard: this.valueBoard, battery: this.battery, devicePanel: this.devicePanel, weather: this.weather, calendar: this.calendar, feeds: this.feeds, pollen: this.pollen, cameras: this.cameras, values: this.values,
      lights: this.lights, sparklines: this.sparklines, variables: this.variables, locks: this.locks, curtains: this.curtains,
      media: this.media,
    });
  }

  private async stopAll(services: Record<string, { stop(): unknown } | undefined>) {
    const names = Object.keys(services);
    const results = await Promise.allSettled(names.map(async name => services[name]?.stop()));
    results.forEach((r, i) => { if (r.status === 'rejected') this.log(`Could not stop ${names[i]}:`, r.reason); });
  }

  /** Every widget's autocomplete settings (`lib/widgetAutocompletes.ts`, which the web dashboards' editor uses too). */
  private registerAutocompletes() {
    for (const [type, listeners] of Object.entries(this.web.autocompletes)) {
      const widget = this.homey.dashboards.getWidget(type);
      for (const [setting, listener] of Object.entries(listeners)) {
        widget.registerSettingAutocompleteListener(setting, listener);
      }
    }
  }

  /**
   * The Calendar's Flow cards: an event starts (or will, so many minutes ahead) or ends, and whether one is on now. The
   * triggers' addresses come from their Flows, read again whenever a Flow using them changes.
   */
  private registerCalendarFlows() {
    const starts = this.homey.flow.getTriggerCard(CALENDAR_STARTS_CARD);
    const ends = this.homey.flow.getTriggerCard(CALENDAR_ENDS_CARD);
    const listen = async (args: CalendarArgs, state: CalendarState) => this.calendar.matches(args, state);
    starts.registerRunListener(listen);
    ends.registerRunListener(listen);
    const watch = async () => {
      try {
        this.calendar.watch(await starts.getArgumentValues(), await ends.getArgumentValues());
      } catch (err) {
        this.log('Calendar: could not read the Flows\' arguments', err);
      }
    };
    starts.on('update', () => { void watch(); });
    ends.on('update', () => { void watch(); });
    void watch();
    this.homey.flow.getConditionCard(CALENDAR_NOW_CARD).registerRunListener(async (args: CalendarArgs) => this.calendar.isOn(args));
  }

  /** The Flow card that colours the device values tiles showing one value. */
  private registerValueFlows() {
    const card = this.homey.flow.getActionCard('values_set_color');
    card.registerArgumentAutocompleteListener('slot', query => this.values.listColorSlots(query));
    card.registerRunListener(async (args: { slot?: { id?: string }, color: string }) => {
      this.values.setColor(args.slot?.id ?? '', args.color);
    });
    const custom = this.homey.flow.getActionCard('values_set_custom_color');
    custom.registerArgumentAutocompleteListener('slot', query => this.values.listColorSlots(query));
    custom.registerRunListener(async (args: { slot?: { id?: string }, color?: string }) => {
      this.values.setColor(args.slot?.id ?? '', parseCustomColor(args.color));
    });
  }

  /** The Flow card that colours the Flow Buttons starting one flow. */
  private registerFlowButtonFlows() {
    const card = this.homey.flow.getActionCard('flows_set_color');
    card.registerArgumentAutocompleteListener('flow', query => this.flows.listColorFlows(query));
    card.registerRunListener(async (args: { flow?: { id?: string }, color: string }) => {
      this.flows.setColor(args.flow?.id ?? '', args.color);
    });
    const custom = this.homey.flow.getActionCard('flows_set_custom_color');
    custom.registerArgumentAutocompleteListener('flow', query => this.flows.listColorFlows(query));
    custom.registerRunListener(async (args: { flow?: { id?: string }, color?: string }) => {
      this.flows.setColor(args.flow?.id ?? '', parseCustomColor(args.color));
    });
  }

  /** The Keypad's *A Keypad button was tapped by …*: anyone, anyone with a code, or one code by name (the wrong-code trigger has no argument). */
  private registerKeypadFlows() {
    const tapped = this.homey.flow.getTriggerCard(KEYPAD_TAPPED_CARD);
    tapped.registerArgumentAutocompleteListener('code', async query => this.keypad.pressCodeItems(query));
    tapped.registerRunListener(async (args: { code?: PressArg }, state: PressState) => this.keypad.pressMatches(args.code, state));
  }

  /**
   * Thermostat Presets' Flow cards: *Run …*, the condition *… is active* and the trigger *… was tapped* (filtered to
   * its button, or any). Each button argument lists the widgets' buttons on Homey's and the web dashboards.
   */
  private registerThermostatFlows() {
    type Args = { preset?: ButtonArg };
    const list = (any: boolean) => async (query: string) => this.thermostatPresets.listButtons(query, { any });
    const run = this.homey.flow.getActionCard(THERMOSTAT_RUN_CARD);
    run.registerArgumentAutocompleteListener('preset', list(false));
    run.registerRunListener(async (args: Args) => this.thermostatPresets.run(args.preset));
    const active = this.homey.flow.getConditionCard(THERMOSTAT_ACTIVE_CARD);
    active.registerArgumentAutocompleteListener('preset', list(false));
    active.registerRunListener(async (args: Args) => this.thermostatPresets.isActive(args.preset));
    const tapped = this.homey.flow.getTriggerCard(THERMOSTAT_TAPPED_CARD);
    tapped.registerArgumentAutocompleteListener('preset', list(true));
    tapped.registerRunListener(async (args: Args, state: { id?: string }) => this.thermostatPresets.matches(args.preset, state?.id));
  }

  /** The Flow card that renews a camera's picture (the Cameras widget's Only by Flow). */
  private registerCameraFlows() {
    const card = this.homey.flow.getActionCard(CAMERAS_REFRESH_CARD);
    card.registerArgumentAutocompleteListener('camera', async query => this.cameras.listFlowCameras(query));
    card.registerRunListener(async (args: { camera?: { id?: string } }) => {
      const id = args.camera?.id;
      if (!id || id === 'none') throw new Error('No camera picked');
      await logged(this, `Camera ${id} refresh failed:`, () => this.cameras.refreshPicture(id));
    });
  }

  /** The Flow cards that bring a widget forward on every Smart Stack, and that end it. */
  private registerStackFlows() {
    this.homey.flow.getActionCard(STACK_SHOW_CARD)
      .registerRunListener(async (args: { widget: string, minutes: number }) => this.stack.show(args.widget, args.minutes));
    this.homey.flow.getActionCard(STACK_RESUME_CARD)
      .registerRunListener(async () => this.stack.resume());
  }

  /** The Flow cards that write on and clear a Notes widget's named note. */
  private registerTextLineFlows() {
    type BoardArg = { board?: { id?: string, name?: string } };
    const board = (args: BoardArg) => args.board?.id ?? args.board?.name;
    for (const id of [TEXTLINE_SET_CARD, TEXTLINE_SET_COLOR_CARD, TEXTLINE_SET_CUSTOM_COLOR_CARD, TEXTLINE_CLEAR_CARD]) {
      this.homey.flow.getActionCard(id).registerArgumentAutocompleteListener('board', async query => this.textLines.listBoards(query));
    }
    this.homey.flow.getActionCard(TEXTLINE_SET_CARD)
      .registerRunListener(async (args: BoardArg & { text: string }) => this.textLines.set(board(args), args.text));
    this.homey.flow.getActionCard(TEXTLINE_SET_COLOR_CARD)
      .registerRunListener(async (args: BoardArg & { text: string, color: string }) => this.textLines.set(board(args), args.text, args.color));
    this.homey.flow.getActionCard(TEXTLINE_SET_CUSTOM_COLOR_CARD)
      .registerRunListener(async (args: BoardArg & { text: string, color?: string }) => this.textLines.set(board(args), args.text, parseCustomColor(args.color)));
    this.homey.flow.getActionCard(TEXTLINE_CLEAR_CARD)
      .registerRunListener(async (args: BoardArg) => this.textLines.clear(board(args)));
  }

  /**
   * The Widget Builder's cards: each *Set* card names a Flow input of its type (the builder's ⚡ and *Flow inputs*) and,
   * for a per-device one, a device (*Every device* first: the shared value); the triggers list the buttons without a
   * Flow and the choices.
   */
  private registerCustomFlows() {
    type Args = { input?: CardArg, device?: CardArg };
    const inputs = (types?: Parameters<CustomWidgetService['listInputs']>[1]) => async (query: string) => finishList(this.homey, query, this.custom.listInputs(query, types));
    const devices = async (query: string) => finishList(this.homey, query, await this.custom.listDevices(query));
    const card = <A extends Args>(id: string, types: Parameters<CustomWidgetService['listInputs']>[1], fn: (args: A) => void) => this.homey.flow.getActionCard(id)
      .registerArgumentAutocompleteListener('input', inputs(types))
      .registerArgumentAutocompleteListener('device', devices)
      .registerRunListener(async (args: A) => { fn(args); });
    card<Args & { text?: string }>(CUSTOM_INPUT_CARDS.text, ['text'], a => this.custom.setInput(a.input, 'text', a.text ?? '', a.device));
    card<Args & { value?: unknown, units?: string }>(CUSTOM_INPUT_CARDS.number, ['number'], a => this.custom.setInput(a.input, 'number', a.value, a.device, a.units));
    card<Args & { value: string }>(CUSTOM_INPUT_CARDS.yesno, ['yesno'], a => this.custom.setInput(a.input, 'yesno', a.value === 'yes', a.device));
    // `default` (and an empty custom colour) clears it: the setting's own colour again.
    const colour = (a: Args, c: string | null) => (c ? this.custom.setInput(a.input, 'color', c, a.device) : this.custom.resetInput(a.input, a.device));
    card<Args & { color: string }>(CUSTOM_INPUT_CARDS.color, ['color'], a => colour(a, parseTileColor(a.color)));
    card<Args & { color?: string }>(CUSTOM_INPUT_CUSTOM_COLOR_CARD, ['color'], a => colour(a, parseTileColor(parseCustomColor(a.color))));
    card<Args & { icon?: { id?: string } }>(CUSTOM_INPUT_CARDS.icon, ['icon'], a => this.custom.setInput(a.input, 'icon', a.icon?.id, a.device));
    card(CUSTOM_INPUT_RESET_CARD, undefined, a => this.custom.resetInput(a.input, a.device));
    this.homey.flow.getActionCard(CUSTOM_INPUT_CARDS.icon)
      .registerArgumentAutocompleteListener('icon', async query => finishList(this.homey, query, this.flows.listIcons(query)));
    this.homey.flow.getConditionCard(CUSTOM_INPUT_IS_CARD)
      .registerArgumentAutocompleteListener('input', inputs())
      .registerArgumentAutocompleteListener('device', devices)
      .registerRunListener(async (args: Args & { value?: string }) => this.custom.inputIs(args.input, args.value, args.device));
    type Tap = { part?: CardArg };
    const parts = (prop: 'tap' | 'choice') => async (query: string) => finishList(this.homey, query, this.custom.listParts(query, prop));
    for (const [id, prop] of [[CUSTOM_TAPPED_CARD, 'tap'], [CUSTOM_CHOICE_CARD, 'choice']] as const) {
      this.homey.flow.getTriggerCard(id)
        .registerArgumentAutocompleteListener('part', parts(prop))
        .registerRunListener(async (args: Tap, state: { part?: string }) => CustomWidgetService.matches(args, state));
    }
  }

  /**
   * The Widget Builder's JSON feed cards: read a feed again now, and *… changed* (when a read finds something new; the
   * feeds its Flows name are read on their interval whether a widget shows them or not).
   */
  private registerFeedFlows() {
    type Args = { feed?: { id?: string } };
    const feeds = async (query: string) => finishList(this.homey, query, this.feeds.listFeeds(query));
    this.homey.flow.getActionCard(JSON_FEED_REFRESH_CARD)
      .registerArgumentAutocompleteListener('feed', feeds)
      .registerRunListener(async (args: Args) => this.feeds.refresh(args.feed?.id ?? ''));
    const changed = this.homey.flow.getTriggerCard(JSON_FEED_CHANGED_CARD);
    changed.registerArgumentAutocompleteListener('feed', feeds)
      .registerRunListener(async (args: Args, state: { feed?: string }) => !!args.feed?.id && args.feed.id === state.feed);
    const watch = async () => {
      try {
        this.feeds.watch(await changed.getArgumentValues());
      } catch (err) {
        this.log('Widget Builder: could not read the JSON feed Flows\' arguments', err);
      }
    };
    changed.on('update', () => { void watch(); });
    void watch();
  }

  /**
   * The Flow Tiles cards: set a tile's text, number, second line, look and fill, remove it, clear a board, and the trigger
   * *… was tapped* (filtered to its board and tile, or any). The board and tile arguments list what's there, then what's
   * typed as a new one; a tile's list is its card's board's.
   */
  private registerFlowTileFlows() {
    type Args = { board?: FlowTileArg, tile?: FlowTileArg };
    const name = FlowTileService.argName;
    const boards = (any: boolean) => async (query: string) => this.flowTiles.listBoards(query, { create: true, any });
    const tiles = (any: boolean) => async (query: string, args?: Args) => this.flowTiles.listTiles(query, args?.board, { create: true, any });
    for (const id of FLOWTILES_TILE_CARDS) {
      this.homey.flow.getActionCard(id)
        .registerArgumentAutocompleteListener('board', boards(false))
        .registerArgumentAutocompleteListener('tile', tiles(false));
    }
    const run = <A extends Args>(id: string, fn: (args: A, board?: string, tile?: string) => void) => this.homey.flow.getActionCard(id)
      .registerRunListener(async (args: A) => { fn(args, name(args.board), name(args.tile)); });
    run<Args & { text: string }>(FLOWTILES_SET_TEXT_CARD, (a, b, t) => this.flowTiles.setText(b, t, a.text));
    run<Args & { number: number, units?: string, decimals?: string }>(FLOWTILES_SET_NUMBER_CARD,
      (a, b, t) => this.flowTiles.setNumber(b, t, a.number, a.units, a.decimals));
    run<Args & { text?: string }>(FLOWTILES_SET_SECOND_CARD, (a, b, t) => this.flowTiles.setSecond(b, t, a.text));
    run<Args & { icon?: { id?: string }, color: string }>(FLOWTILES_SET_LOOK_CARD, (a, b, t) => this.flowTiles.setLook(b, t, a.icon?.id, a.color));
    run<Args & { color?: string }>(FLOWTILES_SET_CUSTOM_COLOR_CARD, (a, b, t) => this.flowTiles.setColor(b, t, parseCustomColor(a.color)));
    run<Args & { percent: number }>(FLOWTILES_SET_FILL_CARD, (a, b, t) => this.flowTiles.setFill(b, t, a.percent));
    run(FLOWTILES_REMOVE_FILL_CARD, (a, b, t) => this.flowTiles.removeFill(b, t));
    run(FLOWTILES_REMOVE_CARD, (a, b, t) => this.flowTiles.remove(b, t));
    this.homey.flow.getActionCard(FLOWTILES_SET_LOOK_CARD)
      .registerArgumentAutocompleteListener('icon', async query => finishList(this.homey, query, this.flows.listIcons(query, { none: true })));
    this.homey.flow.getActionCard(FLOWTILES_CLEAR_CARD)
      .registerArgumentAutocompleteListener('board', boards(false))
      .registerRunListener(async (args: Args) => { this.flowTiles.clear(name(args.board)); });
    const tapped = this.homey.flow.getTriggerCard(FLOWTILES_TAPPED_CARD);
    tapped.registerArgumentAutocompleteListener('board', boards(true));
    tapped.registerArgumentAutocompleteListener('tile', tiles(true));
    tapped.registerRunListener(async (args: Args, state: { board?: string, tile?: string }) => this.flowTiles.matches(args, state));
    // Which tiles a Flow listens to, so only those can be tapped: read now and whenever a Flow using the card is saved.
    const listeners = () => tapped.getArgumentValues()
      .then((list: TapListener[]) => this.flowTiles.setListeners(list))
      .catch((err: unknown) => this.log('Flow Tiles: could not read the tap Flows:', err));
    tapped.on('update', () => { void listeners(); });
    void listeners();
  }

  /**
   * The Days Since Flow cards: *Reset …*, *Set … to … days ago*, the trigger *… became overdue* (filtered to its
   * counter, or any) and the condition *… is overdue*. Each counter argument lists the counters by name.
   */
  private registerDaysSinceFlows() {
    type Args = { counter?: CounterArg };
    const list = (any: boolean) => async (query: string) => this.daysSince.listCounters(query, { create: true, any });
    const reset = this.homey.flow.getActionCard(DAYS_SINCE_RESET_CARD);
    reset.registerArgumentAutocompleteListener('counter', list(false));
    reset.registerRunListener(async (args: Args) => { this.daysSince.reset(this.daysSince.argName(args.counter)); });
    const set = this.homey.flow.getActionCard(DAYS_SINCE_SET_CARD);
    set.registerArgumentAutocompleteListener('counter', list(false));
    set.registerRunListener(async (args: Args & { days: number }) => { this.daysSince.setDaysAgo(this.daysSince.argName(args.counter), args.days); });
    const overdue = this.homey.flow.getTriggerCard(DAYS_SINCE_OVERDUE_CARD);
    overdue.registerArgumentAutocompleteListener('counter', list(true));
    overdue.registerRunListener(async (args: Args, state: { key?: string }) => this.daysSince.matches(args.counter, state?.key));
    const isOverdue = this.homey.flow.getConditionCard(DAYS_SINCE_IS_OVERDUE_CARD);
    isOverdue.registerArgumentAutocompleteListener('counter', list(true));
    isOverdue.registerRunListener(async (args: Args) => this.daysSince.isOverdue(args.counter));
  }

  /**
   * The Popups cards: *Show …* and *Ask …* (with a camera or an address as the picture, or an image tag dropped on the
   * `_image` ones; *Ask* waits for the answer and hands it back as tags), and *Close the popups on …*.
   */
  private registerPopupFlows() {
    type Screen = { screen?: { id?: string } };
    type Shown = Screen & { text: string, duration: number, unit: string, sound?: string, size?: string };
    type Asked = Screen & { question: string, button1?: string, button2?: string, seconds: number, sound?: string, size?: string };
    const screens = async (query: string) => this.popups.targetItems(query);
    const pictures = async (query: string) => this.popups.pictureItems(query);
    const seconds = (args: Shown) => args.duration * (args.unit === 'minutes' ? 60 : 1);
    for (const id of [POPUP_SHOW_CARD, POPUP_ASK_CARD, POPUP_SHOW_IMAGE_CARD, POPUP_ASK_IMAGE_CARD, POPUP_CLOSE_CARD, WEB_DIM_CARD]) {
      this.homey.flow.getActionCard(id).registerArgumentAutocompleteListener('screen', screens);
    }
    for (const id of [POPUP_SHOW_CARD, POPUP_ASK_CARD]) {
      this.homey.flow.getActionCard(id).registerArgumentAutocompleteListener('picture', pictures);
    }
    this.homey.flow.getActionCard(POPUP_SHOW_CARD)
      .registerRunListener(async (args: Shown & { picture?: { id?: string }, cameraView?: string }) => this.popups.show({
        target: args.screen?.id, text: args.text, seconds: seconds(args), picture: PopupService.pictureArg(args.picture), sound: args.sound, fullScreen: PopupService.fullScreenArg(args.size), live: PopupService.liveArg(args.cameraView),
      }));
    this.homey.flow.getActionCard(POPUP_SHOW_IMAGE_CARD)
      .registerRunListener(async (args: Shown & { droptoken?: unknown }) => this.popups.show({
        target: args.screen?.id, text: args.text, seconds: seconds(args), picture: PopupService.droptokenArg(args.droptoken), sound: args.sound, fullScreen: PopupService.fullScreenArg(args.size),
      }));
    this.homey.flow.getActionCard(POPUP_ASK_CARD)
      .registerRunListener(async (args: Asked & { picture?: { id?: string }, cameraView?: string }) => this.popups.ask({
        target: args.screen?.id, text: args.question, buttons: [args.button1, args.button2], seconds: args.seconds,
        picture: PopupService.pictureArg(args.picture), sound: args.sound, fullScreen: PopupService.fullScreenArg(args.size), live: PopupService.liveArg(args.cameraView),
      }));
    this.homey.flow.getActionCard(POPUP_ASK_IMAGE_CARD)
      .registerRunListener(async (args: Asked & { droptoken?: unknown }) => this.popups.ask({
        target: args.screen?.id, text: args.question, buttons: [args.button1, args.button2], seconds: args.seconds,
        picture: PopupService.droptokenArg(args.droptoken), sound: args.sound, fullScreen: PopupService.fullScreenArg(args.size),
      }));
    this.homey.flow.getActionCard(POPUP_CLOSE_CARD)
      .registerRunListener(async (args: Screen) => this.popups.close(args.screen?.id));
  }

  /** The trigger *… became overdue*: the counter's name and its days since the reset; `state` picks the Flows of that counter. */
  private daysSinceOverdue(counter: OverdueCounter) {
    return this.homey.flow.getTriggerCard(DAYS_SINCE_OVERDUE_CARD).trigger({ counter: counter.name, days: counter.days }, { key: counter.key });
  }

  /** The Flow card *A timer on the Timers widget finished*: the timer's name (or its duration, as the widget shows it) and its minutes. */
  private timerFinished(timer: Timer) {
    const minutes = Math.round(timer.duration / 6e3) / 10;
    const name = timer.label
      || timerDurationText(timer.duration / 60e3, (key, tokens) => this.homey.__(key, tokens), this.homey.i18n.getLanguage());
    return this.homey.flow.getTriggerCard(TIMER_FINISHED_CARD).trigger({ timer: name, minutes });
  }

}
