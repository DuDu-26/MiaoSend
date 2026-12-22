// 仅用于在浏览器里预览界面（不在 Tauri 中运行时）
import { MOCK_MAILS, MOCK_SENT, mockDetail } from './inbox/mockInbox.js';
export function installMockApi() {
  const params = new URLSearchParams(location.search);
  const scenario = params.get('s') || 'ready';
  let cfg = {
    smtpHost: scenario === 'empty' ? '' : 'mail.company.local',
    smtpPort: 25,
    security: 'none',
    ignoreCertErrors: true,
    userName: 'zhangsan@company.local',
    password: '••••',
    fromAddress: scenario === 'empty' ? '' : 'zhangsan@company.local',
    fromName: '张三',
    recipients: scenario === 'empty' ? [] : [
      { name: '内网文件柜', address: 'files@intra.company.local', checked: true },
      { name: '李四（内网）', address: 'lisi@intra.company.local', checked: true },
      { name: '项目组', address: 'project@intra.company.local', checked: false },
    ],
    subjectTemplate: '文件：{文件名}',
    bodyTemplate: '附件为 {文件名}，共 {文件数} 个文件（{总大小}），发送于 {日期} {时间}。',
    autoSend: scenario !== 'files',
    closeAfterMenuSend: true,
    timeoutSeconds: 60,
    themeColor: params.get('t') || 'blue',
    appearance: params.get('m') || 'system',
    imapHost: '', imapPort: 993, imapSecurity: 'ssl', inboxDays: 60, inboxEnabled: true, mailDir: '', mailGroup: 'sender', attachMode: 'auto', attachWifiOnly: true,
    closeAction: 'ask', notifyMail: true, notifyTodo: true, notifySend: true,
    todoSyncEnabled: params.get('sync') === '1', todoSyncTo: 'me@top.example.com', todoSyncKey: '', todoSyncDelay: 5,
    todoSyncSend: { custom: false, smtpHost: '', smtpPort: 25, security: 'none', imapHost: '', imapPort: 993, imapSecurity: 'ssl', userName: '', password: '', fromAddress: '' },
    todoSyncRecv: { custom: false, smtpHost: '', smtpPort: 25, security: 'none', imapHost: '', imapPort: 993, imapSecurity: 'ssl', userName: '', password: '', fromAddress: '' },
  };
  const fmt = (b) => (b < 1024 * 1024 ? (b / 1024).toFixed(1) + ' KB' : (b / 1024 / 1024).toFixed(2) + ' MB');
  const now = Date.now();
  const history = [
    { time: new Date(now - 6e5).toISOString(), ok: true, files: [{ name: '2026年度预算表.xlsx', size: 482133 }], to: ['files@intra.company.local'], subject: '文件：2026年度预算表.xlsx' },
    { time: new Date(now - 18e5).toISOString(), ok: true, files: [], text: '下午三点的会改到 302 会议室，麻烦大家提前看一下资料。', to: ['lisi@intra.company.local'], subject: '下午三点的会改到 302 会议室，麻烦大家提前看一下资料。' },
    { time: new Date(now - 36e5).toISOString(), ok: true, files: [{ name: '会议纪要.docx', size: 81233 }, { name: '现场照片.jpg', size: 3311223 }], to: ['files@intra.company.local', 'lisi@intra.company.local'], subject: '文件：会议纪要.docx、现场照片.jpg' },
    { time: new Date(now - 864e5).toISOString(), ok: false, error: '连接超时：请检查服务器地址、端口、加密方式，以及是否连上了内网/VPN', files: [{ name: '设计图纸.pdf', size: 9120000 }], to: ['files@intra.company.local'], subject: '文件：设计图纸.pdf' },
  ];
  const sample = [
    { path: 'C:\\Users\\me\\Desktop\\2026年度预算表.xlsx', name: '2026年度预算表.xlsx', size: 482133 },
    { path: 'C:\\Users\\me\\Desktop\\会议纪要（终版）.docx', name: '会议纪要（终版）.docx', size: 81233 },
    { path: 'C:\\Users\\me\\Desktop\\现场照片.jpg', name: '现场照片.jpg', size: 3311223 },
  ];
  let autostart = false;
  window.api = {
    init: async () => ({ config: cfg, history, incoming: scenario === 'files' ? sample : [], launchedWithFiles: false, version: '1.0.0', platform: 'win32' }),
    saveConfig: async (c) => (cfg = c),
    pickFiles: async () => sample.slice(0, 2),
    pathOf: (f) => 'C:\\mock\\' + f.name,
    fileInfo: async (paths) => paths.map((p) => ({ path: p, name: p.split('\\').pop(), size: 123456 })),
    render: async (t, files) => {
      const d = new Date();
      return String(t)
        .replaceAll('{文件名}', files.map((f) => f.name).join('、'))
        .replaceAll('{文件数}', files.length)
        .replaceAll('{总大小}', fmt(files.reduce((s, f) => s + f.size, 0)))
        .replaceAll('{日期}', d.toISOString().slice(0, 10))
        .replaceAll('{时间}', d.toTimeString().slice(0, 5));
    },
    test: async () => { await new Promise((r) => setTimeout(r, 700)); return { ok: true }; },
    send: async () => { await new Promise((r) => setTimeout(r, scenario === 'sending' ? 1e9 : 1200)); return { ok: true, rejected: [], history }; },
    inboxCached: async (folder = 'inbox') => ({ items: scenario === 'empty' ? [] : folder === 'sent' ? MOCK_SENT : MOCK_MAILS, lastSync: new Date().toISOString(), ready: scenario !== 'empty', pending: 0, root: 'C:\\Users\\me\\AppData\\Roaming\\com.miaosend.app\\mail' }),
    inboxSync: async (folder = 'inbox') => { await new Promise((r) => setTimeout(r, 700)); return { items: folder === 'sent' ? MOCK_SENT : MOCK_MAILS, newCount: 0, pending: 0, lastSync: new Date().toISOString() }; },
    inboxPrefetch: async (folder = 'inbox') => ({ items: folder === 'sent' ? MOCK_SENT : MOCK_MAILS, pending: 0 }),
    inboxOpen: async (uid) => { await new Promise((r) => setTimeout(r, 150)); return mockDetail(uid); },
    inboxFlag: async () => {},
    inboxAttachment: async (uid, idx) => 'C:\\mock\\' + mockDetail(uid).attachments[idx].name,
    inboxTest: async () => { await new Promise((r) => setTimeout(r, 600)); return { ok: true, count: 286 }; },
    inboxFolders: async () => { await new Promise((r) => setTimeout(r, 500)); return [{ raw: 'INBOX', name: 'INBOX' }, { raw: 'top', name: 'top' }, { raw: '&XfJT0ZAB-', name: '已发送' }, { raw: '&g0l6P3ux-', name: '草稿箱' }, { raw: '&Ti1XC2xR-', name: '项目通知' }]; },
    pickExportPath: async (name) => 'C:\\mock\\' + name,
    writeExport: async () => {},
    inboxMove: async (to) => to,
    openFolder: async () => {},
    inboxReveal: async (uid, idx) => 'C:\\mock\\' + mockDetail(uid).attachments[idx].name,
    revealFile: async () => {},
    storageUsage: async () => ({ total: 486_000_000, attachments: 431_000_000, mails: 1284 }),
    storageClean: async () => { await new Promise((r) => setTimeout(r, 600)); return 128_000_000; },
    pickFolder: async () => 'D:\\邮件',
    reply: async () => { await new Promise((r) => setTimeout(r, 900)); return { ok: true, history }; },
    pickSavePath: async (n) => 'C:\\mock\\' + n,
    storeGet: async (name) => { try { return JSON.parse(localStorage.getItem('mock-' + name)); } catch { return null; } },
    storeSet: async (name, v) => localStorage.setItem('mock-' + name, JSON.stringify(v)),
    showWindow: async () => {},
    todoSyncMark: async () => {},
    todoSyncStatus: async () => ({ pending: 0, lastSent: Date.now() - 3600e3, lastSentCount: 3, lastRecv: Date.now() - 600e3, lastRecvCount: 2, lastError: '', ready: true }),
    todoSyncTick: async () => 0,
    todoSyncPull: async () => ({ uids: [], items: [] }),
    todoSyncAck: async () => {},
    notify: async (n) => { console.log('notify', n); return !n.onlyAway; },
    onNotifyOpen: (cb) => { window.__notifyOpen = cb; return () => {}; },
    createShortcut: async () => ({ ok: true }),
    openDataDir: async () => {},
    quit: async () => {},
    clearHistory: async () => { history.length = 0; return []; },
    hideToTray: async () => {},
    getAutostart: async () => autostart,
    setAutostart: async (v) => (autostart = v),
    onCloseAsk: (cb) => { window.__askClose = cb; return () => {}; },
    onAutostartChanged: () => () => {},
    onIncoming: () => () => {},
    // 浏览器预览 ?android=1：模拟手机日历
    ...(new URLSearchParams(location.search).get('android') === '1' ? {
      platform: 'android',
      phoneCalendar: {
        permission: async () => ({ granted: true }),
        list: async () => ({ calendars: [{ id: 1, name: '妙传待办', account: '妙传', color: '#3071E1', own: true }, { id: 2, name: '我的日历', account: 'xiaomi', color: '#10B981', own: false }] }),
        sync: async (items) => { console.log('calendarSync', items); return { calendarId: 1, total: items.length, written: items.length, removed: 0 }; },
        clear: async () => ({ removed: 3 }),
      },
      onSharedText: () => () => {},
      widget: { refresh: async () => {}, ops: async () => ({}), opsDone: async () => {}, pin: async () => false, onChecked: () => () => {} },
      notifyPermission: async (ask) => ({ granted: ask || params.get('noperm') !== '1', battery: params.get('noperm') !== '1' }),
      openSystemSettings: async () => {},
      setReminders: async (items) => { console.log('setReminders', items); },
    } : {}),
  };
}
