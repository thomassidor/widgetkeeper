import type Homey from 'homey';
import { lastUpdatedMs } from './appApi.js';
import { devicesAndZones } from './autocomplete.js';
import { zoneParts } from './heatmap.js';
import type HeatmapService from './HeatmapService.js';
import { isActionable, isMomentary, quickActionId, type QuickActionDevice } from './QuickActionService.js';
import type QuickActionService from './QuickActionService.js';
import { sharedCache } from './sharedCache.js';
import Timings from './Timings.js';

/** The app setting holding when the learning was last forgotten (ms): changes before it aren't learnt. */
export const ADAPTIVE_RESET_SETTING = 'adaptiveResetAt';
/** Realtime: the learning was forgotten, so open widgets read again at once. */
export const ADAPTIVE_RESET_EVENT = 'adaptive:reset';

const MINUTE = 60e3;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How far back changes are learnt (the heatmap's recordings keep 15 days). */
export const LEARN_SPAN = 14 * DAY;
/** At most this many devices are ranked (and recorded), the most recently changed first. */
export const MAX_CANDIDATES = 60;
/** A change counts half after this long. */
export const HALF_LIFE = 7 * DAY;
/** Changes of this many devices or more within `BURST_MS` of each other are a Flow or a scene: not learnt. */
export const BURST_DEVICES = 3;
export const BURST_MS = 2000;
/** Enough to rank by time of day: this many learnt changes over at least this long; before that, the most recent first. */
export const ENOUGH_EVENTS = 20;
export const ENOUGH_SPAN = 3 * DAY;
/** How long one ranking serves every widget. */
const RANKING_AGE = 10 * MINUTE;
/** While a new ranking is made, the last one still serves if it's at most this old (older: another time of day). */
const STALE_AGE = 30 * MINUTE;
/** What a change on the other kind of day (weekday against weekend) counts for. */
const OTHER_DAY = 0.3;
/** How much the overall use counts beside this hour's (it orders devices this hour says nothing about). */
const OVERALL = 0.1;
/** A device counts as used `now` at this score (about one recent change in this hour), else `often` at `OFTEN`. */
const NOW_SCORE = 1;
const OFTEN_SCORE = 3;

/** A device whose quick action may become a shortcut. */
export type AdaptiveCandidate = {
  id: string,
  capabilityId: string,
  /** When its quick action last changed, by Homey's `lastUpdated` (ms), or null. */
  last: number | null,
  /** Whether Homey logs the quick action in Insights (else only `last` is known). */
  logged: boolean,
};

/** One learnt change: a device's quick action set to another value. */
export type AdaptiveEvent = { id: string, t: number };

/** Why a device is shown: used around this time of day, used a lot, or only recently. */
export type AdaptiveWhy = 'now' | 'often' | 'recent';

export type AdaptiveRank = { id: string, why: AdaptiveWhy, last: number | null, score: number };

export type AdaptiveRanking = {
  at: number,
  ranked: AdaptiveRank[],
  /** Enough learnt to rank by time of day. */
  enough: boolean,
  /** Changes learnt, and dropped as bursts. */
  events: number,
  bursts: number,
  candidates: number,
  /** The first learnt change (ms), or null. */
  since: number | null,
};

/** The devices whose quick action a tap can set and keep (not a momentary button), changed within the learnt span. */
export function adaptiveCandidates(devices: any[], now: number, max: number = MAX_CANDIDATES): AdaptiveCandidate[] {
  const out: AdaptiveCandidate[] = [];
  for (const d of devices) {
    const id = quickActionId(d);
    if (!id || isMomentary(id)) continue;
    const cap = d.capabilitiesObj[id];
    if (!isActionable(cap)) continue;
    const last = lastUpdatedMs(cap.lastUpdated);
    if (last === null || now - last > LEARN_SPAN) continue;
    out.push({ id: d.id, capabilityId: id, last, logged: cap.insights !== false });
  }
  return out.sort((a, b) => (b.last ?? 0) - (a.last ?? 0)).slice(0, max);
}

/**
 * A device's changes (`[t, 0|1]`, oldest first, as the heatmap's recordings give them) as learnt events: each value that
 * differs from the one before, from `from` on (an earlier one only says what the value was then).
 */
export function changeEvents(id: string, changes: [number, 0 | 1][], from: number): AdaptiveEvent[] {
  const out: AdaptiveEvent[] = [];
  let prev: 0 | 1 | null = null;
  for (const [t, v] of changes) {
    if (t >= from && v !== prev) out.push({ id, t });
    prev = v;
  }
  return out;
}

/**
 * The events without bursts: a run of events each within `ms` of the one before that touches `devices` or more devices
 * (a Flow, a scene, the app starting and catching up) is dropped whole.
 */
export function dropBursts(events: AdaptiveEvent[], { ms = BURST_MS, devices = BURST_DEVICES } = {}): { kept: AdaptiveEvent[], dropped: number } {
  const sorted = [...events].sort((a, b) => a.t - b.t);
  const kept: AdaptiveEvent[] = [];
  let dropped = 0;
  let run: AdaptiveEvent[] = [];
  const close = () => {
    if (new Set(run.map(e => e.id)).size >= devices) dropped += run.length;
    else kept.push(...run);
    run = [];
  };
  for (const e of sorted) {
    if (run.length && e.t - run[run.length - 1].t > ms) close();
    run.push(e);
  }
  if (run.length) close();
  return { kept, dropped };
}

/** The local hour (with minutes, 0–24) and whether it's a weekend day, in `timeZone`. */
export function localTime(t: number, timeZone: string): { hour: number, weekend: boolean } {
  const p = zoneParts(t, timeZone);
  const weekday = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))).getUTCDay();
  return { hour: (Number(p.hour) % 24) + Number(p.minute) / 60, weekend: weekday === 0 || weekday === 6 };
}

