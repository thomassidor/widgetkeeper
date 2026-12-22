import { describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import api from '../api.js';
import CustomWidgetService from '../lib/CustomWidgetService.js';
import { WEB_ENABLED_SETTING } from '../lib/WebDashboardService.js';
import WebPassword from '../lib/WebPassword.js';

vi.mock('homey-api', () => homeyApiMock);

// The Widget Builder's page routes (`/web/designs…`, api.ts): web routes like the dashboards', so on and signed in.
function setup() {
  const homey = fakeHomey(fakeApi({}));
  homey.settings.set(WEB_ENABLED_SETTING, true);
  const log = vi.fn();
  const web = { enabled: true, remote: false, assertEnabled: vi.fn() };
  const deps = {
    values: { getState: vi.fn(async (slots: string[]) => slots.map(s => ({ deviceId: s.split(':')[0], capabilityId: s.split(':')[1], name: 'Sensor', capability: {}, value: 21 }))) },
    variables: { getState: vi.fn(async () => []), set: vi.fn(), listVariables: vi.fn(async () => [{ id: 'v1', name: 'Guests' }]) },
    flows: { getState: vi.fn(async () => []), trigger: vi.fn(), listFlows: vi.fn(async () => [{ id: 'flow:f1', name: 'Movie' }]) },
    sparklines: { getState: vi.fn(async () => []) },
  };
  const custom = new CustomWidgetService(homey as any, deps as any, log);
  homey.app = { web, webPassword: new WebPassword(homey, log), custom, variables: deps.variables, flows: deps.flows, log, debug: vi.fn() };
  return { homey, web, custom, deps };
}

describe('web dashboards: the Widget Builder', () => {
  it('saves, duplicates and deletes designs, answering the library each time', async () => {
    const { homey } = setup();
    const saved = await api.putWebDesign({ homey, body: { name: 'Hall', parts: [{ kind: 'text', id: 't', text: 'Hi', at: { x: 0, y: 0, w: 4, h: 1 } }] } }) as any;
    expect(saved.designs.map((d: any) => d.name)).toEqual(['Hall']);
    const copy = await api.postWebDesignCopy({ homey, params: { id: saved.design.id } });
    expect(copy.designs.map(d => d.name)).toEqual(['Hall', 'Hall (copy)']);
    const gone = await api.deleteWebDesign({ homey, params: { id: saved.design.id } });
    expect(gone).toMatchObject({ removed: true });
    expect(gone.designs.map(d => d.name)).toEqual(['Hall (copy)']);
  });

  it('refuses a save based on an older copy than the stored one, or on one deleted since, answering the library (1.6.1)', async () => {
    const { homey, custom } = setup();
    const { design } = await api.putWebDesign({ homey, body: { name: 'Hall', parts: [] } }) as any;
    // Another browser saves it.
    const other = (await api.putWebDesign({ homey, body: { ...design, name: 'Hall B', base: design.updatedAt } }) as any).design;
    expect(other.updatedAt).toBeGreaterThan(design.updatedAt);
    expect(other).not.toHaveProperty('base');
    const res = await api.putWebDesign({ homey, body: { ...design, name: 'Hall A', base: design.updatedAt } }) as any;
    expect(res).toMatchObject({ ok: false, reason: 'changed' });
    expect(res.designs.map((d: any) => d.name)).toEqual(['Hall B']);
    expect((await api.getWebDesigns({ homey })).designs[0].name).toBe('Hall B');
    // A page open since before 1.6.1 sends no base, and saves as it did.
    expect((await api.putWebDesign({ homey, body: { ...design, name: 'Hall A' } }) as any).design.name).toBe('Hall A');
    // A page whose save went through without its answer sends it again, from the copy it still has.
    const sent = await api.putWebDesign({ homey, body: { ...design, name: 'Hall C', by: 'page1' } }) as any;
    const again = { ...design, name: 'Hall D', base: design.updatedAt };
    expect(await api.putWebDesign({ homey, body: { ...again, by: 'page2' } })).toMatchObject({ ok: false });
    expect((await api.putWebDesign({ homey, body: { ...again, by: 'page1' } }) as any).design.updatedAt).toBeGreaterThan(sent.design.updatedAt);
    custom.remove(design.id);
    expect(await api.putWebDesign({ homey, body: { ...design, base: design.updatedAt } })).toMatchObject({ ok: false, reason: 'changed', designs: [] });
  });

  it("names the designs repeating a ready-made it keeps, apart from the library (1.6.1's review)", async () => {
    const { homey, custom } = setup();
    const tile = custom.save({ name: 'Tile', ready: true, parts: [{ kind: 'switch', id: 's', slot: '@:onoff', at: { x: 0, y: 0, w: 4, h: 1 } }] });
    custom.save({ name: 'Doors', parts: [{ kind: 'each', id: 'e', ready: tile.id, devices: ['l1'], at: { x: 0, y: 0, w: 4, h: 1 } }] });
    const res = await api.deleteWebDesign({ homey, params: { id: tile.id } });
    expect(res).toMatchObject({ removed: false, reason: 'repeated', repeatedIn: ['Doors'] });
    expect(res.designs.map(d => d.name)).toEqual(['Tile', 'Doors']);
  });

  it("reorders the designs from the builder home's edit mode; ids left out keep their order, last", async () => {
    const { homey } = setup();
    const ids: string[] = [];
    for (const name of ['A', 'B', 'C']) ids.push((await api.putWebDesign({ homey, body: { name, parts: [] } }) as any).design.id);
    const res = await api.putWebDesignOrder({ homey, body: { order: [ids[2], ids[0]] } });
    expect(res.designs.map(d => d.name)).toEqual(['C', 'A', 'B']);
    await expect(api.putWebDesignOrder({ homey, body: { order: 'x' } })).rejects.toThrow('Not a list');
  });

  it("the page's design limit is the app's", async () => {
    const { MAX_DESIGNS } = await import('../lib/customDesigns.js');
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('settings/dashboard-builder.js', 'utf8')).toContain(`const MAX_DESIGNS = ${MAX_DESIGNS};`);
  });

  it("the page's limit for an HTML component is the app's", async () => {
    const { MAX_HTML } = await import('../lib/customDesigns.js');
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('settings/dashboard-builder.js', 'utf8')).toContain(`const MAX_HTML = ${MAX_HTML};`);
  });

  it("the page's Contexts limits and stay times are the app's", async () => {
    const { MAX_CONTEXTS, MAX_CONDS, CONTEXT_STAYS, CONTEXT_SHOWS } = await import('../lib/customDesigns.js');
    const { readFileSync } = await import('node:fs');
    const page = readFileSync('settings/dashboard-builder.js', 'utf8');
    expect(page).toContain(`const MAX_CONTEXTS = ${MAX_CONTEXTS};`);
    expect(page).toContain(`const MAX_CONDS = ${MAX_CONDS};`);
    expect(page).toContain(`const CONTEXT_STAYS = [${CONTEXT_STAYS.join(', ')}];`);
    expect(page).toContain(`const CONTEXT_SHOWS = [${CONTEXT_SHOWS.join(', ')}];`);
  });

  it("every constant the page shares a name with lib/customDesigns.ts is the app's", async () => {
    const lib: Record<string, unknown> = await import('../lib/customDesigns.js');
    const { readFileSync } = await import('node:fs');
    const page = readFileSync('settings/dashboard-builder.js', 'utf8');
    // The page's own on purpose: the kinds with its value row (an icon has a Follows row of its own).
    const OWN = ['SLOT_KINDS'];
    const checked: string[] = [];
    for (const [, name, literal] of page.matchAll(/^ *const ([A-Z][A-Z0-9_]+) = (.+);$/gm)) {
      if (!(name in lib) || OWN.includes(name)) continue;
      expect(new Function(`return (${literal})`)(), name).toEqual(lib[name]);
      checked.push(name);
    }
    // The ones a tap, a rule or a limit hangs on are all found (a renamed or multi-line one isn't checked).
    expect(checked).toEqual(expect.arrayContaining(['TAP_KINDS', 'ACTION_KINDS', 'RULE_OPS', 'CALC_OPS', 'ICON_KINDS', 'BIND_TYPES', 'MAX_ACTIONS', 'MAX_HTML']));
  });

  it("previews a design that isn't saved, reading only what it shows", async () => {
    const { homey, deps, custom } = setup();
    const state: any = await api.postWebDesignPreview({ homey, body: { design: { name: 'Draft', parts: [{ kind: 'text', text: '{1}', refs: [{ slot: 'd1:measure_temperature' }], at: { x: 0, y: 0, w: 2, h: 1 } }] } } });
    expect(deps.values.getState).toHaveBeenCalledWith(['d1:measure_temperature'], [], { rooms: false });
    expect(state.values['d1:measure_temperature']).toMatchObject({ value: 21 });
    expect(custom.list()).toEqual([]);
    await expect(api.postWebDesignPreview({ homey, body: { design: null } })).rejects.toThrow('Not a design');
  });

  it("lists Flows and variables to pick, as the widgets' autocompletes do", async () => {
    const { homey } = setup();
    expect(await api.postWebDesignPick({ homey, body: { what: 'flow', query: '' } })).toEqual([{ id: 'flow:f1', name: 'Movie' }]);
    expect(await api.postWebDesignPick({ homey, body: { what: 'variable', query: '' } })).toEqual([{ id: 'v1', name: 'Guests' }]);
    await expect(api.postWebDesignPick({ homey, body: { what: 'device' } })).rejects.toThrow('Nothing to pick');
  });

  it("answers nothing while the web dashboards are off, or without the password's session", async () => {
    const { homey, web } = setup();
    web.assertEnabled.mockImplementation(() => { throw new Error('Web dashboards are turned off'); });
    await expect(api.putWebDesign({ homey, body: { name: 'X', parts: [] } })).rejects.toThrow(/turned off/);
    web.assertEnabled.mockReset();
    await homey.app.webPassword.setPassword('correct horse');
    for (const call of [
      () => api.putWebDesign({ homey, body: { name: 'X', parts: [] } }),
      () => api.getWebDesigns({ homey }),
      () => api.deleteWebDesign({ homey, params: { id: 'x' } }),
      () => api.postWebDesignCopy({ homey, params: { id: 'x' } }),
      () => api.putWebDesignOrder({ homey, body: { order: [] } }),
      () => api.postWebDesignPreview({ homey, body: { design: { parts: [] } } }),
      () => api.postWebDesignPick({ homey, body: { what: 'flow' } }),
    ]) await expect(call()).rejects.toThrow(/password required/);
  });
});
