# Squashed pictures on Android — December 25, 2026

Reported by the user from a Pixel 9 Pro XL: the room on a villager's card drawn as a thin strip, a word card, a speech bubble and a button
drawn tiny, and the loop around a busy button shown as two flashing lines. Two separate causes, both repaired on `babel-brambles`.

## Why things were squashed

Since [the white screens of September](android-recording-white-screen-2026-09-19.md) the app had opted out of hardware acceleration. WebView
then draws without the graphics chip, in what Chromium calls "resourceless software" mode. In that mode Chromium has a mistake:

- A layer knows how much of itself has anything painted on it. `PictureLayerImpl::AppendQuadsForResourcelessSoftwareDraw` limits the area it
  draws to that part, but still hands over the size of the whole layer as the size of the picture. So the picture of the whole layer is
  squeezed into the part.
- It shows wherever something paints only a part of its layer, and only while it has a layer of its own: while it moves or fades, or lies
  over something that does. That is why it came and went.
- Read in the source of 153, 155, 159.0.8154.112 (the version on this phone) and 160.0.8180.1. It was repaired upstream on 2026-12-15, in
  commit `720876c4b`, "[cc] Use intersected geometry_rect for resourceless PictureDrawQuad", so no WebView that phones have now contains that.

This also explains [the tiny word helper of September 27](webview-popover-and-speech-compatibility.md), which went away on that phone when it was
no longer `position: fixed`. There is no way around it in CSS that could be relied on: any moving element can get a layer.

## What changed

**The app is drawn by the graphics chip again**, as every other WebView app is. `MainActivity` asks for it before there is a window.

**Where the chip has failed, the app goes back to drawing without it.** `Drawing.kt` looks at what the system has written down about the app
since its last start. A chip that fails is complained about dozens of times a second, with the same lines the log export looks for. With at
least twelve of them, this and every later start goes without the chip, until the system, WebView or the app is another version. So where the
screen flashes white, closing and opening the app helps. The log export says which of the two was used (`rendering`: `graphics_chip` or
`software_activity`).

It is slower without the chip as well: the processor draws everything, a village on a whole phone screen included. A trial build with the chip
was made [on September 30](android-stutter-2026-09-30.md) already, and the warnings about memory for tiles went away with it.

## The two flashing lines

A mistake of ours, on narrow screens everywhere. The loop around a busy button stood one pixel outside of it. In a message on a narrow screen
the row of buttons can be scrolled sideways, and a box that scrolls sideways cuts off what is above and below it. So the top and the bottom of
the loop were gone. The loop now runs along the inside of the button's edge.

## Still to be seen

- **Whether the graphics chip still fails while recording.** In September it did, on this same phone, with WebView 153 and
  `VK_ERROR_DEVICE_LOST`. What set it off was never found, and it did not come back in the tests made then. The system and WebView have
  been updated since. It takes a real recording of a minute or more on the phone to know.
- The way back to drawing without the chip is tested with made-up logs, not with a real failure.
