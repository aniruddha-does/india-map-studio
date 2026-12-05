# Notice and attribution

India Map Studio is a desktop wrapper and extension of the **Map Maker** from the
**India Geodata** project by Yashveer Singh.

- Source: https://github.com/yashveeeeeeer/india-geodata
- Snapshot used: commit `8543fdd20a6205f09a156e9e10a2b53c996ef82e` (2 December 2026)
- License: Creative Commons Attribution 4.0 International (CC BY 4.0),
  https://creativecommons.org/licenses/by/4.0/ -- full text in `UPSTREAM-LICENSE.txt`

## What came from India Geodata

- `renderer/js/maps-core.js`, `renderer/js/maps.js` (Map Maker logic)
- `renderer/css/main.css`, `renderer/css/maps.css` (styles)
- `renderer/index.html` (derived from `docs/maps/index.html`)
- `renderer/data/*.topo.json` (boundary layers from `docs/maps/data/`)
- `renderer/vendor/xlsx.full.min.js` (SheetJS Community Edition, Apache-2.0)

## Changes made (CC BY 4.0 requires this statement)

- The page was converted from a Jekyll template to a standalone page that loads everything locally.
- `maps.js` was extended with: an optional middle colour for custom gradients; a horizontal
  legend layout and an optional legend box; three north arrow styles (classic, simple,
  compass rose) with rotation. These settings are saved in projects like the others.
- Version 2: selection of several states and districts; multi-variable and multi-period data; matching by unique area id; batch map export; an analysis workbench (`stats-core.js`, `analysis.js`, `regions.js`).
- Added the Electron shell (`main.js`), `renderer/js/desktop.js`, `renderer/css/app.css`,
  the build scripts and the icon.

This is an independent adaptation. It is not endorsed by the India Geodata author.

## Boundary data

The boundary layers combine several public sources (for example LGD, Survey of India and
DataMeet) and mix vintages, especially the electoral layers. Dataset-level licences and notes
are in each `data/*/metadata.json` in the India Geodata repository. Check them before
publishing a map.

## Libraries installed from npm (copied to `renderer/vendor` by `npm install`)

- D3 (ISC), topojson-client (ISC), jsPDF (MIT). Their licence files are copied to
  `renderer/vendor/licenses/`.
- Electron (MIT) and electron-builder (MIT) are used to build the app.
