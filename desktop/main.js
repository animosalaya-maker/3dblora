// BLORA CAD for Windows: a window onto the BLORA CAD site (which keeps working offline once opened),
// with a normal installer/uninstaller and update notices from GitHub Releases.
const { app, BrowserWindow, shell, ipcMain, Menu } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("node:path");

const SITE = "https://belora.alaya.business";
const START = SITE + "/engineering";
// sign-in with Google happens inside the window; everything else from outside opens in the browser
const INSIDE = [new URL(SITE).host, "accounts.google.com", "accounts.youtube.com"];
let win = null, pendingUpdate = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, backgroundColor: "#15160f", title: "BLORA CAD",
    icon: path.join(__dirname, "icon.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.loadURL(START).catch(() => win.loadFile(path.join(__dirname, "offline.html")));
  win.webContents.on("did-fail-load", (_e, code, _d, url, isMain) => { if (isMain && code !== -3 && url.startsWith(SITE)) win.loadFile(path.join(__dirname, "offline.html")); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (INSIDE.includes(new URL(url).host)) return { action: "allow" };
    void shell.openExternal(url); return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    let host = ""; try { host = new URL(url).host; } catch { /* ignore */ }
    if (url.startsWith("file:") || INSIDE.includes(host)) return;
    event.preventDefault(); void shell.openExternal(url);
  });
  win.webContents.on("did-finish-load", () => { if (pendingUpdate) win.webContents.send("blora:update", pendingUpdate); });
}

// ---------------------------------------------------------------- updates (shown in the page, top right)
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.on("update-available", info => { pendingUpdate = { version: info.version }; win?.webContents.send("blora:update", pendingUpdate); });
autoUpdater.on("download-progress", p => win?.webContents.send("blora:update-progress", Math.round(p.percent)));
autoUpdater.on("update-downloaded", () => autoUpdater.quitAndInstall(false, true));
autoUpdater.on("error", () => win?.webContents.send("blora:update-progress", -1));
ipcMain.handle("blora:install-update", async () => { await autoUpdater.downloadUpdate(); return true; });
ipcMain.handle("blora:version", () => app.getVersion());
const check = () => { if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => undefined); };

app.whenReady().then(() => {
  createWindow();
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
});
app.on("window-all-closed", () => app.quit());
