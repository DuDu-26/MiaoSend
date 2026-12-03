export function formatSize(b = 0) {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1).replace(/\.0$/, '') + ' KB';
  if (b < 1024 ** 3) return (b / 1024 / 1024).toFixed(1).replace(/\.0$/, '') + ' MB';
  return (b / 1024 ** 3).toFixed(2) + ' GB';
}
export const isReady = (c) => !!(c && c.smtpHost && c.fromAddress && c.recipients.some((r) => r.checked));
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
