# Adaptive Shortcuts

[← All widgets](../../README.md#widgets)

<img src="../variants/adaptive-default.webp" alt="Adaptive Shortcuts on a Homey dashboard: six square buttons, the TV and the sofa lamp on" width="358">

Square buttons for the devices you're likely to want right now: the coffee machine and the kitchen lights in the morning, the TV and the blinds in the evening. There's nothing to set up. The app learns from every time a device's quick action changes on your Homey (from the Homey app, a wall switch, a Flow or a widget), at what time of day and on weekdays or weekends, over the last two weeks, with newer changes counting more. When several devices change at once, as a Flow or a scene does, it isn't learnt. Until it has a few days to go on, it shows the devices used most recently.

A tap runs the device's quick action, the one the Homey app's tile uses, as in [Device Quick Actions](quickactions.md). With *Tile style* set to *Pill*, the buttons are smaller, with the icon beside the name. Under each name it says why the button is there (*Usually now*, *Often*, *12 min ago*), or its state while it's on, unlocked, open or playing; untick *Show the reason and state* for the name alone.

The buttons don't jump about: a device that stays keeps its place, a new one takes the place of the one leaving, and nothing changes while you're using the widget (for two minutes after a touch).

Devices you pick for the widget are pinned: always shown, first. What it learns stays on the Homey; to start over, open the app's settings, *Adaptive Shortcuts*, and tap *Forget what it learnt*.

**Settings:** pinned devices, tiles (3, 6 or 9), tile style (square or pill), the reason and state, single, double or long press (so a stray tap can't unlock a door; for every button or locks only), colour, [colour style](../../README.md#colour-style).

## Looks

<p>
<img src="../variants/adaptive-default.webp" alt="Adaptive Shortcuts: Evening: the TV, the speaker and the lamps" width="300" align="top">
<img src="../variants/adaptive-light.webp" alt="Adaptive Shortcuts: Light" width="300" align="top">
<img src="../variants/adaptive-vivid.webp" alt="Adaptive Shortcuts: Vivid" width="300" align="top">
<img src="../variants/adaptive-morning.webp" alt="Adaptive Shortcuts: Light · Morning: the coffee machine, the kitchen" width="300" align="top">
<img src="../variants/adaptive-learning.webp" alt="Adaptive Shortcuts: Still learning: the most recently used" width="300" align="top">
<img src="../variants/adaptive-nine.webp" alt="Adaptive Shortcuts: Nine tiles, two pinned" width="300" align="top">
<img src="../variants/adaptive-pill.webp" alt="Adaptive Shortcuts: Pills" width="300" align="top">
<img src="../variants/adaptive-pill-plain.webp" alt="Adaptive Shortcuts: Light · Pills without the reason line" width="300" align="top">
<img src="../variants/adaptive-three.webp" alt="Adaptive Shortcuts: Three tiles, without the reason line, in orange" width="300" align="top">
<img src="../variants/adaptive-offline.webp" alt="Adaptive Shortcuts: A device unavailable" width="300" align="top">
</p>

---
[← All widgets](../../README.md#widgets)
