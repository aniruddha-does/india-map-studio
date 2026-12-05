'use strict';

const { app, BrowserWindow, Menu, protocol, net, shell, dialog, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, 'renderer');
const ORIGIN = 'app://studio';
const ISSUES_URL = 'https://github.com/yashveeeeeeer/india-geodata/issues/new';
const DATA_URL = 'https://github.com/yashveeeeeeer/india-geodata';

// The UI is served from a private app:// origin so that fetch() and localStorage behave
// like a normal web page (file:// blocks fetch of the boundary files).
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

let win = null;
let lastSaveDir = null;

// ---------------------------------------------------------------------------
//  Helpers to drive the existing Map Maker UI from native menus
// ---------------------------------------------------------------------------
// userGesture = true lets a menu click open the page's file chooser.
function clickInPage(selector) {
  if (!win || win.isDestroyed()) return;
  const code = '(function(){var e=document.querySelector(' + JSON.stringify(selector) + ');if(e&&!e.disabled)e.click();})()';
  win.webContents.executeJavaScript(code, true).catch(() => {});
}

function toast(message) {
  if (!win || win.isDestroyed()) return;
  const code = 'window.__studioToast && window.__studioToast(' + JSON.stringify(message) + ')';
  win.webContents.executeJavaScript(code).catch(() => {});
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open data file...', accelerator: 'CmdOrCtrl+O', click: () => clickInPage('#fileInput') },
        { label: 'Open project...', accelerator: 'CmdOrCtrl+Shift+O', click: () => clickInPage('#openProject') },
        { label: 'Save project', accelerator: 'CmdOrCtrl+S', click: () => clickInPage('[data-export="project"]') },
        { type: 'separator' },
        {
          label: 'Export',
          submenu: [
            { label: 'PNG', accelerator: 'CmdOrCtrl+E', click: () => clickInPage('[data-export="png"][data-scale="2"]') },
            { label: 'PNG (large)', click: () => clickInPage('[data-export="png"][data-scale="4"]') },
            { label: 'SVG', click: () => clickInPage('[data-export="svg"]') },
            { label: 'PDF', click: () => clickInPage('[data-export="pdf"]') },
            { label: 'Copy image', click: () => clickInPage('[data-export="copy"]') }
          ]
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'Analysis',
      submenu: [{ label: 'Open analysis workbench', accelerator: 'CmdOrCtrl+Shift+A', click: () => clickInPage('#openAnalysis') }]
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom', label: 'Actual size (interface)' },
        { role: 'zoomIn', label: 'Larger interface' },
        { role: 'zoomOut', label: 'Smaller interface' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }])
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'India Geodata (data source)', click: () => shell.openExternal(DATA_URL) },
        { label: 'Report a problem', click: () => shell.openExternal(ISSUES_URL) },
        { type: 'separator' },
        {
          label: 'About India Map Studio',
          click: () => {
            const options = {
              type: 'info',
              title: 'About India Map Studio',
              message: 'India Map Studio ' + app.getVersion(),
              detail:
                'Maps and spatial analysis of India from a spreadsheet, fully offline.\n\n' +
                'Map Maker code and boundary data: India Geodata by Yashveer Singh, CC BY 4.0 ' +
                '(' + DATA_URL + '). Changes were made for this desktop app; see NOTICE.md.\n\n' +
                'Boundary sources vary by layer (LGD, Survey of India, DataMeet and others). ' +
                'Check each dataset before publishing.'
            };
            if (win && !win.isDestroyed()) dialog.showMessageBox(win, options); else dialog.showMessageBox(options);
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
//  Window
// ---------------------------------------------------------------------------
function isInternal(url) {
  return url.startsWith(ORIGIN + '/');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    backgroundColor: '#ffffff',
    title: 'India Map Studio',
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.webContents.setVisualZoomLevelLimits(1, 1);   // the map handles pinch / ctrl+wheel zoom itself

  // Never navigate away from the app; send web links to the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
  });

  win.loadURL(ORIGIN + '/index.html');
}

// ---------------------------------------------------------------------------
//  App lifecycle
// ---------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    // Serve renderer/ over app://studio/ with path-traversal protection.
    protocol.handle('app', (request) => {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      const file = path.normalize(path.join(ROOT, rel));
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      return net.fetch(pathToFileURL(file).toString());
    });

    // Only the clipboard write used by "Copy image" is allowed; everything else is denied.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });

    // Exports are ordinary browser downloads in the page; give them a native Save dialog.
    session.defaultSession.on('will-download', (_event, item) => {
      const name = item.getFilename();
      const defaultPath = path.join(lastSaveDir || app.getPath('downloads'), name);
      item.setSaveDialogOptions({ defaultPath, title: 'Save ' + name });
      item.once('done', (_e, state) => {
        if (state === 'completed') {
          const saved = item.getSavePath();
          if (saved) lastSaveDir = path.dirname(saved);
          toast('Saved ' + path.basename(saved || name));
        }
      });
    });

    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
