---
paths:
  - "lib/dashboardSync.ts"
  - "lib/WebSyncService.ts"
  - "test/dashboard-sync.test.ts"
  - "test/web-sync*.test.ts"
---
# Syncing web dashboards with Homey dashboards (1.2.0)

The user's ask (2026-11-03): a web dashboard can be linked to a Homey dashboard in its editor and is then synced both
ways, on demand or every night at a time set in the web dashboards' Settings; a sync icon shows on the linked ones.

## Decisions (the user, 2026-11-03)
- Conflicts (a field changed differently on both sides since the last sync): **a per-link choice of which side wins**,
  Homey by default (most editing happens on the phone).
- **Homey's own widgets** (light groups, device tiles …) stay on the Homey dashboard where they are, invisible on the web.
- **One nightly time** for every linked dashboard (`webSyncSchedule {nightly, time}`, default on at 03:00).
- Merge rules confirmed (2026-11-03): settings one by one; **devices combined** (both sides' additions and removals,
  the preferred side's order); edited on one side and deleted on the other is kept; the layout whole from the side that
  rearranged; the first sync copies the picked side; **tile names sync too**, per tile like a setting.
- **Also sync when a web dashboard is opened** and the last sync is over 10 minutes old, so a phone edit shows the
  same day.

## The merge (`lib/dashboardSync.ts`, done; `test/dashboard-sync.test.ts`)
- Each side as a `SyncView` (name, columns of widget keys, each widget's type, title (`''` hidden ↔ `titleHidden`),
  settings, deviceIds). A key is the web widget id; a widget from Homey keeps its Homey UUID as its web id. The link's
  `idMap` gives each key's Homey id: Homey wants UUIDs for every dashboard, column and widget id (the specification's
  pattern), and the web's `newId()` ids aren't.
- Three-way against **each side's own base** (what that side looked like right after the last sync, read back after
  writing), so one side's normalising (the web fills defaults, Homey keeps removed settings) never reads as a change.
  Settings are compared by id, whatever their order. A base from before an app update is first brought to this version's
  settings (`currentBase()`, 1.6.1's review, 2026-12-22: a type's new or removed setting read as an edit of every such
  widget, which brought back ones deleted on the other side): the web's as the app keeps a widget now
  (`widgetAsKept()`), Homey's without ids the manifest no longer has, and with a new one's default where the widget has
  it by now.
  Per field (title, each setting on its own, the name; the device list is combined instead, `mergeDevices()`): changed on one side → both; on both, differently →
  the preferred side's, recorded as a conflict; on neither → each side keeps its own.
- Added on one side → added on the other after the same neighbour (first if it was first; at the end when its
  neighbours moved away). Deleted on one side → deleted on the other, unless edited there since (then it comes back).
- Layout (column count and the order of the widgets both had): from the side that moved them; both → the preferred
  side's (a `layout` conflict); neither → each keeps its own.
- First sync (no base): the side the user picks as the start is copied over the other.
- Not synced, kept on their side (`Opaque`, put back after the item they followed): Homey's own widgets and our types
  this version doesn't have; the web's Dashboard Shortcuts (`WEB_ONLY_TYPES`). Web-only fields kept: theme, backdrop,
  section, code, columnWidth, a widget's `span`/`at`/`trusted`/`scaled`. Homey's kept: column ids by place, a hidden
  title's text, our settings no longer in the manifest. Columns past six fold into the web's sixth.
