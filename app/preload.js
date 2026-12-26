const { contextBridge, ipcRenderer } = require('electron');
const call = n => (...a) => ipcRenderer.invoke('pc:' + n, ...a);
contextBridge.exposeInMainWorld('pcHost', {
  status: call('status'), setKeys: call('setKeys'), signIn: call('signIn'), signOut: call('signOut'), sync: call('sync'), restart: call('restart'),
  inventory: call('inventory'), today: call('today'), equip: call('equip'), stopEquip: call('stopEquip'),
  onChange: f => { ipcRenderer.on('pc:changed', (_e, s) => f(s)); },
});
