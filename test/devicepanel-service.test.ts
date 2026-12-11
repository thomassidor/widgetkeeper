import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeDevice, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { DEVICE_NAMES_SETTING } from '../lib/deviceNames.js';
import DevicePanelService, { PANEL_STATE_EVENT, panelParts } from '../lib/DevicePanelService.js';

vi.mock('homey-api', () => homeyApiMock);

const b = (value: unknown = false, more = {}) => ({ type: 'boolean', value, setable: true, ...more });

/** A robot vacuum as the Roborock app's QRevo has it (2026-12-11): buttons, lists, state and alarms. */
const vacuum = () => fakeDevice({
  id: 'vac', name: 'Hall | Vacuum', zone: 'hall', class: 'vacuumcleaner',
  ui: {
    quickAction: 'clean_full',
    components: [
      { id: 'button', capabilities: ['dock', 'clean_full', 'pause_clean', 'cancel_and_dock'] },
      { id: 'picker', capabilities: ['suction_power', 'clean_mode', 'clean_room_pick'] },
      { id: 'sensor', capabilities: ['is_cleaning', 'battery_charging_state', 'alarm_problem', 'alarm_tank_empty'] },
      { id: 'battery', capabilities: ['measure_battery'] },
    ],
  },
  caps: {
    dock: b(false, { title: 'Docked' }),
    clean_full: b(false, { title: 'Clean all rooms' }),
    pause_clean: b(false, { title: 'Pause cleaning' }),
    cancel_and_dock: b(true, { title: 'Cancel and return to dock' }),
    'button.refresh_rooms': b(null, { title: 'Refresh room information', maintenanceAction: true }),
    suction_power: { type: 'enum', value: 104, setable: true, title: 'Vacuum intensity', values: [{ id: 101, title: 'quiet' }, { id: 104, title: 'max' }, { id: 110, title: 'smart' }] as any },
    clean_mode: { type: 'enum', value: '1', setable: true, title: 'Clean mode', values: [{ id: '1', title: 'vacuum & mop' }, { id: '0', title: '' }] },
    clean_room_pick: { type: 'enum', value: null, setable: true, title: 'Clean a room', values: [] },
    is_cleaning: { type: 'boolean', value: false, setable: false, title: 'Is cleaning?' },
    battery_charging_state: { type: 'enum', value: 'idle', setable: false, title: 'Charging', values: [{ id: 'charging', title: 'Charging' }, { id: 'idle', title: 'Idle' }] },
    measure_battery: { type: 'number', value: 100, units: '%' },
    alarm_problem: { type: 'boolean', value: true, title: 'Problem Alarm' },
    alarm_tank_empty: { type: 'boolean', value: false, title: 'Clean water tank empty alarm' },
  },
});
/** A TV without `ui.components` (an older Homey): every settable boolean, the on/off one a switch. */
const tv = () => fakeDevice({
  id: 'tv', name: 'TV', zone: 'hall', ui: { quickAction: 'onoff' },
  caps: { volume_mute: b(false, { title: 'Mute' }), onoff: b(true, { title: 'Turned on' }), volume_set: { type: 'number', value: 0.3, setable: true } },
});

