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

export const THEMES = [
  { id: 'blue', name: '妙蓝', color: '#3071e1' },
  { id: 'purple', name: '薰衣紫', color: '#8a63d2' },
  { id: 'orange', name: '暖橙', color: '#ee8a2e' },
  { id: 'green', name: '薄荷绿', color: '#14a085' },
  { id: 'pink', name: '樱粉', color: '#e0628c' },
  { id: 'slate', name: '石墨', color: '#4b5563' },
];
export function applyTheme(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  document.documentElement.style.setProperty('--accent', t.color);
}
