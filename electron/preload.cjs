const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  print: () => ipcRenderer.invoke('nodedesk:print'),
  printToPdf: (suggestedName) => ipcRenderer.invoke('nodedesk:print-to-pdf', suggestedName),
});
