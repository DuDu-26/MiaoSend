// 把 Tauri 的 Rust 命令包装成界面使用的 window.api（与浏览器预览用的 mockApi 接口一致）
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open, save as SAVE } from '@tauri-apps/plugin-dialog';

export function installTauriApi() {
  window.api = {
    init: () => invoke('app_init'),
    saveConfig: (cfg) => invoke('save_config', { cfg }),
    pickFiles: async () => {
      const r = await open({ multiple: true, directory: false, title: '选择要发送的文件' });
      if (!r) return [];
      return invoke('file_info', { paths: Array.isArray(r) ? r : [r] });
    },
    fileInfo: (paths) => invoke('file_info', { paths }),
    render: (template, files) => invoke('render', { template, files }),
    test: (cfg) => invoke('mail_test', { cfg }),
    send: (payload) => invoke('mail_send', { payload }),
    // 收信
    inboxCached: () => invoke('inbox_cached'),
    inboxSync: () => invoke('inbox_sync'),
    inboxOpen: (uid) => invoke('inbox_open', { uid }),
    inboxFlag: (uid, flag, on) => invoke('inbox_flag', { uid, flag, on }),
    inboxAttachment: (uid, idx, dest = null, open = true) => invoke('inbox_attachment', { uid, idx, dest, open }),
    inboxTest: (cfg) => invoke('inbox_test', { cfg }),
    reply: (payload) => invoke('mail_reply', { payload }),
    pickSavePath: (name) => SAVE({ defaultPath: name, title: '保存附件' }),
    createShortcut: (place) => invoke('create_shortcut', { place }),
    openDataDir: () => invoke('open_data_dir'),
    quit: () => invoke('quit'),
    clearHistory: () => invoke('clear_history'),
    hideToTray: () => invoke('hide_to_tray'),
    getAutostart: () => invoke('get_autostart'),
    setAutostart: (enabled) => invoke('set_autostart', { enabled }),
    onCloseAsk: (cb) => {
      const p = listen('close:ask', () => cb());
      return () => { p.then((un) => un()); };
    },
    onAutostartChanged: (cb) => {
      const p = listen('autostart:changed', (e) => cb(e.payload));
      return () => { p.then((un) => un()); };
    },
    onIncoming: (cb) => {
      const p = listen('files:incoming', (e) => cb(e.payload));
      return () => { p.then((un) => un()); };
    },
    // 系统级拖放：Tauri 直接给出文件路径
    onDragDrop: (handlers) => {
      const p = getCurrentWebview().onDragDropEvent((e) => {
        const t = e.payload.type;
        if (t === 'enter') handlers.enter?.();
        else if (t === 'leave') handlers.leave?.();
        else if (t === 'drop') handlers.drop?.(e.payload.paths || []);
      });
      return () => { p.then((un) => un()); };
    },
  };
}
