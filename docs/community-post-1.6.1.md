<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.6.1 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.6.1 is released to Test, so the link opens 1.6.1. The full list is on GitHub main: merge v1.6.1 into
  main and push before posting. No images.
- Update the first post too (community-post.md): 1.6.0 is live, 1.6.1 in Test, and no widget is only in Test any more.
-->

## :test_tube: Widgetkeeper 1.6.1 is in testing

No new widgets this time. I went through the whole app and fixed what I found: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **Calendar: up to ten calendars** in one widget, each in its own colour. @Matthias_Konenberg, that should fit your eight. Repeating events that were moved or cancelled also come out right in more calendars, and the choices in the settings have their names.
* **Widgets keep up.** After Homey or a device's app restarted, a widget could lag up to 5 minutes behind until the app was restarted. It now follows the device again by itself.
* **Web dashboards and the Widget Builder** no longer lose changes made in two places, such as in two browsers.
* **Charts:** a value stays in its own hour and day, and Chart · Totals no longer counts some use twice after a meter's daily reset.
* **Lights:** a light turned off right after you dragged its bar stays off.
* **Clock:** the weather in °F, if that's what your Homey uses.

**Do you have a Ring camera?** Live view didn't work with them, and 1.6.1 has a fix. I don't have a Ring camera, so **I haven't been able to try it on a real one**. Please tell me whether it works, and whether your camera runs on battery or mains. If it doesn't, open **Apps → Widgetkeeper → Configure → Diagnostics** right after trying and send me the lines that start with `Camera video` or `Cameras widget`.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
