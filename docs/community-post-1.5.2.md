<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.5.2 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.5.2 is released to Test, so the link opens 1.5.2. The full list and the widget pages are on
  GitHub main: merge v1.5.2 into main and push before posting. No images.
-->

## :test_tube: Widgetkeeper 1.5.2 is in testing

Everything from 1.5.1, and: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **Widget Builder: show a widget in a context.** A context, or the Default, can show a whole widget instead of components: one of your own designs (linked, so a change to it shows there too), one of Widgetkeeper's widgets with its own settings, or, on web dashboards only, another app's widget.
  * How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/custom.md#show-a-widget-in-a-context
* **Older iPads (Safari 15):** tinted tiles and the Energy Price Strip's bars no longer come out black or empty, in every widget and on the web dashboards. Thanks to @mknuts for reporting it and testing.
* **Fixed:** a tapped Chart in the Widget Builder lost its actions on save; *Forget what it learnt* in Adaptive Shortcuts could bring the old order back; restoring a backup could leave a design with empty parts.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
