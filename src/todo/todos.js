// 待办：数据结构、提醒时间、倒计时、从邮件里猜截止日期
const p2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const parseYmd = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayYmd = () => ymd(new Date());
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dayDiff = (s) => Math.round((parseYmd(s) - parseYmd(todayYmd())) / 86400000);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const shortDate = (s) => { const d = parseYmd(s); return d ? `${d.getMonth() + 1}月${d.getDate()}日` : ''; };
export const weekName = (s) => '周' + '日一二三四五六'[parseYmd(s).getDay()];

export function newTodo(p = {}) {
  return { id: uid(), title: '', note: '', ddl: '', remindTimes: 2, remindDays: 1, nodes: [], done: false, doneAt: null, createdAt: Date.now(), mail: null, fired: [], ...p };
}

/** 截止日期倒计时：文字 + 颜色 */
export function countdown(t) {
  if (t.done) return { text: '已完成', color: '#10b981' };
  if (!t.ddl) return { text: '无截止', color: 'var(--muted)' };
  const n = dayDiff(t.ddl);
  if (n < 0) return { text: `逾期 ${-n} 天`, color: '#ef4444' };
  if (n === 0) return { text: '今天', color: '#ef4444' };
  if (n === 1) return { text: '明天', color: '#ef4444' };
  if (n <= 3) return { text: `${n} 天`, color: '#f59e0b' };
  return { text: `${n} 天`, color: 'var(--accent)' };
}
export const ddlColor = (t) => countdown(t).color;

const SLOTS = ['09:00', '14:00', '16:30', '11:00', '10:00', '15:30', '17:30', '13:30'];
const at = (day, hm) => { const d = parseYmd(day); const [h, m] = hm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime(); };

/**
 * 这条待办的所有提醒时间：
 * - 截止日前：在“提前 N 天”到截止日之间均匀安排“提醒 M 次”，同一天多次时依次放在 9:00、14:00、16:30…
 * - 每个没完成的节点：当天 9:00 提醒一次
 */
export function reminders(t) {
  if (t.done) return [];
  const out = [];
  if (t.ddl && t.remindTimes > 0) {
    const n = Math.min(t.remindTimes, 20), d = Math.max(0, t.remindDays || 0);
    const start = addDays(t.ddl, -d);
    const perDay = {};
    for (let k = 0; k < n; k++) {
      const off = n === 1 ? 0 : Math.round((k * d) / (n - 1));
      const day = addDays(start, off);
      const i = (perDay[day] = (perDay[day] ?? -1) + 1);
      out.push({ key: `ddl:${day}:${i}`, time: at(day, SLOTS[i % SLOTS.length]), kind: 'ddl', day });
    }
  }
  for (const nd of t.nodes || []) {
    if (nd.done || !nd.date) continue;
    out.push({ key: `node:${nd.id}:${nd.date}`, time: at(nd.date, '09:00'), kind: 'node', day: nd.date, node: nd });
  }
  return out.sort((a, b) => a.time - b.time);
}

export const fmtWhen = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}月${d.getDate()}日 ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/** 从邮件标题和正文里猜截止日期：找“X月X日（前/截止/之前）”，取最近的未来日期 */
export function guessDdl(text = '') {
  const now = new Date();
  const today = todayYmd();
  const found = [];
  const re = /(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]([^，。,.\n]{0,12})/g;
  let m;
  while ((m = re.exec(text))) {
    const y = m[1] ? Number(m[1]) : now.getFullYear();
    const mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    let s = ymd(new Date(y, mo - 1, d));
    if (!m[1] && s < today && mo < now.getMonth() + 1 - 6) s = ymd(new Date(y + 1, mo - 1, d)); // 跨年
    if (s < today) continue;
    const strong = /前|截止|之前|以前|为止|报送|提交|反馈/.test(m[4] + text.slice(Math.max(0, m.index - 6), m.index));
    found.push({ s, strong });
  }
  const pick = found.find((f) => f.strong) || found[0];
  return pick ? pick.s : '';
}

export const cleanSubject = (s = '') => s.replace(/^\s*((回复|答复|转发|re|fw|fwd)\s*[:：]\s*)+/i, '').trim();
