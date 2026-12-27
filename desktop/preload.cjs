'use strict';
// The only things the web app can ask the Windows shell to do. Sandboxed preload: no Node APIs leak to the page.
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const version = (process.argv.find((a) => a.startsWith('--pinstore-version=')) || '').split('=')[1] || 'desktop';

contextBridge.exposeInMainWorld('pinstore', {
  isDesktop: true,
  version,
  deviceId: call('device:id'),
  deviceName: call('device:name'),
  openExternal: call('app:openExternal'),
  license: { get: call('license:get'), set: call('license:set') },
  backup: {
    folder: call('backup:folder'),
    chooseFolder: call('backup:chooseFolder'),
    openFolder: call('backup:openFolder'),
    write: call('backup:write'),
    list: call('backup:list'),
    read: call('backup:read'),
  },
  google: { getToken: call('google:getToken'), signOut: call('google:signOut') },
});