/** How much a change at `hour` counts at `now`'s hour: 1 at the same time, 0.6 an hour off, 0.14 two, nothing past three. */
export function hourWeight(hour: number, nowHour: number): number {
  const d = Math.min(Math.abs(hour - nowHour), 24 - Math.abs(hour - nowHour));
  return d > 3 ? 0 : Math.exp(-(d * d) / 2);
}

/**
 * The candidates in order for `now`. With enough learnt (`ENOUGH_EVENTS` over `ENOUGH_SPAN`), by how much each was
 * used around this time of day on this kind of day, newer changes counting more (`HALF_LIFE`), then by overall use and
 * the last change; before that, by the last change only.
 */
export function rankCandidates(candidates: AdaptiveCandidate[], events: AdaptiveEvent[], now: number, timeZone: string): { ranked: AdaptiveRank[], enough: boolean } {
  const last = new Map<string, number | null>(candidates.map(c => [c.id, c.last]));
  for (const e of events) if (last.has(e.id) && e.t > (last.get(e.id) ?? 0)) last.set(e.id, e.t);
  const times = events.map(e => e.t);
  const enough = events.length >= ENOUGH_EVENTS && Math.max(...times) - Math.min(...times) >= ENOUGH_SPAN;
  const byLast = (a: AdaptiveRank, b: AdaptiveRank) => (b.last ?? 0) - (a.last ?? 0);
  if (!enough) {
    return { ranked: candidates.map(c => ({ id: c.id, why: 'recent' as const, last: last.get(c.id) ?? null, score: 0 })).sort(byLast), enough };
  }
  const at = localTime(now, timeZone);
  const hereNow = new Map<string, number>();
  const overall = new Map<string, number>();
  for (const e of events) {
    if (!last.has(e.id)) continue;
    const decay = 0.5 ** (Math.max(0, now - e.t) / HALF_LIFE);
    const then = localTime(e.t, timeZone);
    overall.set(e.id, (overall.get(e.id) ?? 0) + decay);
    const w = hourWeight(then.hour, at.hour) * (then.weekend === at.weekend ? 1 : OTHER_DAY);
    if (w) hereNow.set(e.id, (hereNow.get(e.id) ?? 0) + w * decay);
  }
  const ranked = candidates.map((c): AdaptiveRank => {
    const n = hereNow.get(c.id) ?? 0;
    const o = overall.get(c.id) ?? 0;
    return { id: c.id, why: n >= NOW_SCORE ? 'now' : o >= OFTEN_SCORE ? 'often' : 'recent', last: last.get(c.id) ?? null, score: n + OVERALL * o };
  });
  return { ranked: ranked.sort((a, b) => b.score - a.score || byLast(a, b)), enough };
}

export type AdaptiveState = {
  /** The pinned devices' ids, in order. */
  pinned: string[],
  /** The pinned devices, then the shown and ranked ones that aren't, as Quick Actions reads them. */
  state: QuickActionDevice[],
  /** The best `count` devices that aren't pinned, in order, each with why. */
  ranked: { id: string, why: AdaptiveWhy, last: number | null }[],
  enough: boolean,
};

/**
 * Adaptive Shortcuts: which devices' quick actions are likely wanted now, from when every device's quick action
 * changed, anywhere (the Homey app, a wall switch, a Flow, a widget), app-wide. The changes are the heatmap's boolean
 * recordings (`HeatmapService.getChanges()`: Insights' last 50, then each change as it comes, kept 15 days), started
 * for the candidates on the first ranking, so nothing is watched until a widget asks.
 */
export default class AdaptiveService {

  private ranking = sharedCache(() => this.rank(), { keepFor: RANKING_AGE });
  private last: AdaptiveRanking | null = null;
  /** Whether a widget has asked since the app started: until then nothing ranks, so nothing is recorded for it. */
  private asked = false;

