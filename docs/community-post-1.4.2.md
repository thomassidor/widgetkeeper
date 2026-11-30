<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.4.2 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.4.2 is released to Test, so the link opens 1.4.2. The full list and the Web Page page are on
  GitHub main: merge v1.4.2 into main and push before posting. No images.
-->

## :test_tube: Widgetkeeper 1.4.2 is in testing

Everything from 1.4.1, and: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **Widget Builder: open a web address** from a button, in the same window (so a home-screen web app stays one window) or a new tab. Thanks to @Daniel_Fille for asking.
* **Web Page: your own page can open another web dashboard,** so a start page of your own can be the menu for your dashboards. Tick *Let the page be tapped* and post a message from the page's script.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/webpage.md
* **Batteries:** *Fill to the level* works with the Vivid colour style too, and an unavailable device is never shown as fine.
* **Widget Builder fixes:** duplicated designs, calculated values and widget states inside linked ready-mades and Repeaters, taps in a sorted Repeater, and a button that sets a Flow input without an API key on the web dashboards.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
