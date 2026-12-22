// 安卓：在 Tauri 接口之上，换掉手机上用不了的桌面功能（选文件、打开附件、拖放），并接上手机原生能力
import { invoke } from '@tauri-apps/api/core';
import { appCacheDir, join } from '@tauri-apps/api/path';

const native = (method, args = {}) => invoke('android_call', { method, args });

export function installAndroidApi() {
  const api = window.api;
  api.platform = 'android';
  api.native = native;

  // 选文件：系统文件选择器，选中的文件复制到应用目录后再发送
  api.pickFiles = async () => {
    const r = await native('pickFiles');
    return r?.files?.length ? api.fileInfo(r.files) : [];
  };

  // 附件：下载后交给手机上的其他应用打开；“在文件夹中显示”换成分享
  const download = (uid, idx, folder) => invoke('inbox_attachment', { uid, idx, dest: null, open: false, folder });
  api.inboxAttachment = async (uid, idx, dest = null, open = true, folder = 'inbox') => {
    const p = await download(uid, idx, folder);
    if (open && !dest) await native('openFile', { path: p });
    return p;
  };
  api.inboxReveal = async (uid, idx, folder = 'inbox') => native('shareFile', { path: await download(uid, idx, folder) });
  api.revealFile = (path) => native('shareFile', { path });

  // 导出待办：手机上没有“另存为”，先写到缓存目录，再调系统分享（存到文件、发微信等）
  api.pickExportPath = async (name) => join(await appCacheDir(), name);
  api.writeExport = async (path, bytes) => {
    await invoke('write_export', { path, data: Array.from(bytes), reveal: false });
    await native('shareFile', { path });
  };
  api.openFolder = async () => {};
  api.pickFolder = async () => null;
  api.pickSavePath = async () => null;
  api.onDragDrop = null;
  api.onCloseAsk = null;
  api.hideToTray = async () => {};

  // 分享到妙传：回到前台时取一次（文件可能还在复制，稍后再取）
  const shareCbs = new Set();
  const textCbs = new Set();
  let polling = false;
  async function takeShared() {
    if (polling) return;
    polling = true;
    try {
      for (let i = 0; i < 40; i++) {
        const r = await native('takeShared');
        if (r?.text) textCbs.forEach((cb) => cb(r.text));
        if (r?.files?.length) {
          const list = await api.fileInfo(r.files);
          shareCbs.forEach((cb) => cb(list));
        }
        if (!r?.busy) break;
        await new Promise((ok) => setTimeout(ok, 500));
      }
    } catch { /* 原生组件没准备好时忽略 */ }
    polling = false;
  }
  api.onIncoming = (cb) => {
    shareCbs.add(cb);
    setTimeout(takeShared, 300);
    return () => shareCbs.delete(cb);
  };
  api.onSharedText = (cb) => { textCbs.add(cb); return () => textCbs.delete(cb); };

  // 网络：用流量时附件按“点击才下载”处理（设置里“仅 Wi-Fi 下自动下载”）
  async function checkNet() {
    try { const n = await native('network'); await invoke('set_metered', { metered: !!n?.online && !n?.wifi }); } catch { /* 忽略 */ }
  }
  checkNet();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { takeShared(); checkNet(); }
  });

  // 全面屏：状态栏 / 导航栏 / 键盘高度（原生那边在变化时也会推过来）
  let fullH = window.innerHeight;
  window.__miaosendInsets = (t, b, k, s) => {
    const r = document.documentElement.style;
    fullH = Math.max(fullH, window.innerHeight);
    // 如果系统已经把网页缩小让出键盘，就不再额外留空
    const kb = Math.max(0, k - (fullH - window.innerHeight));
    r.setProperty('--sat', `${t}px`);
    r.setProperty('--sab', `${k > 0 ? 0 : b}px`);
    r.setProperty('--kb', `${kb}px`);
    r.setProperty('--sas', `${s}px`);
    document.documentElement.classList.toggle('kb-open', k > 0);
  };
  native('insets').then((v) => v && window.__miaosendInsets(v.top, v.bottom, v.keyboard, v.side)).catch(() => {});
  window.addEventListener('resize', () => native('insets').catch(() => {}));

  // 系统通知栏。channel：mail | todo | send；key 相同的只弹一次
  api.notify = async ({ channel = 'send', key = '', title, body = '', open = null, onlyAway = false }) =>
    !!(await native('showNotify', { channel, key, title, body, open, onlyAway }))?.shown;
  api.notifyPermission = (request = true) => native('notifyPermission', { request });
  api.openSystemSettings = (what) => native('openSettings', { what });
  // 以后的待办提醒交给系统闹钟，妙传没开着也会到点弹
  api.setReminders = (items) => native('setReminders', { items });
  // 点通知进来：可能是刚启动，也可能本来就开着（原生那边会叫 __miaosendOpened）
  api.onNotifyOpen = (cb) => {
    const take = () => native('takeOpened').then((r) => { if (r?.open) cb(r.open); }).catch(() => {});
    window.__miaosendOpened = take;
    take();
    return () => { delete window.__miaosendOpened; };
  };

  // 桌面小组件：内容由原生那边读本地文件画，这里只通知它重画；在小组件上打的勾由界面取来写进待办
  api.widget = {
    refresh: (hiddenBoxes) => native('widgetRefresh', { hiddenBoxes }),
    ops: async () => (await native('widgetOps'))?.ops || {},
    opsDone: (ops) => native('widgetOpsDone', { ops }),
    pin: async (small) => !!(await native('widgetPin', { small }))?.ok,
    onChecked: (cb) => {
      const show = () => { if (document.visibilityState === 'visible') cb(); };
      window.__miaosendChecked = cb;
      document.addEventListener('visibilitychange', show);
      return () => { delete window.__miaosendChecked; document.removeEventListener('visibilitychange', show); };
    },
  };

  // 手机日历：待办写进系统日历，由手机日历负责提醒
  api.phoneCalendar = {
    permission: (request = true) => native('calendarPermission', { request }),
    list: () => native('calendarList'),
    sync: (items, calendarId = 0, color = '#3071E1') => native('calendarSync', { items, calendarId, color }),
    clear: () => native('calendarClear'),
  };
}
