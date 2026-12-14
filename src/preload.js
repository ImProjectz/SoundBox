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
  cancelAudio: () => ipcRenderer.invoke('audio:cancel'),
  getThumbs: (paths) => ipcRenderer.invoke('thumbs:get', paths),
  putThumb: (path, data) => ipcRenderer.invoke('thumbs:put', { path, data }),
  imageBytes: (url) => ipcRenderer.invoke('image:bytes', url),
  getOnlineThumbs: (ids) => ipcRenderer.invoke('thumbs:getOnline', ids),
  putOnlineThumb: (id, data) => ipcRenderer.invoke('thumbs:putOnline', { id, data }),
  openverseWaveform: (id) => ipcRenderer.invoke('online:waveform', id),
  startDrag: (files) => ipcRenderer.send('drag:start', files),
  reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
  openDownloads: () => ipcRenderer.invoke('downloads:open'),
  popupMenu: (items) => ipcRenderer.invoke('menu:popup', items),
  openUrl: (u) => ipcRenderer.invoke('shell:open', u),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  toggleOnlineFav: (item) => ipcRenderer.invoke('fav:online', item),
  renameFile: (p, name) => ipcRenderer.invoke('file:rename', { path: p, name }),
  setTags: (changes) => ipcRenderer.invoke('tags:set', changes),
  setCats: (changes) => ipcRenderer.invoke('cats:set', changes),
  searchOnline: (q) => ipcRenderer.invoke('online:search', q),
  planSources: (q) => ipcRenderer.invoke('online:plan', q),
  checkSource: (id, key) => ipcRenderer.invoke('sources:check', { id, key }),
  download: (item) => ipcRenderer.invoke('online:download', item),
  sendToResolve: (payload) => ipcRenderer.invoke('resolve:send', payload),
  listHosts: () => ipcRenderer.invoke('hosts:list'),
  sendToHost: (payload) => ipcRenderer.invoke('host:send', payload),
  installPremierePanel: () => ipcRenderer.invoke('premiere:install'),
  premiereStatus: () => ipcRenderer.invoke('premiere:status'),
  on: (channel, fn) => {
    const allowed = ['library:progress', 'library:meta', 'thumbs:ready', 'window:fullscreen'];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
