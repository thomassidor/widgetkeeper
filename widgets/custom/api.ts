import type { App } from 'homey';
import type WidgetkeeperApp from '../../app.js';
import { keyResult, logged, logPerf, requireId } from '../../lib/widgetApi.js';
import { tileShadowOf } from '../../lib/tileShadow.js';
import { callWidgetRoute, type WidgetApis } from '../../lib/widgetRoutes.js';
import type { EmbedType } from '../../lib/customDesigns.js';
import { PAGE_APIS } from '../stack/api.js';
import adaptive from '../adaptive/api.js';
import battery from '../battery/api.js';
import calendar from '../calendar/api.js';
import moods from '../moods/api.js';
import devicepanel from '../devicepanel/api.js';
import keypad from '../keypad/api.js';
import lightrooms from '../lightrooms/api.js';
import shortcuts from '../shortcuts/api.js';
import valueboard from '../valueboard/api.js';
import webpage from '../webpage/api.js';
import { foreignWidget } from '../../lib/widgetSettings.js';

type Homey = App['homey'];

/** The API of each widget a canvas may show, by widget id: one for every `EMBED_TYPES` (tsc checks). */
export const EMBED_APIS: Record<EmbedType, WidgetApis[string]> = { ...PAGE_APIS, adaptive, battery, calendar, devicepanel, keypad, lightrooms, moods, shortcuts, valueboard, webpage };
type Body = { design?: unknown, context?: unknown, type?: unknown, method?: unknown, path?: unknown, query?: unknown, body?: unknown, part?: unknown, value?: unknown, instance?: unknown, slot?: unknown, index?: unknown, do?: unknown, device?: unknown };

export default {
  /**
   * `design`: a design's id, `device` the widget's device (a design that works with any device). A design and what it
   * shows (`CustomWidgetService.getState()`), or `{missing: true}`; `tileShadow` rides along (`lib/tileShadow.ts`).
   * Every route below takes `device` too.
   */
  async getState({ homey, query }: { homey: Homey, query: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    logPerf(app, 'Widget Builder', query);
    const state = await logged(app, 'Widget Builder state failed:', () => app.custom.getState(query.design || '', query.device || undefined));
    return { ...state, tileShadow: tileShadowOf(homey) };
  },

  /** `{design, part, value}`: a switch, slider, stepper or choice sets its own device value (the app's token). */
  async set({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, 'Widget Builder set failed:', () => app.custom.setValue(requireId(body?.design, 'design'), requireId(body?.part, 'part'), body?.value, body?.slot, body?.device));
  },

  /** `{design, part, value}`: a variable, stepper or choice sets its Homey variable (the personal API key). */
  async variable({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    const [design, part] = [requireId(body?.design, 'design'), requireId(body?.part, 'part')];
    return keyResult(app, 'Widget Builder variable failed', async () => { await app.custom.setVariable(design, part, body?.value, body?.device); });
  },

  /** `{design, part}`: a button starts its Flow (the personal API key). */
  async flow({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    const [design, part] = [requireId(body?.design, 'design'), requireId(body?.part, 'part')];
    return keyResult(app, 'Widget Builder Flow failed', async () => { await app.custom.startFlow(design, part, body?.device); });
  },

  /** `{design, part, instance}`: a button without a Flow fires *A Widget Builder button was tapped*. */
  async tap({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    const instance = typeof body?.instance === 'string' ? body.instance : undefined;
    return logged(app, 'Widget Builder tap failed:', () => app.custom.tap(requireId(body?.design, 'design'), requireId(body?.part, 'part'), instance, body?.device));
  },

  /**
   * `{design, part, index, do}`: one of a button's actions the app runs: set a device value (the app's token), set a
   * variable or start a Flow (the personal API key; `do` says which, and must be the action's).
   */
  async action({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    const [design, part] = [requireId(body?.design, 'design'), requireId(body?.part, 'part')];
    return keyResult(app, 'Widget Builder action failed', async () => { await app.custom.runAction(design, part, body?.index, body?.do, body?.device); });
  },

  /** `design`, `part`: an image's picture from its device, `{type, data}` base64. */
  async image({ homey, query }: { homey: Homey, query: Record<string, string> }) {
    const app = homey.app as WidgetkeeperApp;
    return logged(app, 'Widget Builder image failed:', () => app.custom.image(query.design || '', query.part || '', query.device || undefined));
  },

  /**
   * `{design, context, type, method, path, query, body}`: a request of the widget a design's canvas shows (`context`,
   * '' for Default), handed to that widget's own API as if it came from its own frame (the Smart Stack's `/call`).
   * Only the type that canvas shows, which the request names too, so a web page's key is checked for that route
   * (`routeKeyUse()`).
   */
  async call({ homey, body }: { homey: Homey, body: Body }) {
    const app = homey.app as WidgetkeeperApp;
    const embed = await app.custom.embedFor(requireId(body?.design, 'design'), typeof body?.context === 'string' ? body.context : '');
    // Another app's widget is the web page's to call with its own key, never the app's.
    if (embed.type !== body?.type || foreignWidget(embed.type)) throw new Error('No such widget');
    return callWidgetRoute(homey, EMBED_APIS, embed.type, String(body?.method ?? ''), String(body?.path ?? ''), body?.query, body?.body, 'custom');
  },
};
