<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.6.0 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.6.0 is released to Test, so the link opens 1.6.0. The full list and the widget pages are on
  GitHub main: merge v1.6.0 into main and push before posting. The poster is docs/whats-next-1.6.0.webp: upload it to
  the post.
-->

## :test_tube: Widgetkeeper 1.6.0 is in testing

Everything from 1.5.3, and three new widgets: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **New widget, Device Panel:** every button of one device in a card, as on its page in the Homey app: a robot vacuum's clean, pause and dock, a TV's power, mute and volume. Its state, battery and alarms come along, and its options (a vacuum's cleaning mode) if you like. Leave out the buttons you don't need with *Choose buttons*.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/devicepanel.md
* **New widget, Calendar:** up to five iCal calendars (Google, iCloud, Outlook, the school's or the bin collection's) as a month, a week, a list, what's next, or a wall calendar on a wide web dashboard. Your Homey reads them, so the addresses stay at home. Flow cards start when an event starts or ends, up to a day before, by words in the title.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/calendar.md
* **New widget, Moods:** your rooms' Homey Moods as buttons, a card or a row per room. Needs an API key with *Set Moods*.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/moods.md
* **Widget Builder: JSON feeds.** Values and lists from any JSON address in widgets of your own: a weather station, the next departures, your own server. A List or Repeater repeats a list's items or an object's entries. Contexts can also fade, slide or zoom in, and glow, or show for a set time when their trigger starts, like a notification.
* **Weather Forecast:** the current weather big beside the hours.
* **Lights by Room:** a row of colours that colours the whole room, and the Moods and colours can show on closed rooms.
* **Web dashboards:** five taps on an empty spot go into kiosk mode and out again. The screen steps now ask for **Control Apps** on the key, which Homey needs: a key with only Devices was refused.
* **Fixed:** Homey could stop the app for its memory while you typed in a widget's settings, or with cameras open on web dashboards.

I'd love to hear how Device Panel does with your vacuums, TVs and other devices with many buttons, and whether your calendars come out right.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
