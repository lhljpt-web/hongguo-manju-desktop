import type {BrowserWindow} from 'electron';
import {PLAYBACK_WINDOW_NAME} from '../shared/types';

export function configurePlaybackWindow(owner: BrowserWindow) {
  owner.webContents.setWindowOpenHandler(({url, frameName, disposition}) => {
    if (url !== 'about:blank' || frameName !== PLAYBACK_WINDOW_NAME || disposition !== 'new-window') {
      return {action: 'deny'};
    }
    return {action: 'allow', overrideBrowserWindowOptions: {
      width: 560,
      height: 480,
      minWidth: 360,
      minHeight: 300,
      title: '红果漫剧 · 独立播放',
      autoHideMenuBar: true,
      alwaysOnTop: true,
    }};
  });
  owner.webContents.on('did-create-window', child => {
    child.setMenu(null);
    child.webContents.on('will-navigate', event => event.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  });
}
