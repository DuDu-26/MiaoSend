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
    // 收信
    inboxCached: () => invoke('inbox_cached'),
    inboxSync: () => invoke('inbox_sync'),
    inboxOpen: (uid) => invoke('inbox_open', { uid }),
    inboxFlag: (uid, flag, on) => invoke('inbox_flag', { uid, flag, on }),
    inboxAttachment: (uid, idx, dest = null, open = true) => invoke('inbox_attachment', { uid, idx, dest, open }),
    inboxTest: (cfg) => invoke('inbox_test', { cfg }),
    reply: (payload) => invoke('mail_reply', { payload }),
    pickSavePath: (name) => T.dialog.save({ defaultPath: name, title: '保存附件' }),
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