- **Pages** (1.7.0, wk-158; web only): on Homey a web dashboard's pages are one run of columns, page after page.
  Columns that come back go to their pages (`regroup()`): as many as before, each to the page it had; else each to the
  page most of its widgets were on, a new one to the page beside it, in order; a page left without columns goes, and with
  one left the dashboard has none. The six columns are per page. Names and order of the pages stay the web's. In
  `mergeEdits()` (two browsers' edits) the pages are part of the layout (`SyncView.pageOf`) and their names merge one by
  one (conflict `pages`).

## The service (`lib/WebSyncService.ts`, done; `test/web-sync.test.ts`)
- `app.webSync`, started after the web dashboards; stopped with the services that have a pending write. Links in
  `/userdata/web-sync.json` (`DebouncedSetting`), per web dashboard id: `{homeyId, prefer, start?, idMap, base, lastSync}`;
  the web dashboard itself carries nothing, so Duplicate and backups don't carry a link. A Homey dashboard links to one
  web dashboard at most.
- `link(id, {homeyId | 'new', start, prefer})`: `new` makes a Homey dashboard named as the web one (`createDashboard`)
  and starts from the web. Then `sync()`.
- `sync(id, {ifOlderMs})`, one at a time per dashboard (a second call joins; one for a new link waits for the old link's,
  which ends as `unlinked` without writing what's left, 1.6.1): reads the Homey dashboard with the stored
  key, fills each side's tile names into its view (`web-<id>-<key>` and the Homey widget id), merges, refuses past
  `MAX_WIDGETS` (`tooMany`, nothing written), writes both sides' previous state to
  `/userdata/web-sync-backup-<id>.json` (no backup, no sync), then `updateDashboard` (only when Homey's side changed,
  or the first time), the tile names that changed (`tileNames.replace()`, one write), `WebDashboardService.save()`
  (only when the web side changed), and the new bases from what was written (the web as saved). A widget from the
  web gets a random UUID on Homey (`idMap`). The web dashboard is read after Homey's, so the merge has any edit saved
  during that read; one saved while Homey's is written makes the sync start over instead of saving over it (the bases
  unchanged, at most three times, then `failed`), which is why the tile names are written before the web. Until Homey's
  write is through `idMap` holds the old ids too: a failed or lost write mustn't make a widget look added on Homey.
  Failures keep the base and are the link's `lastSync`
  (`{ok: false, reason}`: `noKey`, `keyScope` (a read-only key fails on `updateDashboard`), `keyInvalid`, `homeyGone`,
  `webGone` (unlinks), `tooMany`, `failed`, logged); a passing error is retried once after 3 s.
- Nightly: `webSyncSchedule` `{nightly, time}` (missing: on, 03:00), `nextLocalTime()` in the Homey's time zone (a time
  a DST change skips comes an hour later), every link one after another, then the next night; `syncAll()` does nothing while web dashboards are turned off
  (the links stay, and opening a dashboard syncs it once they're back on).
- Routes: `GET /web/sync` (`{schedule, links}`), `PUT /web/sync` (schedule), `POST /web/sync` (all now),
  `POST /web/sync/homey {key}` (`{ok, dashboards: [{id, name, linked}]}` or `{ok: false, reason}`; a GET until 1.6.1),
  `PUT /web/dashboards/:id/sync` (link; with only `{prefer}` on a linked one, changes it; anything but `web` or `homey` throws),
  `POST /web/dashboards/:id/sync?ifOlder=<s>` (the `LastSync`), `DELETE /web/dashboards/:id/sync`; deleting a web
  dashboard unlinks it. **The page's own key** (1.6.1's review: any browser signed in could read and write Homey's
  dashboards with the stored key): the list and a new link also need the page's `key` to allow `dashboards`
  (`pageKeyProblem()`; `{ok: false, reason, page: true}` otherwise, `web.syncPageKey`). An existing link syncs, changes
  its side and stops for every page. `/web/setup` has `sync` (each link's status). Realtime `websync:state {id, link}` when a sync
  starts and ends, and on a change of link.
- Diagnostics' `webSync`: the schedule, each link's ids, `prefer`, widget count and last result (conflicts by field).

## The page (`settings/dashboard-sync.js`, the part `sync`)
- `wd.syncLinks` (`/web/setup`'s `sync`), kept up to date by realtime `websync:state`, which repaints every
  `[data-sync-id]` (icons, the pill) and `[data-sync-line]` (the dialog's state line).
- The editor's bar: a Sync pill (`.wd-syncpill`, icon `sync`, accent colour while linked) before Delete and Done. Its
  dialog (`syncDialog()`) reads `POST /web/sync/homey`: without a usable key, the reason and that it needs a full-access
  key (in the app settings, or in this browser). Unlinked: the Homey dashboard (New Homey dashboard first; one synced with another web dashboard disabled), The
  first time (Homey's to here | This one to Homey; hidden for a new one), On a conflict, keep (Homey | This one), Start
  syncing (after `wd.saving`). Linked: Synced with <name> and its state, On a conflict, keep (saved at once), Sync now,
  Stop syncing (a second tap).
- A linked dashboard's viewing bar has a sync button (`.wd-bar-sync`: its state as the title, spinning while it syncs,
  red after a failure; a tap syncs now); opening it asks `POST …/sync?ifOlder=600`. Its front-page card has the icon
  before the widget count (`.wd-dash-count.synced`, so an unlinked card's line is as before and `docs/web` renders stay).
- A sync that changed the web side (an event with a new `lastSync` and `changes.web`; the page needn't have seen it
  start) reloads `/web/setup` after `wd.saving` and redraws the dashboard on screen, its editor too, with *Updated from
  Homey*; on the front page, the list (`takeIn()`). An answer a save has overtaken is read again, and while the editor
  holds a failed save or has a widget's settings open it waits, 3 s at a time (1.6.1's review: such an edit was drawn
  over, and one saved from the copy before the sync undid the phone's change; the app merges that one now, *Saved from
  an older copy* in `web-dashboards.md`). A drag or resize under way ends without its change: its drop would
  save the dashboard from before the sync (`test/web-sync-page.test.ts`).
- The front page's Settings dialog: a *Sync with Homey dashboards* card between the backup and This browser: Sync every
  night (switch), Time (`<input type="time">`, hidden while off), Sync all now (with the count; disabled with none).
- Strings `web.sync*` in all 13 languages. `dev/mock-web-api.js` answers the sync routes (made-up Homey dashboards
  Kitchen, Phone, Energy) and takes `sync` (links); `dev/web-preview.html` starts with Kitchen tablet synced and Hallway
  failed (its Homey dashboard deleted).
- Checked in Chromium on the build box (`$EDGE` over DevTools, `dev/web-preview.html`, 2026-11-03): the cards' icons, the
  pill and both dialogs, linking, the bar button, the Settings card, and the editor's drag and drop (a widget dragged
  by its bar into another column, saved). The user tried sync on the real Homey (2026-11-06): works fine; which cases they tried wasn't noted.

