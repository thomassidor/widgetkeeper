import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type Homey from 'homey';
import PersonalApiKey, { scopesAllow } from './PersonalApiKey.js';
import Secrets from './secrets.js';
import type WebPassword from './WebPassword.js';
import type { Checked } from './WebPassword.js';

/**
 * The secret with the screens (`Secrets`): `[{id, name, code, key, created, used, session, stamp}]`, `code` the SHA-256
 * of the code as typed without its dash, `key` the screen's personal API key, `session` its web password session (with
 * `stamp`, the password it was granted with; `WebPassword.stamp`).
 */
export const WEB_SCREENS_SECRET = 'webScreens';

/** No 0/O, 1/I/L or U: a code read off one screen and typed on another. 30^8, about 39 bits. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const CODE_LENGTH = 8;
const MAX_SCREENS = 20;
const MAX_NAME = 40;
/** `used` is saved at most this often. */
const SAVE_USED_MS = 3600e3;
/** After this many wrong codes in a row, every code waits: 30 s, doubling to 15 min (as the web password). */
const FREE_TRIES = 5;
const LOCK_MS = 30e3;
const MAX_LOCK_MS = 15 * 60e3;
/** An hour without a wrong code starts the count over, so typos months apart never add up to a lock. */
const FORGET_MS = 3600e3;
/** What a code answers to wait while the secrets file can't be read (`Secrets` reads it again every 5 s). */
const UNREADABLE_WAIT_S = 5;

type Screen = {
  id: string, name: string, code: string, key: string, created: number, used: number,
  session?: string, stamp?: string,
  /** The web dashboard it opens on (1.2.0, `setDashboard()`); none: the front page, or the address it was given. */
  dashboard?: string,
  /** Whether Homey lets its key open the page (Control Apps); none on a screen from before 1.6.1 until it's checked. */
  apps?: boolean,
};

export type ScreenItem = { id: string, name: string, created: number, used: number, needsPassword: boolean, needsKey: boolean, dashboard: string | null };

type Refused = { ok: false, reason: 'wrong' | 'locked', retryAfter?: number };
export type RedeemResult = { ok: true, key: string, session?: string, dashboard?: string } | { ok: false, reason: 'keyApps' } | Refused;

/** A web dashboard's id as stored (`WebDashboardService`): letters, digits, `-` and `_`. */
const DASHBOARD_ID = /^[\w-]{1,64}$/;
export type AddResult =
  | { ok: true, id: string, code: string, devices: boolean, screens: ScreenItem[] }
  | { ok: false, reason: 'name' | 'keyInvalid' | 'keyApps' | 'full' } | Refused;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** By bytes: `timingSafeEqual` throws on a different length, and a token from a request can have non-ASCII characters. */
function sameHash(a: string, b: string) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A code as typed: upper case, without spaces or dashes; null when it can't be one. */
export function normalizeCode(code: unknown): string | null {
  if (typeof code !== 'string' || code.length > 20) return null;
  const plain = code.toUpperCase().replace(/[\s-]/g, '');
  return plain.length === CODE_LENGTH && [...plain].every(c => ALPHABET.includes(c)) ? plain : null;
}

/** `ABCD-EFGH`: how a code is shown. */
const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

function newCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/**
 * Screens that can't type a personal API key (a Nest Hub the dashboard is cast to, a wall tablet without a keyboard):
 * the app settings page adds one with a name and a key made for it, and shows its short code once. The web dashboards
 * page swaps the code for the key (`redeem()`, a public route: the screen has no key yet) on every load, so a screen
 * that forgets what it stored (a cast) still gets in. While the web password is set, adding a screen takes it, and
 * the screen gets a session of its own, valid while that password stays (setting or changing it on the settings page
 * gives every screen a new one, `grantAll()`). Wrong codes lock every code for a while, like wrong passwords. Kept
 * with the secrets: the code only as a hash, never sent back after it's made.
 */
export default class WebScreens {

  private failures = 0;
  private lastFailure = 0;
  private lockedUntil = 0;
  /** The code checks, one at a time, so a burst of guesses can't all be checked before the lock is set. */
  private attempts: Promise<unknown> = Promise.resolve();
  private secrets: Secrets;

  constructor(
    homey: Homey.App['homey'],
    private password: WebPassword,
    private log: (...args: any[]) => void,
    private now: () => number = Date.now,
    private apiKey: Pick<PersonalApiKey, 'scopesOf'> = PersonalApiKey.for(homey, log),
  ) {
    this.secrets = Secrets.for(homey, log);
  }

  private get screens(): Screen[] {
    const saved = this.secrets.get(WEB_SCREENS_SECRET);
    return Array.isArray(saved) ? saved.filter(s => s && typeof s.id === 'string' && typeof s.code === 'string' && typeof s.key === 'string') : [];
  }

  private save(screens: Screen[]) {
    if (screens.length) this.secrets.set(WEB_SCREENS_SECRET, screens);
    else this.secrets.unset(WEB_SCREENS_SECRET);
  }

