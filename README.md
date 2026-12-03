# India Map Studio

An offline desktop app for making maps of India from a spreadsheet. Pick states, districts, blocks or constituencies, load a CSV or Excel file, and the map is coloured by your numbers. Everything runs on your computer; nothing is uploaded.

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
4. After a few minutes, open the finished run and download **India-Map-Studio-Windows** from the Artifacts section. Unzip it to get the installer and the portable exe.

## Using it

1. **Region**: choose India or one state, then what to divide it into: states, districts, sub-districts, blocks, parliamentary or assembly constituencies.
2. **Data**: paste from Excel, or use File > Open data file (`.csv`, `.xlsx`, `.xls`, `.ods`). Put region names in the first column and values after it; pick the sheet and value column if there are several. Misspelt names are matched automatically and you can fix the rest. You can also drop a file anywhere on the window.
3. **Colours and gradient**: palettes, reverse, equal-count / equal-range / smooth scale, and a custom low-to-high gradient with an optional **middle colour** (new).
4. **Legend**: title, position, size, plus **horizontal or vertical layout** and an optional **box** (new). Drag it anywhere on the canvas.
5. **Direction**: a north arrow in three styles, **classic, simple arrow or compass rose**, with a **rotation** setting (new).
6. **Everything else**: borders, labels, number formats (12,34,567 and lakh/crore), title, subtitle and source text, canvas size, frame, background, map zoom (Ctrl/Cmd + scroll, drag to pan).
7. **Export**: PNG, large PNG, SVG, PDF, or copy the image. Save the whole map as a `.mapmaker.json` project and reopen it later.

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
renderer/js/desktop.js   Small desktop additions (file drop anywhere, save toast)
renderer/css/app.css     Desktop layout overrides
renderer/data/           Boundary layers
scripts/prepare-vendor.js  Copies libraries from node_modules after install
```

## Security notes

The page is served from a private `app://` origin with a strict Content Security Policy (no remote scripts or network requests). The window runs sandboxed with context isolation and no Node access, there is no preload script, web links open in your browser, and all permission requests are denied except the clipboard write used by "Copy image".

## Status

The web layer (everything in `renderer/`) was tested in headless Chrome: rendering of all layers, data matching, gradients, the middle colour, all north arrow styles and rotation, legend layout and box, saved settings, drag-and-drop loading, SVG and project export, and that the canvas fits the window at common screen sizes. The Electron shell (`main.js`: menus, Save dialogs, `app://` serving, packaging) was written but **not launched** where this was built, because package installs were unavailable there. Expect to run it once yourself with `npm start` and report anything odd. PDF export depends on jsPDF from `npm install` and was likewise not exercised.
