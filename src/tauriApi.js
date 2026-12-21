// 把 Tauri 的 Rust 命令包装成界面使用的 window.api（与浏览器预览用的 mockApi 接口一致）
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open, save as SAVE } from '@tauri-apps/plugin-dialog';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';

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
    // 收信（folder：inbox | sent）
    inboxCached: (folder = 'inbox') => invoke('inbox_cached', { folder }),
    lastCrash: () => invoke('last_crash'),
    inboxSync: (folder = 'inbox') => invoke('inbox_sync', { folder }),
    inboxPrefetch: (folder = 'inbox') => invoke('inbox_prefetch', { folder }),
    inboxOpen: (uid, folder = 'inbox') => invoke('inbox_open', { uid, folder }),
    inboxFlag: (uid, flag, on, folder = 'inbox') => invoke('inbox_flag', { uid, flag, on, folder }),
    inboxAttachment: (uid, idx, dest = null, open = true, folder = 'inbox') => invoke('inbox_attachment', { uid, idx, dest, open, folder }),
    // 下载（需要时）并在文件夹中显示
    inboxReveal: (uid, idx, folder = 'inbox') => invoke('inbox_attachment', { uid, idx, dest: null, open: false, reveal: true, folder }),
    revealFile: (path) => invoke('reveal_file', { path }),
    storageUsage: () => invoke('storage_usage'),
    storageClean: (days) => invoke('storage_clean', { days }),
    inboxTest: (cfg) => invoke('inbox_test', { cfg }),
    inboxFolders: (cfg) => invoke('inbox_folders', { cfg }),
    pickExportPath: (name, ext, label) => SAVE({ defaultPath: name, title: '导出待办', filters: [{ name: label, extensions: [ext] }] }),
    writeExport: (path, bytes) => invoke('write_export', { path, data: Array.from(bytes) }),
    inboxMove: (to) => invoke('inbox_move', { to }),
    openFolder: (path) => invoke('open_folder', { path }),
    pickFolder: () => open({ directory: true, multiple: false, title: '选择邮件存放位置' }),
    reply: (payload) => invoke('mail_reply', { payload }),
    pickSavePath: (name) => SAVE({ defaultPath: name, title: '保存附件' }),
    storeGet: (name) => invoke('store_get', { name }),
    storeSet: (name, value) => invoke('store_set', { name, value }),
    showWindow: () => invoke('show_window'),
    // 内外网待办同步
    todoSyncMark: (changed, deleted) => invoke('todo_sync_mark', { changed, deleted }),
    todoSyncStatus: () => invoke('todo_sync_status'),
    todoSyncTick: (force = false) => invoke('todo_sync_tick', { force }),
    todoSyncPull: () => invoke('todo_sync_pull'),
    todoSyncAck: (uids, tombs, count) => invoke('todo_sync_ack', { uids, tombs, count }),
    notify: async (title, body) => {
      try {
        let ok = await isPermissionGranted();
        if (!ok) ok = (await requestPermission()) === 'granted';
        if (ok) sendNotification({ title, body });
      } catch { /* 系统不支持通知时只在窗口里提示 */ }
    },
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