  /** Whether a screen's session still counts: only with the password it was granted with. */
  private signedIn(screen: Screen) {
    const stamp = this.password.stamp;
    return !stamp || (!!screen.session && screen.stamp === stamp);
  }

  /** The screens for the settings page: names and dates, never a code or a key. */
  list(): ScreenItem[] {
    return this.screens.map(s => ({
      id: s.id, name: s.name, created: s.created, used: s.used, needsPassword: !this.signedIn(s), needsKey: s.apps === false, dashboard: s.dashboard ?? null,
    }));
  }

  /**
   * Whether a screen's key may open the page. Screens from before 1.6.0 may have one without Control Apps, which Homey
   * then turns down on every load. Asked until it's known to be good; null for a key Homey no longer knows (the page
   * says so itself), and a passing failure throws.
   */
  private async mayOpen(screen: Screen): Promise<boolean | null> {
    if (screen.apps === true) return true;
    const scopes = await this.apiKey.scopesOf(screen.key);
    if (!scopes) return null;
    const apps = scopesAllow(scopes, 'app');
    const screens = this.screens;
    const now = screens.find(s => s.id === screen.id && s.key === screen.key);
    if (now && now.apps !== apps) {
      now.apps = apps;
      try { this.save(screens); } catch (err) { this.log('Web dashboards: what a screen\'s key may do could not be saved:', String((err as any)?.message ?? err)); }
    }
    return apps;
  }

  /** For the settings page: the screens not looked at yet, so each whose key can't open the page says so (`needsKey`). */
  async checkKeys(): Promise<void> {
    try {
      for (const screen of this.screens) if (screen.apps === undefined) await this.mayOpen(screen);
    } catch { /* Homey is busy: the next time */ }
  }

