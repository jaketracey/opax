# Launch artwork

The app icon's gold land from `assets/icon/icon.svg` (paths copied and scaled
to an 84pt square; the icon's navy square is not drawn because the launch
field is that navy) above the "OPAX" wordmark in Public Sans Bold, the app's
bundled sans, in paper #FAF9F6, outlined from
`assets/fonts/PublicSans-Bold.ttf`. No other text. The icon's seven stars are
not in the image: the animated splash draws them arriving. The field is the
brand navy #142A43 in both appearances, painted by the launch screen
(`app.config.ts`), so one image serves light and dark. Until 23 Nov 2026 the
mark was the gold seven-point star from `portal/public/favicon.svg` and the
wordmark Merriweather Bold; the welcome's small masthead mark is still the star.

- `splash.svg` → `splash@3x.png`: the land and the wordmark on a transparent
  200 x 144pt canvas, the native launch image. `app.config.ts` gives the
  plugin this file at 200pt wide and the plugin resizes its own 1x and 2x
  copies.
- `land.svg` → `land.png`, `@2x`, `@3x`: the land alone on the mark's 84pt
  square, and `wordmark.svg` → `wordmark.png`, `@2x`, `@3x`: the wordmark alone
  on the same 200 x 144 canvas. `src/launch/LaunchHandoff.tsx` draws these two
  layers where the native image puts them, so hiding the native splash shows
  no seam, then animates them: the letters of the wordmark travel into the
  full name while the stars arrive, and the exit flies into the land.
- `mark.svg` → `mark.png`, `@2x`, `@3x`: the mark alone (square and star) at
  28pt, for the welcome's masthead.

`src/launch/geometry.generated.ts` records where each glyph of the wordmark
sits on the canvas, the mark's land and stars as paths, and the advances of
the full name's words, from the same
layout and font, so the animation and the artwork cannot drift apart.

`src/launch/map.generated.ts` and `src/launch/seat-outlines.generated.json`
hold what the exit draws on the land: the state borders, and each federal
division's outline for a reader with a saved seat.

To regenerate, from `mobile/`: `swift scripts/render-splash.swift`, then
`node scripts/generate-launch-map.mjs` (it fits the map to the land the first
wrote). The first writes the SVGs, renders each PNG from its SVG with Core
Graphics (macOS frameworks only), and rewrites the generated geometry. Commit
the SVGs, the PNGs and the generated files together.
