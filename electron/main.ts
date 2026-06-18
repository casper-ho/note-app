import { app as electronApp, BrowserWindow, shell } from "electron";
import http from "node:http";
import path from "node:path";

let server: http.Server | null = null;
let serverUrl: string | null = null;

electronApp.setName("HNote");

async function startLocalServer(): Promise<string> {
  if (serverUrl) return serverUrl;
  process.env.DB_PATH = path.join(electronApp.getPath("userData"), "notes.db");
  process.env.STATIC_DIR = path.join(__dirname, "..", "dist");

  // The existing backend is CommonJS and is loaded only after Electron paths exist.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const expressApp = require(path.join(__dirname, "..", "server.js"));
  server = http.createServer(expressApp);

  await new Promise<void>((resolve, reject) => {
    server?.once("error", reject);
    server?.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("无法启动本地服务");
  }
  serverUrl = `http://127.0.0.1:${address.port}`;
  return serverUrl;
}

async function createWindow(): Promise<void> {
  const baseUrl = await startLocalServer();
  const window = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 390,
    minHeight: 640,
    backgroundColor: "#f4f1e8",
    title: "HNote",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  await window.loadURL(baseUrl);
}

electronApp.whenReady().then(async () => {
  await createWindow();
  electronApp.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

electronApp.on("window-all-closed", () => {
  if (process.platform !== "darwin") electronApp.quit();
});

electronApp.on("before-quit", () => {
  server?.close();
  server = null;
  serverUrl = null;
});
