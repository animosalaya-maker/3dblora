// The only bridge between the site and Windows: version, update notice and "install the update".
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("bloraDesktop", {
  version: () => ipcRenderer.invoke("blora:version"),
  installUpdate: () => ipcRenderer.invoke("blora:install-update"),
  onUpdate: callback => { const fn = (_e, info) => callback(info); ipcRenderer.on("blora:update", fn); return () => ipcRenderer.removeListener("blora:update", fn); },
  onProgress: callback => { const fn = (_e, percent) => callback(percent); ipcRenderer.on("blora:update-progress", fn); return () => ipcRenderer.removeListener("blora:update-progress", fn); }
});
