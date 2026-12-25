/**
 * Syncing a web dashboard with a Homey dashboard, both ways (`.claude/rules/web-sync.md`). Pure: no Homey here, so the
 * merge is tested on its own (`test/dashboard-sync.test.ts`); `WebSyncService` reads, writes and keeps the bases.
 *
 * Both sides are seen as a `SyncView`: the name, columns of widget keys and the widgets' synced fields. A widget's key is
 * its web id (a widget that came from Homey keeps its Homey id as its web id: a UUID fits the web's id pattern); the link's
 * `idMap` gives each key's Homey widget id. What only one side can hold (Homey's own widgets, the web's Dashboard
 * Shortcuts) is left out of the view and put back where it was (`Opaque`).
 *
 * The merge is three-way, against what each side looked like after the last sync (its own base, so each side's own
 * normalising never reads as a change): a field changed on one side goes to both; changed on both to different values
 * is a conflict, and the link's preferred side wins; changed on neither stays as each side has it. A widget deleted on
 * one side goes from both, unless it was edited on the other since (then it comes back). A widget added on one side is
 * added to the other.
 */

export type SyncSideName = 'web' | 'homey';

/**
 * One widget's synced fields: its type (ours, or another app's `homey:app:<appId>:<widgetId>`), title ('' hidden), and
 * its tile names (Rename tiles, by tile key; filled in by `WebSyncService`, not part of either dashboard), merged per tile.
 */
export type SyncWidget = {
  type: string, title: string, settings: Record<string, unknown>, deviceIds: string[], tileNames?: Record<string, string>,
};

/**
 * `pageOf`: each column's page, only where the pages are part of the merge (two edits of one web dashboard, `mergeEdits()`;
 * Homey's dashboards have only columns).
 */
export type SyncView = { name: string, columns: string[][], widgets: Record<string, SyncWidget>, pageOf?: string[] };

/** What one side had that the other can't hold: put back in its column, after the item it followed (null: first). */
export type Opaque<T> = { item: T, column: number, after: string | null };

type SyncConflict = { key: string | null, field: string, kept: SyncSideName };

/** What a merge changes on one side. */
export type SyncChanges = { added: number, removed: number, updated: number, moved: boolean, renamed: boolean };

export type MergeResult = {
  web: SyncView,
  homey: SyncView,
  conflicts: SyncConflict[],
  changes: { web: SyncChanges, homey: SyncChanges },
};

const MAX_WEB_COLUMNS = 6; // on a page

/** A page of a web dashboard: the next `columns` of its columns. */
export type WebPage = { id: string, name: string, columns: number };

/** Each column's page id, '' for a dashboard without pages. */
export function columnPages(d: { columns: unknown[], pages?: unknown }): string[] {
  const pages = Array.isArray(d.pages) && d.pages.length ? d.pages as WebPage[] : [{ id: '', name: '', columns: d.columns.length }];
  const of = pages.flatMap(p => Array.from({ length: p.columns }, () => p.id));
  return d.columns.map((_, c) => of[c] ?? pages[pages.length - 1].id);
}

