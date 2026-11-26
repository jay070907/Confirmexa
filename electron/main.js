'use strict';

/**
 * Confirmexa — Electron main process
 *
 * Responsibilities:
 *  1. Spawn the bundled Python/Flask server as a child process
 *  2. Wait for the server to be healthy (polls /api/health)
 *  3. Create the BrowserWindow pointing at http://127.0.0.1:5000
 *  4. Kill the Python server cleanly on app exit
 */

const { app, BrowserWindow, dialog, Menu, shell, session } = require('electron');
const { spawn }  = require('child_process');
const path       = require('path');
const http       = require('http');

// ─── Constants ───────────────────────────────────────────────────────────────

const PORT       = 5000;
const SERVER_URL = `http://127.0.0.1:${PORT}`;
const MAX_RETRIES        = 40;   // 40 × 750 ms = 30 s max wait
const RETRY_INTERVAL_MS  = 750;

// ─── State ───────────────────────────────────────────────────────────────────

let mainWindow    = null;
let pythonProcess = null;
let isQuitting    = false;

// ─── Python Server ───────────────────────────────────────────────────────────

/**
 * Resolve the path to the bundled Python server EXE.
 * In packaged mode: resources/confirmexa-server/confirmexa-server.exe
 * In dev mode: the Python process is expected to be running separately.
 */
function getPythonServerPath() {
  if (app.isPackaged) {
    return path.join(
      process.resourcesPath,
      'confirmexa-server',
      'confirmexa-server.exe'
    );
  }
  return null; // dev mode — run Python manually
}

function startPythonServer() {
  const serverExe = getPythonServerPath();

  if (!serverExe) {
    console.log('[Confirmexa] Dev mode — expecting Python server on port', PORT);
    return;
  }

  console.log('[Confirmexa] Starting Python server:', serverExe);

  pythonProcess = spawn(
    serverExe,
    ['--no-browser', '--port', String(PORT)],
    {
      detached: false,
      stdio: 'ignore',       // Silence output; Electron manages the UI
      windowsHide: true,     // Don't show a console window on Windows
    }
  );

  pythonProcess.on('error', (err) => {
    if (isQuitting) return;
    console.error('[Confirmexa] Python server error:', err);
    dialog.showErrorBox(
      'Confirmexa — Startup Error',
      `The application server could not be started.\n\n${err.message}\n\nPlease reinstall the application.`
    );
    app.quit();
  });

  pythonProcess.on('exit', (code, signal) => {
    if (isQuitting) return;
    if (code !== 0 && code !== null) {
      console.error(`[Confirmexa] Python server exited unexpectedly (code ${code})`);
    }
  });
}

function killPythonServer() {
  if (pythonProcess) {
    try {
      // On Windows, use taskkill to ensure the whole process tree is killed
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(pythonProcess.pid), '/T', '/F']);
      } else {
        pythonProcess.kill('SIGTERM');
      }
    } catch (e) {
      console.error('[Confirmexa] Could not kill Python process:', e);
    }
    pythonProcess = null;
  }
}

// ─── Health Check ─────────────────────────────────────────────────────────────

/**
 * Poll /api/health until the Flask server responds with 200.
 * Returns a Promise that resolves when ready or rejects after MAX_RETRIES.
 */
function waitForServer() {
  return new Promise((resolve, reject) => {
    let attempts = 0;

    const attempt = () => {
      attempts++;
      const req = http.get(`${SERVER_URL}/api/health`, (res) => {
        if (res.statusCode === 200) {
          console.log(`[Confirmexa] Server ready after ${attempts} attempt(s).`);
          resolve();
        } else {
          scheduleRetry();
        }
        // Drain the response to free the socket
        res.resume();
      });

      req.on('error', scheduleRetry);
      req.setTimeout(500, () => { req.destroy(); scheduleRetry(); });
    };

    const scheduleRetry = () => {
      if (attempts >= MAX_RETRIES) {
        reject(new Error(`Server did not respond after ${attempts} attempts (~${Math.round(MAX_RETRIES * RETRY_INTERVAL_MS / 1000)}s).`));
      } else {
        setTimeout(attempt, RETRY_INTERVAL_MS);
      }
    };

    attempt();
  });
}

// ─── Window ───────────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width:     1400,
    height:    900,
    minWidth:  1150,
    minHeight: 720,
    title:     'Confirmexa',
    icon:      path.join(__dirname, 'logo.ico'),
    backgroundColor: '#0f1117',   // Match app dark background for no flash
    webPreferences: {
      nodeIntegration:  false,
      contextIsolation: true,
      webSecurity:      true,
    },
    show: false,   // Reveal only once the page has loaded (no white flash)
  });

  // Disable HTTP cache so JS/CSS changes are always picked up immediately
  mainWindow.webContents.session.clearCache();

  // Load the Flask SPA
  mainWindow.loadURL(SERVER_URL);

  // Reveal window on first paint
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Intercept downloads to clean up the "Save As" overlay
  session.defaultSession.on('will-download', (event, item, webContents) => {
    // Instruct the native save dialog to show a friendly title instead of the raw API URL
    item.setSaveDialogOptions({
      title: 'Save File - ' + item.getFilename(),
      defaultPath: item.getFilename()
    });
  });

  // Open external links in the system browser, not in the app window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Intercept internal download endpoints to prevent opening blank windows
    if (url.includes('/api/evidence/download') || url.includes('/download')) {
      mainWindow.webContents.downloadURL(url);
      return { action: 'deny' };
    }
    
    // Open genuinely external links in default browser
    if (!url.startsWith(SERVER_URL)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Remove the default menu bar (the app has its own navigation)
  Menu.setApplicationMenu(null);
}

// ─── App Lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  // Start the Python/Flask backend
  startPythonServer();

  // Show a loading dialog if the server is taking a while
  let loadingWin = null;
  const slowTimer = setTimeout(() => {
    loadingWin = new BrowserWindow({
      width: 400,
      height: 200,
      frame: false,
      alwaysOnTop: true,
      resizable: false,
      webPreferences: { nodeIntegration: false },
    });
    loadingWin.loadURL(`data:text/html,
      <html><body style="background:#0f1117;color:#fff;font-family:sans-serif;
        display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;">
        <img src="${SERVER_URL}/assets/logo.png" style="width:80px;margin-bottom:20px;" onerror="this.style.display='none'">
        <h2 style="margin:0 0 8px;font-size:18px;">Starting Confirmexa…</h2>
        <p style="margin:0;opacity:0.5;font-size:13px;">Please wait a moment</p>
      </body></html>`
    );
  }, 2000); // Show loading only if startup takes > 2s

  try {
    await waitForServer();
    clearTimeout(slowTimer);
    if (loadingWin) { loadingWin.close(); loadingWin = null; }
    createWindow();
  } catch (err) {
    clearTimeout(slowTimer);
    if (loadingWin) { loadingWin.close(); loadingWin = null; }
    console.error('[Confirmexa] Server startup failed:', err);
    dialog.showErrorBox(
      'Confirmexa — Failed to Start',
      `The application server did not start in time.\n\n${err.message}\n\nPlease try launching the app again. If the problem persists, reinstall Confirmexa.`
    );
    app.quit();
  }
});

// On macOS, re-create the window when the dock icon is clicked
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Quit when all windows are closed (except macOS)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Clean shutdown — always kill the Python server
app.on('before-quit', () => {
  isQuitting = true;
  killPythonServer();
});

app.on('will-quit', () => {
  killPythonServer();
});
