# Widgetkeeper

Extra dashboard widgets for Homey Pro, made to sit naturally next to Homey's own with the same look and feel. Use them on Homey's dashboards, or on [web dashboards](#web-dashboards) you build yourself and open in any browser: a wall tablet, an old iPad, a computer or a TV.

<img src="docs/showcase/home.webp" alt="Widgetkeeper widgets on a Homey dashboard on a tablet" width="100%">

**Contents:** [Widgets](#widgets) · [Web dashboards](#web-dashboards) · [Dashboard examples](#dashboard-examples) · [Colour style](#colour-style) · [Names](#names) · [Time format](#time-format) · [Temperature](#temperature) · [Appearance](#appearance) · [Tile names](#tile-names) · [API key](#api-key) · [Installation](#installation) · [Troubleshooting](#troubleshooting) · [Related projects](#related-projects)

## Widgets
Every widget follows Homey's light and dark mode and is translated into all 13 of Homey's languages. Tap one for what it does and its settings.

<a name="activity-dots"></a>
<a name="sensor-dots"></a>
<p><a href="docs/widgets/sensordots.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/sensordots-dark.png"><img src="docs/previews/sensordots-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/sensordots.md"><b>Activity Dots</b></a><br>
Many motion, contact and vibration sensors at a glance, as dots that change colour when active<br clear="left"></p>

<a name="adaptive-shortcuts"></a>
<p><a href="docs/widgets/adaptive.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/adaptive-dark.png"><img src="docs/previews/adaptive-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/adaptive.md"><b>Adaptive Shortcuts</b></a><br>
Quick actions that pick themselves: the devices you use around this time of day, learnt with no setup<br clear="left"></p>

<a name="batteries"></a>
<p><a href="docs/widgets/battery.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/battery-dark.png"><img src="docs/previews/battery-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/battery.md"><b>Batteries</b></a><br>
Every picked device's battery in one tile, lowest first, yellow and red when it's time for a new one<br clear="left"></p>

<a name="calendar"></a>
<p><a href="docs/widgets/calendar.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/calendar-dark.png"><img src="docs/previews/calendar-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/calendar.md"><b>Calendar</b></a><br>
Up to ten iCal calendars in their own colours, as a month, a week, a list or what's next, with Flow cards for when an event starts<br clear="left"></p>

<a name="cameras"></a>
<p><a href="docs/widgets/cameras.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/cameras-dark.png"><img src="docs/previews/cameras-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/cameras.md"><b>Cameras</b></a><br>
Two to six cameras in one grid of snapshots; tap one to watch it live<br clear="left"></p>

<a name="chart--basic"></a>
<a name="charts"></a>
<a name="time-spans"></a>
<p><a href="docs/widgets/charts.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/charts-dark.png"><img src="docs/previews/charts-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/charts.md"><b>Chart · Basic</b></a><br>
How did it go? One value over any span up to two years, or against the period before or a second value<br clear="left"></p>

<a name="chart--daily-profile"></a>
<p><a href="docs/widgets/typicalday.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/typicalday-dark.png"><img src="docs/previews/typicalday-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/typicalday.md"><b>Chart · Daily Profile</b></a><br>
Today's line over the usual day and its spread: is today unusual?<br clear="left"></p>

<a name="chart--gauge"></a>
<p><a href="docs/widgets/gauge.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/gauge-dark.png"><img src="docs/previews/gauge-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/gauge.md"><b>Chart · Gauge</b></a><br>
One value now on a bar or dial, green to red by level if you like: is the air still good?<br clear="left"></p>

<a name="chart--lines"></a>
<p><a href="docs/widgets/lines.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/lines-dark.png"><img src="docs/previews/lines-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/lines.md"><b>Chart · Lines</b></a><br>
Up to six values over time on one chart, a line each: every room's temperature side by side<br clear="left"></p>

<a name="chart--minmax"></a>
<p><a href="docs/widgets/dailyrange.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/dailyrange-dark.png"><img src="docs/previews/dailyrange-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/dailyrange.md"><b>Chart · Min/Max</b></a><br>
Each day's lowest to highest as a bar: how much did it swing?<br clear="left"></p>

<a name="chart--ranking"></a>
<p><a href="docs/widgets/compare.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/compare-dark.png"><img src="docs/previews/compare-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/compare.md"><b>Chart · Ranking</b></a><br>
One value across devices, now and its range today, sorted: which room is warmest?<br clear="left"></p>

<a name="chart--scatter-xy"></a>
<p><a href="docs/widgets/scatter.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/scatter-dark.png"><img src="docs/previews/scatter-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/scatter.md"><b>Chart · Scatter (XY)</b></a><br>
One value against another, a dot an hour: does the heat pump work harder when it's colder?<br clear="left"></p>

<a name="chart--stacked"></a>
<p><a href="docs/widgets/stacked.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/stacked-dark.png"><img src="docs/previews/stacked-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/stacked.md"><b>Chart · Stacked</b></a><br>
Several values stacked on one time axis, the rest of a total as Other: who uses the power?<br clear="left"></p>

<a name="chart--timeline"></a>
<p><a href="docs/widgets/timeline.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/timeline-dark.png"><img src="docs/previews/timeline-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/timeline.md"><b>Chart · Timeline</b></a><br>
When was it on, open or moving? A row per value over the day<br clear="left"></p>

<a name="chart--totals"></a>
<p><a href="docs/widgets/totals.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/totals-dark.png"><img src="docs/previews/totals-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/totals.md"><b>Chart · Totals</b></a><br>
How much a value went up per hour, day or month (kWh, rain, hours of TV), like the Energy tab<br clear="left"></p>

<a name="clock"></a>
<p><a href="docs/widgets/clock.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/clock-dark.png"><img src="docs/previews/clock-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/clock.md"><b>Clock</b></a><br>
The time and the date, with the weather now and today's high and low<br clear="left"></p>

<a name="combined-value"></a>
<p><a href="docs/widgets/combined.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/combined-dark.png"><img src="docs/previews/combined-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/combined.md"><b>Combined Value</b></a><br>
One value of several devices as one: the average, the sum, the lowest or the highest<br clear="left"></p>

<a name="curtains"></a>
<p><a href="docs/widgets/curtains.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/curtains-dark.png"><img src="docs/previews/curtains-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/curtains.md"><b>Curtains</b></a><br>
Curtains and blinds that open or close with one tap, with a slider for anything in between<br clear="left"></p>

<a name="dashboard-shortcuts"></a>
<p><a href="docs/widgets/shortcuts.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/shortcuts-dark.png"><img src="docs/previews/shortcuts-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/shortcuts.md"><b>Dashboard Shortcuts</b></a> (web dashboards only)<br>
Your other web dashboards as buttons in your colours and icons, a menu for every dashboard<br clear="left"></p>

<a name="days-since"></a>
<p><a href="docs/widgets/dayssince.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/dayssince-dark.png"><img src="docs/previews/dayssince-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/dayssince.md"><b>Days Since</b></a><br>
How long since the plants were watered or the filter changed, amber and then red when it's due; tap to reset<br clear="left"></p>

<a name="device-panel"></a>
<p><a href="docs/widgets/devicepanel.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/devicepanel-dark.png"><img src="docs/previews/devicepanel-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/devicepanel.md"><b>Device Panel</b></a><br>
Every button of one device in a card, as its page in the Homey app: a vacuum's clean, pause and dock, and its options<br clear="left"></p>

<a name="device-quick-actions"></a>
<p><a href="docs/widgets/quickactions.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/quickactions-dark.png"><img src="docs/previews/quickactions-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/quickactions.md"><b>Device Quick Actions</b></a><br>
Compact tiles that run a device's quick action with one tap<br clear="left"></p>

<a name="device-values"></a>
<p><a href="docs/widgets/values.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/values-dark.png"><img src="docs/previews/values-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/values.md"><b>Device Values</b></a><br>
Compact tiles that each show one value, such as a temperature, power or on/off<br clear="left"></p>

<a name="electricity-overview"></a>
<p><a href="docs/widgets/electricity.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/electricity-dark.png"><img src="docs/previews/electricity-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/electricity.md"><b>Electricity Overview</b></a><br>
Live power use, hourly electricity prices and usage history on one card<br clear="left"></p>

<a name="energy-price-strip"></a>
<a name="price-badge"></a>
<p><a href="docs/widgets/price.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/price-dark.png"><img src="docs/previews/price-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/price.md"><b>Energy Price Strip</b></a><br>
The electricity price now and the coming hours as small bars, green, yellow or red<br clear="left"></p>

<a name="flow-buttons"></a>
<p><a href="docs/widgets/flows.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/flows-dark.png"><img src="docs/previews/flows-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/flows.md"><b>Flow Buttons</b></a><br>
Start flows with one tap: a round button in the colour and icon you pick, with the flow's name<br clear="left"></p>

<a name="flow-tiles"></a>
<p><a href="docs/widgets/flowtiles.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/flowtiles-dark.png"><img src="docs/previews/flowtiles-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/flowtiles.md"><b>Flow Tiles</b></a><br>
Tiles your Flows write: a text or number, an icon, a colour and a fill, and a tap that starts a Flow<br clear="left"></p>

<a name="group-quick-action"></a>
<p><a href="docs/widgets/groupaction.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/groupaction-dark.png"><img src="docs/previews/groupaction-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/groupaction.md"><b>Group Quick Action</b></a><br>
One tile that switches several devices at once, such as every light in a room or every lock, and shows how many are on<br clear="left"></p>

<a name="insights-heatmap"></a>
<p><a href="docs/widgets/heatmap.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/heatmap-dark.png"><img src="docs/previews/heatmap-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/heatmap.md"><b>Insights Heatmap</b></a><br>
A week of one value (light, temperature, motion …) as a grid of weekdays and hours<br clear="left"></p>

<a name="keypad"></a>
<p><a href="docs/widgets/keypad.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/keypad-dark.png"><img src="docs/previews/keypad-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/keypad.md"><b>Keypad</b></a><br>
Up to three buttons behind an optional code that start Flows or set a device or variable, with its state beside them<br clear="left"></p>

<a name="light-controls"></a>
<p><a href="docs/widgets/lights.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/lights-dark.png"><img src="docs/previews/lights-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/lights.md"><b>Light Controls</b></a><br>
Compact light tiles with brightness, colour and colour temperature: six lights in the space of three<br clear="left"></p>

<a name="lights-by-room"></a>
<p><a href="docs/widgets/lightrooms.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/lightrooms-dark.png"><img src="docs/previews/lightrooms-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/lightrooms.md"><b>Lights by Room</b></a><br>
Every room's lights on a card: switch and dim a room, or open it for each light and the room's Moods<br clear="left"></p>

<a name="locks-and-doors"></a>
<p><a href="docs/widgets/locks.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/locks-dark.png"><img src="docs/previews/locks-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/locks.md"><b>Locks and Doors</b></a><br>
One line that says whether every lock and door is locked and closed<br clear="left"></p>

<a name="media"></a>
<p><a href="docs/widgets/media.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/media-dark.png"><img src="docs/previews/media-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/media.md"><b>Media</b></a><br>
A speaker with its album art, mute, a volume that never overshoots and buttons for its sources<br clear="left"></p>

<a name="moods"></a>
<p><a href="docs/widgets/moods.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/moods-dark.png"><img src="docs/previews/moods-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/moods.md"><b>Moods</b></a><br>
Your rooms' Homey Moods as buttons, a card per room or a compact row each: one tap starts a Mood<br clear="left"></p>

<a name="notes"></a>
<p><a href="docs/widgets/textline.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/textline-dark.png"><img src="docs/previews/textline-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/textline.md"><b>Notes</b></a><br>
A note on a tile or a handwritten Post-it, typed in or written by your Flows<br clear="left"></p>

<a name="pollen-and-uv"></a>
<p><a href="docs/widgets/pollen.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/pollen-dark.png"><img src="docs/previews/pollen-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/pollen.md"><b>Pollen and UV</b></a><br>
Today's pollen levels and the UV peak, in Europe<br clear="left"></p>

<a name="popups"></a>
<p><a href="docs/widgets/popups.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/popups-dark.png"><img src="docs/previews/popups-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/popups.md"><b>Popups</b></a><br>
A Flow's message or question with buttons of your own, with a picture if you like, in front of everything on a phone, tablet or web dashboard<br clear="left"></p>

<a name="room-health"></a>
<p><a href="docs/widgets/roomhealth.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/roomhealth-dark.png"><img src="docs/previews/roomhealth-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/roomhealth.md"><b>Room Health</b></a><br>
Each room's temperature, humidity and air quality at a glance, turning yellow to red when something is off<br clear="left"></p>

<a name="sensor-alarms"></a>
<p><a href="docs/widgets/sensoralarms.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/sensoralarms-dark.png"><img src="docs/previews/sensoralarms-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/sensoralarms.md"><b>Sensor Alarms</b></a><br>
Tiles that show a sensor's alarm and turn red when one is on<br clear="left"></p>

<a name="smart-stack"></a>
<p><a href="docs/widgets/stack.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/stack-dark.png"><img src="docs/previews/stack-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/stack.md"><b>Smart Stack</b></a><br>
Several widgets in one spot, one at a time, with the one that matters brought forward<br clear="left"></p>

<a name="spacer"></a>
<p><a href="docs/widgets/spacer.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/spacer-dark.png"><img src="docs/previews/spacer-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/spacer.md"><b>Spacer</b></a><br>
Empty space of the height you set, to line up widgets across columns<br clear="left"></p>

<a name="sparklines"></a>
<p><a href="docs/widgets/sparklines.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/sparklines-dark.png"><img src="docs/previews/sparklines-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/sparklines.md"><b>Sparklines</b></a><br>
Tiles with a small chart of a value over the last hour, day or week, with its lowest and highest<br clear="left"></p>

<a name="thermostat-presets"></a>
<a name="thermostat-shortcuts"></a>
<p><a href="docs/widgets/thermostat.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/thermostat-dark.png"><img src="docs/previews/thermostat-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/thermostat.md"><b>Thermostat Presets</b></a><br>
Three one-tap presets for a thermostat, heat pump or air conditioner<br clear="left"></p>

<a name="timers"></a>
<p><a href="docs/widgets/timers.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/timers-dark.png"><img src="docs/previews/timers-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/timers.md"><b>Timers</b></a><br>
Kitchen timers from one-tap presets, with a Flow card when one runs out<br clear="left"></p>

<a name="value-board"></a>
<p><a href="docs/widgets/valueboard.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/valueboard-dark.png"><img src="docs/previews/valueboard-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/valueboard.md"><b>Value Board</b></a><br>
Every value of the devices you pick in one widget, by room or by device<br clear="left"></p>

<a name="value-matrix"></a>
<p><a href="docs/widgets/valuematrix.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/valuematrix-dark.png"><img src="docs/previews/valuematrix-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/valuematrix.md"><b>Value Matrix</b></a><br>
Devices or rooms against the values you choose, in one table, each cell green, orange or red by its range<br clear="left"></p>

<a name="variable-presets"></a>
<p><a href="docs/widgets/varpresets.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/varpresets-dark.png"><img src="docs/previews/varpresets-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/varpresets.md"><b>Variable Presets</b></a><br>
Two to four one-tap buttons that set a variable to the values you pick, like Thermostat Presets<br clear="left"></p>

<a name="variables"></a>
<a name="flow-variables"></a>
<p><a href="docs/widgets/variables.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/variables-dark.png"><img src="docs/previews/variables-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/variables.md"><b>Variables</b></a><br>
Compact rows to switch variables on and off or change a number or text, with the full name<br clear="left"></p>

<a name="weather-forecast"></a>
<p><a href="docs/widgets/weather.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/weather-dark.png"><img src="docs/previews/weather-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/weather.md"><b>Weather Forecast</b></a><br>
The next 36 hours, hour by hour, or up to 9 days, from MET Norway (yr.no)<br clear="left"></p>

<a name="web-page"></a>
<p><a href="docs/widgets/webpage.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/webpage-dark.png"><img src="docs/previews/webpage-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/webpage.md"><b>Web Page</b></a><br>
Any web page, scaled to fill the widget, with buttons to switch between addresses<br clear="left"></p>

<a name="widget-builder"></a>
<p><a href="docs/widgets/custom.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/previews/custom-dark.png"><img src="docs/previews/custom-light.png" alt="" width="120" align="left"></picture></a>
<a href="docs/widgets/custom.md"><b>Widget Builder</b></a><br>
Your own widget from components (values, switches, sliders, gauges and more), built on the web dashboards for any dashboard, with Flows where you choose<br clear="left"></p>

## Web dashboards
<img src="docs/web/dashboard.webp" alt="A web dashboard with Widgetkeeper widgets in a browser window, with Dashboard Shortcuts at the top as a menu" width="100%">

Your Widgetkeeper widgets in any browser: a wall tablet, an old iPad, a computer or a cast screen. They're the same widgets, with the same settings and live updates as on a Homey dashboard. The dashboards are kept on your Homey, so every browser shows the same ones.

### Getting started
1. In the Homey app, open **Apps → Widgetkeeper → Configure** and turn on **Web dashboards**.
2. Under **Screens and browsers**, add the browser to get its [sign-in code](#screens-and-browsers).
3. On your home network, open `http://<your Homey's address>/app/com.thomassidor.widgetkeeper/settings/dashboard.html` and type the code.

### Building a dashboard
<img src="docs/web/editor.webp" alt="A web dashboard being edited in a browser window" width="100%">

- One to six columns, Normal, Narrow, Wide or Fit to window. Drag widgets to move them, copy one to this or another dashboard, or drag its right edge to span several columns.
- **Pages:** **Add page**, under the bar, gives a dashboard several [pages](#pages).
- **Add widget** has a search and groups (Lights and control, Charts, Energy …).
- The settings are the same as on a Homey dashboard, in cards, with devices picked by room.
- Changes save as you make them. When two browsers edit the same dashboard, both sides' changes are kept, and if both changed the same thing the page asks which to save.
- Light, dark or automatic, with a background per dashboard: a calm tint or a colour of your own. A **Widget background** slider under it blends the widgets into that background, from their usual look to none at all, with a thin outline keeping them apart at the low end (this app's widgets only).
- An optional icon per dashboard, from the tile before its name: one of the app's icons or a picture of your own. It shows in the side pane, on the front page and on the browser tab.
- Add a [Popups](docs/widgets/popups.md) widget for messages from Flows, and [Dashboard Shortcuts](docs/widgets/shortcuts.md) for big buttons to your other dashboards on a wall tablet, beside the [side pane](#moving-between-dashboards).
- For a kiosk browser such as Fully Kiosk, add `?kiosk=1` to the address to hide the dashboard's bar. Add `&nav=1` too to keep the side pane there.
- **Kiosk mode by tapping:** tap an empty spot five times quickly (the background, or a part of a widget that isn't a button) to go into kiosk mode, and again to leave it. `?softkiosk=1` starts in kiosk mode and the five taps still leave it; `?kiosk=1` can't be left by tapping.
- Add `?scale=0.8` to the address to draw a dashboard's widgets smaller, so more fits on the screen, or `?scale=1.25` to draw them larger (0.25 to 4; `80%` works too). With kiosk mode: `?kiosk=1&scale=0.8`. The editor stays at its usual size.

### Pages
A dashboard can hold up to ten pages, such as *Home*, *Energy* and *Cameras* on a wall tablet. Switch with the tabs at the top or by swiping sideways. The widgets on the other pages keep running, so a page you come back to is there at once, with its values up to date.

- In the editor, **Add page** makes an empty page or one with a copy of another dashboard's widgets; that dashboard stays as it is. Type the page's name beside the tabs, move it with ‹ › or remove it.
- **Move to page** on a widget's bar takes it to another page.
- Each page has its own number of columns. The background, theme, icon and code are the whole dashboard's, and so is the limit of 120 widgets.
- Each page has its own address, to open a tablet on it. In kiosk mode the tabs stay.
- [Synced](#sync-with-a-homey-dashboard) with a Homey dashboard, the pages' columns come one after another there.

### Moving between dashboards
<img src="docs/web/nav.webp" alt="A web dashboard in a browser window with the side pane kept open on its left, listing the dashboards" width="100%">

The button at the left of the bar opens a side pane with your dashboards, under the front page's sections. It floats over the widgets until you pick one or tap outside it. On a window at least 1000 px wide, **Keep open** at the bottom of the pane keeps it beside them, and it stays open as you change dashboards. **All dashboards**, the front page, is the pane's first row, and on a dashboard the home button beside the pane's button goes straight back to it.

**Customize this list** at the bottom of the pane chooses what this browser lists: hide a dashboard, a whole section or All dashboards, and drag them into the order you want. Each browser has its own list, so a hallway tablet can show just three dashboards. Hidden dashboards stay on the front page, and new ones appear in the pane by themselves.

<img src="docs/web/front.webp" alt="The web dashboards front page in a browser window: seven dashboards as cards, and the widgets you can add" width="100%">

The front page lists the dashboards; the pen reorders, duplicates and deletes them. On a touch screen, drag a dashboard by its grip (⠿).

**Add section**, under the dashboards, makes a heading of your own to group them under, such as *Rooms* or *Wall tablets*. Type its name, drag dashboards into it, then press **Done**. The pen also renames, moves and deletes sections; a deleted section's dashboards stay. Tap a section's heading to fold it away, and again to open it: each browser remembers its own.

**Web dashboard settings**, at the bottom of the [side pane](#moving-between-dashboards) or the sliders beside the pen, has its tabs in two groups. **All browsers:** **Header**, your own name and icon in place of Widgetkeeper's (the sign-in screens keep Widgetkeeper's), [Sync](#sync-with-a-homey-dashboard) and the [backup](#backup). **This browser:** **Screen** (light or dark, **Keep screen on**, **Dim**, **Dim at set times**), **Kiosk** (**Rotate dashboards**, **Go back after a while**) and **Sign-in** (**Sign out**).

- **Dim at set times:** a second level between two times, by the device's clock. The Flow card *Dim the web dashboards* sets a level too, on every browser or on those showing a dashboard with a [Popups](docs/widgets/popups.md) widget of that screen name. It lasts until another Flow, a moved slider, or the set times next start or end.
- **Rotate dashboards:** tick two or more dashboards and how many seconds each shows (at least 10). A touch pauses it for a minute, and it waits while a dialog, a popup or the editor is open.
- **Go back after a while:** after 1 to 120 minutes without a touch, the page returns to the dashboard you pick, or All dashboards. Rotate decides while it's on, and a dashboard with a code, the editor or a dialog holds the page where it is.

### Screens and browsers
Each browser signs in with a code of its own, backed by its own Homey API key:

1. Under **Configure → Web dashboards → Screens and browsers**, tap **Add a screen or browser**.
2. In the Homey web app (**Settings → API Keys**), make a key with **Devices**, **Control Apps** (under **Apps**) and what the [API key](#api-key) table lists for your widgets, and paste it. Homey lets a key open an app's pages only with **Control Apps**: without it the page says Homey turned the key down.
3. Type the code you get, such as `K7QM-3XPA`, on the page, or open its address or QR code on the screen (handy for one you can't type on, such as a cast Nest Hub).

**Opens on** sends a screen straight to one dashboard. **Remove** stops a code; for a lost device, also delete its key in the Homey web app. You can also paste an API key on the page instead of using a code. A screen marked **Needs a new code** can't open the page with its old key or password: tap **New code**.

### Sync with a Homey dashboard
**Sync** in a dashboard's editor links it to a dashboard in the Homey app, or makes a new one, and keeps the two the same, both ways: on demand, when it's opened and every night (the time is in the side pane's **Web dashboard settings**).

- The first sync copies the side you pick. After that, changes on either side reach the other; when the same thing was changed differently on both, the side you picked wins.
- Homey's own widgets, such as light groups and device tiles, stay on Homey and don't show on the web.
- It needs a personal [API key](#api-key) with the **Homey** permission in the app settings, and to set it up, in the browser too.

### Code
Give a dashboard a [Keypad](docs/widgets/keypad.md) code (the lock in its editor), and leaving or editing it asks for the code, so a wall tablet stays on its dashboard. It guards the screen, not your Homey.

### Away from home
**Remote access** under **Configure** adds a second address through Homey's cloud: `https://<your Homey's id>.connect.athom.com/app/com.thomassidor.widgetkeeper/settings/dashboard.html`. It's encrypted, so it's also the one to use at home on a network you don't fully trust.

### Password
You can set a password under **Web dashboards → Away from home**, which every browser is asked for once, on top of its code. If you forget it, the Flow card **Remove the web dashboards password** removes it.

### Backup
In the side pane's **Web dashboard settings**, **Download backup** and **Restore backup** save and bring back the dashboards you tick, with their widgets, settings, tile names and the [Widget Builder](docs/widgets/custom.md) designs they show (with their ready-mades and Flow inputs). A design that's still on your Homey is replaced by the file's, also where other dashboards show it. Flow inputs' values, Notes' texts and Days Since's counters aren't included.

### Widgets from other apps
*Add widget* also lists your other apps' widgets. They need a key with the **Homey** permission and run sealed off from the page; *Trust this widget* runs one as on Homey, and *Size as on Homey* scales one made for a phone's width.

### Web dashboards' key
- Every browser's key needs **Control Apps** (under **Apps**): Homey doesn't let a key reach an app's own pages without it. It also lets the key change other apps' settings, so keep the key to that screen.
- A widget that changes something needs that permission in the browser's key too (see [API key](#api-key)), and switching devices needs **Devices**. Reading needs nothing extra.
- The Smart Stack and widgets from other apps need **Homey**.
- The home address is plain HTTP, so the key crosses your network unencrypted. On a network you don't fully trust, use the [away from home](#away-from-home) address. Give each screen its own key, so a lost one can be revoked alone.

Turning web dashboards off keeps them on your Homey.

## Dashboard examples
**Home**
<img src="docs/showcase/home.webp" alt="A home dashboard with Widgetkeeper widgets on a tablet" width="100%">

**Energy**
<img src="docs/showcase/energy.webp" alt="An energy dashboard with Widgetkeeper widgets on a tablet" width="100%">

**Security**
<img src="docs/showcase/security.webp" alt="A security dashboard with Widgetkeeper widgets on a tablet" width="100%">

**Climate**
<img src="docs/showcase/climate.webp" alt="A climate dashboard with Widgetkeeper widgets on a tablet" width="100%">

**Living room**
<img src="docs/showcase/livingroom.webp" alt="A living room dashboard with Widgetkeeper widgets on a tablet" width="100%">

**Garden** (light mode)
<img src="docs/showcase/garden.webp" alt="A garden dashboard with Widgetkeeper widgets on a tablet, in Homey's light mode" width="100%">

**Kitchen**
<img src="docs/showcase/kitchen.webp" alt="A kitchen dashboard with Widgetkeeper widgets on a tablet" width="100%">

## Colour style
Every widget with a coloured state has a **Colour style** setting: *Muted* is the calmer look, *Vivid* the stronger one, and a colour you pick in the widget follows it. Weather Forecast has a *Vivid* of its own, which puts the card on a gradient for the current weather.

<a name="device-names"></a>
## Names
If your device names say more than the device, such as *Ceiling lamp | Kitchen*, choose under **Apps → Widgetkeeper → Configure → Names** which part every widget shows: the full name (the default), the part before or after a separator you type, the last word, or the name without its room (*Kitchen ceiling lamp* in the Kitchen shows as *Ceiling lamp*).

Under **Apply to**, tick what it shortens: **Devices** (ticked unless you untick it), **Rooms** (the room names on Light Controls, Lights by Room, Curtains, Room Health, Value Matrix and Value Board) and **Flows** (the names on Flow Buttons). *Without the room name* only shortens device names.

The page shows a few of your own names as they'll look. Lists in widget settings, Flow tokens and [names typed on tiles](#tile-names) or buttons stay as they are.

## Time format
Every widget that shows a time (the Clock, the charts' axes, the price strips, Timers' end times, *since 18:17* …) shows it in 24 or 12 hours as you choose under **Apps → Widgetkeeper → Configure → Time format**. *Automatic* (the default) follows the language of the phone or browser that shows the dashboard. Open widgets change at once.

## Temperature
Every widget shows temperatures in °C or °F as you choose under **Apps → Widgetkeeper → Configure → Temperature**. *Automatic* (the default) follows your Homey's units. A sensor that reports in the other unit is converted too, and temperatures you type in a widget's settings (Room Health's range, Value Matrix's and Combined Value's OK range, a chart's threshold or scale) are in the unit you chose. Open widgets change at once.

## Appearance
In light mode, the tiles of the transparent widgets (Light Controls, Lights by Room, Device Quick Actions, Device Values …) have a soft shadow like Homey's own tiles. To turn it off for every widget, untick **Shadows under tiles** under **Apps → Widgetkeeper → Configure → Appearance**. Open widgets change at once. Dark mode has no shadow.

## Tile names
<img src="docs/clips/rename.webp" alt="Rename tiles: the setting turned on, names typed on two Light Controls tiles, and the setting turned off again with the names kept" width="358">

Give a tile a name of your own, such as *Sofa corner*, instead of the device's or room's name, in any widget with a **Rename tiles** setting:

1. Edit the widget, turn on **Rename tiles** and save.
2. Leave the dashboard's edit mode and type the names on the tiles.
3. Edit the widget again and turn **Rename tiles** off.

The names stay with the right tiles when you rename or reorder devices.

## API key
Homey doesn't let apps change variables, start flows, read dashboards or start Moods on their own. For those, create a key in the Homey web app under **Settings → API Keys**, tick the permissions below for the widgets you use, and paste it under **Apps → Widgetkeeper → Configure**. The key stays on your Homey, and that page says what it may do once it's saved.

| What | Permission to tick | Scope |
|---|---|---|
| Variables and Variable Presets: changing a value | **Variables** (View Variables isn't enough) | `homey.logic` |
| Flow Buttons | **Start Flows** | `homey.flow.start` |
| Keypad: a button with a Flow | **Start Flows** | `homey.flow.start` |
| Keypad: a button that sets a variable | **Variables** | `homey.logic` |
| Media's buttons: a flow | **Start Flows** | `homey.flow.start` |
| Media's buttons: the speaker's own actions, such as *Set source to TV*, and its app's | **Flows** (Start Flows isn't enough) | `homey.flow` |
| Widget Builder: a component that starts a Flow | **Start Flows** | `homey.flow.start` |
| Widget Builder: a component that sets a variable | **Variables** | `homey.logic` |
| Moods | **Set Moods** | `homey.mood.set` |
| Light Controls' Room's Moods: starting a Mood | **Set Moods** | `homey.mood.set` |
| Lights by Room: starting a Mood | **Set Moods** | `homey.mood.set` |
| Thermostat Presets on a Homey dashboard: finding their buttons for the Flow cards | **Homey** | `homey` |
| Smart Stack: reading the dashboard | **Homey** (it allows everything, but there's no permission for dashboards alone) | `homey` |
| Web dashboards: [syncing with a Homey dashboard](#sync-with-a-homey-dashboard) | **Homey** | `homey` |

Ticking a group's first box (**Flows**, **Moods**, **Homey**) includes the boxes under it. Everything else needs no key: the widgets read devices, Insights, variables, flows and Moods with Widgetkeeper's own permissions.

## Languages
English, Dutch, German, French, Italian, Swedish, Norwegian, Spanish, Danish, Russian, Polish, Korean and Arabic, following Homey's language.

## Installation
Install Widgetkeeper from the [Homey App Store](https://homey.app/a/com.thomassidor.widgetkeeper/). The [test version](https://homey.app/a/com.thomassidor.widgetkeeper/test/) has the next version's widgets before they go live. To install it from source with the Homey CLI, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Troubleshooting
If a widget doesn't work as expected, open **Apps → Widgetkeeper → Configure** in the Homey app: its **Diagnostics** report has a device's full details once you pick it, and no passwords, API keys or camera addresses. Include it when you [open an issue](https://github.com/thomassidor/widgetkeeper/issues).

## Related projects
More free Homey apps by the same maker, for the same home.

<table>
<tr>
<td width="96"><a href="https://panelkeeper.thomassidor.com/"><img src="docs/related/panelkeeper-icon.svg" width="80" alt="Panelkeeper"></a></td>
<td><b><a href="https://panelkeeper.thomassidor.com/">Panelkeeper</a></b>: Self-hosted management for wall-mounted tablets: set a tablet up once, then run it from a web page and from Homey, without a cloud service.<br><i>Put your web dashboard on a wall tablet. Panelkeeper keeps it there, with a night schedule, and makes the tablet a Homey device with a motion sensor.</i></td>
</tr>
<tr>
<td width="96"><a href="https://lightkeeper.thomassidor.com/"><img src="docs/related/lightkeeper-icon.png" width="80" alt="Lightkeeper"></a></td>
<td><b><a href="https://lightkeeper.thomassidor.com/">Lightkeeper</a></b>: Control any lights from any remote, put them on a timer, and let them follow the colour of the day, without building a single Flow.<br><i>Lightkeeper decides how the lights behave; Widgetkeeper's light tiles and shortcuts put them on your dashboard.</i></td>
</tr>
<tr>
<td width="96"><a href="https://homey.app/a/com.thomassidor.affalddk/"><img src="docs/related/affalddk-icon.png" width="80" alt="Affald DK"></a></td>
<td><b><a href="https://homey.app/a/com.thomassidor.affalddk/">Affald DK</a></b>: Waste pickup days for your Danish address in Homey: on your dashboard, in Flows and in Insights, for 93 municipalities.<br><i>Its bin-day widgets sit next to Widgetkeeper's on the same dashboard.</i></td>
</tr>
</table>

## Changelog
See [CHANGELOG.md](CHANGELOG.md).

## License
[MIT](LICENSE)

Most of the icons in the icon settings are from [Lucide](https://lucide.dev) (ISC, some MIT; [licence](widgets/spacer/public/icons.LICENSE.txt)).
