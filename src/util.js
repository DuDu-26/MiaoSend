export function formatSize(b = 0) {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1).replace(/\.0$/, '') + ' KB';
  if (b < 1024 ** 3) return (b / 1024 / 1024).toFixed(1).replace(/\.0$/, '') + ' MB';
  return (b / 1024 ** 3).toFixed(2) + ' GB';
}
export const isReady = (c) => !!(c && c.smtpHost && c.fromAddress && c.recipients.some((r) => r.checked));
/** 发送结果的系统通知。大文件发送时常会切到别的窗口：妙传不在最前面时才发，在最前面时界面里的提示就够了 */
export function notifySent(cfg, title, body) {
  if (cfg?.notifySend !== false) window.api.notify({ channel: 'send', title, body, open: { kind: 'send' }, onlyAway: true }).catch(() => {});
}
export const recipientLabel = (r) => r.name || r.address;
export function timeAgo(iso) {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return '刚刚';
  if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function extColor(name) {
  const ext = (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
  if (['xls', 'xlsx', 'csv', 'et'].includes(ext)) return ['#16a34a', ext];
  if (['doc', 'docx', 'wps', 'txt', 'md', 'rtf'].includes(ext)) return ['#2563eb', ext];
  if (['ppt', 'pptx', 'dps'].includes(ext)) return ['#ea580c', ext];
  if (ext === 'pdf') return ['#dc2626', ext];
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'heic', 'svg'].includes(ext)) return ['#9333ea', ext];
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return ['#ca8a04', ext];
  if (['mp4', 'mov', 'avi', 'mkv', 'mp3', 'wav'].includes(ext)) return ['#db2777', ext];
  return ['#64748b', ext || '文件'];
}

export const THEMES = [
  { id: 'blue', name: '妙蓝', color: '#3071e1' },
  { id: 'purple', name: '薰衣紫', color: '#8a63d2' },
  { id: 'orange', name: '暖橙', color: '#ee8a2e' },
  { id: 'green', name: '薄荷绿', color: '#14a085' },
  { id: 'pink', name: '樱粉', color: '#e0628c' },
  { id: 'slate', name: '石墨', color: '#4b5563' },
];
export const isCustomColor = (id) => /^#[0-9a-f]{6}$/i.test(id || '');
export function themeHex(id) {
  if (isCustomColor(id)) return id;
  return (THEMES.find((x) => x.id === id) || THEMES[0]).color;
}
/** 发送记录的标题：有文件显示文件名，只发了文字就显示文字开头 */
export function historyTitle(h) {
  return h.files?.length ? h.files.map((f) => f.name).join('、') : (h.text || h.subject || '文字').replace(/\s+/g, ' ');
}

export function applyMode(mode) {
  const m = mode === 'light' || mode === 'dark' ? mode : null;
  if (m) document.documentElement.dataset.mode = m;
  else delete document.documentElement.dataset.mode;
}

export function applyTheme(id) {
  document.documentElement.style.setProperty('--accent', themeHex(id));
}

// ---------- 收件箱 ----------
const AV_COLORS = ['#3071e1', '#8a63d2', '#14a085', '#ee8a2e', '#e0628c', '#0ea5e9', '#64748b'];
export const avatarColor = (s = '') => AV_COLORS[[...s].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
const p2 = (n) => String(n).padStart(2, '0');
export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000;
/** 列表里的时间：今天显示 09:42，昨天显示“昨天”，更早显示“12月6日” */
export function mailTime(ts) {
  const d = new Date(ts * 1000);
  const today = startOfDay();
  if (ts >= today) return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  if (ts >= today - 86400) return '昨天';
  if (d.getFullYear() !== new Date().getFullYear()) return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
export function fullTime(ts) {
  const d = new Date(ts * 1000);
  const w = '日一二三四五六'[d.getDay()];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 周${w} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
export function dayGroup(ts) {
  const today = startOfDay();
  if (ts >= today) return '今天';
  if (ts >= today - 86400) return '昨天';
  if (ts >= today - 6 * 86400) return '本周早些时候';
  return '更早';
}
export const FILTERS = [
  { id: 'today', name: '今日', days: 1 },
  { id: '3d', name: '近三日', days: 3 },
  { id: '7d', name: '近一周', days: 7 },
  { id: 'all', name: '全部', days: 0 },
];
/** IMAP 文件夹名（修改版 UTF-7，如 &XeVPXA-TOP）→ 显示名（工作TOP），和后端 decode_mutf7 一致 */
export function decodeMutf7(s = '') {
  return s.replace(/&([^-]*)-/g, (_, b) => {
    if (!b) return '&';
    try {
      const bin = atob(b.replace(/,/g, '/') + '==='.slice((b.length + 3) % 4));
      let out = '';
      for (let i = 0; i + 1 < bin.length; i += 2) out += String.fromCharCode((bin.charCodeAt(i) << 8) | bin.charCodeAt(i + 1));
      return out;
    } catch { return '&' + b + '-'; }
  });
}
/** 收件箱以外勾选收取的文件夹：设置里勾的（没信也显示）+ 列表里出现的 */
export const mailBoxes = (items, folders = []) => [...new Set([...folders.map(decodeMutf7), ...items.map((m) => m.boxName)].filter(Boolean))];
export const filterName = (id) => (id?.startsWith('box:') ? id.slice(4) : FILTERS.find((x) => x.id === id)?.name);
export function filterMails(items, filter, query = '', unreadOnly = false) {
  const box = filter?.startsWith('box:') ? filter.slice(4) : null;
  const f = FILTERS.find((x) => x.id === filter) || (box ? FILTERS[3] : FILTERS[0]);
  const from = f.days ? startOfDay() - (f.days - 1) * 86400 : 0;
  const q = query.trim().toLowerCase();
  return items.filter((m) => m.ts >= from && (!box || m.boxName === box) && (!unreadOnly || !m.seen) && (!q || [m.subject, m.fromName, m.fromAddr, m.snippet, ...(m.attachments || [])].join(' ').toLowerCase().includes(q)));
}
export const senderLabel = (m) => m.fromName || m.fromAddr || '（未知发件人）';

/** 安卓手机（或浏览器预览时加 ?android=1） */
export const IS_ANDROID = typeof navigator !== 'undefined' && (/Android/i.test(navigator.userAgent) || new URLSearchParams(location.search).get('android') === '1');
