# The real Earth

- **Status:** Implemented behavior and verification results, 2026-12-26. Not in a release yet.
- **Asked for on 2026-12-26:** "Our map is accurate too. I'm looking at Iceland, it looks fake. Keep this grounded, empirically accurate. Avoid cartoonifying stuff when
  we could just as easily use a real map."
- **Replaces** the land that was written by hand and filled in by chance (`ui/tools/survey-globe.ts`, notes 12, 13 and
  [14](14-step-1-built.md)). The pixel art stays: the measurements say what is where, the art how it looks.

## Where it comes from

| What | From | How exact |
| --- | --- | --- |
| Coasts, islands, ice shelves, lakes, rivers | Natural Earth 1:10m, public domain | Half a kilometer |
| Heights | ETOPO 2022, NOAA, public domain | A step every 0.05 degrees |
| Deserts, woods, fields, ice | MODIS land cover of 2023 by the classes of the IGBP, NASA GIBS | 0.1 degrees |

`node ui/tools/survey-earth.ts --fetch` gets the measurements into `.local/earth/` (130 MB, not in the repository), and
`node ui/tools/survey-earth.ts` makes two pictures of them, which the app reads:

- `ui/public/world/land.png`, 742 KB: for 2,400 by 1,200 cells what grows there, how mountainous it is and which river runs through it
  (`domain/world/globe-grid.ts`). The globe and the colors of the map come from it.
- `ui/public/world/outlines.png`, 630 KB: every coast, lake and river as points (`domain/world/outlines.ts`). The map somebody walks on is
  cut out of them where they are, so that a fjord is a fjord.

They are pictures because a webview can always load one, whatever its rules for connections are.

## What moved

360 of the villages and sights between the cities lay in what is water, most of them by about 7 km. Each went to the nearest dry land. Their IDs
stayed, because saves name them.
`globe-grid.test.ts` holds the size of seven islands, seas and straits, and every one of more than 7,000 places on dry land against the real map.

## Since then

- All 6,981 small places are real ones with their own names, 244 capitals are on the map, and 36 research stations with the South Pole; see
  [22-somewhere-in-particular.md](22-somewhere-in-particular.md).

## Open

- Three places are on islands that no map of this scale has: a lighthouse, Taquile and Aogashima. Their island is drawn around them.
