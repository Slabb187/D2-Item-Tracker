const { contextBridge, ipcRenderer } = require('electron');
const call = n => (...a) => ipcRenderer.invoke('pc:' + n, ...a);
contextBridge.exposeInMainWorld('pcHost', {
  start: call('start'), status: call('status'), setKeys: call('setKeys'), dropKeys: call('dropKeys'), setAuto: call('setAuto'), look: call('look'), signIn: call('signIn'), signOut: call('signOut'), sync: call('sync'), restart: call('restart'),
  inventory: call('inventory'), today: call('today'), week: call('week'), equip: call('equip'), stopEquip: call('stopEquip'),
  onChange: f => { ipcRenderer.on('pc:changed', (_e, s) => f(s)); },
});
