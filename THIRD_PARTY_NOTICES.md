# Third-Party Notices

Session Studio's original code and documentation are licensed under the [MIT License](LICENSE). That license does not alter the terms of any third-party component listed below; each component remains under its own license.

## Lucide icons

- **Files:** `gui/icons/*.svg` (64 icons), the generated `gui/icon-data.js`, and the license copy at `gui/icons/LICENSE-lucide.txt`
- **Source:** [Lucide](https://lucide.dev) via [`lucide-static@1.96.0`](https://www.npmjs.com/package/lucide-static/v/1.96.0), fetched by `scripts/fetch-icons.mjs` from `https://unpkg.com/lucide-static@1.96.0`
- **Copyright:** Copyright (c) 2026 Lucide Icons and Contributors
- **License:** ISC License. Icons derived from the Feather project (listed in the license file) are under the MIT License, Copyright (c) 2013-present Cole Bemis.
- **Changes:** The SVG files were normalized to a 24x24 viewBox using `stroke="currentColor"`, without redesigning the artwork. `gui/icon-data.js` embeds the icon bodies to draw 64x64 SVG project badges.

The full license text shipped with the icons (`gui/icons/LICENSE-lucide.txt`) is reproduced below:

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## OpenCode packages

Session Studio runs inside OpenCode and uses `@opencode/plugin` (declared as a runtime dependency in `package.json`) and `@opencode/ui` (loaded by the desktop GUI half). These packages are part of the OpenCode project, are not authored by Session Studio, and are not bundled in this package's tarball. They are governed by OpenCode's own licenses and terms; see https://opencode.ai and https://www.npmjs.com/package/@opencode/plugin.

## Development-only tools

The test suite and development scripts (`scripts/fetch-icons.mjs`, `scripts/build-icons.mjs`, `scripts/install.mjs`) use only Node.js built-in modules (`node:assert/strict`, `node:fs/promises`, `node:module`, `node:os`, `node:path`, `node:test`, `node:url`); no third-party test framework is bundled or required.