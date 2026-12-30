const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = process.env.ELECTRON_DEV === '1' || !app.isPackaged;
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

function isExternalUrl(url) {
  if (!url) return false;
  if (url.startsWith('file://')) return false;
  if (url.startsWith(DEV_URL)) return false;
  return (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('mailto:') ||
    url.startsWith('tel:')
  );
}

let mainWindow = null;

function createWindow() {
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  const pngPath = path.join(__dirname, '..', 'build', 'icon.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : fs.existsSync(pngPath) ? pngPath : undefined;
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 720,
    title: 'Node Desk ERP — Amity Node',
    backgroundColor: '#FFFFFF',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: isDev,
    },
  });

  // Block DevTools keyboard shortcuts (F12, Ctrl+Shift+I, Ctrl+Shift+J) in production builds
  if (!isDev) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const key = String(input.key || '').toLowerCase();
      const isF12 = key === 'f12';
      const isInspect = (input.control || input.meta) && input.shift && (key === 'i' || key === 'j' || key === 'c');
      if (isF12 || isInspect) {
        event.preventDefault();
      }
    });
    win.webContents.on('devtools-opened', () => {
      win.webContents.closeDevTools();
    });
  }

  // Ensure external links (WhatsApp, amitynode.com, mailto) open in the default OS browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (isExternalUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Keep consistent desktop title
  win.on('page-title-updated', (e) => {
    e.preventDefault();
    win.setTitle('Node Desk ERP — Amity Node');
  });

  if (isDev) {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow = win;
}

// Native Print & Save-as-PDF IPC handlers for smooth A4 invoice output
ipcMain.handle('nodedesk:print', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return { ok: false, error: 'Window unavailable.' };
  return new Promise((resolve) => {
    win.webContents.print(
      { silent: false, printBackground: true, margins: { marginType: 'default' } },
      (success, failureReason) => {
        if (!success && failureReason !== 'cancelled') {
          resolve({ ok: false, error: failureReason || 'Print failed.' });
        } else {
          resolve({ ok: success });
        }
      }
    );
  });
});

ipcMain.handle('nodedesk:print-to-pdf', async (event, suggestedName) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return { ok: false, error: 'Window unavailable.' };
  try {
    const cleanName = String(suggestedName || 'NodeDesk_Document')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 80);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save PDF — Node Desk ERP',
      defaultPath: `${cleanName}.pdf`,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };

    const pdfData = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
    });
    fs.writeFileSync(filePath, pdfData);
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'PDF export failed.' };
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
