# Widget Builder

[← All widgets](../../README.md#widgets)

Make your own widget: put values, switches, charts and buttons together the way you want them, then place it on a Homey dashboard or a [web dashboard](../../README.md#web-dashboards).

<img src="../forum/builder-examples.jpg" alt="Four widgets made with the Widget Builder: a front door, energy, a bedroom and a hallway" width="100%">

**Start here:** [Your first widget](#your-first-widget) · [Recipes](#recipes)

**Look something up:** [The editor](#the-editor) · [Components](#components) · [Rules and colours](#rules-and-colours) · [Buttons and taps](#buttons-and-taps) · [Flow inputs](#flow-inputs) · [One design, many devices](#one-design-many-devices) · [Context aware widgets](#context-aware-widgets) · [Share a design](#share-a-design) · [Good to know](#good-to-know)

## Your first widget

You build in a browser, best on a computer, also when the widget is for a Homey dashboard. If you haven't used the web dashboards before, [turn them on](../../README.md#getting-started) first.

1. Open **Widget Builder** from the web dashboards' side pane, tap **New widget** and pick **Standard widget**.
2. On the left, open **Ready-made** and tap **Value tile**. Pick a device value, such as the living room's temperature. The tile appears with its live value.
3. Open **Components**, tap **Switch** and pick a lamp under **Device value** on the right.
4. Drag the tiles where you want them. Drag an edge or corner to resize one.
5. Put it on a dashboard:
   - **Homey dashboard:** add the **Widget Builder** widget in the Homey app and pick your design under **Design** in its settings.
   - **Web dashboard:** use **Add to dashboard** on the editor's **Design** tab.

Changes are saved as you go, and show on every dashboard that has the design. If a design was changed in another browser meanwhile, the editor asks: load the newer one, or save yours as a copy.

## Recipes

### Turn a tile red while a door is open
1. Select the tile and open **Rules** on the right.
2. Tap **Add rule** and pick the door's contact alarm as the value to check.
3. Set it to **Is** `open`, then pick red.

To see it without opening the door, type `open` under **Try a value** at the bottom of the tab.

### Show a message from a Flow
1. Add a **Text** and type what it shows when there's no message, such as *No parcels*. Tap the ⚡ beside it and make a new Flow input of the type Text, such as *Parcel*.
2. In a Flow, add the card *Set a Widget Builder text input*, pick *Parcel* and type the message.
3. To remove the message again, use *Clear a Widget Builder Flow input*, or set the input's **Clear the value** to **At midnight**.

### List what's on, open or running low
1. Add a **List** and pick what to look for under **Devices with**: turned on, contact alarm, battery …
2. Tick **Only those that…** and set the test: **Is** `on`, **Is** `open`, or **Is below** `20`.
3. Type what it says when there are none under **Text when empty**, such as *All closed*.

### Warn when nothing has moved for 30 minutes
1. Add a **Calculated value**, set it to **Minutes since a change** and add the motion sensor's motion alarm. It isn't drawn on the dashboard.
2. On the component that should react, add a rule that checks it (**Component** as the source): **Is above** `30`.

The minutes also count while the sensor keeps reporting motion. If yours does that for long, add a rule before this one that checks the motion alarm, **Is** `on`, with the colour you want then: the first rule that matches wins.

### Remember when you last watered the plants
1. Add a **Button** with the action **Set a Flow input**. Make an input called *Watered* and type `now` as the value.
2. Add a **Text**, tap **Insert value**, choose **Time**, then **Time since a Flow input was set**, and pick *Watered*. It shows *3 days ago*.

### Show values from a JSON feed
1. On the Widget Builder's page, under **JSON feeds**, tap **New JSON feed**, name it and paste the address: a weather station, departures, your own server.
2. In a **Text**, tap **Insert value**, choose **JSON feed**, pick the feed and tap **Pick** to choose the value from the feed.
3. For a list in the feed (a forecast, departures), add a **List** with **Items from: JSON feed**, or a **Repeater** with **JSON list** to repeat a ready-made of your own per item.

### Show the TV's controls only while it's on
Make a [context aware widget](#context-aware-widgets).

## The editor

<img src="../web/ribbon.webp" alt="The Widget Builder: tools at the top, layers on the left, the design in the middle and the selected components' tools on the right" width="100%">

| Where | What |
|---|---|
| **Left** | **Components** and **Ready-made** to add, and **Layers**: everything in the design, also what's hidden behind something else |
| **Middle** | Your design at its real size, with live values. Above it, preview it over 1 to 3 columns, at another column width, and in Muted or Vivid |
| **Right** | The selected component: **Settings** (what it shows or does), **Style** (how it looks) and **Rules** (when it changes) |
| **Top** | **Home** (copy, paste, copy a look), **Arrange** (align, space, group, lock, hide), **View** (zoom, outlines, dark or light) and **Design** (add to a dashboard, replace a device, export) |

**Select**
- Tap to select a tile with everything in it. Tap again for the component inside it, and again for one underneath.
- Shift and a tap adds to the selection, and so does a drag from an empty spot around several.
- **Group** keeps components together, so they're moved, resized and copied as one.

**Move**
- Drag a component anywhere, also into or out of a container. Those below make room.
- **Lock** keeps a component in place, and taps go to what's under it. Select it in Layers to unlock it.
- **Hide** (on Arrange and in Layers) only hides it while you build. To hide it on the dashboard, use a [rule](#rules-and-colours) or a [Flow input](#flow-inputs).

<details>
<summary><b>Keyboard shortcuts</b></summary>

On a Mac, use ⌘ for Ctrl and ⌥ for Alt. Press **?** in the editor for the full list.

| Keys | What they do |
|---|---|
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste |
| Ctrl+D, Delete | Duplicate, delete |
| Ctrl+A | Select all |
| Ctrl+G, Ctrl+Shift+G | Group, ungroup |
| Arrows, Shift+arrows | Move, resize |
| Escape | Up to the group or container, then let go |
| Alt+drag | Leave a copy behind |
| Shift+drag | Keep it straight |
| Ctrl+drag | No snapping in a free-form container |
| Alt, held over another component | Show the distances to it |

</details>

## Components

**Start with a ready-made** and change it: it's quicker than building a tile from scratch. Each is a container with ordinary components in it, so you can restyle it or take it apart.

### Ready-made tiles

| Tile | Shows |
|---|---|
| **Value tile** | A value with its icon and name |
| **Two values** | The same, with a second value |
| **Chart tile** | A value and its last 24 hours |
| **Gauge tile** | A value on a dial |
| **Level tile** | A value and a level bar |
| **Status tile** | A name with a dot that's green while it's on |
| **Slider tile** | A slider, such as a lamp's brightness |
| **Trend tile** | A value and how it has changed |
| **Clock** | The time |
| **Flow value tile** | A value your Flows set |

<details>
<summary><b>The app's own widgets as ready-mades (31)</b></summary>

One tile or row of each, built from components. It asks for the device, variable, Flow or whatever else it needs.

- **Control:** Curtains, Device Quick Actions, Group Quick Action, Light Controls, Media, Thermostat Presets
- **Security and sensors:** Activity Dots, Cameras, Locks and Doors, Sensor Alarms, Room Health
- **Values:** Batteries, Combined Value, Device Values, Sparklines, Value Board, Value Matrix
- **Charts:** Chart · Basic, Chart · Gauge, Chart · Lines, Chart · Ranking
- **Flows and variables:** Flow Buttons, Flow Tiles, Variable Presets, Variables
- **Other:** Clock, Days Since, Notes, Dashboard Shortcuts, Smart Stack, Spacer

Some do less than the real widget:
- Cameras show a picture every minute, not live video.
- Days Since has no due dates.
- Thermostat Presets has three temperatures.
- Batteries and Chart · Ranking keep the order they had when you added them.

The app's other widgets have no ready-made.

</details>

### Layout

| Component | Use it for |
|---|---|
| **Container** | A tile, a pill or a plain background with components in it. Place them on a **Grid**, **Free**, or on up to six **Pages** switched with tabs, dots or a widget state. It can fill up with a percentage |
| **Text** | Words and live values, see [below](#values-in-a-text) |
| **Icon** | An icon you pick, the device's own, or one that follows a value, such as a lock open or closed |
| **Rectangle**, **Circle**, **Line** | Shapes in a colour or a gradient |
| **Image** | A picture from the web or from a device: a camera's snapshot or album art |
| **HTML** | Your own HTML and CSS, see [below](#html) |
| **Repeater** | One of your own ready-mades, once per device, see [below](#one-design-many-devices) |

### Display

| Component | Use it for |
|---|---|
| **Sparkline** | A value's history as a small line |
| **Chart** | Up to three values over any [time span](charts.md#time-spans), as areas, lines or bars |
| **Arc** | A value on a dial, coloured by level if you like |
| **Bar** | The same as a level bar |
| **Ring** | Up to three values as rings |
| **Segmented bar** | What a total is made of, as a bar or a donut |
| **List** | Every device with a value, in a room or everywhere. Filter, sort and colour them, or let a tap switch them |
| **Calculated value** | Not drawn; texts and rules use it. Up to 12 values as a sum, average, median, lowest, highest, difference, count or formula, such as `(a + b) / 2`. Also a value's change over time, or the minutes since it changed |

### Controls

| Component | Use it for |
|---|---|
| **Switch** | Turn something on and off |
| **Button** | Start a Flow or do [several things](#buttons-and-taps) |
| **Slider** | Brightness, volume, curtains |
| **Stepper** | − and +, for a setpoint, a brightness or a number variable |
| **Choice** | Pick one of up to six: a mode, a scene, a variable's value |
| **Variable** | Show or change a Homey variable |
| **Widget state** | An on/off or a choice that only this widget remembers, on that screen. Use it to switch pages or in rules |

For brightness, volume and curtains, type numbers in per cent: `50` is 50%. The same goes for rules and actions.

A design holds up to 80 components, and so does each layout of a [context aware widget](#context-aware-widgets).

### Values in a text
Tap **Insert value** in a Text's settings. Each value shows where its `{1}`, `{2}` … stands, so `{1} inside, {2} outside` becomes *21.5 °C inside, 8 °C outside*. A value can be:
- a device value, or its device's name or room
- a variable, a calculated value or a [Flow input](#flow-inputs)
- the time, the date or the weekday
- how long since a value changed or a Flow input was set (*8 min. ago*), or the time until a time of day

### HTML
For what the other components can't do, such as an animation. Paste a snippet of up to 20,000 characters.

| Works | Doesn't work |
|---|---|
| HTML, CSS with animations, SVG | Scripts, links, forms, hover |
| Pictures from the web or in the snippet (`data:`) | Video, frames, stylesheets and fonts from the web |

To show a live value, put a Text on top. The page has the class `dark` or `light`, so colours can follow the dashboard:

```html
<style>
  .dot { width: 24px; height: 24px; border-radius: 50%; background: navy; animation: move 2s infinite alternate; }
  .dark .dot { background: gold; }
  @keyframes move { to { transform: translateX(120px); } }
</style>
<div class="dot"></div>
```

- A snippet can't reach your dashboard, your API key or Homey, so a design somebody shared is safe to try. Its pictures are still loaded from wherever they are, as on any web page.
- Use `https://` pictures. An `http://` one usually doesn't show in the Homey app on an iPhone or on web dashboards away from home.

## Rules and colours

A **rule** colours or hides a component, or swaps its icon, when a value is above, below, between, is or is not what you type.

- **The first rule that matches wins**, so put the most important one first.
- A rule checks the component's own value or another one. Texts, shapes, buttons and containers have no value of their own, so you pick one.
- For on/off values, type `on`, `off`, `open` or `closed`. For a lock, `on` is locked and `off` is unlocked.
- **Try a value**, at the bottom of the tab, shows the design as if a value were different. Nothing is sent or saved.

**Colour by value** (Style) blends a colour along a range instead: blue at 15 °C to red at 30 °C, for example. It works on shapes, texts, icons, bars and arcs. A rule's colour still wins.

## Buttons and taps

A Button does one or more actions, in order. So can a text, a shape, a picture or a whole container: add them under **When tapped** in its settings. For an invisible button, put a rectangle over the area and set its opacity (Style) to 0.

- Set a device value or a variable: `on`, `off`, `toggle` or a value
- Start a Flow
- Open a web dashboard or a web address
- Set a widget state or a [Flow input](#flow-inputs)

**Press** makes it ask for a second tap, or to be held. Starting a Flow or setting a variable needs the [API key](../../README.md#api-key).

## Flow inputs

A Flow input is a named value that your Flows set and your widgets show: a text, a number, a yes/no, a colour or an icon.

1. Tap the ⚡ beside a setting and pick an input or make one.
2. Set it from a Flow with one of the cards below. Every widget using it changes at once.

| The ⚡ can be beside | The input is |
|---|---|
| A text or a name | What it says |
| A colour, text colour or fill | Its colour |
| An icon | Which icon |
| **Shown** | A yes/no: No hides the component |
| A container's page | The page's number or name |

While the input has no value, the setting's own shows. You can also use an input like any other value: in a text, a rule, a calculated value, a ring, an arc or a bar.

- **Clear the value:** never, after 1 hour or at midnight.
- **Per device:** a value for each device, for [designs that work with any device](#one-design-many-devices). Leave *Device* empty on the Flow card to set the value for every device.
- Rename, change or delete your inputs under **Flow inputs** on the Widget Builder's page.

**Flow cards**

| | |
|---|---|
| **When** | *A Widget Builder button was tapped*<br>*A Widget Builder choice was made* |
| **And** | *A Widget Builder Flow input is a value* |
| **Then** | *Set a Widget Builder text input*, *… number input*, *… yes/no input*, *… colour input*, *… icon input*<br>*Set a Widget Builder colour input to a custom colour*<br>*Clear a Widget Builder Flow input* |

## JSON feeds

A JSON feed is a web address that answers in JSON. Your Homey reads it, so addresses on your home network work too, and a key in the address or a header never reaches a browser.

1. Add the feed under **JSON feeds** on the Widget Builder's page: its name, address and how often it's read (1 minute to 24 hours). Add **Headers** if it needs one, such as `Authorization`: their values stay on your Homey and aren't shown again. If you change the address to another site, type the values again.
2. Tap **Look inside** to see what it holds. Wherever you pick a value, choose **JSON feed**, the feed, and **Pick** the value, or type its path: `current.temp`, `items[0].name`, `[-1]` for a list's last item.

| Where | What it does |
|---|---|
| Any value (a text, a rule, a ring …) | The value at that path. A list counts as its number of items |
| **List**, *Items from: JSON feed* | A row or tile per item of a list in the feed (up to 48), its name and value from paths within each item |
| **Repeater**, *JSON list* | Your ready-made once per item. In the ready-made, pick **JSON feed → Each item** for what each copy shows |

When a read fails, the last values read stay. The feed's card says when it was last read, or what went wrong. The Flow card *Read a Widget Builder JSON feed again* fails when it can't read the feed.

**Flow cards**

| | |
|---|---|
| **When** | *A Widget Builder JSON feed changed* (with the feed's name) |
| **Then** | *Read a Widget Builder JSON feed again* |

## One design, many devices

| You want | Use |
|---|---|
| The same widget for several rooms or devices | **The widget's device** |
| The same tile in several designs | **Your own ready-made** |
| A tile for each of several devices in one widget | A **Repeater** |

- **The widget's device:** tick it under a device value, instead of one fixed device. You then pick the device in the widget's settings on each dashboard.
- **Your own ready-made:** select a tile and choose **Save as ready-made** (the bookmark beside its name). It's then under **Ready-made** on the left. A change to it shows everywhere it's used. Each copy is a **Linked ready-made**: you can move and resize it, and **Detach** turns it into an ordinary tile you can change on its own.
- **Repeater:** first save a tile that uses *the widget's device* as a ready-made. The Repeater then shows it once per device: up to 24 that you pick, or every device with a value, in a room or everywhere.

## Context aware widgets

A widget that changes with what's going on: the TV's controls while it's on, the garage door while it's open, your usual tiles the rest of the time.

<img src="../web/contexts.webp" alt="A context aware widget's Overview: one context for the TV and one for the garage, each with its trigger and layout, and the widget as it shows now" width="100%">

1. Tap **New widget** and pick **Context aware widget**. For a widget you already have, choose **Make it context aware**: its layout becomes the Default.
2. Tap **Add a context** and set its trigger under **When**, such as *TV · Turned on* **Is** `on`.
3. Tap the context in the bar at the top and build what it shows.
4. Build **Default**, which shows when no trigger is met.
5. Try it in the **Overview**: switch a context on to see what the widget would show.

| Setting (Overview) | What it does |
|---|---|
| **Order** | The first context whose trigger is met is shown. Move them with the arrows |
| **Shows** | **While it’s met** (the default: as long as its trigger holds), or for a set time from when its trigger starts, like a notification: 5 seconds to 5 minutes. After that the widget goes back to what it would show otherwise, even if the trigger still holds. It shows again the next time the trigger starts |
| **Stays** | How long a context stays after its trigger stops, up to 15 minutes (not with a set time) |
| **Comes in** | How a context, or the Default, appears when the widget changes to it: **Fade** (the default), **Slide up**, **Zoom**, **Ripple** (opens out from the middle) or **At once** |
| **Highlight** | Then catches the eye: **Pulse** (a glowing outline, three times), **Ripple** (rings from the middle), **Flash**, or **Keep glowing** (a soft glowing outline for as long as the context shows); **None** by default. Pick its colour beside it (blue unless you change it). **Play** shows both on the context's layout and in the preview |
| **When several are met** | Show the first only, or the first two: top and bottom, or side by side |
| **Height** | **Fixed** is as tall as the tallest layout, so the dashboard doesn't move. **Fits what's shown** grows and shrinks |

- Side by side, each layout gets half the width. Switch **Width** to **Half** while you edit a context to check it fits.
- A touch keeps what's shown for 10 seconds, so it doesn't change under your finger.
- **Comes in** and **Highlight** are also above each context's own layout, and the Default's.
- Nothing moves when the widget first loads, nor with *Reduce motion* turned on in the phone's or computer's settings (**Keep glowing** is then a still outline).
- An unavailable device never meets a trigger.
- **Make it standard** (Design) keeps only the Default. One of your designs it shows becomes a copy; any other widget it shows is removed.

### Show a widget in a context

A context, or the Default, doesn't have to be built from components. On its empty canvas, choose **Show a widget** instead of **Build it here** and pick:

- **One of your designs:** linked, so a change to it shows here too. **Open** edits it, and **Detach a copy** turns it into components you can change here only. If the design is deleted, the context keeps a copy.
- **One of Widgetkeeper's widgets,** such as Media, the Clock or Web Page, with its own settings (**Settings** changes them). All but Smart Stack and Spacer; Dashboard Shortcuts shows on web dashboards only.
- **Another app's widget** (Web only): it shows on web dashboards only, as the Homey app can't show it inside another widget. On a Homey dashboard a context showing one is skipped, and a Default showing one says so.

## Share a design

**Export** (Design) gives you a code or a file. **Import**, there or on the Widget Builder's page, adds it as a new design. On another Homey, use **Replace device** afterwards to swap the devices for your own. Another app's widget in it isn't trusted until you turn that on yourself.

## Good to know

- **Widget settings on a dashboard:** the design, the device (for a design that works with any device) and the [colour style](../../README.md#colour-style).
- Designs are made for one column. On a web dashboard you can drag the widget wider, and the design stretches.
- On a Homey dashboard, a button that opens a web dashboard or a web address uses the Homey app's browser.

## Looks

<p>
<img src="../variants/custom-light.webp" alt="Widget Builder: Light" width="300" align="top">
<img src="../variants/custom-vivid.webp" alt="Widget Builder: Vivid" width="300" align="top">
<img src="../variants/custom-container.webp" alt="Widget Builder: A container on its fine grid" width="300" align="top">
<img src="../variants/custom-free.webp" alt="Widget Builder: Light · Free-form, with a Flow input's message" width="300" align="top">
<img src="../variants/custom-rules.webp" alt="Widget Builder: Rules: a door in red, a charger hidden" width="300" align="top">
<img src="../variants/custom-controls.webp" alt="Widget Builder: Light · Stepper, choice, variables, gauge" width="300" align="top">
<img src="../variants/custom-blocks.webp" alt="Widget Builder: Text with values, sums, the time and shapes" width="300" align="top">
<img src="../variants/custom-more.webp" alt="Widget Builder: Light · Pages by a state, ring, picture, list" width="300" align="top">
<img src="../variants/custom-split.webp" alt="Widget Builder: Segmented bar, donut and trends" width="300" align="top">
<img src="../variants/custom-bare.webp" alt="Widget Builder: Light · The primitives on their own" width="300" align="top">
<img src="../variants/custom-widgets.webp" alt="Widget Builder: A pill, two values, zones, a Post-it" width="300" align="top">
</p>

---
[← All widgets](../../README.md#widgets)
