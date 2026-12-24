<!--
The first post of the Homey Community topic (homeyCommunityTopicId 160453).
Paste everything below this comment into the forum editor.

- Every image and link points to GitHub main: merge the release branch into main and push before posting (the widget
  pages, docs/widgets/<id>.md, and the newest previews only exist once it's merged). Discourse copies the images on save.
- The widgets are only their previews (the README's docs/previews/*-dark.png, shown at 120 × 105), each linking to its
  page on GitHub, in two groups: the Live version (the App Store's) and what's only in the Test version. When a version
  goes live, move its widgets up and update both version numbers.
- The Widget Builder's section shows docs/forum/builder-examples.jpg (the 1.4.0 teaser's Made with panel, cropped) and
  docs/forum/web-builder.jpg (docs/web/builder.webp on the brand background, as `npm run forum-images` makes it), and docs/forum/web-contexts.jpg
  (docs/web/contexts.webp alike: a context aware widget, 1.5.0).
- The post opens with the seven example dashboards as a carousel. They and the web dashboards are docs/forum/*.jpg (`npm run forum-images`), 1380 wide, shown at 690.
-->

[grid mode=carousel]

![Home dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-home.jpg)

![Energy dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-energy.jpg)

![Security dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-security.jpg)

![Climate dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-climate.jpg)

![Living room dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-livingroom.jpg)

![Garden dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-garden.jpg)

![Kitchen dashboard|690x457](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/showcase-kitchen.jpg)

[/grid]

Hi all,

**Widgetkeeper** is extra dashboard widgets for Homey Pro, made to sit naturally next to Homey's own with the same look and feel. Use them on Homey's dashboards, or on web dashboards you build yourself and open in any browser: a wall tablet, an old iPad, a computer or a TV.

> :white_check_mark: **Live version (1.4.3):** https://homey.app/a/com.thomassidor.widgetkeeper/
>
> :test_tube: **Test version (1.6.0):** https://homey.app/a/com.thomassidor.widgetkeeper/test/

## The widgets

Tap a widget for what it does and its settings. Every widget follows Homey's light and dark mode and speaks all 13 of Homey's languages.

### :white_check_mark: Live version

[![Activity Dots|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/sensordots-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/sensordots.md) [![Batteries|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/battery-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/battery.md) [![Cameras|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/cameras-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/cameras.md) [![Chart · Basic|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/charts-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/charts.md) [![Chart · Daily Profile|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/typicalday-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/typicalday.md) [![Chart · Gauge|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/gauge-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/gauge.md) [![Chart · Lines|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/lines-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/lines.md) [![Chart · Min/Max|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/dailyrange-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/dailyrange.md) [![Chart · Ranking|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/compare-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/compare.md) [![Chart · Scatter (XY)|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/scatter-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/scatter.md) [![Chart · Stacked|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/stacked-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/stacked.md) [![Chart · Timeline|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/timeline-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/timeline.md) [![Chart · Totals|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/totals-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/totals.md) [![Clock|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/clock-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/clock.md) [![Combined Value|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/combined-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/combined.md) [![Curtains|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/curtains-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/curtains.md) [![Dashboard Shortcuts|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/shortcuts-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/shortcuts.md) [![Days Since|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/dayssince-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/dayssince.md) [![Device Quick Actions|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/quickactions-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/quickactions.md) [![Device Values|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/values-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/values.md) [![Electricity Overview|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/electricity-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/electricity.md) [![Energy Price Strip|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/price-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/price.md) [![Flow Buttons|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/flows-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/flows.md) [![Flow Tiles|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/flowtiles-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/flowtiles.md) [![Group Quick Action|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/groupaction-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/groupaction.md) [![Insights Heatmap|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/heatmap-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/heatmap.md) [![Keypad|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/keypad-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/keypad.md) [![Light Controls|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/lights-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/lights.md) [![Lights by Room|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/lightrooms-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/lightrooms.md) [![Locks and Doors|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/locks-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/locks.md) [![Media|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/media-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/media.md) [![Notes|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/textline-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/textline.md) [![Pollen and UV|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/pollen-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/pollen.md) [![Popups|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/popups-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/popups.md) [![Room Health|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/roomhealth-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/roomhealth.md) [![Sensor Alarms|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/sensoralarms-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/sensoralarms.md) [![Smart Stack|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/stack-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/stack.md) [![Spacer|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/spacer-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/spacer.md) [![Sparklines|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/sparklines-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/sparklines.md) [![Thermostat Presets|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/thermostat-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/thermostat.md) [![Timers|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/timers-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/timers.md) [![Value Board|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/valueboard-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/valueboard.md) [![Value Matrix|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/valuematrix-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/valuematrix.md) [![Variable Presets|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/varpresets-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/varpresets.md) [![Variables|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/variables-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/variables.md) [![Weather Forecast|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/weather-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/weather.md) [![Web Page|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/webpage-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/webpage.md) [![Widget Builder|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/custom-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/custom.md)

### :test_tube: Test version only

[![Adaptive Shortcuts|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/adaptive-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/adaptive.md) [![Calendar|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/calendar-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/calendar.md) [![Device Panel|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/devicepanel-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/devicepanel.md) [![Moods|120x105](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/previews/moods-dark.png)](https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/moods.md)

## :hammer_and_wrench: Widget Builder

Make a widget that shows exactly what you want, and put it on your Homey dashboards or web dashboards. You build it on the web dashboards: open **Widget Builder** in the side pane.

* **Pick what goes in it:** values, charts, gauges, switches, sliders, buttons, texts with values in them, pictures and more, or start from a ready-made tile that looks like the other widgets.
* **Drag things where you want them** and make them bigger or smaller. You see your own devices while you build.
* **Change colour with a value:** a tile turns red when the front door is unlocked, or hides when the car isn't charging.
* **Buttons that do things:** switch a device, set a variable or start a Flow.
* **Let your Flows fill it in:** a message, a number, a colour or an icon, set from a Flow card.
* **One design for many devices:** pick the device where you place the widget. Change a design once, and every dashboard that has it follows.
* **Context aware widgets (test version):** one widget that changes with what's going on, such as the TV's remote while the TV is on.
* **JSON feeds (test version):** values and lists from any JSON address, such as a weather station or the next departures.

How it works: https://github.com/thomassidor/widgetkeeper/blob/main/docs/widgets/custom.md

[grid mode=carousel]

![Four widgets made with the Widget Builder|690x242](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/builder-examples.jpg)

![The Widget Builder on the web dashboards|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-builder.jpg)

![A context aware widget in the Widget Builder|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-contexts.jpg)

[/grid]

## :desktop_computer: Web dashboards

Build dashboards of your widgets on a page served by your Homey, and open them in any browser, at home or away. Turn them on under **Apps → Widgetkeeper → Configure**. More on GitHub: https://github.com/thomassidor/widgetkeeper#web-dashboards

[grid mode=carousel]

![A web dashboard in a browser|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-dashboard.jpg)

![A light web dashboard|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-light.jpg)

![The web dashboards front page|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-front.jpg)

![Editing a web dashboard|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-editor.jpg)

![A widget's settings on a web dashboard|690x552](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-settings.jpg)

![A chart across two columns on a web dashboard|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-wide.jpg)

![A popup from a Flow over a web dashboard|690x470](https://raw.githubusercontent.com/thomassidor/widgetkeeper/main/docs/forum/web-popup.jpg)

[/grid]

## :key: API key

A few widgets need a Homey API key to change things Homey doesn't let apps change on their own: Flow Buttons, Variables, Variable Presets, the Smart Stack, Media's buttons, the Keypad's Flows, the Moods, and Widget Builder buttons that start a Flow or set a variable. Which permissions to tick: https://github.com/thomassidor/widgetkeeper#api-key

## :speech_balloon: Feedback wanted

* **Does it look like Homey?** Spacing, fonts or colours that look off next to Homey's own widgets.
* **Your devices.** One that doesn't show up or behaves oddly: tell me the brand and model.
* **Translations.** Wording that sounds wrong in your language.
* **What's missing.** A widget you'd like to see next.

If something doesn't work, **Apps → Widgetkeeper → Configure** has a diagnostics report you can paste here (without passwords, API keys or camera addresses). Source and issues: https://github.com/thomassidor/widgetkeeper

I hope you find this useful :slight_smile:
