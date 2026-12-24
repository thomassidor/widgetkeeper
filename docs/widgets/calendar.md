# Calendar

[← All widgets](../../README.md#widgets)

<img src="../variants/calendar-default.webp" alt="Calendar on a Homey dashboard: December's month with a coloured dot per calendar on each day and today marked, and today's events below: the bins as a chip, then each event with its time, the swimming lesson on now with how long is left" width="358">

Your calendars from their iCal addresses: a Google or iCloud calendar's secret address, Outlook's published calendar, the school's or the bin collection's `webcal://` link. Up to ten in one widget, each in its own colour, named as you like (or by its own name). The app reads them, every 15 minutes, so the address stays on your Homey and every screen shows the same. A calendar behind a login (Nextcloud, Radicale) works with the user name and password in its address: `https://user:password@…`.

Pick a view:

- **Month**: a dot per calendar (up to four) on each day with something on, today marked; tap a day for its events below. Arrows go a month back or on, *Today* comes back.
- **Week**: this week as a strip with the same dots, and the day you tap.
- **List**: the coming days' events grouped by day, with a heading for each day or the date beside it (*List style*), for as many days ahead as you pick.
- **Up next**: what's on now, large, with how long is left (or what's next), then two more. Small enough for a dashboard's top row.
- **Month with titles**: a wall calendar with the events written in each day, those over several days as a bar across them. It needs room, such as two columns on a [web dashboard](../../README.md#web-dashboards); on a phone it shows Month.

What's on now is tinted with how far it's got, and today's events that are over are dimmed (or left out with *Hide past events*). All-day events show as chips on top of their day, those over several days with the day they end. Tap an event for its details: its time, place, calendar and description, whose links (a Teams or Meet meeting) open in the Homey app's browser.

Repeating events, moved or cancelled ones and time zones follow the calendar: an Outlook meeting in another zone is shown at your Homey's time. The calendars are read only; add events where they come from.

**Flow cards:**

- *A Calendar event starts* (when it starts, or 5 minutes to a day before), with the title, location, description and calendar as tokens; an all-day event starts at midnight.
- *A Calendar event ends*.
- *A Calendar event is on now* (and its *isn't*).

Each takes the calendar's address and, if you like, words the title must contain (`dentist`, `bins`). They're checked every minute, even with no dashboard open.

**Settings:** view, days ahead (List and Up next), hide past events, show location, list style, week starts on, week numbers, [colour style](../../README.md#colour-style), and for each of ten feeds its address, name and colour.

## Looks

<p>
<img src="../variants/calendar-default.webp" alt="Calendar: Month, today's events below" width="300" align="top">
<img src="../variants/calendar-light.webp" alt="Calendar: Light" width="300" align="top">
<img src="../variants/calendar-vivid.webp" alt="Calendar: Vivid" width="300" align="top">
<img src="../variants/calendar-weeks.webp" alt="Calendar: Week numbers" width="300" align="top">
<img src="../variants/calendar-week.webp" alt="Calendar: Week, the day picked below" width="300" align="top">
<img src="../variants/calendar-list.webp" alt="Calendar: List, a heading per day" width="300" align="top">
<img src="../variants/calendar-list-date.webp" alt="Calendar: Light · List, the date beside, past hidden" width="300" align="top">
<img src="../variants/calendar-list-short.webp" alt="Calendar: List, three days ahead, no places" width="300" align="top">
<img src="../variants/calendar-next.webp" alt="Calendar: Up next" width="300" align="top">
<img src="../variants/calendar-detail.webp" alt="Calendar: An event's details" width="300" align="top">
<img src="../variants/calendar-sunday.webp" alt="Calendar: Week from Sunday, with its number" width="300" align="top">
</p>

---
[← All widgets](../../README.md#widgets)