  constructor(
    private homey: Homey.App['homey'],
    private quickActions: QuickActionService,
    private heatmap: HeatmapService,
    private log: (...args: any[]) => void, // errors and warnings: always kept
    private debug: (...args: any[]) => void = () => {}, // routine detail: only with the `debugLog` setting on
  ) {}

  /** When the learning was last forgotten (ms), or 0. */
  resetAt(): number {
    const v = Number(this.homey.settings.get(ADAPTIVE_RESET_SETTING));
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  /** Forgets what was learnt: changes until now no longer count. The recordings stay (heatmaps and timelines read them). */
  reset() {
    const at = Date.now();
    this.homey.settings.set(ADAPTIVE_RESET_SETTING, at);
    this.ranking = sharedCache(() => this.rank(), { keepFor: RANKING_AGE });
    this.last = null;
    this.homey.api.realtime(ADAPTIVE_RESET_EVENT, { at });
    this.log('Adaptive Shortcuts: learning forgotten');
    return { ok: true, resetAt: at };
  }

  /** The current ranking (one for every widget, made again after 10 min; the last one meanwhile, so no widget waits for it). */
  getRanking(): Promise<AdaptiveRanking> {
    const next = this.ranking.get(RANKING_AGE);
    const last = this.last;
    if (!last || Date.now() - last.at > STALE_AGE) return next;
    next.catch(err => this.log('Adaptive Shortcuts: a new ranking failed:', err));
    return Promise.resolve(last);
  }

  private async rank(): Promise<AdaptiveRanking> {
    const tm = new Timings();
    const now = Date.now();
    const [devices] = await tm.time('devices', () => devicesAndZones(this.homey));
    const candidates = adaptiveCandidates(devices, now);
    const reset = this.resetAt();
    const from = Math.max(now - LEARN_SPAN, reset);
    const lists = await tm.time('changes', () => Promise.all(candidates.map(c => (c.logged
      ? this.heatmap.getChanges(c.id, c.capabilityId, from, { once: true }).then(r => changeEvents(c.id, r.changes, from), (err) => {
        this.debug(`Adaptive Shortcuts: no changes of ${c.id} ${c.capabilityId}:`, String((err as any)?.message ?? err));
        return [];
      })
      : Promise.resolve([])))));
    const { kept, dropped } = dropBursts(lists.flat());
    // A device last changed before the reset isn't a candidate: kept, it would come back in its old order of use.
    const known = candidates.filter(c => c.last !== null && c.last >= from);
    const { ranked, enough } = rankCandidates(known, kept, now, this.homey.clock.getTimezone());
    const times = kept.map(e => e.t);
    const out: AdaptiveRanking = {
      at: now, ranked, enough, events: kept.length, bursts: dropped, candidates: candidates.length,
      since: times.length ? Math.min(...times) : null,
    };
    if (this.resetAt() === reset) this.last = out; // not one the reset overtook
    this.debug(`Adaptive Shortcuts ranked ${candidates.length} devices from ${kept.length} changes (${dropped} in bursts), ${enough ? 'by time of day' : 'by last use'}: ${tm.summary()}`);
    return out;
  }

  /**
   * A widget's answer: the pinned devices, the best `count` others (`ranked`), and the state of the ones it shows now
   * (`shown`), so a widget holding its order still has them.
   */
  async getState(pinned: string[], count: number, shown: string[] = []): Promise<AdaptiveState> {
    this.asked = true;
    const ranking = await this.getRanking();
    const pins = new Set(pinned);
    const slots = Math.max(0, count - pinned.length);
    const ranked = ranking.ranked.filter(r => !pins.has(r.id)).slice(0, slots).map(({ id, why, last }) => ({ id, why, last }));
    const ids = [...new Set([...pinned, ...ranked.map(r => r.id), ...shown.filter(id => !pins.has(id)).slice(0, 9)])];
    const state = await this.quickActions.getState(ids);
    return { pinned, state, ranked, enough: ranking.enough };
  }

  /**
   * What the app settings card shows: how much was learnt and since when. Ranks only once a widget has asked: the card
   * opening on a Homey without the widget mustn't start the heatmap's recordings of up to 60 devices.
   */
  async summary() {
    const r = this.asked ? await this.getRanking().catch(() => this.last) : this.last;
    const reset = this.resetAt();
    return {
      events: r?.events ?? 0, enough: r?.enough ?? false, since: r?.since ?? null, resetAt: reset || null,
    };
  }

  /** For the diagnostics report: the last ranking, without reading one. */
  describe() {
    const r = this.last;
    return {
      resetAt: this.resetAt() ? new Date(this.resetAt()).toISOString() : null,
      ranking: r && {
        at: new Date(r.at).toISOString(), candidates: r.candidates, events: r.events, bursts: r.bursts, enough: r.enough,
        since: r.since ? new Date(r.since).toISOString() : null,
        top: r.ranked.slice(0, 12).map(x => ({ id: x.id, why: x.why, score: Math.round(x.score * 100) / 100 })),
      },
    };
  }

}
