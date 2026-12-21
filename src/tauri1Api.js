// 麒麟 / Linux 版（Tauri 1）用的接口。Tauri 1 的 JS 接口通过 window.__TAURI__ 全局对象提供，
// 不需要再装 v1 的 npm 包。对外提供的 window.api 与 tauriApi.js（Windows 版）完全一样。
export function installTauri1Api() {
  const T = window.__TAURI__;
  const invoke = T.tauri.invoke;
  const listen = (name, cb) => {
    const p = T.event.listen(name, cb);
    return () => { p.then((un) => un()); };
  };
  window.api = {
    platform: 'linux',
    init: () => invoke('app_init'),
    saveConfig: (cfg) => invoke('save_config', { cfg }),
    pickFiles: async () => {
      const r = await T.dialog.open({ multiple: true, directory: false, title: '选择要发送的文件' });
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
    pickExportPath: (name, ext, label) => T.dialog.save({ defaultPath: name, title: '导出待办', filters: [{ name: label, extensions: [ext] }] }),
    writeExport: (path, bytes) => invoke('write_export', { path, data: Array.from(bytes) }),
    inboxMove: (to) => invoke('inbox_move', { to }),
    openFolder: (path) => invoke('open_folder', { path }),
    pickFolder: () => T.dialog.open({ directory: true, multiple: false, title: '选择邮件存放位置' }),
    reply: (payload) => invoke('mail_reply', { payload }),
    pickSavePath: (name) => T.dialog.save({ defaultPath: name, title: '保存附件' }),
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
        let ok = await T.notification.isPermissionGranted();
        if (!ok) ok = (await T.notification.requestPermission()) === 'granted';
        if (ok) T.notification.sendNotification({ title, body });
      } catch { /* 系统不支持通知时只在窗口里提示 */ }
    },
    createShortcut: (place) => invoke('create_shortcut', { place }),
    openDataDir: () => invoke('open_data_dir'),
    quit: () => invoke('quit'),
    clearHistory: () => invoke('clear_history'),
    hideToTray: () => invoke('hide_to_tray'),
    getAutostart: () => invoke('get_autostart'),
    setAutostart: (enabled) => invoke('set_autostart', { enabled }),
    onCloseAsk: (cb) => listen('close:ask', () => cb()),
    onAutostartChanged: (cb) => listen('autostart:changed', (e) => cb(e.payload)),
    onIncoming: (cb) => listen('files:incoming', (e) => cb(e.payload)),
    // Tauri 1 的系统级拖放事件
    onDragDrop: (h) => {
      const offs = [
        listen('tauri://file-drop-hover', () => h.enter?.()),
        listen('tauri://file-drop-cancelled', () => h.leave?.()),
        listen('tauri://file-drop', (e) => h.drop?.(e.payload || [])),
      ];
      return () => offs.forEach((f) => f());
    },
  };
}