function setup(devices = [vacuum(), tv()]) {
  const api = fakeApi({ devices, zones: { hall: { name: 'Hall' } } });
  const homey = fakeHomey(api);
  return { homey, service: new DevicePanelService(homey, () => {}), devices };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('panelParts', () => {
  it('takes the sheet\'s settable booleans as buttons, the quick action first, and its lists with two choices or more', () => {
    const p = panelParts(vacuum());
    expect(p.quick).toBe('clean_full');
    expect(p.actionIds).toEqual(['clean_full', 'dock', 'pause_clean', 'cancel_and_dock']);
    expect(p.pickerIds).toEqual(['suction_power', 'clean_mode']);
    expect(p.statusIds).toEqual(['battery_charging_state', 'measure_battery']);
    expect(p.alarmIds).toEqual(['alarm_problem', 'alarm_tank_empty']);
  });

  it('takes every capability without ui.components, leaving out a maintenance button', () => {
    const p = panelParts(tv());
    expect(p.actionIds).toEqual(['onoff', 'volume_mute']);
    const v = vacuum();
    v.ui.components = undefined;
    expect(panelParts(v).actionIds).not.toContain('button.refresh_rooms');
  });

  it('has no quick action when the override turns it off', () => {
    const v = vacuum();
    (v.ui as any).quickActionOverride = '.none';
    const p = panelParts(v);
    expect(p.quick).toBeNull();
    expect(p.actionIds[0]).toBe('dock');
  });
});

describe('DevicePanelService', () => {
  it('gives the device\'s buttons, lists, state and alarms, and missing for a deleted one', async () => {
    const { service } = setup();
    const [vac, gone] = await service.getState(['vac', 'gone']);
    expect(gone).toEqual({ id: 'gone', missing: true });
    expect(vac).toMatchObject({
      id: 'vac', name: 'Hall | Vacuum', quickAction: 'clean_full',
      actions: [
        { id: 'clean_full', title: 'Clean all rooms', value: false, toggle: false },
        { id: 'dock', title: 'Docked' }, { id: 'pause_clean' }, { id: 'cancel_and_dock', value: true },
      ],
      pickers: [
        { id: 'suction_power', value: 104, values: [{ id: '101', title: 'quiet' }, { id: '104', title: 'max' }, { id: '110', title: 'smart' }] },
        // A choice without a title is called by its id.
        { id: 'clean_mode', values: [{ id: '1', title: 'vacuum & mop' }, { id: '0', title: '0' }] },
      ],
      status: [{ id: 'battery_charging_state', value: 'idle', values: [{ id: 'charging', title: 'Charging' }, { id: 'idle', title: 'Idle' }] }, { id: 'measure_battery', value: 100, units: '%' }],
      alarms: [{ id: 'alarm_problem', title: 'Problem Alarm', value: true }, { id: 'alarm_tank_empty', value: false }],
    });
    const [t] = await service.getState(['tv']);
    expect(t).toMatchObject({ quickAction: 'onoff', actions: [{ id: 'onoff', toggle: true, value: true }, { id: 'volume_mute', toggle: false }], pickers: [], status: [], alarms: [] });
  });

  it('shows the name as the device names setting says', async () => {
    const { service, homey } = setup();
    homey.settings.set(DEVICE_NAMES_SETTING, { mode: 'after', separator: '|' });
    expect(await service.getState(['vac'])).toMatchObject([{ name: 'Vacuum' }]);
  });

  it('sends each change of what it shows as an event, and the next read has it', async () => {
    const { service, homey, devices } = setup();
    await service.getState(['vac']);
    expect(devices[0].listenerCount('is_cleaning')).toBe(0);
    devices[0].report('measure_battery', 82);
    expect(homey.api.realtime).toHaveBeenCalledWith(PANEL_STATE_EVENT, { deviceId: 'vac', capabilityId: 'measure_battery', value: 82 });
    devices[0].report('alarm_tank_empty', true);
    devices[0].report('suction_power', 101);
    expect(homey.api.realtime).toHaveBeenLastCalledWith(PANEL_STATE_EVENT, { deviceId: 'vac', capabilityId: 'suction_power', value: 101 });
    expect(await service.getState(['vac'])).toMatchObject([{ status: [{}, { value: 82 }], alarms: [{}, { value: true }], pickers: [{ value: 101 }, {}] }]);
  });

  it('presses a button with true, switches an on/off to the value sent, and picks a list\'s choice as the device has it', async () => {
    const { service, devices } = setup();
    await service.set('vac', 'cancel_and_dock', false);
    await service.set('tv', 'onoff', false);
    await service.set('vac', 'suction_power', '110');
    expect(devices[0].sent).toEqual(['cancel_and_dock=true', 'suction_power=110']);
    expect(devices[1].sent).toEqual(['onoff=false']);
  });

  it('sets nothing else: not a capability off the panel, a choice not on the list, or an on/off without a value', async () => {
    const { service, devices } = setup();
    await expect(service.set('vac', 'button.refresh_rooms', true)).rejects.toThrow(/no button or list/);
    await expect(service.set('vac', 'is_cleaning', true)).rejects.toThrow(/no button or list/);
    await expect(service.set('vac', 'suction_power', '999')).rejects.toThrow(/Invalid value/);
    await expect(service.set('tv', 'onoff', 'yes')).rejects.toThrow(/Invalid value/);
    expect([...devices[0].sent, ...devices[1].sent]).toEqual([]);
  });

  it('tracks the device again when its buttons change', async () => {
    const { service, devices } = setup();
    await service.getState(['tv']);
    const d = devices[1];
    d.capabilities.push('volume_up');
    d.capabilitiesObj.volume_up = { id: 'volume_up', ...b(false, { title: 'Volume up' }) };
    expect((await service.getState(['tv']))[0]).toMatchObject({ actions: [{ id: 'onoff' }, { id: 'volume_mute' }, { id: 'volume_up' }] });
  });

  it('describes what each tracked panel has, for Diagnostics', async () => {
    const { service } = setup();
    await service.getState(['tv']);
    expect(service.describe()).toEqual([{ device: 'tv', quickAction: 'onoff', actions: ['onoff', 'volume_mute'], pickers: [], status: [], alarms: [] }]);
  });
});
