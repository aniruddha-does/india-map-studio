# India Map Studio

An offline desktop app for mapping and spatial analysis of India from a spreadsheet. Pick one or several states, districts, blocks or constituencies, load a CSV or Excel file, and map or analyse your numbers. Everything runs on your computer; nothing is uploaded.

It is built on the Map Maker from [India Geodata](https://github.com/yashveeeeeeer/india-geodata) (CC BY 4.0), packaged with Electron, with a few extra features. See `NOTICE.md` for credit and the list of changes.

## Run it

Needs [Node.js](https://nodejs.org/) (current LTS) and an internet connection for the first install.

```bash
cd india-map-studio
npm install     # installs Electron and copies D3, topojson-client and jsPDF into renderer/vendor
npm start
```

## Build an installer

```bash
npm run dist          # for the OS you are on
npm run dist:win      # Windows installer + portable exe
npm run dist:mac      # macOS dmg
npm run dist:linux    # Linux AppImage
```

Files appear in `dist/`. Build on the OS you are targeting (a dmg needs a Mac). The installers are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn on first launch until you add code signing.

## Build the Windows exe on GitHub (no Node.js needed on your PC)

1. Create a free GitHub account and a new repository (private is fine).
2. Upload the contents of this folder to the repository, including the hidden-looking `.github` folder, so that `package.json` sits at the top level.
3. Open the repository's **Actions** tab, choose **Build Windows app**, and click **Run workflow**.
4. After a few minutes, open the finished run and download **India-Map-Studio-Windows** from the Artifacts section. Unzip it to get:
   - `India-Map-Studio-Portable-2.0.0.exe`, which runs without installation.
   - `India-Map-Studio-Setup-2.0.0.exe`, the installer.

The files are unsigned, so Windows SmartScreen may warn on first launch (More info > Run anyway).

## Using it

1. **Region**: tick any number of states (or use a ready-made or saved group, or type a list such as `Andhra, Telangana`), then choose what to divide them into: states, districts, sub-districts, blocks, parliamentary or assembly constituencies. You can also pick several districts.
2. **Data**: paste from Excel, or use File > Open data file (`.csv`, `.xlsx`, `.xls`, `.ods`). Put region names in the first column and values after it; pick the sheet and value column if there are several. Misspelt names are matched automatically and you can fix the rest. You can also drop a file anywhere on the window.
3. **Colours and gradient**: palettes, reverse, equal-count / equal-range / smooth scale, and a custom low-to-high gradient with an optional **middle colour** (new).
4. **Legend**: title, position, size, plus **horizontal or vertical layout** and an optional **box** (new). Drag it anywhere on the canvas.
5. **Direction**: a north arrow in three styles, **classic, simple arrow or compass rose**, with a **rotation** setting (new).
6. **Everything else**: borders, labels, number formats (12,34,567 and lakh/crore), title, subtitle and source text, canvas size, frame, background, map zoom (Ctrl/Cmd + scroll, drag to pan).
7. **Export**: PNG, large PNG, SVG, PDF, or copy the image. Save the whole map as a `.mapmaker.json` project and reopen it later.

## Data for analysis

One row per area, names in the first column, any number of numeric columns after it. Add a `state` column to separate same-named places. For several years, use long format with a `year` column:

```
state,district,year,income,population
Andhra Pradesh,Guntur,2011,52000,2091
Andhra Pradesh,Guntur,2021,98000,2200
```

The numbers above are made up. **Template CSV** gives the area list for the current selection; its `lgd_code` column matches exactly (a code shared by several areas gets a suffix such as `0-3`).

## Analysis workbench (Ctrl/Cmd + Shift + A)

| Tab | What it gives |
|---|---|
| Moran's I and LISA | Global Moran's I (analytic and permutation inference), Geary's C, scatterplot, LISA cluster and significance maps, bivariate version, false discovery rate or Bonferroni correction, Moran's I over time |
| Hot spots | Getis-Ord Gi* map |
| Inequality | Gini, Theil T and L, CV, Atkinson, percentile ratios, Lorenz curve, weights, Theil within/between decomposition, trend over periods |
| Convergence | Absolute and conditional beta convergence, speed, half-life, sigma convergence, spatial lag or error form |
| Spatial regression | OLS with robust errors, residual Moran's I and LM tests; SLX; spatial lag (2SLS) with direct and indirect effects; spatial error (generalised moments) |
| New variables | Per capita and ratios, location quotient, growth, annual growth, sum, difference, log, z-score, share, rank |

Neighbour rules: queen, rook, second-order queen, k nearest, distance band, inverse distance. Results export to Excel, CSV, LaTeX and GeoJSON; neighbour lists export as GAL for GeoDa or PySAL.

**Method notes**

- Neighbours are built only among the areas on screen that have data. Areas outside the selection are ignored, so results near its edge can differ from an all-India run.
- Contiguity comes from the simplified drawing boundaries; distances are between area centroids.
- Local p-values are conditional permutation pseudo p-values. A different random generator means they will differ slightly from GeoDa or PySAL.
- The lag and error models are not maximum likelihood, so their estimates will differ from ML software. The error model reports no standard error for lambda.
- District boundaries change over time. The app does not harmonise old and new districts; do that before comparing years.

## Many maps at once

Export panel > **Many maps at once**: one map per state or per year, on a shared colour scale, as a ZIP of files or a single grid. Titles may use `{area}`, `{period}` and `{variable}`.

| Shortcut | Action |
|---|---|
| Ctrl/Cmd + O | Open data file |
| Ctrl/Cmd + Shift + O | Open project |
| Ctrl/Cmd + S | Save project |
| Ctrl/Cmd + E | Export PNG |

Your settings are remembered between sessions on this computer. Exports use your system's Save dialog and remember the last folder.

## Boundary data

The six layers in `renderer/data/` are the simplified TopoJSON files the India Geodata Map Maker uses (about 13 MB in total). They are made for drawing maps, not for measuring. For analysis, use the full datasets in the India Geodata repository. To update the layers, replace the files with the newer ones from `docs/maps/data/` upstream. Electoral layers mix boundary vintages; check the notes before publishing.

## Project layout

```
main.js                  Electron main process: window, menu, save dialogs, security
renderer/index.html      The app page (from the Map Maker, plus the new controls)
renderer/js/maps.js      Map Maker logic (upstream, with the extensions listed in NOTICE.md)
renderer/js/stats-core.js  Statistics (no page code; tested by `npm test`)
renderer/js/analysis.js    Analysis workbench
renderer/js/regions.js     Multi-select state and district pickers
renderer/js/desktop.js   Small desktop additions (file drop anywhere, save toast)
renderer/css/app.css     Desktop layout overrides
renderer/data/           Boundary layers
scripts/prepare-vendor.js  Copies libraries from node_modules after install
```

## Security notes

The page is served from a private `app://` origin with a strict Content Security Policy (no remote scripts or network requests). The window runs sandboxed with context isolation and no Node access, there is no preload script, web links open in your browser, and all permission requests are denied except the clipboard write used by "Copy image".

## Status

`npm test` checks the statistics. The web layer (`renderer/`) was exercised in headless Chromium: multi-state and multi-district selection, all six boundary levels, the workbench tabs, batch export and reload. The Electron shell, the Windows build and PDF export were **not** run when version 2.0.0 was written; try them after building.
