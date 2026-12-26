const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('onFrame', (draw) => ipcRenderer.on('frame', (_event, frame) => draw(frame)));
