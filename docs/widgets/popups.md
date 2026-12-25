# Popups

[← All widgets](../../README.md#widgets)

<img src="../screenshots/popups.png" alt="A popup in the Homey app's browser on a phone: the hallway camera's picture, Someone is at the front door. Unlock it?, and the buttons Unlock and Not now" width="358">

A Flow shows a message, or asks a question with one or two buttons of your own (**Yes** and **No** unless you name them), in front of everything on the screens you choose: a web dashboard, or the phones and tablets showing a Homey dashboard with a Popups widget.

- *Show [text] on [screen] for [duration], picture: [picture], camera: [images or live video], sound: [sound], size: [size]*: closes after the time, or with a tap on that screen.
- *Ask [question] on [screen], buttons: [button] and [second button], picture: [picture], camera: [images or live video], wait up to [seconds] seconds, sound: [sound], size: [size]*: the buttons are yours, such as *Open* and *Ignore*, or one *Got it*; left empty, they're *Yes* and *No*. The first one is highlighted. The first answer from any screen closes it everywhere and goes back to the Flow as the tags **Answer** (yes for the first button, no for the second), **Button** (its text) and **Answered** (no when nobody answered in time), which only reach the next cards in an **Advanced Flow**. It waits at most 85 seconds, as Homey stops a Flow card after 90.
- *Close the popups on [screen]* closes them early; an open question then ends unanswered.
- **Picture:** a camera (refreshed while the popup is open) or a picture address. The cards *with an image* take an image tag instead, such as a doorbell's snapshot from its own Flow, taken when the Flow runs, or a text tag holding a picture address. An address with a user name and password works too: `http://user:password@192.168.1.5/snapshot.jpg`.
- **Camera:** *images* (the default, refreshed while the popup is open) or *live video*, which on a web dashboard plays the stream, with images until it starts. The picture list says which cameras can play live video. The cards *with an image* show the one picture they get, so for live video use *Show a popup* or *Ask a question in a popup* and pick the camera as the picture. Where it can't play (away from home without a VPN, H.265 only), the images stay. The Homey app's browser window always shows images.
- **Size:** *normal* is a card in the middle, at most 640 pixels wide. *Large* takes about 85% of the web dashboard's page, with the dashboard still in sight around it. *Full screen* fills the web dashboard's page, the picture taking all the room the text and buttons leave. A page can't turn on the browser's own full screen by itself, so to hide the browser too, tap Full screen on the dashboard first or use [kiosk mode](../../README.md#web-dashboards). The Homey app's browser window has one size.
- **Sound:** a chime, a doorbell or an alert. Browsers only play sound on a page that has been tapped, so a wall tablet plays it once someone has used the web dashboard; on phones it may stay silent.

<img src="../web/popup.webp" alt="The same popup over a web dashboard in a browser window, the dashboard dimmed behind it" width="100%">

**The doorbell's camera, live over the dashboard for 30 seconds:** *When* the doorbell rings, *Then* **Show a popup**, with the camera as the picture, *live video* as the camera choice, 30 seconds and the size *large*. With *Ask a question in a popup* it gets buttons too, such as *Unlock*.

<img src="../web/popuplarge.webp" alt="A large popup with the hallway camera and Someone is at the front door, the web dashboard still in sight around it" width="100%">

The screen is **Everywhere** or a Popups widget's name. On a [web dashboard](../../README.md#web-dashboards), the popup covers the page in every browser showing a dashboard with a Popups widget of that name (Everywhere: every web dashboard). Homey's own dashboards don't let a widget draw over them, so there the Popups widget, blank itself, opens the popup in the Homey app's built-in browser; close that window when you're done. Put one at the bottom of each dashboard that should get popups, so it doesn't push other widgets down, with the same name on every screen that should get the same ones: *Hallway* on the phones' dashboard and on the hallway tablet's web dashboard reaches both at once.

**Settings:** screen name, countdown (a bar under a message running down to its end; off by default, as the Homey app's browser window doesn't close by itself).

## Looks

<p>
<img src="../variants/popups-light.webp" alt="Popups: Light" width="300" align="top">
<img src="../variants/popups-message.webp" alt="Popups: A message" width="300" align="top">
<img src="../variants/popups-one-button.webp" alt="Popups: A question with one button of your own" width="300" align="top">
<img src="../variants/popups-countdown.webp" alt="Popups: Light · A message with a picture, counting down" width="300" align="top">
</p>

---
[← All widgets](../../README.md#widgets)