  /**
   * A new screen, `{name, key, current}`: the key must be one Homey accepts (a key made for the screen, which only
   * moves it to another device: no permission is gained), and while the password is set, `current` must be it (else
   * any key holder could add a screen to get a session). Answers the code, this once.
   */
  async add(name: unknown, key: unknown, current?: unknown): Promise<AddResult> {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed || trimmed.length > MAX_NAME) return { ok: false, reason: 'name' };
    if (this.screens.length >= MAX_SCREENS) return { ok: false, reason: 'full' };
    const token = typeof key === 'string' ? key.trim() : '';
    // A passing failure (Homey busy) throws, so a good key isn't called invalid.
    const scopes = token && token.length <= 500 ? await this.apiKey.scopesOf(token) : null;
    if (!scopes) return { ok: false, reason: 'keyInvalid' };
    // Homey wouldn't let the page use it: the code would sign in to `Missing Scopes` (a 1.4.3 user's report).
    if (!scopesAllow(scopes, 'app')) return { ok: false, reason: 'keyApps' };
    const checked = await this.password.confirm(current);
    if (!checked.ok) return checked;
    const screens = this.screens;
    if (screens.length >= MAX_SCREENS) return { ok: false, reason: 'full' };
    let code = newCode();
    while (screens.some(s => s.code === sha256(code))) code = newCode();
    const at = this.now();
    const screen: Screen = { id: randomBytes(8).toString('hex'), name: trimmed, code: sha256(code), key: token, created: at, used: 0, apps: true };
    this.grant(screen);
    screens.push(screen);
    this.save(screens);
    this.log(`Web dashboards: screen "${trimmed}" added`);
    return { ok: true, id: screen.id, code: showCode(code), devices: scopesAllow(scopes, 'devices'), screens: this.list() };
  }

  /** A session for the password set now (none without one). */
  private grant(screen: Screen) {
    const stamp = this.password.stamp;
    delete screen.session;
    delete screen.stamp;
    if (stamp) Object.assign(screen, { session: randomBytes(32).toString('base64url'), stamp });
  }

  /**
   * New code (the settings page's row): a new code for a screen, with its key pasted again or a new one (a lost device:
   * its key deleted in Homey, a new one made). The key is asked for, not kept: else anyone whose key may call the app
   * could get a new code, and with it the screen's key. While the password is set, `current` must be it. The old code
   * stops working; the screen gets a session for the password set now.
   */
  async renew(id: unknown, key: unknown, current?: unknown): Promise<AddResult | { ok: false, reason: 'missing' }> {
    if (!this.screens.some(s => s.id === id)) return { ok: false, reason: 'missing' };
    const token = typeof key === 'string' ? key.trim() : '';
    const scopes = token && token.length <= 500 ? await this.apiKey.scopesOf(token) : null;
    if (!scopes) return { ok: false, reason: 'keyInvalid' };
    // Homey wouldn't let the page use it: the code would sign in to `Missing Scopes` (a 1.4.3 user's report).
    if (!scopesAllow(scopes, 'app')) return { ok: false, reason: 'keyApps' };
    const checked: Checked = await this.password.confirm(current);
    if (!checked.ok) return checked;
    const screens = this.screens;
    const screen = screens.find(s => s.id === id);
    if (!screen) return { ok: false, reason: 'missing' };
    let code = newCode();
    while (screens.some(s => s.code === sha256(code))) code = newCode();
    Object.assign(screen, { code: sha256(code), key: token, apps: true });
    this.grant(screen);
    this.save(screens);
    this.log(`Web dashboards: screen "${screen.name}" has a new code`);
    return { ok: true, id: screen.id, code: showCode(code), devices: scopesAllow(scopes, 'devices'), screens: this.list() };
  }

  /**
   * The password was just set or changed by someone who knew it (`PUT /web/password`): every screen gets a session for
   * it, so the owner's own screens stay signed in. Browsers signed in with the old one sign in again.
   */
  grantAll() {
    const screens = this.screens;
    if (!screens.length) return;
    for (const screen of screens) this.grant(screen);
    this.save(screens);
  }

  /**
   * The dashboard a screen opens on (the settings page's *Opens on*), or null for none. Not a secret: it only says where
   * the page goes after the code, which the code's holder could open anyway. Whether it still exists is the caller's.
   */
  setDashboard(id: unknown, dashboard: unknown): { ok: true, screens: ScreenItem[] } | { ok: false, reason: 'missing' | 'dashboard' } {
    if (dashboard !== null && (typeof dashboard !== 'string' || !DASHBOARD_ID.test(dashboard))) return { ok: false, reason: 'dashboard' };
    const screens = this.screens;
    const screen = screens.find(s => s.id === id);
    if (!screen) return { ok: false, reason: 'missing' };
    if (dashboard) screen.dashboard = dashboard;
    else delete screen.dashboard;
    this.save(screens);
    return { ok: true, screens: this.list() };
  }

  remove(id: unknown): { ok: boolean, screens: ScreenItem[] } {
    const screens = this.screens;
    const left = screens.filter(s => s.id !== id);
    if (left.length !== screens.length) {
      this.save(left);
      this.log('Web dashboards: a screen was removed');
    }
    return { ok: left.length !== screens.length, screens: this.list() };
  }

  /**
   * The web dashboards page's code (`#code=` or typed on the key screen) → the screen's key, and its session while the
   * password it was granted with is set. One check at a time; wrong ones lock every code for a while. A right one whose
   * key Homey wouldn't let open the page answers `keyApps`: only a new code with a new key helps.
   */
  redeem(code: unknown): Promise<RedeemResult> {
    const run = this.attempts.then(() => this.check(code));
    this.attempts = run.catch(() => undefined);
    return run;
  }

  private async check(code: unknown): Promise<RedeemResult> {
    // Every screen reads as gone then: a right code mustn't count as a wrong one.
    if (!this.secrets.readable) return { ok: false, reason: 'locked', retryAfter: UNREADABLE_WAIT_S };
    const now = this.now();
    if (now < this.lockedUntil) return { ok: false, reason: 'locked', retryAfter: Math.ceil((this.lockedUntil - now) / 1000) };
    const plain = normalizeCode(code);
    const hash = plain ? sha256(plain) : '';
    const screens = this.screens;
    const screen = hash ? screens.find(s => sameHash(s.code, hash)) : undefined;
    if (!screen) {
      if (now - this.lastFailure > FORGET_MS) this.failures = 0;
      this.lastFailure = now;
      this.failures++;
      if (this.failures >= FREE_TRIES) {
        const wait = Math.min(LOCK_MS * 2 ** (this.failures - FREE_TRIES), MAX_LOCK_MS);
        this.lockedUntil = now + wait;
        this.log(`Web dashboards: ${this.failures} wrong screen codes in a row, codes locked for ${wait / 1000} s`);
        return { ok: false, reason: 'locked', retryAfter: Math.ceil(wait / 1000) };
      }
      return { ok: false, reason: 'wrong' };
    }
    this.failures = 0;
    // Homey busy: let in, as the page finds out itself.
    if (await this.mayOpen(screen).catch(() => null) === false) return { ok: false, reason: 'keyApps' };
    const saved = this.screens;
    const used = saved.find(s => s.id === screen.id && s.code === screen.code);
    if (!used) return { ok: false, reason: 'wrong' }; // removed, or given a new code, meanwhile
    if (now - used.used > SAVE_USED_MS) {
      used.used = now;
      try { this.save(saved); } catch (err) { this.log('Web dashboards: a screen\'s use could not be saved:', String((err as any)?.message ?? err)); }
    }
    const opens = screen.dashboard ? { dashboard: screen.dashboard } : {};
    return this.signedIn(screen) && screen.session ? { ok: true, key: screen.key, session: screen.session, ...opens } : { ok: true, key: screen.key, ...opens };
  }

  /** Whether a web password session token is a screen's (granted with the password set now). */
  checkSession(token: unknown): boolean {
    if (typeof token !== 'string' || !token || !this.password.stamp) return false;
    return this.screens.some(s => !!s.session && s.session.length === token.length && sameHash(s.session, token) && this.signedIn(s));
  }

  describe() {
    const list = this.list();
    return { screens: list.length, needPassword: list.filter(s => s.needsPassword).length, needKey: list.filter(s => s.needsKey).length, locked: this.now() < this.lockedUntil, failures: this.failures };
  }
}
