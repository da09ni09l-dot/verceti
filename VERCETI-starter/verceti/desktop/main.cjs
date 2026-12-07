const { app, BrowserWindow, shell } = require("electron");
const { autoUpdater } = require("electron-updater");

const APP_URL = "https://radagov.vercel.app";
const APP_ORIGIN = new URL(APP_URL).origin;
const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000;

function configureAutoUpdates() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-downloaded", () => {
    new (require("electron").Notification)({
      title: "RADA GOV оновлено",
      body: "Оновлення завантажено. Воно встановиться після перезапуску програми."
    }).show();
  });

  autoUpdater.on("error", (error) => {
    console.warn("RADA GOV update check failed:", error.message);
  });

  const check = () => autoUpdater.checkForUpdatesAndNotify().catch((error) => {
    console.warn("RADA GOV update check failed:", error.message);
  });

  check();
  setInterval(check, UPDATE_CHECK_INTERVAL);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 650,
    title: "RADA GOV",
    autoHideMenuBar: true,
    backgroundColor: "#0b1220",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("mailto:")) shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    try {
      if (new URL(url).origin !== APP_ORIGIN) {
        event.preventDefault();
        if (url.startsWith("https://") || url.startsWith("mailto:")) shell.openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.loadURL(APP_URL);
}

app.setName("RADA GOV");
if (process.platform === "win32") app.setAppUserModelId("gov.rada.desktop");

app.whenReady().then(() => {
  createWindow();
  configureAutoUpdates();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
