# Changelog

All notable changes to Widgetkeeper. The version numbers match the Homey app version.

## 1.7.0

### Web dashboards: several pages in one dashboard
- **Pages:** a web dashboard can now hold several pages, such as Home, Energy and Cameras on a wall tablet, and you switch between them with the tabs at the top or a swipe. Nothing loads again: a page you come back to is there at once, with its values up to date (EdP's request).
- Add, name, order and remove pages under the bar in the editor. A page can start empty or as a copy of another dashboard, and a widget can move to another page. The dashboards you have stay as they are.
- Each page has its own address, and backup, restore, duplicate and the sync with a Homey dashboard keep the pages.
- A web dashboard can hold 120 widgets, up from 60.

### Popups: a large size, and live video that's easier to find
- **Large:** the *Show* and *Ask* cards have a new size between normal and full screen: about 85% of a web dashboard's page, with the dashboard still in sight around it (EdP's request). Your Flows keep working as they are.
- **Live video** was easy to miss: the choice between images and live video now comes right after the picture, and the picture list says which cameras can play it.
- **Fixed:** at the normal size, live video stayed invisible when the camera had no snapshot, or until its first one arrived.

## 1.6.1

Fixes from a review of the whole app.

### Live updates
- **Fixed:** after Homey or a device's app restarted, a widget could show a device's changes only every 5 minutes until the app was restarted. The app now checks every minute and follows the device again by itself.
- **Fixed:** seven widgets that failed to load on a busy Homey stayed on the error; they now try again by themselves.

### Tapping and controls
- **Fixed:** a light turned off right after its bar was dragged stays off.
- **Fixed:** *Device Quick Actions*, *Group Quick Action* and *Adaptive Shortcuts* never switch something else than the tile shows, when the device's quick action was changed meanwhile.
- **Fixed:** changing several of a thermostat's or air conditioner's settings quickly sends them all.
- **Fixed:** in **Media**, right after switching speaker, the controls could act on another speaker than the one shown.
- **Fixed:** tapping the bar where a moving curtain happens to be now stops it there; it was ignored before.
- **Fixed:** the **Keypad** lights no button from a device that's unavailable, and follows a change made elsewhere right after a press.
- **Fixed:** a room with an unavailable light or curtain is judged by the others.
- Two fingers no longer start a long press, and no value shows as *-0*.

