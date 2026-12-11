const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  addFolders: (dir) => ipcRenderer.invoke('folders:add', dir),
  removeFolder: (dir) => ipcRenderer.invoke('folders:remove', dir),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  scan: () => ipcRenderer.invoke('library:scan'),
  toggleFav: (id) => ipcRenderer.invoke('fav:toggle', id),
  audioBytes: (src) => ipcRenderer.invoke('audio:bytes', src),
  startDrag: (files) => ipcRenderer.send('drag:start', files),
  reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
  openDownloads: () => ipcRenderer.invoke('downloads:open'),
  popupMenu: (items) => ipcRenderer.invoke('menu:popup', items),
  openUrl: (u) => ipcRenderer.invoke('shell:open', u),
  searchOnline: (q) => ipcRenderer.invoke('online:search', q),
  checkSource: (id, key) => ipcRenderer.invoke('sources:check', { id, key }),
  download: (item) => ipcRenderer.invoke('online:download', item),
  sendToResolve: (payload) => ipcRenderer.invoke('resolve:send', payload),
  on: (channel, fn) => {
    const allowed = ['library:progress', 'library:meta'];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