/** A value as text with its objects' keys in one order: the same settings saved in another order aren't a change. */
const textOf = (v: unknown) => JSON.stringify(v ?? null, (_key, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const same = (a: unknown, b: unknown) => textOf(a) === textOf(b);

/**
 * Merges the two sides against their bases (`base` null: the first sync, where `start` is copied to the other side as
 * it is). `prefer` wins a conflict.
 */
export function mergeViews(
  base: { web: SyncView, homey: SyncView } | null,
  web: SyncView,
  homey: SyncView,
  prefer: SyncSideName,
  start: SyncSideName = prefer,
): MergeResult {
  if (!base) {
    const from = start === 'web' ? web : homey;
    const out = { web: clone(from), homey: clone(from) };
    return { ...out, conflicts: [], changes: { web: changesOf(web, out.web), homey: changesOf(homey, out.homey) } };
  }
  const conflicts: SyncConflict[] = [];
  const cur = { web, homey };
  const pick = <V>(field: string, key: string | null, w: V, h: V, bw: V, bh: V): { web: V, homey: V } => {
    const webChanged = !same(w, bw);
    const homeyChanged = !same(h, bh);
    if (webChanged && !homeyChanged) return { web: w, homey: w };
    if (homeyChanged && !webChanged) return { web: h, homey: h };
    if (webChanged && homeyChanged && !same(w, h)) {
      conflicts.push({ key, field, kept: prefer });
      const v = prefer === 'web' ? w : h;
      return { web: v, homey: v };
    }
    return { web: w, homey: h };
  };

  const name = pick('name', null, web.name, homey.name, base.web.name, base.homey.name);

  // Which widgets stay: on both; added on one; deleted on one unless the other edited it since.
  const keys = new Set([...Object.keys(web.widgets), ...Object.keys(homey.widgets)]);
  const kept = new Set<string>();
  for (const key of keys) {
    const onWeb = key in web.widgets;
    const onHomey = key in homey.widgets;
    if (onWeb && onHomey) { kept.add(key); continue; }
    const [has, lacks]: [SyncSideName, SyncSideName] = onWeb ? ['web', 'homey'] : ['homey', 'web'];
    const deleted = key in base[lacks].widgets;
    const edited = !same(cur[has].widgets[key], base[has].widgets[key]);
    if (!deleted || edited) kept.add(key);
  }

  const out: { web: SyncView, homey: SyncView } = {
    web: { name: name.web, columns: [], widgets: {} },
    homey: { name: name.homey, columns: [], widgets: {} },
  };
  for (const key of kept) {
    const w = web.widgets[key];
    const h = homey.widgets[key];
    if (!w || !h) {
      const only = clone((w ?? h)!);
      out.web.widgets[key] = only;
      out.homey.widgets[key] = clone(only);
      continue;
    }
    const bw = base.web.widgets[key] ?? w;
    const bh = base.homey.widgets[key] ?? h;
    const title = pick('title', key, w.title, h.title, bw.title, bh.title);
    const deviceIds = mergeDevices(w.deviceIds, h.deviceIds, bw.deviceIds, bh.deviceIds, prefer);
    const settings = { web: {} as Record<string, unknown>, homey: {} as Record<string, unknown> };
    const ids = new Set([...Object.keys(w.settings), ...Object.keys(h.settings)]);
    for (const id of ids) {
      const v = pick(`settings.${id}`, key, w.settings[id], h.settings[id], bw.settings[id], bh.settings[id]);
      if (v.web !== undefined) settings.web[id] = clone(v.web);
      if (v.homey !== undefined) settings.homey[id] = clone(v.homey);
    }
    const names = { web: {} as Record<string, string>, homey: {} as Record<string, string> };
    const [wn, hn, bwn, bhn] = [w.tileNames ?? {}, h.tileNames ?? {}, bw.tileNames ?? {}, bh.tileNames ?? {}];
    for (const tile of new Set([...Object.keys(wn), ...Object.keys(hn), ...Object.keys(bwn), ...Object.keys(bhn)])) {
      const v = pick(`tileNames.${tile}`, key, wn[tile], hn[tile], bwn[tile], bhn[tile]);
      if (v.web !== undefined) names.web[tile] = v.web;
      if (v.homey !== undefined) names.homey[tile] = v.homey;
    }
    const withNames = (n: Record<string, string>) => (Object.keys(n).length ? { tileNames: n } : {});
    out.web.widgets[key] = { type: w.type, title: title.web, settings: settings.web, deviceIds: [...deviceIds.web], ...withNames(names.web) };
    out.homey.widgets[key] = { type: h.type, title: title.homey, settings: settings.homey, deviceIds: [...deviceIds.homey], ...withNames(names.homey) };
  }

  // The layout: from the side that moved widgets around (both: the preferred one's); neither, each keeps its own.
  const webMoved = moved(base.web, web);
  const homeyMoved = moved(base.homey, homey);
  let source: { web: SyncView, homey: SyncView };
  if (webMoved && homeyMoved && !(same(web.columns, homey.columns) && same(web.pageOf, homey.pageOf))) {
    conflicts.push({ key: null, field: 'layout', kept: prefer });
    const v = prefer === 'web' ? web : homey;
    source = { web: v, homey: v };
  } else if (webMoved) source = { web, homey: web };
  else if (homeyMoved) source = { web: homey, homey };
  else source = { web, homey };
  for (const side of ['web', 'homey'] as const) {
    const { pageOf } = source[side];
    out[side].columns = placeMissing(source[side].columns.map(col => col.filter(k => kept.has(k))), kept, [source[side], web, homey], pageOf);
    if (pageOf) out[side].pageOf = [...pageOf];
  }

  return { ...out, conflicts, changes: { web: changesOf(web, out.web), homey: changesOf(homey, out.homey) } };
}

/**
 * A widget's devices: changed on one side, that side's list; on both, the preferred side's list with the other side's
 * additions (at the end) and without its removals. Never a conflict.
 */
function mergeDevices(w: string[], h: string[], bw: string[], bh: string[], prefer: SyncSideName): { web: string[], homey: string[] } {
  const webChanged = !same(w, bw);
  const homeyChanged = !same(h, bh);
  if (!webChanged && !homeyChanged) return { web: w, homey: h };
  if (!homeyChanged) return { web: w, homey: w };
  if (!webChanged) return { web: h, homey: h };
  const [mine, other, otherBase] = prefer === 'web' ? [w, h, bh] : [h, w, bw];
  const removed = new Set(otherBase.filter(id => !other.includes(id)));
  const added = other.filter(id => !otherBase.includes(id));
  const list = [...new Set([...mine.filter(id => !removed.has(id)), ...added])];
  return { web: list, homey: list };
}

/** Whether a side moved its widgets (or changed its columns) since its base, its additions and deletions aside. */
function moved(base: SyncView, now: SyncView): boolean {
  if (base.columns.length !== now.columns.length || !same(base.pageOf, now.pageOf)) return true;
  const common = (k: string) => k in base.widgets && k in now.widgets;
  return !same(base.columns.map(c => c.filter(common)), now.columns.map(c => c.filter(common)));
}

/**
 * The kept widgets a layout lacks, put in from the side that has them: the same column (or the last), after the nearest
 * widget before them there that the layout has; first if they were first, else last (their neighbours moved away). With
 * pages, the same column of the same page, while the layout has that page.
 */
function placeMissing(columns: string[][], kept: Set<string>, from: SyncView[], pageOf?: string[]): string[][] {
  const out = columns.length ? columns.map(c => [...c]) : [[]];
  const targetOf = (view: SyncView, c: number) => {
    const page = pageOf && view.pageOf ? pageOf.indexOf(view.pageOf[c]) : -1;
    if (page < 0) return Math.min(c, out.length - 1);
    return Math.min(page + c - view.pageOf!.indexOf(view.pageOf![c]), pageOf!.lastIndexOf(view.pageOf![c]));
  };
  const placed = new Set(out.flat());
  for (const view of from) {
    view.columns.forEach((col, c) => col.forEach((key, i) => {
      if (!kept.has(key) || placed.has(key)) return;
      const target = out[targetOf(view, c)];
      let at = i ? target.length : 0;
      for (let j = i - 1; j >= 0; j--) {
        const k = target.indexOf(col[j]);
        if (k >= 0) { at = k + 1; break; }
      }
      target.splice(at, 0, key);
      placed.add(key);
    }));
  }
  return out;
}

function changesOf(before: SyncView, after: SyncView): SyncChanges {
  const was = before.widgets;
  const is = after.widgets;
  const added = Object.keys(is).filter(k => !(k in was)).length;
  const removed = Object.keys(was).filter(k => !(k in is)).length;
  const updated = Object.keys(is).filter(k => k in was && !same(was[k], is[k])).length;
  const common = (k: string) => k in was && k in is;
  const movedNow = before.columns.length !== after.columns.length
    || !same(before.columns.map(c => c.filter(common)), after.columns.map(c => c.filter(common)));
  return { added, removed, updated, moved: movedNow, renamed: before.name !== after.name };
}

export function hasChanges(c: SyncChanges): boolean {
  return c.added > 0 || c.removed > 0 || c.updated > 0 || c.moved || c.renamed;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/**
 * The bases as this version of the app would have made them: an app update that added or removed a widget's setting would
 * else read as an edit on every such widget, and bring back one deleted on the other side. `asKept`: a web widget as the
 * app keeps it now (null for a type it no longer has). `defaults`: our type's settings with the manifest's defaults (null
 * for another app's). Homey fills a new setting in only when the widget is saved there, so its base takes the default
 * where that's what the widget has now.
 */
export function currentBase(
  base: { web: SyncView, homey: SyncView }, homey: SyncView,
  o: { asKept: (key: string, w: SyncWidget) => Pick<SyncWidget, 'title' | 'settings' | 'deviceIds'> | null, defaults: (type: string) => Record<string, unknown> | null },
): { web: SyncView, homey: SyncView } {
  const out = clone(base);
  for (const [key, w] of Object.entries(out.web.widgets)) {
    const kept = o.asKept(key, w);
    if (kept) Object.assign(w, { title: kept.title, settings: clone(kept.settings), deviceIds: [...kept.deviceIds] });
  }
  for (const [key, w] of Object.entries(out.homey.widgets)) {
    const defaults = o.defaults(w.type);
    if (!defaults) continue;
    const now = homey.widgets[key]?.settings ?? {};
    for (const id of Object.keys(w.settings)) if (!(id in defaults)) delete w.settings[id];
    for (const id of Object.keys(defaults)) {
      if (!(id in w.settings) && id in now && same(now[id], defaults[id])) w.settings[id] = clone(now[id]);
    }
  }
  return out;
}

/** Puts the opaque items back, each in its column (or the last) after the item it followed, else first. */
export function putBack<T>(columns: T[][], opaque: Opaque<T>[], idOf: (item: T) => string): T[][] {
  const out = columns.length ? columns.map(c => [...c]) : [[]];
  for (const { item, column, after } of opaque) {
    const target = out[Math.min(column, out.length - 1)];
    const i = after === null ? -1 : target.findIndex(x => idOf(x) === after);
    if (after !== null && i < 0) target.push(item);
    else target.splice(i + 1, 0, item);
  }
  return out;
}

/** Splits columns into the synced items and the opaque ones (with where they were). */
function split<T, K>(columns: T[][], idOf: (item: T) => string, synced: (item: T) => K | null) {
  const opaque: Opaque<T>[] = [];
  const kept: { item: T, key: K }[][] = columns.map((col, c) => {
    const keptCol: { item: T, key: K }[] = [];
    col.forEach((item, i) => {
      const key = synced(item);
      if (key === null) opaque.push({ item, column: c, after: i ? idOf(col[i - 1]) : null });
      else keptCol.push({ item, key });
    });
    return keptCol;
  });
  return { kept, opaque };
}

// ── The web side ──────────────────────────────────────────────────────────────────────────────────────────────────

/** A web dashboard's widget as kept (`WebWidget` in `WebDashboardService.ts`). */
export type WebSyncWidget = {
  id: string, type: string, title: string, settings: Record<string, unknown>, deviceIds: string[], [extra: string]: unknown,
};
export type WebSyncDashboard = { id: string, name: string, columns: WebSyncWidget[][], [extra: string]: unknown };

/** Widgets only the web dashboards have (`deprecated` in their manifest, so Homey's own Add widget leaves them out). */
const WEB_ONLY_TYPES = new Set(['shortcuts']);

export function webView(d: WebSyncDashboard): { view: SyncView, opaque: Opaque<WebSyncWidget>[] } {
  const { kept, opaque } = split(d.columns, w => w.id, w => (WEB_ONLY_TYPES.has(w.type) ? null : w.id));
  const widgets: Record<string, SyncWidget> = {};
  for (const { item } of kept.flat()) {
    widgets[item.id] = { type: item.type, title: item.title, settings: clone(item.settings ?? {}), deviceIds: [...(item.deviceIds ?? [])] };
  }
  return { view: { name: d.name, columns: kept.map(c => c.map(x => x.key)), widgets }, opaque };
}

/**
 * The web dashboard after a merge: its own choices (theme, backdrop, section, code …) and each widget's web-only fields
 * (`span`, `trusted` …) kept, at most six columns on a page (the rest folded into the sixth), the opaque widgets put back.
 * Homey has no pages, so there they're one run of columns; the columns that come back go to their pages (`regroup()`).
 */
export function toWeb(d: WebSyncDashboard, view: SyncView, opaque: Opaque<WebSyncWidget>[]): WebSyncDashboard {
  const before = new Map(d.columns.flat().map(w => [w.id, w]));
  const widget = (key: string): WebSyncWidget => {
    const w = view.widgets[key];
    return { ...(before.get(key) ?? {}), id: key, type: w.type, title: w.title, settings: clone(w.settings), deviceIds: [...w.deviceIds] };
  };
  const named = Array.isArray(d.pages) ? d.pages as WebPage[] : [];
  const pageOf = regroup(d, view.columns);
  const columns: WebSyncWidget[][] = [];
  const pages: WebPage[] = [];
  for (const id of new Set(pageOf)) {
    let own = view.columns.filter((_, c) => pageOf[c] === id).map(c => c.map(widget));
    if (own.length > MAX_WEB_COLUMNS) own = [...own.slice(0, MAX_WEB_COLUMNS - 1), own.slice(MAX_WEB_COLUMNS - 1).flat()];
    columns.push(...own);
    pages.push({ id, name: named.find(p => p.id === id)?.name ?? '', columns: own.length });
  }
  const { pages: _, ...rest } = d;
  return { ...rest, name: view.name, columns: putBack(columns, opaque, w => w.id), ...(pages.length > 1 ? { pages } : {}) };
}

/**
 * The page of each column that came back from a merge, in the pages' order: by place while there are as many columns as
 * before, else the page most of its widgets were on. A column without any goes by its place, between its neighbours'.
 */
function regroup(d: WebSyncDashboard, columns: string[][]): string[] {
  const was = columnPages(d);
  if (columns.length === was.length) return was;
  const ids = [...new Set(was)];
  const pageOfWidget = new Map(d.columns.flatMap((col, c) => col.map(w => [w.id, ids.indexOf(was[c])] as const)));
  const votes = columns.map((col) => {
    const n = ids.map((_, p) => col.filter(key => pageOfWidget.get(key) === p).length);
    const most = Math.max(...n);
    return most ? n.indexOf(most) : null;
  });
  let at = 0;
  return votes.map((vote, c) => {
    const next = votes.slice(c + 1).find(v => v !== null) ?? ids.length - 1;
    at = Math.max(at, vote ?? Math.min(ids.indexOf(was[Math.min(c, was.length - 1)]), next));
    return ids[at];
  });
}

// ── The Homey side ────────────────────────────────────────────────────────────────────────────────────────────────

export type HomeyWidget = {
  id: string, type?: string, title?: string, titleHidden?: boolean, data?: Record<string, any>, [extra: string]: unknown,
};
export type HomeyDashboard = { id: string, name?: string, columns?: { id: string, widgets?: HomeyWidget[] }[], [extra: string]: unknown };

export type HomeySyncOptions = {
  appId: string,
  /** Our widget types' setting ids (the manifest's); null for a type this app doesn't have (left alone). */
  settingIds: (type: string) => string[] | null,
  /** A Homey widget id's key (`idMap` the other way round); a widget not linked yet keeps its Homey id. */
  keyOf: (homeyId: string) => string,
};

/** Our widget type, another app's `homey:app:…` id, or null for what can't be on a web dashboard. */
function homeyType(w: HomeyWidget, o: Pick<HomeySyncOptions, 'appId' | 'settingIds'>): string | null {
  const appWidgetId = w.type === 'app_webview' && typeof w.data?.appWidgetId === 'string' ? w.data.appWidgetId as string : null;
  if (!appWidgetId) return null;
  const own = `homey:app:${o.appId}:`;
  if (!appWidgetId.startsWith(own)) return /^homey:app:[^:]+:[^:]+$/.test(appWidgetId) ? appWidgetId : null;
  const type = appWidgetId.slice(own.length);
  return o.settingIds(type) && !WEB_ONLY_TYPES.has(type) ? type : null;
}

/** A Homey widget's synced settings: only the manifest's ids for ours (a removed one stays in Homey's data). */
function homeySettings(type: string, settings: Record<string, unknown>, o: Pick<HomeySyncOptions, 'settingIds'>) {
  const ids = type.startsWith('homey:app:') ? null : o.settingIds(type);
  return clone(ids ? Object.fromEntries(Object.entries(settings).filter(([k]) => ids.includes(k))) : settings);
}

export function homeyView(d: HomeyDashboard, o: HomeySyncOptions): { view: SyncView, opaque: Opaque<HomeyWidget>[] } {
  const columns = (d.columns ?? []).map(c => c.widgets ?? []);
  const { kept, opaque } = split(columns, w => String(w.id), w => (homeyType(w, o) === null ? null : o.keyOf(String(w.id))));
  const widgets: Record<string, SyncWidget> = {};
  for (const { item, key } of kept.flat()) {
    const type = homeyType(item, o)!;
    const data = item.data ?? {};
    widgets[key] = {
      type,
      title: item.titleHidden ? '' : String(item.title ?? '').trim(),
      settings: homeySettings(type, data.settings && typeof data.settings === 'object' ? data.settings : {}, o),
      deviceIds: Array.isArray(data.deviceIds) ? data.deviceIds.map(String) : [],
    };
  }
  return { view: { name: String(d.name ?? ''), columns: kept.map(c => c.map(x => x.key)), widgets }, opaque };
}

/**
 * The Homey dashboard after a merge (the body for `updateDashboard`): its columns' ids kept by place, each widget's
 * fields Homey keeps that we don't sync kept (a hidden title's text, our settings no longer in the manifest), Homey's
 * own widgets put back. `homeyIdOf` gives a key's Homey id (a new one for a widget from the web), `newId` a column's.
 */
export function toHomey(
  d: HomeyDashboard, view: SyncView, opaque: Opaque<HomeyWidget>[], o: HomeySyncOptions,
  homeyIdOf: (key: string) => string, newId: () => string,
): HomeyDashboard {
  const before = new Map((d.columns ?? []).flatMap(c => c.widgets ?? []).map(w => [String(w.id), w]));
  const widget = (key: string): HomeyWidget => {
    const w = view.widgets[key];
    const id = homeyIdOf(key);
    const old = before.get(id);
    const ours = !w.type.startsWith('homey:app:');
    const oldSettings = old?.data?.settings && typeof old.data.settings === 'object' ? old.data.settings : {};
    const ids = ours ? o.settingIds(w.type) ?? [] : [];
    const leftOver = ours ? Object.fromEntries(Object.entries(oldSettings).filter(([k]) => !ids.includes(k))) : {};
    return {
      ...(old ?? {}),
      id,
      type: 'app_webview',
      title: w.title || (old?.title ?? ''),
      titleHidden: !w.title,
      ...(w.title && w.title !== old?.title ? { titleModified: true } : {}),
      data: {
        ...(old?.data ?? {}),
        appWidgetId: ours ? `homey:app:${o.appId}:${w.type}` : w.type,
        settings: { ...leftOver, ...clone(w.settings) },
        deviceIds: [...w.deviceIds],
      },
    };
  };
  const widgets = putBack(view.columns.map(c => c.map(widget)), opaque, w => String(w.id));
  const columnIds = (d.columns ?? []).map(c => c.id);
  return { id: d.id, name: view.name, columns: widgets.map((list, i) => ({ id: columnIds[i] ?? newId(), widgets: list })) };
}

// ── One web dashboard edited in two places ────────────────────────────────────────────────────────────────────────

/** A web widget's own fields besides the synced ones; merged as settings, under ids no widget has. */
const WEB_FIELDS = ['trusted', 'scaled', 'span'];
const fieldKey = (field: string) => `\u0000${field}`;
/** The place a wide widget takes in the `j`-th column to its right: an entry of its own in the merge, like the page's covers. */
const coverKey = (id: string, j: number) => `${id}\u0000${j}`;

/** A web dashboard with everything its editor changes, a wide widget's covers placed in the columns they're in. */
function editorView(d: WebSyncDashboard): SyncView {
  const widgets: Record<string, SyncWidget> = {};
  const pageOf = columnPages(d);
  const spanOf = (w: WebSyncWidget, c: number) => (typeof w.span === 'number' && w.span > 1 ? Math.min(w.span, pageOf.lastIndexOf(pageOf[c]) + 1 - c) : 1);
  for (const w of d.columns.flat()) {
    const fields = Object.fromEntries(WEB_FIELDS.filter(f => w[f] !== undefined).map(f => [fieldKey(f), w[f]]));
    widgets[w.id] = { type: w.type, title: w.title, settings: { ...clone(w.settings ?? {}), ...fields }, deviceIds: [...(w.deviceIds ?? [])] };
  }
  const columns: string[][] = [];
  d.columns.forEach((column, k) => {
    // The order of covers at one place is the column before's (as `expand()` in settings/dashboard-layout.js).
    const covers: { key: string, at: number, before: number }[] = [];
    for (let c = 0; c < k; c++) {
      for (const w of d.columns[c]) {
        const j = k - c - 1;
        if (spanOf(w, c) - 1 <= j) continue;
        const at = Array.isArray(w.at) && Number.isFinite(w.at[j]) ? w.at[j] as number : column.length;
        covers.push({ key: coverKey(w.id, j), at, before: columns[k - 1].indexOf(j ? coverKey(w.id, j - 1) : w.id) });
        widgets[coverKey(w.id, j)] = { type: 'cover', title: '', settings: {}, deviceIds: [] };
      }
    }
    covers.sort((a, b) => a.at - b.at || a.before - b.before);
    columns.push([
      ...column.flatMap((w, i) => [...covers.filter(x => x.at === i).map(x => x.key), w.id]),
      ...covers.filter(x => x.at >= column.length).map(x => x.key),
    ]);
  });
  return { name: d.name, columns, widgets, pageOf };
}

/**
 * A web dashboard saved from a copy that's no longer the stored one (another browser, a sync or a script changed it
 * since): what each side changed from `base` is kept, as between a web and a Homey dashboard. `conflicts` names what both
 * changed differently (`theme`, `layout`, `settings.<id>` …), where `mine` is taken: the caller asks first.
 */
export function mergeEdits(base: WebSyncDashboard, mine: WebSyncDashboard, stored: WebSyncDashboard): { dashboard: WebSyncDashboard, conflicts: string[] } {
  const baseView = editorView(base);
  const merged = mergeViews({ web: baseView, homey: baseView }, editorView(mine), editorView(stored), 'web');
  const view = merged.web;
  const conflicts = merged.conflicts.map(c => c.field.replace(fieldKey(''), ''));

  const pageOf = view.pageOf!;

  const real = view.columns.map(col => col.filter(key => view.widgets[key].type !== 'cover'));
  const columns = real.map((col, c) => col.map((id): WebSyncWidget => {
    const { type, title, settings, deviceIds } = view.widgets[id];
    const fields: Record<string, unknown> = {};
    for (const f of WEB_FIELDS) {
      if (settings[fieldKey(f)] !== undefined) fields[f] = settings[fieldKey(f)];
      delete settings[fieldKey(f)];
    }
    const span = typeof fields.span === 'number' ? Math.min(fields.span, pageOf.lastIndexOf(pageOf[c]) + 1 - c) : 1;
    if (span > 1) {
      fields.at = Array.from({ length: span - 1 }, (_, j) => {
        const inColumn = view.columns[c + 1 + j];
        const i = inColumn.indexOf(coverKey(id, j));
        return i < 0 ? real[c + 1 + j].length : inColumn.slice(0, i).filter(key => view.widgets[key].type !== 'cover').length;
      });
    }
    return { id, type, title, settings, deviceIds, ...fields };
  }));

  // The dashboard's own choices, one by one (its theme, backdrop, code, icon, section …).
  const out: WebSyncDashboard = { id: stored.id, name: view.name, columns };
  for (const field of new Set([base, mine, stored].flatMap(d => Object.keys(d)))) {
    if (field in out || field === 'pages') continue;
    const mineChanged = !same(mine[field], base[field]);
    if (mineChanged && !same(stored[field], base[field]) && !same(mine[field], stored[field])) conflicts.push(field);
    const value = mineChanged ? mine[field] : stored[field];
    if (value !== undefined) out[field] = clone(value);
  }

  // The pages and their columns came with the layout; their names one by one.
  const ids = [...new Set(pageOf)];
  const nameIn = (d: WebSyncDashboard, id: string) => (Array.isArray(d.pages) ? (d.pages as WebPage[]).find(p => p.id === id)?.name : undefined);
  if (ids.length > 1) {
    out.pages = ids.map((id): WebPage => {
      const [was, own, theirs] = [nameIn(base, id), nameIn(mine, id), nameIn(stored, id)];
      const ownChanged = own !== undefined && own !== was;
      if (ownChanged && theirs !== undefined && theirs !== was && own !== theirs) conflicts.push('pages');
      return { id, name: (ownChanged ? own : theirs ?? own) ?? '', columns: pageOf.filter(p => p === id).length };
    });
  }
  return { dashboard: out, conflicts };
}