### Calendar
- Up to ten calendars in one widget instead of five, each in its own colour (Matthias_Konenberg's request).
- **Fixed:** the choices of the widget's settings and of *A Calendar event starts* had no names.
- **Fixed:** moved, cancelled, added and last occurrences of repeating events, in calendars that only name their time zone.
- *Hide past events* also hides reminders without an end once their time has passed, and *Up next* says *Now* for a second event that's on.
- Flows started by events catch up, by up to 10 minutes, when the calendar couldn't be read for a while.

### Charts
- **Fixed:** a value logged for an hour or a day stays in that hour or day in every chart, and live values no longer count for more than logged ones in an average.
- **Chart · Ranking** compares W with kW. A value in quite another unit is listed last, without a dot.
- **Chart · Totals** no longer counts some use twice after a meter's daily reset, and the hour that comes twice in autumn is priced by both its prices.

### Energy, weather, Clock and Value Board
- **Energy Price Strip:** tomorrow's colours are right from the moment its prices are known.
- **Electricity Overview** keeps showing your use when Homey is busy.
- **Clock:** its weather follows the app's temperature unit (°F), and the date stays in Homey's language when the weather can't be read.
- **Weather Forecast:** the hours follow a changed time format at once.
- **Value Board:** presence, and a person, vehicle or pet seen by a camera, show as motion, no longer as a red alarm.

### Cameras and popups
- **Ring cameras:** live view now asks for the video the way Homey's own camera view does, and gives a battery camera 30 seconds to wake up. It hasn't been tried on a real Ring camera, so please say in #46 whether it works.
- **Fixed:** a camera's picture comes back by itself after the camera's app restarted.
- **Fixed:** *Ask a question in a popup* with a slow picture could end as an error before anyone answered.
- A picture address, calendar or JSON feed with a user name and password in it works, and the address is never logged.

### Widget Builder
- **Brightness, volume and curtains are typed in per cent** in a Stepper, Slider or Choice.
- A shape's opacity goes down to 0, for an invisible area to tap.
- **Fixed:** changes could be lost when opening another design, closing the tab or after a failed save, and a design changed in another browser was overwritten. It now asks.
- **Fixed:** a detached ready-made keeps its device, and *Make it standard* keeps a Default that shows another design.
- **Fixed:** the Thermostat Presets ready-made in °F. If you use °F, add it again.
- **JSON feeds:** a slow feed no longer holds up the widget, a failed one says so, and its headers, such as an API key, are never sent to another site. If you change a feed's address to another site, type them in again. *Read a Widget Builder JSON feed again* now fails in the Flow when the feed can't be read.

### Web dashboards
- **Fixed:** two browsers, or a browser and a sync with a Homey dashboard, no longer undo each other's changes. When both changed the same widget, the page asks.
- **Fixed:** an app update could bring back a widget you had deleted from a synced dashboard.
- **Fixed:** a wall tablet that couldn't load the page tries again by itself.
- A screen whose key can't open the page says what to do. Setting up a sync now needs a full-access key in that browser.
- **Fixed:** a dashboard already at its limit of 60 widgets says so when another is added, instead of leaving one out.

### Smart Stack
- **Fixed:** a page that didn't load comes back by itself, a Flow for a widget the stack doesn't have no longer moves it, and a swipe right after it moved by itself counts.

### Also
- **Safari 15 (older iPads):** circles in the Widget Builder, Room Health's icons and the web dashboards' front page show as they should.
- **Days Since, Flow Tiles, Notes and popups:** a very long name (60 characters or more) could lose its counter, tile, note or screen.
- The *custom colour* Flow cards can be saved with the colour left empty.
- **Memory:** the app uses a little less, and having many web dashboards no longer slows down each widget and list that reads them.

## 1.6.0

### New widget: Device Panel
- **Every button of one device in a card,** as on its page in the Homey app: a robot vacuum's *Clean all rooms*, *Pause* and *Dock*, a TV's power, mute and volume, with the device's own quick action first. A tap presses a button and it lights up for a moment; an on/off button stays lit while the device is on.
- Under the name, the device's state (*Docked*, *Charging*) and its battery. **Show options** adds the device's lists, such as a vacuum's cleaning mode or suction power, and the alarms that are on (*Water tank empty*) show along the bottom.
- **Choose buttons:** turn it on and tap the buttons and options to leave out. The choice is kept for that widget on every screen.
- **Layout:** Standard, or Compact with the name and state on one line and the buttons as icons. 3, 4 or 5 buttons per row, colour, colour style and Rename tiles. [How it works](docs/widgets/devicepanel.md).

### New widget: Calendar
- **Up to five iCal calendars in one widget,** each in its own colour: a Google or iCloud calendar's secret address, Outlook's published calendar, the school's or the bin collection's `webcal://` link. The app reads them every 15 minutes, so the addresses stay on your Homey.
- **Five views:** Month (a dot per calendar on each day; tap a day for its events), Week, List (the coming days, with day headings or the date beside), Up next (what's on now with the time left, then two more) and Month with titles, a wall calendar for a wide web dashboard.
- Tap an event for its time, place and description, whose meeting links open in the Homey app's browser. Repeating, moved and cancelled events and other time zones follow the calendar. Hide past events, show location, week start and week numbers.
- **Flow cards:** *A Calendar event starts* (at its start or up to a day before), *A Calendar event ends* and *A Calendar event is on now*, each by calendar and words in the title, such as `bins`. [How it works](docs/widgets/calendar.md).

### New widget: Moods
- **Your rooms' Homey Moods as buttons,** as the favourite Moods on Homey's own dashboards: a card per room, or a compact row per room whose Moods scroll sideways. One tap starts a Mood. Pick up to four rooms, or none for every room with Moods. Starting a Mood needs an [API key](README.md#api-key) with **Set Moods**. [How it works](docs/widgets/moods.md).

### Widget Builder
- **JSON feeds:** values from any JSON address, such as a weather station, departures or your own server, read by your Homey and shared by every widget. Pick a value from the feed's tree, show a list from it in a **List**, or repeat a ready-made of your own per item with a **Repeater**, over a list's items or an object's entries. Headers such as an API key are kept as secrets, and Flow cards read a feed again and start when one changes. [How it works](docs/widgets/custom.md#show-values-from-a-json-feed).
- **How a context comes in:** Fade, Slide up, Zoom, Ripple or At once, then a highlight if you like (Pulse, Ripple or Flash) in one of the palette's colours, or *Keep glowing* for as long as it shows. *Play* in the Overview and over a context's canvas shows it.
- **A context for a set time:** *Shows* can be 5 seconds to 5 minutes from when its trigger starts, like a notification, then the widget goes back even if the trigger still holds. In the Overview each context is now one card, its settings along the foot.
- **Fixed:** a tall design ran under a context aware card's names in the Overview, and a second *Play* did nothing.

### Weather Forecast
- **Show the current weather:** the current hour's icon and temperature big on the left, with today's high and low, and the coming hours beside it.

### Lights by Room
- **The room's colours:** a row of colours and a row of whites that colour every light in the room at once (*Show the room's colours*, on).
- **Also on closed rooms:** the Moods, and the room's colours, can show under every room, a tap away without opening it.
- A tap a little above a room's bar now dims the room instead of opening it, and a light's bar fills its whole row.
- **Fixed:** with the Warm palette, one light could ring three colours at once, here and in Light Controls; only the nearest is ringed now.

### Device Values
- **Widen the last tile** works at 3 per row too, and a long second value is cut short instead of running off the tile.

### Web dashboards
- **Kiosk mode by tapping:** tap an empty spot five times quickly to go into kiosk mode, and again to leave it. `?softkiosk=1` starts in kiosk mode; `?kiosk=1` still can't be left.
- **Fixed:** a key made as the screen steps said signed in to *Homey didn't accept this key*: Homey wants **Control Apps** too, besides Devices. The steps say so, and a key without it is refused with that reason.
- **Fixed:** *Add widget* with Cameras opened a device picker at once; Camera 1 to 6 are picked as on Homey.
- A page in full screen reloads its widgets after an app update, as it can't reload itself without leaving full screen.

### Memory
- **Fixed:** Homey could stop the app (*Memory Warning Limit Reached*) while a Device Values setting was being typed in, and when web dashboards with cameras were left open. The app uses less memory throughout, a large calendar much less, and camera pictures sent through the app are limited, with each camera tried directly again every 5 minutes.

## 1.5.3

### Weather Forecast
- **Time span:** 36 hours as before, or 2, 3, 5, 7 or 9 days. It's hour by hour for about 2½ days, then in columns of 6 hours.
- A wide widget shows more hours, where it used to stop at 18 columns.

### Cameras
- **Open live view in full screen, on web dashboards:** with this setting on, a tap on a camera goes straight to full screen, and a tap there ends live view. A browser that can't do it, such as an iPhone's, opens live view in the widget as before.

### Web dashboards
- **Open pages follow a changed dashboard:** a change saved in one browser shows on the tablets and screens that have the dashboard open. Only the widgets that changed or moved reload.
- **Scale:** add `?scale=0.8` to the address to draw a dashboard's widgets smaller, so more fits on the screen, or `?scale=1.25` to draw them larger.
- **Fixed:** *Done* could take several presses to leave the editor after changing a widget's settings.

### Widget Builder
- **Show a widget in a context** has seven more widgets: Adaptive Shortcuts, Batteries, Dashboard Shortcuts (web dashboards only), Keypad, Lights by Room, Value Board and Web Page.

## 1.5.2

### Widget Builder
- **Show a widget in a context:** a context, or the Default, can show a whole widget instead of components: one of your own designs, linked so a change to it shows here too (*Detach a copy* to change it here only), one of Widgetkeeper's widgets with its own settings, or, on web dashboards only, another app's widget. A context showing another app's widget is skipped on Homey's own dashboards, as the Homey app can't show it there. [How it works](docs/widgets/custom.md#show-a-widget-in-a-context).
- **Pickers** for Flows, variables and pictures tick the current choice, say when nothing is found and work with the arrow keys.
- **Fixed:** a Chart's tap actions were dropped on save, and a Calculated value couldn't get any.
- **Fixed:** on iOS a context aware widget whose Default is empty could stay as a loading placeholder.
- **Fixed:** a Post-it changed to a tile took its paper colour as its text colour.

### Older iPads (Safari 15)
- **Fixed:** on iPadOS 15 and other Safari before 16.2, tinted tiles came out transparent or black, and the Energy Price Strip's bars black, across nearly every widget and the web dashboards. They now get the same colours drawn another way; newer browsers look as before. Thanks to @mknuts for reporting it (#31).
- **Fixed:** the rename field of Sensor Alarms, Activity Dots and Locks and Doors had no border there.

### Adaptive Shortcuts
- **Fixed:** after *Forget what it learnt*, a device used before could come back in its old place.
- Opening the app settings no longer starts learning on a Homey without the widget.

### Web dashboards
- **Restoring a backup** brings each Widget Builder design whole, with all its ready-mades and Flow inputs, or skips it. A restore may take up to two minutes, and a save that gets no answer is sent again before it counts as failed.

## 1.5.1

### Cameras
- **Full screen from live view, on web dashboards:** a button beside *Live* fills the screen with the camera. The button or a tap on the picture goes back to the dashboard, still live. It isn't shown where the browser can't do it, such as on an iPhone, nor on Homey's own dashboards. Thanks to Drako74 for asking.
- **Show camera names:** turn it off if your cameras already write their name or the time in the picture. Thanks to Drako74 for asking.
- **Fixed:** the camera icon no longer stays over the live video of a camera without a snapshot.

### Widget Builder
- **HTML component:** paste your own HTML, CSS or SVG, animations included, and combine it with the other components. Scripts don't run, so a snippet can't reach your dashboard, your API key or Homey. Thanks to Daniel_Fille for asking.

### Web dashboards
- **Backup** now includes the Widget Builder designs the dashboards show, with their ready-mades and Flow inputs. Restoring replaces a design that's still there with the file's.

## 1.5.0

### New widget: Adaptive Shortcuts
- **Quick-action buttons that pick themselves:** the devices you usually use around this time of day, on weekdays or weekends. There's nothing to set up: the app learns from every change of a device's quick action on your Homey (the Homey app, a wall switch, a Flow, a widget). Several devices changing at once, as a Flow or a scene does, isn't learnt. Until there are a few days to go on, it shows the most recently used.
- **Under each name** it says why the button is there (*Usually now*, *Often*, *12 min ago*) or its state; untick *Show the reason and state* for the name alone.
- **A calm order:** a device that stays keeps its place, and nothing moves for two minutes after a touch. Devices you pick are pinned first.
- 3, 6 or 9 tiles, square or pill, single, double or long press (for every tile, or only locks and garage doors), colour and colour style. What it learns stays on your Homey: *Forget what it learnt* is under **Configure → Adaptive Shortcuts**.

### Widget Builder: context aware widgets
- **A widget that changes with what's going on:** the TV's remote while the TV is on, the garage door while it's open, your usual tiles the rest of the time. Up to eight contexts, each with a layout of its own, and a Default. **New widget** asks which kind to make, and **Make it context aware** turns a widget you already have into one.
- **Triggers:** any device's value, a variable, a Flow input or a calculated value, several of them if you like, and how long the context stays after its trigger stops.
- **When several are met:** the first only, or the first two, top and bottom or side by side. The height is fixed or fits what's shown.
- **The Overview** shows every context in order, and **Try it** switches each one on to see what the widget would show.

### Cameras
- **A battery camera's battery** beside its name: yellow below 20 %, red below 10 % or when the camera reports a low battery. The Battery setting is *Only when low* (the default), *Always* or *Off*, with or without the percentage. Thanks to Rick_Jensen for asking.

### Group Quick Action
- **Tile style:** *Compact* gives the tile the background of Device Quick Actions' compact tiles in dark mode; *Pill* is as before.
- An unavailable device always gets the command, as its last known state may be old.

### Web dashboards
- **Sections are easier to find:** *Add section* is on the front page itself and at the top of edit mode. Tap a section's heading to fold it away; each browser remembers its own.
- On a touch screen, a dashboard is dragged by its grip, so a swipe scrolls the page.
- **Done no longer hangs** when a save gets no answer: it leaves after 5 seconds at most, and a save that fails says so.

### Fixes
- **Electricity Overview and the charts on iPadOS 15:** the coming prices are no longer hidden behind a black box, and Chart · Gauge's track and levels show. Thanks to @mknuts for reporting it (#31).
- **Widget Builder:** on a web dashboard, a button that sets a Flow input no longer asks for a key that may control devices.

## 1.4.3

### Widget Builder
- **The normal widgets, ready-made:** 31 of the app's widgets as one of their own tiles or rows, under the Ready-made tab by Add widget's groups, built from components at the widget's size, layout and words. Each asks first for what it shows (a device, a few devices, a variable, a Flow, a camera, a dashboard) and fills in the rest, to change or take apart.
- **Alignment guides:** lines show where a moved, resized or nudged component lines up with the others and with its container's edges and middle, and it snaps there, a selection of several as one. Turn them off with **Snap guides** in the View tab (Shift+S).
- **Groups:** Group ties components together, at the top or inside a container: a tap picks the whole group, a drag moves it and its frame resizes it; tap again for one alone. It no longer wraps them in a container.
- **Grids no longer push:** components on a grid may overlap, so a move, resize, paste or align leaves the others where they are.
- **The Widget Builder's page:** smaller cards, two to a row on a phone, and an edit mode (the pen) to drag your designs into order, duplicate and delete them. *Import design* at the top.
- **Also:** the ribbon stays on top while each column scrolls on its own, and a tap on the space around the design deselects everything.

### Batteries
- **A Title setting** for the heading; empty shows *Batteries*.

## 1.4.2

### Widget Builder
- **Open a web address:** a button action of its own, for an http or https address. On a web dashboard it opens in this window, so a home-screen web app stays one window, or in a new tab; in the Homey app, in its browser. Thanks to Daniel_Fille for asking.
- **Fixes:** a duplicated design's texts, rules, actions and pages follow the copy's own calculated values and widget states. Calculated values, widget states and Lists work inside a linked ready-made and a Repeater's copies, each copy its own. A tap in a sorted Repeater no longer fails with *No such part* after the order changed. A button that sets a Flow input needs no API key on the web dashboards. A read-only variable is refused. A ready-made that a Repeater repeats can't be deleted from under it. A tap vibrates as it lands, a stepper on each tap. The clock's tick redraws only what shows the time.

### Batteries
- **Fill to the level works in Vivid too,** as a strong fill with text that reads on both sides of the fill's edge.
- An unavailable device is never coloured as fine; a low level it last reported keeps its colour.

### Web Page
- **A page of your own can open another web dashboard:** with *Let the page be tapped* on, the page's script posts a message with the dashboard's address and the widget opens it as Dashboard Shortcuts does, so a start page of your own can be the menu for your dashboards. On web dashboards only. Thanks to Daniel_Fille for asking.

## 1.4.1

### New: Batteries
- **Every picked device's battery in one tile,** lowest first: a grid of cells with the level, a battery filled to it and the name. Red below 10 % and yellow below 20 % (both settings), green when fine. A device that only reports a low-battery alarm shows *Low* or *OK*. 2, 3 or 4 per row, Rename tiles, Muted or Vivid, and the unavailable mark. **Fill to the level** (Muted) washes each cell's colour in from the left as far as its battery. Thanks to Drako74 for asking.

### Widget Builder
- **A ribbon of editing tools,** with Home, Arrange, View and Design tabs, the same commands on a right click and in a **?** sheet: copy, cut and paste (also between designs), copy and paste a look, select several (Shift-tap, a selection box, Ctrl+A) and move them together, align, space evenly, make the same size, group and ungroup, bring forward and send back, lock and hide, Alt-drag a copy, Shift-drag straight, Ctrl-drag without snapping, distances with Alt, zoom from 25 to 300 % with Fit, outlines, **Try a value** in the Rules tab, **Replace device**, and export and import a design as code or a file. The top bar is folded into the ribbon.
- **A finer grid:** 12 columns of 16 px rows, with the old cells drawn as guides. Designs made before look the same.
- **Colour by value:** a shape, text, icon, bar or arc can blend its colour along a value's range, from a low colour through an optional middle one to a high one.
- **Rectangle, Circle and Line** are components of their own.
- **Also:** a Median calculated value; a text can show its device's room, or how long since a Flow input was set; a Repeater can take every device with a capability, sorted by its value; a List's items coloured by rules on their own values; Switch, Icon and List can show the device's own icon.

### Notes
- **Format with Markdown:** **bold**, *italic*, ~~struck~~, `code`, headings, lists and quotes. On for Notes placed from now on; one placed before stays plain until you tick it.

## 1.4.0

### New: Widget Builder
- **Design a widget of your own** from parts and place it on any Homey dashboard or web dashboard. You build it on the web dashboards: open **Widget Builder** from the side pane or the banner on the front page. The builder shows your design at its real size with its live values; drag components in, move and resize them, and see it stretched over one, two or three columns. Changes are saved as you go, with Undo and Redo.
- **Components:** ready-made tiles that look like the normal widgets (a value, two values, a chart, a gauge, a level, a status, a slider, a trend, a clock), and the primitives they're made of: texts that hold values (`{1} open`, the time, *8 min. ago*), icons, shapes, pictures, sparklines and charts over any time span, arcs, bars, rings, segmented bars and donuts, lists of devices, calculated values (a sum, an average, a formula, a change over a day), switches, buttons, sliders, steppers, choices and variables. Containers hold components of their own as a tile, a pill or a background, freely placed or on pages switched with tabs.
- **Buttons do several things in order:** set a device value or a variable, start a Flow, open a web dashboard, or set a widget state, optionally after a second tap or a hold. Any component can do things when tapped.
- **Rules:** a component changes colour or icon, or hides, by its own value or another one: a dot that turns red while the front door is unlocked, a tile that turns orange over 2,000 W.
- **Designs for any device** take their device from the widget's settings where they're placed, and a **Repeater** shows a ready-made of your own once for each of several devices. Your own ready-mades stay linked: a change shows wherever they're used.
- **Flow inputs:** texts, numbers, yes/no, colours and icons your Flows set by name, which any setting with a ⚡ can follow (a text, a colour, an icon, whether something shows, a container's page), per device if you like, cleared after an hour or at midnight. Flow cards to set and clear them, a condition, and triggers for a button tapped and a choice made.
- On a Homey dashboard, add the **Widget Builder** widget and pick the design. Starting a Flow or setting a variable needs the API key.

### New: Group Quick Action
- **One tile that switches several devices at once,** such as every light in a room or every lock, with a dot per device and a switch that shows on, off or mixed. A tap while any is on turns them all off; while all are off, all on. Locks, garage doors and speakers are worded as such (*1 of 3 unlocked*). Activate with a single, double or long press; Muted or Vivid in any colour.

### Custom colours from Flows
- **A colour of your own,** not only the twelve: new Flow cards for Device Values, Flow Buttons, Notes and Flow Tiles take a typed `#F00`, `#FF0000` or `rgb()` (tags work), drawn tinted in Muted and solid in Vivid, with text by contrast. The Widget Builder's colour inputs take them too.
- **White and Black** on every colour card.

### Smart Stack
- **Tabs instead of dots:** the page's icon and name, the name only or the icon only, in a strip above or below the pages.

### Web dashboards
- **Every app setting in Settings:** each card of the app settings page as a tab in the web dashboards' Settings, with a full-access key. What could lock you out (turning web dashboards off, Remote access from away) stays on the app settings page.

### And also
- **Media:** one of its buttons can sit beside ⋯, one tap away, such as a power button. Thanks to Ray_S for asking.
- **Decimals:** Device Values (per tile), Sparklines (per tile), Combined Value and Value Matrix (per column) have a Decimals setting: Automatic as before, or 0, 1 or 2, so a sensor no longer shows 56.0 %.

## 1.3.2

### Temperature: °C or °F
- **Choose the unit every widget shows temperatures in** under **Configure → Temperature**: *Automatic* (the default) follows your Homey's units, so a Homey set to imperial now shows °F; or pick Celsius or Fahrenheit. Device Values, Sparklines and the charts, Value Matrix, Combined Value, Value Board, Insights Heatmap, Room Health, Thermostat Presets and Weather Forecast all follow it, and open widgets change at once. A sensor that reports in the other unit is converted too, so Combined Value now counts °F and °C sensors together.
- **The temperatures you type in widget settings are in that unit too:** Room Health's range (64–75 °F by default in Fahrenheit; a range end of 45 or less is still read as °C, so a widget that kept 18 and 24 keeps 18–24 °C), Value Matrix's and Combined Value's OK range, and a chart's threshold or scale. If you typed a °C threshold in one of those and your Homey is set to imperial, type it again in °F. Wind and rain stay in m/s and mm. Thanks to Martin_Martinez for asking.

### Light mode: tile shadows
- **The shadow under the tiles is no longer cut off** along the widget's bottom edge, where grey corners showed (#20).

## 1.3.1

### Combined Value
- **Rename tiles:** give each device a name of your own, such as *Emma* instead of *Kids sensor*. Turn on **Rename tiles**, and the list under the tile shows a field for each device; the names are then used everywhere the widget names a device: the line under the name, the chart and the list.

### Light mode: tile shadows
- **The tiles of transparent widgets now have the soft shadow of Homey's own tiles** in light mode (Light Controls, Lights by Room, Device Values, Quick Actions and the others whose tiles sit on the dashboard), so they no longer look flat beside them. Prefer flat tiles? Turn it off under **Configure → Appearance**; every widget follows at once. Thanks to @saschaeggi for reporting it (#20).

### Room Health
- **A temperature sensor that reports °F** was scored against the °C ranges (71 °F as 71 °C), so every room showed red. It's now converted to °C first.

## 1.3.0

### New: Flow Tiles
- **Tiles your Flows write:** Device Values' tiles, each set by Flow cards instead of a device: a text, or a number in your screen's format with units and decimals, a second line, an icon, a colour and a fill from the left, like a battery level. Tiles are on named boards, so every Flow Tiles widget showing a board shows its tiles, on every screen.
- **Tap a tile** to start a Flow: the trigger *Flow Tile … on … was tapped*, for one tile, a board's or any. Only tiles a Flow listens to can be tapped, and they light up on a tap unless you turn it off.
- Show only some tiles in the order you type them, or sort them by name; 1, 2 or 3 per row, compact or pill, Muted or Vivid, and optionally when each changed. Also a Smart Stack page.

### New: Combined Value
- **One value of several devices as one:** the average temperature of every room, the house's total power, the lowest battery or the highest CO₂, large on one full-width tile, with the lowest to the highest under its name. A chart shows each device against the others (a dot on a shared scale, or for a sum each device's share), or leave it out. Pick no devices to count every device with the value. Compact or pill tile, and a colour if you like.
- **OK range:** type `18–24`, `<1000` or `>20`, and the tile turns orange when the value is outside it (red when it's far outside), with an orange or red dot for each device outside it. Show the **number outside the OK range** to see how many batteries are low, named worst first.
- **Tap for every device:** a tap opens each device's value under the tile, sorted, the ones outside the range marked.
- **Median**, besides the average. A device that reports the value in other units than the others is left out of the sum or average, and the tile says so. Also a Smart Stack page.

### New: Value Board
- **Every value of the devices you pick in one widget,** grouped by room or by device, so a house's readings don't take a dozen Device Values widgets: readings only, or everything including switches and set temperatures.
- **As tiles** (a tile per group, its values in a grid of 2, 3 or 4 per row) or **compact** (a line of values per group; tap a value for its name).
- **What needs a look stands out by itself:** a low battery, an open contact, an alarm or high CO₂. Fine values can go green, and rooms and devices can be renamed.

### Popups: full screen and live cameras on web dashboards
- **Live video in a popup:** the Show and Ask cards can show a camera's live video on a web dashboard instead of images, with images until it starts and if it can't play.
- **Full screen:** these cards also have a new Size, so a Flow can fill the page with a camera, such as when the doorbell rings. Your Flows keep working as they are, with images at the usual size.

### Cameras
- **Pick a camera to be always live:** it plays by itself when the dashboard opens and fills the widget, and it reconnects if the stream drops. Tap it to see the other cameras: it comes back after a minute. Where live video can't play, such as away from home without a VPN, it stays on snapshots.
- **Battery cameras: refresh up to every 12 hours.** From 5 minutes up the app keeps each camera's last picture, so opening a dashboard shows it and doesn't wake the camera; a new one is only asked for when it's due.
- **Only by Flow**, with the Flow card *Refresh a camera's picture*: you decide when a camera wakes, such as at sunrise and sunset. It works with no dashboard open, and the tile shows when its picture is from.

### More icons
- **155 more icons, 201 in all,** in every icon setting and on the Flow Tiles card. The list opens with the 46 you know; type to find the others by name, in your language.

### Better pickers
- **Search by words,** in any order, ignoring capitals and accents, in every list of devices and values: *temp kitchen* finds the kitchen's temperatures. Rows whose words start with what you typed come first, and Spot 2 comes before Spot 10.
- **See what you're picking:** a value's row shows its room, its current reading and a glyph for the kind of value.
- **Lists say why they're empty,** such as *Pick a device first* or *No speakers found*, and a very long list stops at 100 rows and asks you to keep typing.
- **In the web dashboards' editor** the current choice is marked, and the arrow keys, Enter and Escape work.

### Devices that drop off
- **A device Homey calls unavailable no longer looks live.** Its tile is dimmed with a small **!** in the corner, in Device Values, Sparklines, Value Board, Device Quick Actions, Sensor Alarms, Light Controls, Lights by Room, Curtains, Locks and Doors, Room Health and Thermostat Presets; Value Matrix greys its row and Activity Dots draws its dot as a ring.
- **Its old reading doesn't count:** Combined Value, Room Health and Value Matrix leave it out of their averages and sums. Locks and Doors never says *All locked* while a lock is unavailable, and Sensor Alarms says *Unavailable* rather than *No alarm*; an alarm or open door it last reported stays shown.
- **A deleted device keeps its name** in Device Values and Sparklines, so you can see which one went.

### Quicker to recover
- **Widgets try again** 5, 15 and 30 seconds after a failed read, rather than showing the error for up to 5 minutes.
- **Widgets read again when you come back** to a dashboard hidden for 30 seconds or more.
- **Web dashboards update themselves:** an open page, such as a wall tablet's, reloads after the app is updated. It waits while someone is editing or a dialog is open, and doesn't reload in the browser's full screen, which a reload would leave.

### Web dashboards by themselves
- **Rotate dashboards:** a browser goes through the dashboards you tick, every so many seconds. A touch pauses it for a minute.
- **Dim at set times,** and the Flow card *Dim the web dashboards*, for every browser or one screen name.

### Web dashboards: a side pane
- **Your dashboards in a side pane,** from the button at the top left, under the front page's sections, also in full screen. It floats over the widgets, or stays open beside them on a wide screen, in the editors too, so a dashboard is laid out at the width it's seen at. All dashboards is its first row, and a home button beside the pane's button goes back there.
- **Customize this list:** hide dashboards, sections and All dashboards, and drag them into this browser's own order, which Rotate follows. The pane can take the dashboard's background tint, and its foot (Customize, Keep open and Settings) folds away.
- **Web dashboard settings from any view,** at the pane's foot or beside the front page's pen, in tabs: All browsers (Header, Sync, Backup) and This browser (Screen, Kiosk, Sign-in).
- **Go back after a while:** after 1 to 120 minutes without a touch, a browser returns to the dashboard you pick, or All dashboards. A dashboard with a code, the editor and dialogs hold it.

### Web dashboards: your own look
- **Your home's name and icon** in the header and the browser's title, the same in every browser, and an icon for each dashboard if you like: one of the 201 icons or a picture of your own. It shows in the side pane, on the front page and by the dashboard's title.
- **A background colour of your own,** beside the preset tints.
- **Widget background:** a slider per dashboard that blends the widgets into the backdrop, so a white chart doesn't stand out on a tinted one. Turned low, a thin line keeps the tiles' edges; nothing changes until you move it.

### Web dashboards' editor
- **Add widget has a search and groups,** in place of one long list.
- **Undo:** removing or moving a widget, deleting a dashboard or removing a column with widgets in it offers Undo for 8 seconds.
- **Editing loses no work:** a failed save stays up with Try again and Discard, and Done waits for the saves. Changed settings take a second tap to throw away, and a new widget that's cancelled is gone.
- The resize handle is a round grip, which no longer reads as a scrollbar.

### Settings made alike across the widgets
- **Time format for the whole app:** 24 or 12 hours (or Automatic, the phone's or browser's language) under **Apps → Widgetkeeper → Configure → Time format**, for every widget that shows a time: now also the charts' axes and tapped times, the Electricity Overview and Energy Price Strip, the Weather Forecast's hours, the Heatmap, Daily Profile and Timers' end times. It replaces the Time format setting of the Clock, Cameras, Locks and Doors, Pollen and UV and Activity Dots: a widget set to 24 or 12 hours there now follows the app's, so set it once on that page.
- **Names for rooms and Flows too:** the app setting that shortens device names (now **Names**, under **Apps → Widgetkeeper → Configure**) can also shorten room names and Flow names on Flow Buttons: tick them under **Apply to**. Only device names are ticked until you change it, so nothing changes by itself.
- **Rename tiles** in Value Board (its rooms and devices) and Activity Dots (each sensor).
- **Flow Buttons: activate with a double or long press**, as Device Quick Actions, so a stray tap can't start a Flow.
- **Green when fine** in Value Matrix (on, as before; off leaves a value inside its range plain) and Combined Value (off; on colours the tile green inside the OK range).
- Light Controls, Lights by Room, Curtains, Thermostat Presets, Variable Presets and Variables now vibrate on a tap that changes something, as the other widgets that act.
- **Widen the last tile** in Curtains, Device Quick Actions, Device Values and Sensor Alarms: at 2 per row, the last of an odd number of tiles fills the row.
- **Chart height:** small, normal or tall in Chart · Basic, Totals, Scatter (XY), Daily Profile, Min/Max, Stacked and Lines, for a chart two columns wide.
- **Legend above, below or hidden** in Chart · Daily Profile, Totals, Min/Max, Scatter (XY), Ranking and Gauge too.
- **A colour for Sparklines**, and for the Energy Price Strip's bars when *Colour by price level* is off.
- **Smooth chart lines** in Chart · Stacked (areas) and Sparklines; the numbers stay exact.
- **Electricity Overview: any colour for the usage history**, not only Neutral or Purple.
- **Settings in one order** across the widgets: rename first, then what to show, the layout and display options, colour and colour style, then each tile's settings. Nothing you've set changes.
- The same words for the same settings: *Smooth chart lines* everywhere, *Tiles per row* (Flow Buttons, Dashboard Shortcuts, Variables; everywhere its options from the fewest), each button's *Name* (Keypad, Variable Presets), *Colour* (Variable Presets), *Layout* (Weather Forecast), and grey last in Activity Dots' colours.

## 1.2.1

### Cameras
- **A widget can be added with only Camera 1 to 6:** Homey wouldn't save one with no device picked, even with those filled in, and cameras that aren't on its device list (Synology's) left nothing to pick. The Devices list is gone from the Homey app's settings and Camera 1 to 6 now come first. Widgets already on your dashboards keep their cameras until you fill in any of Camera 1 to 6: from then on they show only those, so that's also how to change or remove a camera. Web dashboards keep their device list, with the same rule.

### Charts
- Chart · Lines, Stacked, Ranking and Timeline: give each value a name of your own. Chart · Basic, Lines and Stacked: the legend can be hidden.

## 1.2.0

### New: Device names
- **Show only part of each device's name**, such as the part before `|` (*Ceiling lamp | Kitchen* becomes *Ceiling lamp*), the last word, or the name without its room (*Kitchen ceiling lamp* in the Kitchen becomes *Ceiling lamp*): **Apps → Widgetkeeper → Configure → Device names**. Widget settings, Flows and names typed on tiles stay as they are.

### Web dashboards
- **Sign-in codes:** sign a wall tablet, phone, computer or Nest Hub in with a short code or QR code instead of an API key, each with a key of its own (**Screens and browsers** in the app settings, with the steps to make the key). **Opens on** sends each screen straight to a dashboard of its own. The page asks for the code first, with the API key behind *Use an API key instead*; **Forget the key** is now **Sign out**.
- The app settings' Web dashboards card reads in the order you set it up: the address, screens and browsers, then away from home with the password. Setting or changing the password keeps your screens signed in.
- **Sync with a Homey dashboard:** link a web dashboard to one in the Homey app (**Sync** in its editor), and the two stay the same, both ways: on demand, when it's opened and every night at a time you set. You pick which side wins a conflict; Homey's own widgets stay on Homey, and both sides are backed up before each sync. It needs a personal API key with the **Homey** permission.
- **A live preview** beside a widget's settings while you edit it.
- **Copy a widget** to another dashboard, or the same one, with its settings, devices and tile names: the copy button on its bar in the editor.
- **Kiosk browsers:** add `?kiosk=1` to a dashboard's address for a browser such as Fully Kiosk that fills the screen itself: the dashboard's bar is left out.

### Charts
- **Charts is now Chart · Basic**, beside the other chart widgets in Homey's list. Its first setting reads *One value*, *Two values, stacked* or *Two values on one chart*. Widgets already on your dashboards stay as they are.
- **Any time span:** a number and a unit, up to two years, or whole days, weeks, months or years: today, this month and the two before, or with *Leave out the current period* yesterday or last week. Charts set up before keep their span.
- Each chart widget shows its key numbers at the top; tap the chart for any point's.
- **Apps' own logged numbers** as values too, such as Better Logic's number variables.

### Sparklines
- **Any time span**, as Chart · Basic: a number and a unit up to two years, or whole days, weeks, months or years. Sparklines set up before keep their span.

### New chart widgets
- **Chart · Totals:** how much a value went up per hour, day or month, like the Energy tab, beside the period before if you like. Any meter, rain gauge or counter, including ones that start again each month or year. **Or what it cost:** each hour's kWh at that hour's electricity price in Homey Energy, with your tariffs and taxes.
- **Chart · Scatter (XY):** one value against another, a dot an hour, with a trend line: does the heat pump work harder when it's colder?
- **Chart · Daily Profile:** today's line over the usual day (the last 7 or 3 days) and its spread: is today unusual?
- **Chart · Gauge:** one value now on a bar or a dial, such as a room's CO₂ or a battery, green to red by level if you like, with its range today as a thin band beside it.
- **Chart · Lines:** up to six values as lines on one chart, such as every room's temperature, with a second scale on the right for a different kind of value.
- **Chart · Min/Max:** each day's low to high as a bar, with its average: how cold the nights, how warm the afternoons.
- **Chart · Ranking:** one value across up to eight devices, sorted: each room's temperature now and its range today.
- **Chart · Timeline:** when was it on, open or moving? A row per value over the day; a number can be a row too, on above or below a threshold. On/off history starts the first time the widget shows it.
- **Chart · Stacked:** who uses the power? Up to six values stacked over time, the rest of a total (such as the main meter) as Other. Values below zero, such as solar, stack downwards.

### Colours
- **Six more colours** wherever you pick one: teal, cyan, indigo, pink, brown and grey, in Muted and Vivid. The Flow cards that colour a Device Values tile, a Flow Button or a note offer them too.

### Cameras
- **Synology Surveillance Station's cameras, and any other camera missing from the device list:** the new Camera 1 to 6 settings list every device with a snapshot or video, whatever kind of device it calls itself (Synology's call themselves sensors). They show after the cameras picked in the device list.
- **Live view** can be turned off, so a tap never opens a stream or expands a camera.
- Away from home, a camera that can't go live now says *Live view needs your home network or a VPN.* instead of *Live view failed*: the video goes straight to the Homey, which Homey's cloud doesn't carry.

### Device Quick Actions
- **Tiles per row:** 3 as before, or 2 for wider tiles with room for longer names.
- **Pill tiles**, as Device Values has: the icon beside the name, with the state (*On*, *Locked*, *Playing* …) under it. **Tile style** in the widget's settings.

### Sensor Alarms
- **Tiles per row:** 2 as before, or 3.

### Updates
- **New features on Homey's Timeline:** after an update with new features, one line on Homey's Timeline says what's new. Turn it off under **Configure → Updates**.

### Fixes
- **Older Homey Pro (2016–2019):** Sparklines, the chart widgets and Heatmap list a device's values again, and the Electricity Overview no longer fails on every request where the Homey has no dynamic prices.
- A busy Homey no longer shows devices as missing while a dashboard loads, and stopping the app writes everything still pending first.

## 1.1.2

### Charts
- **Today and yesterday on one chart:** the two values on one chart can now be today and yesterday, each drawn by its time of day, so a day's use (water, energy) can be compared with the day before. Until now the second one always took the first one's time span, so the same value as today and yesterday showed today twice. Thanks to SunBeech for reporting it.
- **This and last week, month and year:** six new time spans, each a whole calendar week (from Monday), month or year. This one runs up to now, the last one shows its average at the top. Bars are a day each over a week or a month, a month each over a year. On one chart, this and last week (or month, or year) can be compared, as today and yesterday can. Thanks to SunBeech for the idea.
- **Legend below the chart:** the new Legend setting puts each chart's name and units under its chart instead of above it. Thanks to SunBeech for the idea.
- **Averages without stray decimals:** an average and a tapped point or bar keep three digits, so a meter that reports two decimals shows 1,304 W, not 1,304.48 W. The value now is shown as Homey reports it.

### Keypad
- **The state's colour across the whole widget:** the new Background setting's *State colour* fills the Keypad with the ticked button's colour, so even a small one shows from across the room whether the alarm is armed. A light tint, stronger with Vivid; Plain (as before) is the default. Thanks to Daniel_Fille for the idea.

### Lights by Room
- **Rename tiles:** give a room and each light in it a name of your own, as in Light Controls. Turn the setting on, and every room opens with a text field on the room and on each of its lights: type the name you want, or leave it empty to keep its own name, then turn the setting off again. Thanks to ChrisG for the idea.

### Sparklines
- **This and last week, month and year:** the same six time spans as Charts.
- **Highs and lows without stray decimals:** they keep three digits, so a meter that reports two decimals shows ↑12,273, not ↑12,273.24. The value on top is shown as Homey reports it.

## 1.1.1

### Web Page
- **A site that can't be shown says so:** many sites don't allow being shown inside another page, and on an iPhone the widget stayed plain white. It now says the site doesn't allow it, and an http:// page reached over https:// (away from home) says why it can't be shown.

### Charts
- **One scale for both:** two values on one chart can share the scale on the left, so they compare directly, such as the temperature inside and out. By Stefan Schweiger ([#14](https://github.com/thomassidor/widgetkeeper/pull/14)).

### Light Controls and Lights by Room
- A room's brightness counts only its dimmable lights that are on. Lights that only switch on and off used to count as 100 %, so one light at 30 % with three switches on showed 83 %; now it's 30 %. While only switches are on, the room shows no percentage.
- **Room brightness:** the average of those lights, or the brightest one.

## 1.1.0

### New: Pollen and UV
- Today's pollen at your Homey's location, a row per type with a bar from low to very high, and the day's UV peak and when it comes. Pick any of alder, birch, olive, grass, mugwort and ragweed.
- Detailed adds the grains per m³ and the next three days. Pollen forecasts cover Europe; elsewhere it shows the UV only.

### New: Web Page
- Any web page on the dashboard, drawn at the width and height you set and scaled to fill the widget at any size, so a page made in a fixed size has no white borders on a phone and isn't cut off on a tablet.
- Links never open, and taps are ignored unless you let the page be tapped, so a swipe still scrolls the dashboard.
- Up to four buttons under the page switch between addresses, such as a map's zoom levels. `{lat}` and `{lon}` in an address become the Homey's location. It can reload every few minutes, for a screen that's always on.

### New: Popups
- **Flow cards:** show a message for a number of seconds or minutes, or ask a question with one or two buttons of your own (Yes and No, Open and Ignore, or just Got it), in front of everything on a web dashboard or on the phones and tablets with a Popups widget. The first answer from any screen closes the question everywhere and goes back to the Flow as the tags Answer, Button (its text) and Answered (no answer in time). A picture can come along: a camera, refreshed while it's open, a picture address, or an image tag such as a doorbell's snapshot. A third card closes them early.
- **Sound:** a popup can open with a chime, a doorbell or an alert, where the browser allows it (a web dashboard once it has been tapped).
- **Popups widget:** blank itself, with a Countdown setting for a message's bar running down (off, as the Homey app's browser window doesn't close by itself); on a Homey dashboard it opens the popups sent to that name in the Homey app's built-in browser, as a widget can't draw over the dashboard. On a web dashboard it lets the same name reach that dashboard too. Put it at the bottom of a dashboard, so it doesn't push other widgets down.

### New: Lights by Room
- Every room's lights on a card: the room's own icon from Homey, its name and how many lights are on (*2 of 3 on · 55%*), a switch for the whole room and a bar that dims every light in it. Pick the lights in the settings; rooms follow the Homey's zones.
- Tap a room's name to open it: the room's Moods, then a row per light with its brightness. A tap on a light's colour dot opens its colours and whites. Rooms start closed, and several can be open.

### New: Keypad
- Up to three buttons behind a code, each starting a Flow or setting the device or variable the widget shows: arm the alarm, unlock a door, allow TV time. The state shows beside the buttons; a list or yes/no state with no buttons set up gets a button per value.
- **Codes** of 3 to 6 digits are made on the app settings page, under *Keypad codes*, and never stored as typed; changing one asks for the current code, and adding another one of the codes already made. Five wrong codes in a row lock it for 30 seconds, doubling up to 15 minutes; ten in a row of any codes lock them all. With *Any code*, every code works and its name comes along to your Flows.
- **Show the keypad** only when a button needs it, or always, as on a phone's lock screen.
- **Flow cards:** *A Keypad button was tapped by [code]*, with the code's name, the button and the keypad as tags, and *A wrong code was typed on a Keypad*.
- **Web dashboards:** a dashboard can ask for a Keypad code before its editor opens or the page leaves it, so a wall tablet stays on its dashboard.

### Web dashboards
- **Wide widgets:** a widget can span two or more columns, such as a floor plan, a camera or a chart. Drag the handle on its right edge in edit mode, or set its Width in its settings. Each column it covers keeps its own widgets above and below it. Kept in duplicates and backups. The front page's miniatures show them across their columns.
- **Column width:** each dashboard's columns can be Narrow (a phone's width, as on a Homey dashboard), Normal, Wide, or Fit to window, where they share the window's width. In the editor's bar.
- **Other apps' widgets, sized as on Homey:** *Size as on Homey* in such a widget's settings lays it out at a phone's width and scales it to fill the column. A widget made for that width, such as one with a picture as wide as the widget, then has the same height as on a Homey dashboard.
- **Other apps' widgets' heights:** a widget that sets its height as a percentage of its width now gets that shape, as on Homey, and one that sets no height no longer becomes 0 px high.
- **Sections on the front page:** group the dashboards under headings of your own. In the front page's edit mode, Add section, type its name, and drag dashboards into it, or make one there with its own New dashboard; ↑ ↓ move a section, and deleting one keeps its dashboards. Kept in duplicates and backups.
- **Password:** changing or removing the web dashboards password now asks for the current one. A forgotten password is removed with the Flow card *Remove the web dashboards password*.
- **Switching devices takes a key that may:** a browser's API key now needs permission to control devices to switch lights, open locks and the like through the widgets. A key without it still shows them.
- **At home the address isn't encrypted:** the key screen says so, and that the Remote access address is.

### Charts and Sparklines
- **Today and Yesterday** as time spans: a calendar day in the phone's own time. Today shows the whole day, 00–24, with the line up to now; Yesterday ends at midnight, and Charts' header shows the day's average.

### Days Since
- **Show:** only the counters that are amber and red, or only red, so counters due every month or so don't take room until they're due. A counter not started yet, or one just tapped, still shows; with none due it says *Nothing due.*
- **Smart Stack:** Days Since can now be one of a stack's pages; it used to be left out, so a stack of it and one other widget showed a single page with no dots ([#9](https://github.com/thomassidor/widgetkeeper/issues/9)).

### Device Quick Actions
- **Activate with:** a double or a long press, so a stray tap can't unlock a door. A double press turns the tile red and asks *Tap again* for 3 seconds; a long press fills the tile while you hold it. For every tile, or only locks and garage doors. By Stefan Schweiger ([#8](https://github.com/thomassidor/widgetkeeper/issues/8)).

### Media
- **Eight buttons:** up to eight speaker actions or flows behind ⋯, up from four.

### Notes
- **Long text on more lines:** the tile can show all of a long note, on as many lines as it needs, and keeps the line breaks you type; it grows with the text. Pick *Show on more lines* under Long text.

### Spacer
- At least 16 px high: at 0 px the iPhone app kept showing a loading indicator in its place. A spacer set to 0 is now 16 px.

### Thermostat Presets
- **Flow cards:** *Run [button]* sets the thermostat as a tap on that button does; the condition *[button] is active* says whether the thermostat matches it, as when the widget lights it; and the trigger *[button] was tapped* starts a Flow once a tap's settings reached the thermostat, with the thermostat and the button's text as tags, also for *Any button*. Each card picks a button of a widget on one of your dashboards and follows its settings; buttons on Homey's own dashboards are listed with an API key that has the Homey permission.

### App settings
- **Tidier:** API key, Keypad codes, Web dashboards and Diagnostics are each a card folded to one line that says where it stands, such as *A key is saved* or *On · home and away · password set*; tap one to open it. Fields open only when needed (Add code, Replace key, Change password), and the API key's permissions are a short list, each feature beside the box to tick.

### Lighter on the Homey
- The Insights Heatmap's recorded on/off history (when motion or a door was seen) moved out of the app settings into the app's own storage, and is saved only when it changes, not every minute.
- A Media widget switched to another speaker no longer reads every Flow card on each refresh, and large one-off reads, such as every device for a settings list, are let go after a while.
- Smart Stack pages that aren't on screen pause Media's progress, Timers' countdown and Sparklines' scrolling.
- Open popups keep at most 16 MB of pictures together, and Timers keeps the timers of at most 100 widgets.
- The diagnostics no longer repeat a failed price day on every refresh, and show the Node.js version the app runs on.

## 1.0.3

### Web dashboards
- **Keep screen on:** a switch in the front page's Settings keeps this browser's screen from sleeping while the page is open, for a wall tablet. It uses the browser's screen lock where it has one (over HTTPS, such as the away from home address), and a silent video elsewhere.
- **Dim:** a slider in the front page's Settings darkens the whole page in this browser, as if the screen were turned down, for a wall tablet at night.

### Light Controls
- **Widen the last tile:** with an odd number of tiles, the last one fills the row, such as a room's lights grouped into one tile.

### Clock, Locks and Doors, Activity Dots, Cameras
- **Time format:** show times in 24 or 12 hours, whatever the language of the phone or browser. Automatic (the default) follows that language, as before.

## 1.0.2

### Thermostat Presets
- **Controls:** tap the name for power, the target temperature (− and +) and every mode, fan or swing setting of the device, in the widget's place. A ✕ goes back, and it closes by itself after 30 seconds.
- A lit preset without a temperature (such as *Heat*) shows the device's setpoint under the name: *Set to 21°*.
- **Title:** show your own name in place of the device's.
- **Value beside the name:** pick any device value, such as the room temperature or the aircon's own target temperature, to show live at the top right of the widget.

### Insights Heatmap
- **Title:** show your own name in place of the device's.

### Curtains
- Curtains reversed in the device's own settings no longer show a blue tile when closed.

### Media
- With the volume as − and +, shuffle and repeat stay next to play when the widget is wide enough, and move to the ⋯ menu only when the row has no room.
- **Tap the album art** to switch between the Large and Compact layouts. Each screen remembers its choice, and *Tap the album art to switch layout* turns it off.

### Web dashboards
- **Backup:** choose which dashboards to download, and which to restore from a file. A restore replaces only the dashboards you tick; the others stay as they are.
- In the front page's edit mode, the icons on a dashboard's card sit on the widget count's line, so long names aren't cut off.
- **Remote access:** use the web dashboards away from home, through Homey's cloud. Turn it on under *Apps → Widgetkeeper → Configure*, which then shows the address. Off by default.

### Value Matrix
- Empty cells have a finer, evenly spaced hatching.

## 1.0.1

### Web dashboards
- **Backup:** under Settings in the front page's edit mode, save every web dashboard in one file (the layouts, the widgets and their settings, the front page and the names typed on tiles), and restore such a file, replacing all web dashboards after a second tap.
- **Duplicate:** in the front page's edit mode, each dashboard has a copy button. The copy comes right after the original, with the names typed on its tiles.
- **Delete** a dashboard from the front page's edit mode too, with a second tap.
- The front page's edit mode has **Settings** in its bar, with the backup and Forget the key.

### Curtains
- Curtains that stop at exactly 0 % or 100 % no longer stay on *Opening…* or *Closing…* (and blue) when their motor doesn't report that it stopped. Two users' curtains did.

## 1.0.0

### New names
- Four widgets have clearer names: Price Badge is now **Energy Price Strip**, Thermostat Shortcuts is now **Thermostat Presets**, Sensor Dots is now **Activity Dots**, and Flow Variables is now **Variables**. Widgets already on a dashboard keep working and keep their settings.

### New: Variable Presets
- One Logic variable with two to four buttons, each setting it to a value you pick: *Home*, *Away* and *Night* for a house mode, two setpoints, or Yes and No. It looks like Thermostat Presets: the button whose value the variable has lights up, and when none does, the header says what it is now.
- Pick the variable first: each button's value then offers Yes and No, or takes the number or text you type. A label can replace the value on the button. The lit button takes the colour you pick (blue by default), and the header can have a title and an icon of its own.
- Changing the variable needs an API key with the Variables permission, as Variables does.

### New: Notes
- A short message on the dashboard: one line of text on a tile, or a Post-it note stuck on the dashboard, tilted with a folded corner, in handwriting (up to three lines). A user asked for a single text line for small messages.
- Type the message in the widget's settings, or let a Flow write it: *Write [text] on the note [name]* (also in a colour) and *Clear the note [name]*. Every Notes widget with that name shows it at once, on every screen. It can show a Logic text variable instead.
- Settings for the alignment, the text size, an icon and the colour; long text on the tile is cut off or scrolls.

### New: Spacer
- An empty widget of the height you set in pixels, to line up widgets across a dashboard's columns at the top or the bottom. It's transparent in light and dark mode, and can go on web dashboards too.

### New: Charts
- One chart, two stacked, or two values on one chart with a scale each, of any value that Homey logs in Insights, drawn like Electricity Overview's charts: a line with an area, a line, or bars, over 1 hour to 7 days, in the colour you pick.
- The value now sits at the top in the chart's colour (this can be turned off). Tap a chart to see the value at that moment.
- The scale fits the values (so a room's 19–23 °C doesn't look flat) or starts at zero. Below zero can be drawn in yellow, as Electricity Overview draws solar export.

### New: Days Since
- Counters for the things you do every so often: the plants watered *6 days* ago, the vacuum filter changed *3 months* ago, the sheets *2 weeks*. Up to eight per widget, each with a name and an icon.
- A list on one card: each counter's bar fills up towards the day it's due, with the days or weeks left under the time. It turns amber, then red, the number of days you set after it was last done, and then says how long it's overdue. Tap a row when it's done: it starts again from *Today*, with Undo for a few seconds.
- The counters are kept on Homey by name: every widget and screen with the same counter shows the same one.
- Flow cards: *Reset [counter]*, *Set [counter] to [days] days ago*, the trigger *[counter] became overdue* (even with no dashboard open) and the condition *[counter] is overdue*, both also for any counter.

### New: Room Health
- The indoor climate of the whole house on one card: pick your temperature, humidity, CO₂, radon, PM2.5, PM10 and VOC sensors, and each Homey room shows its worst value large, its name and an icon or a bar per value, lined up from room to room: grey while it's comfortable, yellow to red the further it's outside, with the room's tile tinted to match. *Green when fine* tints a room green while everything is comfortable.
- Tap a room to step through its other readings; the name then says which one it is.
- The comfortable ranges are settings, with defaults from the WHO's guidelines where there are any (18–24 °C, 30–60 % humidity, CO₂ up to 1000 ppm, radon up to 100 Bq/m³ …). A room with only some of the sensors uses what it has.

### New: Dashboard Shortcuts (web dashboards)
- Your other web dashboards as buttons, each with a round icon in the colour and icon you pick; a tap opens that dashboard. The one you're on is ringed, so the same widget can go on every dashboard as a menu.
- Up to eight dashboards in 1 or 2 columns, with *Colour style* and *Rename tiles*. Only web dashboards offer it: on a Homey dashboard there's nothing to link to.

### New: Value Matrix
- Any devices against any values in one table: pick the devices and up to six values (temperature, humidity, CO₂, power, battery: any number), and each room (or each device) gets a row with a cell per value. A cell is green (OK) inside the value's range, orange (Warning) outside it and red (Alert) far outside, and striped where a room doesn't have that value. A legend explains the colours.
- Type each column's range as `18–24`, `<1000` or `>10`. Left empty, temperature, humidity, CO₂, radon, PM2.5, PM10 and VOC use Room Health's usual ranges.

### Name the tiles
- Every widget with device tiles has a new setting, *Rename tiles*: turn it on, and each tile shows a text field. Type the name you want, or leave it empty to keep the device's (or room's) own name, then turn the setting off again. Light Controls, Curtains, Device Quick Actions, Sensor Alarms, Room Health, Value Matrix, Device Values, Sparklines, Locks and Doors, Cameras, Variables and Dashboard Shortcuts have it.
- Light Controls and Curtains grouped by room get a name per room tile, so two widgets with a "Living room" group can be called "Sofa lights" and "Living room". Users with several groups in one room asked for it.
- The names belong to the widget: they stay with the right tiles when devices are renamed or reordered, and every screen showing the dashboard (and a Smart Stack page of it) gets them. Sensor Alarms' *Tile names* setting and Device Values' *Name* settings are gone: type those names on the tiles again.

### Colour style
- Every widget with a coloured state has a new setting, *Colour style*: *Muted* is the calmer look and *Vivid* the stronger one. Where a colour is mixed softly into a tile, such as a tile that's on, an alarm or a coloured note, Vivid fills it with Homey's darker shade of the colour, with white text. Lights take a darker shade of their own colour, the charts get a stronger area under their lines, and Weather Forecast has *Vivid* as a theme of its own *Colour style* setting (until now called *Colours*).
- In Device Values, Vivid fills percentage fills and the colours a Flow sets. A user found the default yellow looked like mustard and the orange looked brown.
- Thermostat Presets, Variable Presets, Insights Heatmap, Media and Activity Dots now use Homey's darker shade of their colour by default: the lit button, the heatmap's cells, the play button and the dots are calmer. *Vivid* shows them in the full, bright colour as before, and the heatmap's levels further apart.
- Days Since shows how close a counter is only on its bar by default, in a softer colour, and Room Health's icons and bars are softer too. Vivid shows both in full colour, and puts an overdue Days Since row on a solid block.
- Device Quick Actions, Variables, Curtains, Media and Timers have a new *Colour* setting for what was always blue: a tile that's on, a switch that's on, an open curtain, the play button and what's on, and a running timer.

### Curtains
- Blinds that are fully open at 50%, with 0% and 100% both closed: vertical slatted blinds, and blinds that only tilt, such as SwitchBot Blind Tilt (these can now be picked too). A tap opens them to 50% or closes them to the nearer end, and the slider sets how far they're open. The new setting *Blinds are fully open at* chooses: 100%, 50% only for blinds that only tilt (the default), or 50% for all.
- The tiles are as tall as Light Controls' again (they were 2 pixels taller), so the two line up side by side.
- A new setting, *Fully open or closed within*, sets how close to the end counts as open or closed (0 to 15 %, 5 % as before), for the tap, the state line and the tile's colour. A user's curtains stopped a few percent short.
- The hint of *Position 100% means closed* says to leave it off when the device's own invert setting already flips the position, as SwitchBot's does.

### Electricity Overview and Energy Price Strip
- 15-minute electricity prices, where Homey Energy has them: the price now is the current quarter's (it was the hour's average), the price chart steps every 15 minutes, and the lowest price is the cheapest quarter. The Energy Price Strip shows a bar per quarter. Markets with hourly prices look as before.
- Electricity Overview: a power meter that's deleted while the widget is open now shows as unavailable, instead of a line that stopped moving.

### Activity Dots and Sensor Alarms
- Presence sensors (such as the Aqara FP300) can be picked in Activity Dots: the dot lights up while someone is there, even sitting still, and the overlay says *Presence* or *No presence*. Sensor Alarms counts presence with motion and contact when *Count motion and contact as alarms* is on.
- Vibration sensors (such as the Aqara Vibration Sensor) can be picked in Activity Dots: the dot lights up while vibration is detected, and the overlay says *Vibration* or *No vibration*. A user asked for it, to see all the security sensors in one place. Sensor Alarms still counts vibration as an alarm.

### Sparklines and Device Values
- Every battery tile shows the same battery icon. Some devices brought their own, so tiles side by side looked different.
- Device Values has a new setting, *Tile style*. *Pill* tiles look like Sensor Alarms' tiles, the icon beside the device name with the value under it. *Compact* is the default and looks as before.
- Device Values: a tile can show a second value of the same device, such as a room's humidity next to its temperature. Pick it under each tile with the new *– Second value* setting: it's shown small at the end of the name's row (in pill tiles, after the value), and the tile's colour still follows the first value.

### Light Controls
- A new colour palette, *Room's Moods*: the colour button shows the Homey Moods of the light's room (or of the room's tile, grouped by room) in place of the colours and whites, and a tap starts one. A room without Moods keeps the colours. Starting a Mood needs an API key that may start Moods. A user asked for it.
- A tile whose lights shine in different colours shows them all: the tile, the brightness bar and the colour button blend up to four colours. This covers Homey's own light groups (which showed the last colour set on the group, not what their lights show, for example after a Mood) and lights grouped by room.

### Cameras
- Live view tries the camera's other streams when one won't play, such as a 4K H.265 stream, which Homey can't stream to a dashboard: a Reolink camera's sub stream then plays instead. A user's camera showed only *Live view failed*.
- When every stream of a camera is H.265, the tile says so, and suggests setting the camera to H.264. A Reolink camera on a Home Hub or an NVR has only one stream.
- Live view can stay on longer: the new setting *Live view stays on* picks 30 seconds, 1 minute, 5 minutes (as before) or *Until tapped*. Until tapped, live view also comes back when the screen wakes or the dashboard opens again. A user asked for it.
- A new *Layout* setting: with an odd number of cameras, the large one can go on top instead of at the bottom, or every camera can fill the width. A user asked for one large camera with two small ones under it.

### Media
- A large layout: the album art across the whole widget, with the track, the artist and the buttons below it in bigger text and sizes. A user asked for it to read the widget more easily. Pick it with the new *Layout* setting; the compact card stays the default.
- The buttons can also run the speaker app's own actions, such as Sonos (LocalAPI)'s *Scan the music library*, besides the speaker's actions and flows. A user asked for it. Only actions without settings of their own can be picked.

### Variables
- Set a lowest and highest number for the number variables: − and + stop there, and a typed number is kept within them. A user asked for 0 to 1 in steps of 0.05, for a percentage kept in a variable.
- Read only: the rows show each variable's name and value, with a dot and Yes/No instead of a switch, and nothing to tap. No API key is needed. A user wanted the rows for information only.
- Rows are named like every other widget's tiles, with *Rename tiles*, in place of a name setting per variable. Names given in those settings have to be typed on the rows again on Homey's dashboards, because the Homey app no longer hands them to the widget. Web dashboards keep them, and so does a Variables widget shown on a Smart Stack.

### Flow Buttons
- A new Flow card, **Set the button colour of [flow] to [colour]**, colours every button that starts that flow, in any Flow Buttons widget, such as green while an e-bike charges; **Default** gives the buttons their own colour again. A user asked for it, to see at a glance that a plug is still charging.

### Thermostat Presets
- In the settings, each button's mode, temperature and fan setting are indented under its power setting, so it's clear which button they belong to.

### Weather Forecast
- Fewer colour themes, each clearly different: *Weather background* is now called *Vivid*, and the theme that was called *Vivid* is now *Warm and cold*. *Tinted by temperature* and *Tinted by sky* are gone; a widget that used one now shows *Warm and cold* or *Vivid*.

### Locks and Doors
- An **Open** button for locks that can pull the latch: pick the capability that does it in the new setting *Open door button* (Homey has no standard one: Matter locks have *open_lock*, the Shelly Loqed app *open*). Each lock with it gets the button while *Allow unlocking and opening* is on. Tap it twice to open the door, so a stray tap can't. Users on the Homey Community asked for it.

### Web dashboards
- A widget's settings are easier to get an overview of. They were one long list of equal rows (Flow Buttons had 33). Now the dialog shows the widget's preview and what it does on top, then cards: the devices, the title with the general settings, and a card for each button, tile or column. A user found the old list impossible to get an overview of.
- Numbered groups such as Flow Buttons' eight buttons fold, and each one's header sums up what's set: the flow, the colour and the icon. Settings that only matter while a switch is on fade while it's off.
- Each setting has a control that fits it: a switch, colour swatches, segments for a short choice, a number with its unit, or a list.
- A background per dashboard, from calm tints (Default, Black or White, Slate, Ocean, Forest, Plum, Berry and Sand), each with a light and a dark shade so the theme still decides. Pick it with the editor's Background button; the front page's cards show it.
- A sun button in the front page's and a dashboard's bar switches between light and dark, in this browser only.
- Full screen hides the back link, the title and the pen, so only the dashboard is left.
- The front page has an edit mode behind the pen: drag the dashboards into order, hide the widgets under them, or forget the browser's key (which used to sit in the bar).
- Widgets from your other apps can go on web dashboards too: *Add widget* lists them under **Other apps**, with their own settings. They need a browser key with the **Homey** permission. They run sealed off from the page, so they can't read the browser's key; *Trust this widget* runs one that doesn't work that way as it would on a Homey dashboard.

### Other fixes
- Variables, Variable Presets, Flow Buttons, Media's buttons, Moods and the Smart Stack no longer say the API key wasn't accepted when Homey was only busy, and a good key saved at such a moment is no longer refused.

## 0.9.0

### New: Clock
- The time and the date in one tile, with the weather now (MET's icon and the temperature) and today's high and low. The weather is the Weather Forecast's, from MET Norway; turn it off with *Show the weather*.
- The time follows the phone or tablet's own setting (24 or 12 hours), the date Homey's language.

### New: Web dashboards
- Widgetkeeper widgets in any browser on your home network (a wall tablet, a computer, a TV), with the same settings and live updates as on a Homey dashboard. The address is in the app settings.
- Build the dashboards on the page itself: columns of widgets, moved and set up in place, in light, dark or automatic. Drag a widget by its bar to move it. They're kept on your Homey.
- Off until you turn them on in the app settings.
- The front page shows your dashboards as cards with a miniature of their widgets, and a card that steps through every widget with a short description.
- Choosing devices: a large picker with the devices grouped by room, room filters, search and Select all per room; the chosen devices are listed in order and can be dragged into a new order.
- The page asks for a Homey API key, which stays in that browser.
- Optionally also a password, set in the app settings, which every browser must enter after its key.

### New: Smart Stack
- Widgetkeeper widgets from another dashboard, one at a time in the space of one, like a Smart Stack on a phone. Set up a dashboard with the widgets to rotate, then pick it in the stack.
- It turns to the next widget every 30 seconds (or 10 s to 5 min, or never). Swipe or tap the dots to move by hand; it then holds still for a minute.
- Smart rotate brings a widget forward while something happens on it: the speaker plays, a timer runs, a camera sees someone, a sensor alarm goes off, or a door is open or unlocked.
- New Flow cards: *Bring a widget forward on Smart Stacks for … minutes* and *Return Smart Stacks to rotation*.
- The dots can sit below or above the widget, small or large.
- Needs a Homey API key in the app settings that may read dashboards.

### Price Badge
- A new look: the price now with its level, and the coming hours as small bars in their colours, with a dot over the cheapest. New setting, *Hours ahead*: 12, 24 or 36. Hours without a price yet stay empty.
- The *Show the next hour* and *Lowest price* settings are gone: the bars show both.

### Electricity prices
- Electricity Overview and Price Badge: dynamic prices now include the tariffs and taxes set up in Homey Energy, so they match Homey's own Energy tab. New setting, *Include tariffs and taxes* (on by default); turn it off to see the spot price.

### New: Curtains
- Curtains and blinds as tiles, two per row. Tap a tile to open or close it, the way curtains used to work in Homey. A label in the corner always says which it will do (**Open** or **Close**), so a half-open curtain never leaves you guessing.
- Tap while it moves to send it back the other way. The slider sets any position in between.
- The tile shows *Open*, *Closed*, *42% open* or *Opening…*, and while it moves, a mark shows where it's heading. Its icon opens and closes with the curtain.
- A half-open curtain goes to the nearer end, or, with a setting, the opposite way of its last move, like a one-button remote.
- New setting, *Position 100% means closed*, for curtains that count the other way round from Homey's standard (such as some SwitchBot curtains).
- Optional grouping by room: one tile moves all of a room's curtains.
- The line under the name can be hidden for lower tiles.

### New: Media
- One speaker as a card: album art, the track and artist, a progress line, previous, play and next, and mute.
- The volume moves at once on every tap, and a maximum volume setting stops it going too loud.
- Choose the volume as a slider on its own line, or as − and + buttons next to play.
- When the speaker plays from the TV or line-in, the card says so instead of showing old album art.
- Up to four buttons for the speaker's own actions, such as *Set source to TV*, or any flow. They sit behind **⋯**. Running a speaker action needs a Homey API key with permission to manage flows.
- Tap the speaker's name to switch to another speaker. Each screen remembers its choice; the speaker in the settings stays the default.
- Shuffle and repeat, and the progress line, are settings.
- Each button can have an icon.

### Tile names
- Device Values, Flow Variables and Flow Buttons: give each tile, row or button its own name with the new *– Name* setting under it.
- Sensor Alarms: a *Tile names* setting, one per line. Write `Device name = Tile name`, or just a name for the device in that position.

### Electricity Overview
- New setting, *Layout*: *Compact* makes the card about a quarter lower.

### Thermostat Shortcuts
- New setting, *Layout*: *Compact* puts the name and the current state on one line and makes the buttons one line high.

### Sparklines
- New spans: 2, 3 and 5 days.
- Power sparklines now show their history straight away, instead of starting empty each time the dashboard opens.

### Locks and Doors
- A calmer list: each device's state is green when it's secure and red when it isn't, and every button is the same grey.
- **Lock all** sits in the top line while the list is open.
- A lock that hasn't reported yet is never shown as locked.

### Cameras
- Cameras without snapshots, only a video stream (such as Aqara cameras), now show a still taken from the video, refreshed every minute or so.

### Flow Buttons
- 44 icons, each shown with a picture in the settings.

### Price Badge
- Every price shows its unit, and a lightning bolt in the price level's colour.
- A failed price read now shows an error, instead of saying there are no prices.

### Other fixes
- Device Values: a percentage fill and a Flow colour now use the same tint.
- Light Controls: picking a colour for a light that's off turns it on in that colour (a Hue light used to come on in its old colour).
- Timers: a quick tap on a timer that is just starting is no longer lost, and a failed change puts the timer back as it was.
- Flow Variables: a value you just changed is no longer overwritten by an older one.
- Numbered settings (*Tile 4*, *Button 2*) show their number on iOS.
- A short swipe across a tile or button no longer counts as a tap.

## 0.8.0

### New: Price Badge
- The electricity price now, the next hour's (with an arrow up or down) and the cheapest hour ahead, in one compact tile.
- The tile is green, yellow or red by where the price now sits among today's prices; this can be turned off.
- Pick whether to show the next hour, and the cheapest hour in the next 12 or 24 hours (or neither).
- Uses the Electricity Overview's prices from Homey Energy, and needs no meter. With a fixed price it shows that price.

### New: Timers
- Up to four preset buttons, each with its minutes and an optional name, such as *Eggs · 7 min*. Tap one to start the timer.
- The running timer takes the buttons' place, so the widget always takes the same space. It shows its time left and when it ends, filling down as it runs. Tap it to pause or resume, **+1** adds a minute, **✕** cancels and brings the buttons back.
- When it runs out it turns red and the screen beeps for a minute (can be turned off); tap it to dismiss.
- The timer runs on your Homey: every screen showing the dashboard sees the same one, and it keeps going when the app restarts.
- New Flow card **A timer finished**, with the timer's name and minutes, so Homey can announce it or flash a light.

### New: Locks and Doors
- Locks, door and window contacts and garage doors in one line: *All locked and closed*, or what isn't, on a red tile.
- Tap it for every device and its state, with **Lock** or **Close** for one that isn't secure, and **Lock all** for several.
- Unlocking and opening from the dashboard is off unless you allow it in the settings.
- Can also show the list all the time.

### New: Flow Variables
- Set Homey's flow variables from the dashboard: compact rows that show the full name, instead of big tiles that cut it off.
- A yes/no variable gets a switch; tap anywhere on its row to flip it.
- A number gets − and + buttons (the step is a setting, 1 by default); tap the number to type an exact value. A text variable shows its text; tap it to type a new one.
- Pick up to ten variables, in the order you like, and show them **1** (the default) or **2** per line.
- Changes made by flows show up the moment they happen.
- Homey doesn't let apps change variables on their own, so changing them needs a Homey API key: create one under *Settings → API Keys* in the Homey web app with permission to change variables, and paste it in Widgetkeeper's app settings. Without a key the widget shows the variables, and a tap says how to add one.

### New: Sensor Dots
- Many motion and contact sensors at a glance: each one is a dot, grey while quiet and blue while active, as many per row as fit.
- Pick the colours for quiet and active: grey, blue, red, orange, yellow, green or purple.
- An optional title shows at the top of the tile.
- Camera detections (person, vehicle, pet) count too.
- Tap a dot to see its name, what's active and since when (*Garage · Open since 18:17*) on a line over its row; tap the line to close it.

### New: Flow Buttons
- Start flows and Advanced Flows from the dashboard: compact rows the size of Flow Variables', each a round button with the flow's name beside it.
- Pick up to eight flows, each with its own colour (blue, red, orange, yellow, green, purple or grey) and icon (21 to choose from), in **1** (the default) or **2** columns.
- Tap anywhere on a row: the button spins while the flow starts, then shows a check mark. A flow that's turned off is dimmed, and a tap says so.
- Like changing variables, starting flows needs a Homey API key with permission to start flows. The app settings now have one *API key* section for both widgets, and say what a saved key may do.

### Electricity Overview
- Supports a fixed electricity price set in Homey Energy: the price shows in the header, and usage gets its own chart instead of the price chart.
- Solar export: power below zero is drawn below the zero line in yellow, and the header says *Exporting now*.
- New setting, *Show electricity prices*: turn it off to leave out the price, the price chart and the lowest price, for a card with only power and usage.
- A brief connection problem no longer hides the charts.
- The usage history comes back by itself when Homey's Insights were briefly unavailable as the widget opened.

### Device Values
- A Flow can colour the tiles: the new action card *Set the tile colour of … to …* makes every tile showing that value red, orange, yellow, green, blue or purple, and *Default* resets it. For example, a fridge thermometer blue while it's cold and red when it's too warm.

### Insights Heatmap
- New setting, *Colour*: blue (the default), red, orange, yellow, green or purple.

### Light Controls
- New setting, *Brightness bar at the far left*: stop the bar at 1 % so the light stays on, instead of turning it off.
- Plugs and wall switches set up as lights can now be picked too. They only turn on and off, so their tiles have no brightness bar.

### Thermostat Shortcuts
- A preset now always sets its temperature, also on aircons that keep a temperature per mode (switching mode used to bring back the mode's own temperature).
- A renamed or deleted thermostat now shows without reopening the dashboard.
- A brief connection problem no longer hides the buttons; the error shows for a moment instead.

### All widgets
- Clearer setting names, in a more logical order, with help texts.

## 0.7.0

### New: Device Values
- Compact tiles in the style of Device Quick Actions, each showing one value of a device: its icon and the value on top, the device name below. Values update the moment they change.
- Pick up to six values, each from a list of every device's values (*Living room · Temperature*). The same device can fill several tiles.
- Show the tiles in **3** (the default) or **2** columns.
- New setting, *Fill percentages by level*: a percentage (battery, humidity, dim level …) fills its tile from the left, red below 10 %, yellow below 20 % and green otherwise. Both limits can be changed.
- An on/off value is highlighted in blue while it's on.

### New: Light Controls
- Compact light tiles, two per row, so six lights fit in the space of three of Homey's own light cards.
- Tap a tile to turn the light on or off. Drag the bar to set the brightness, or tap it where you want it; all the way to the left turns the light off.
- Lights with a colour temperature have a thermometer: tap it and the bar sets the colour temperature, from cool to warm.
- A lit tile takes on the light's colour.

### Sensor Alarms
- Tap a tile to see every alarm of the sensor, active or not. Tap it again to close the list.

### New: Sparklines
- Device Values' tiles with a small chart of each value's recent history, and its highest and lowest value at the chart's right edge.
- Pick a **Time span**: 1 hour, 6 hours, 24 hours (the default) or 7 days. The chart comes from Homey's Insights and keeps moving with the live value.
- Pick up to six values; every number Homey logs in Insights is listed. Show the tiles in **2** (the default) or **1** column.

### Device Values and Sparklines
- Each tile's list starts with **None**, to remove a tile again.

## 0.6.1

### Electricity Overview
- New setting: **Usage history colour**. Show the usage history in Homey's purple instead of the neutral colour.
- The separate usage chart's line is now as thick as the live power line, with a full-colour dot.

### Weather Forecast
- New setting: **Colours**. Besides the standard look: **Vivid**, **Tinted by temperature**, **Tinted by sky** and **Weather background**.

## 0.6.0

### New: Cameras
- Your cameras in one grid of snapshots, two per row, each with its name. With an odd number, the last one spans the full width.
- The snapshots refresh every 5, 10 (the default), 30 or 60 seconds while the dashboard is open. A snapshot that stops refreshing shows the time it was taken.
- Tap a camera to watch it live over the whole widget, through Homey's own live view. Tap again, or wait 5 minutes, to go back to the snapshot. Live view also ends when the camera stops sending video.

## 0.5.0

### New: Insights Heatmap
- A week of one value as a grid: a row per weekday, a column per 1, 2 or 3 hours, shaded from the lowest to the highest value shown, like Homey's own heatmaps. Hours with nothing reported are hatched.
- Works with any number Homey logs in Insights (light, temperature, power, CO₂ …) and with on/off values such as motion or a door contact, shown as the share of each hour they were on.
- Shows *this week* (Monday to Sunday) or the last 3, 7, 10 or 14 days, with a scale from the lowest to the highest value and a marker at the current one. The scale and the legend can each be switched off.
- On/off history fills in over the first days, as Homey's Insights keep only their last 50 changes.

## 0.4.1

### Electricity Overview
- New setting, *Smooth chart lines*: the live power and usage lines are drawn as smooth curves that show the trend rather than every flicker, and the price steps get rounded corners. Off by default.

## 0.4.0

### New: Sensor Alarms
- Tiles for as many sensors as you like, two per row, in the style of Homey's own temperature tiles: the device icon, its name and its alarm.
- Each tile shows the alarm that's on (such as *CO₂ Alarm* or *Smoke alarm*), the number of alarms when there are several, or *No alarm*. The tile turns red while an alarm is on.
- Every alarm a device has counts, including those added by apps, such as an air quality monitor's radon or VOC alarm. Motion, contact (an open door) and camera detections only count when you switch that on in the widget settings.
- The tiles update the moment an alarm goes on or off.

### Device Quick Actions
- A renamed device, a changed quick action or a deleted device now shows on the next refresh (every 5 minutes).
- When a refresh fails, the tiles stay and the error shows briefly underneath.

## 0.3.0

### New: Weather Forecast
- The next 36 hours for your Homey's location, from MET Norway (the forecast behind yr.no).
- Each hour shows the weather icon, temperature, precipitation and wind, with the wind's direction. Swipe sideways to see further ahead.
- Underneath: the highest and lowest temperature for the rest of today and for tomorrow.
- Show every hour, or every 2 or 3 hours with the hours averaged (precipitation is the total).
- Compact columns (the default) fit 9 hours across a phone, or 18 with two rows. Detailed columns are larger, with units on every value.
- Temperatures go from blue when it's cold, through plain text when it's mild, to red when it's hot.

## 0.2.0

### New: Device Quick Actions
- Half-height device tiles for as many devices as you like, three per row.
- Tap a tile to run the device's quick action, the same action as the round button on Homey's own device tile: on/off, lock/unlock, play/pause or a button press. It follows the quick action you picked in the device's settings.
- The whole tile shows the state. Pick the style in the widget settings: a blue tint (the default) or a lighter tile.
- The tiles use the same icons and text size as Homey's own device tiles, including icons you picked for a device.

### Thermostat Shortcuts
- The device icon is now the one Homey shows, including an icon you picked for the device.

### Diagnostics
- The device list on **Apps → Widgetkeeper → Configure** now includes every device, with its quick action.

## 0.1.1

### Both widgets
- Renamed to **Electricity Overview** and **Thermostat Shortcuts**.
- Available in 13 languages: English, Dutch, German, French, Italian, Swedish, Norwegian, Spanish, Danish, Russian, Polish, Korean and Arabic. The diagnostics page is translated too.
- Text sizes, weights, lines, corners and the font now follow Homey's widget styling.

### Thermostat Shortcuts
- More compact buttons, with smaller temperature, mode and fan text.
- In dark mode, the widget has the same frame as Homey's device tiles.

### Electricity Overview
- When the lowest price in the next 12 hours and in the next 24 hours is the same hour, it's shown only once.
- Smaller chart titles and footer text.
- The separate usage chart has a marker at the latest reading, like the live and price charts.
- Tap a chart to see its values; they stay for 3 seconds. Dragging on a chart no longer scrolls the dashboard (except on Android, where Homey's dashboard takes over drags).

## 0.1.0
- First release, with the Electricity and Thermostat shortcuts widgets.
