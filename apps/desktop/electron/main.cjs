'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { app, ipcMain, desktopCapturer, session, dialog } = require('electron');
const { DeviceManager } = require('../android-control/device-manager.cjs');
const { ScrcpyManager } = require('../android-control/scrcpy-manager.cjs');
const { CaptureManager } = require('../windows-control/capture-manager.cjs');
const { RemoteInputBridge } = require('./remote-input-bridge.cjs');
const { registerIpc } = require('./ipc-handlers.cjs');
const { createWindow } = require('./window-manager.cjs');

let scrcpy;
let capture;
let remoteInput;
let win;
let serverProcess;

// Keep existing settings and installer upgrade identity when branded as PocketDesk.
app.setPath('userData', path.join(app.getPath('appData'), 'LaptopScreenMirror'));

function startBackend() {
  const serverEntry = app.isPackaged
    ? path.join(process.resourcesPath, 'server/src/index.js')
    : path.join(__dirname, '../../../server/src/index.js');
  if (!fs.existsSync(serverEntry)) {
    console.warn('[ELECTRON] Bundled backend not found; expecting an external server.');
    return;
  }
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(serverEntry),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '8787',
      SERVE_WEB: 'false',
      ELECTRON_RUN_AS_NODE: '1',
      ...(app.isPackaged ? { NODE_PATH: path.join(process.resourcesPath, 'app.asar', 'node_modules') } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  serverProcess.stdout.on('data', (data) => console.log(`[SERVER] ${data}`));
  serverProcess.stderr.on('data', (data) => console.error(`[SERVER] ${data}`));
  serverProcess.on('error', (error) => console.error('[ELECTRON] Backend failed to start:', error));
  serverProcess.on('exit', (code, signal) => {
    if (code || signal) console.error(`[ELECTRON] Backend exited code=${code} signal=${signal}`);
  });
}

function isAllowedNavigation(url, devUrl, builtIndex) {
  if (devUrl) {
    try { return new URL(url).origin === new URL(devUrl).origin; } catch { return false; }
  }
  return url === pathToFileURL(builtIndex).href;
}

app.whenReady().then(async () => {
  startBackend();
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false,
      });
      callback(sources.length ? { video: sources[0] } : {});
    } catch (error) {
      console.error('[ELECTRON] Display capture source lookup failed:', error);
      callback({});
    }
  });

  const devices = new DeviceManager();
  scrcpy = new ScrcpyManager();
  capture = new CaptureManager(desktopCapturer);
  const nativeBridgePath = app.isPackaged
    ? path.join(process.resourcesPath, 'native/windows-input/RemoteInputBridge.exe')
    : path.join(__dirname, '../../../native/windows-input/bin/Release/net8.0-windows/RemoteInputBridge.exe');
  remoteInput = new RemoteInputBridge(nativeBridgePath);
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const builtIndex = app.isPackaged
    ? path.join(process.resourcesPath, 'web-client/dist/index.html')
    : path.join(__dirname, '../../web-client/dist/index.html');
  win = createWindow(path.join(__dirname, 'preload.cjs'));
  const isTrustedSender = (event) => {
    if (!win || event.sender !== win.webContents) return false;
    return isAllowedNavigation(event.senderFrame?.url || '', devUrl, builtIndex);
  };
  registerIpc({
    ipcMain,
    deviceManager: devices,
    scrcpyManager: scrcpy,
    captureManager: capture,
    remoteInputBridge: remoteInput,
    isTrustedSender,
    confirmRemoteControl: async () => {
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Allow mobile remote control?',
        message: 'Give the approved mobile viewer control of this computer?',
        detail: 'The viewer can click, scroll, move the pointer, and type while this session is active.',
        buttons: ['Allow remote control', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      return result.response === 0;
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, devUrl, builtIndex)) event.preventDefault();
  });
  win.webContents.on('did-fail-load', (_event, code, description, url) => console.error(`[ELECTRON] Renderer failed to load (${code}): ${description} ${url}`));
  win.webContents.on('render-process-gone', (_event, details) => console.error('[ELECTRON] Renderer exited:', details));
  win.webContents.on('console-message', (_event, level, message, line, source) => console.log(`[ELECTRON:console:${level}] ${message} (${source}:${line})`));

  try {
    if (devUrl) await win.loadURL(devUrl);
    else if (fs.existsSync(builtIndex)) await win.loadFile(builtIndex);
    else throw new Error(`Built UI not found: ${builtIndex}. Run the web build before launching Electron.`);
    console.log(`[ELECTRON] Loaded ${devUrl || builtIndex}`);
    setTimeout(async () => {
      try {
        const state = await win.webContents.executeJavaScript('JSON.stringify({ready:document.readyState,body:document.body?.innerText?.slice(0,500)||"",root:document.getElementById("root")?.innerHTML?.length||0})');
        console.log('[ELECTRON] Renderer state:', state);
      } catch (error) {
        console.error('[ELECTRON] Renderer inspection failed:', error);
      }
    }, 1500);
  } catch (error) {
    console.error('[ELECTRON] Window load failed:', error);
  }
});

app.on('before-quit', () => {
  scrcpy?.stop();
  remoteInput?.stop();
  capture?.stop();
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
});
