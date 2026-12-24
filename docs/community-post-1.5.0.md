<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.5.0 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.5.0 is released to Test, so the link opens 1.5.0. The full list and the widget pages are on
  GitHub main: merge v1.5.0 into main and push before posting. The poster is docs/whats-next-1.5.0.webp: upload it to
  the post.
-->

## :test_tube: Widgetkeeper 1.5.0 is in testing

Everything from 1.4.3, which is now live, and: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **New widget, Adaptive Shortcuts:** quick-action buttons that pick themselves. It learns which devices you use at what time of day, from the Homey app, wall switches, Flows and widgets, with nothing to set up. The first days it shows what you used most recently.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/adaptive.md
* **Widget Builder: context aware widgets.** One widget that changes with what's going on: the TV's remote while the TV is on, the garage door while it's open, your usual tiles the rest of the time. Two can show at once, top and bottom or side by side.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/custom.md
* **Cameras:** a battery camera shows its battery beside its name when it runs low, or always. Thanks to @Rick_Jensen for asking.
* **Group Quick Action:** a compact tile style.
* **Web dashboards:** sections are easier to find and can be folded, and Done no longer hangs when a save gets no answer.
* **Fixed:** the coming electricity prices were hidden behind a black box on iPadOS 15.

I'd love to hear whether Adaptive Shortcuts picks the right devices after a few days, and what you make with the context aware widgets.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
