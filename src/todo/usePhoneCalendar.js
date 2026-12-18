// 安卓：把待办写进手机系统日历，由手机日历负责到点弹通知（妙传没开着也会提醒）
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { parseYmd, reminders, shortDate } from './todos.js';

const KEY = 'miaosend.phoneCalendar';
const read = () => { try { return { enabled: false, calendarId: 0, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { enabled: false, calendarId: 0 }; } };

/** 写进手机日历后，提醒交给手机日历，妙传自己就不再弹系统通知（免得响两次） */
export const phoneCalendarOn = () => !!window.api?.phoneCalendar && read().enabled;

const at = (day, h, m) => { const d = parseYmd(day); d.setHours(h, m, 0, 0); return d.getTime(); };
const MIN = 60000;
// 截止日写成当天 17:30–18:00 的日程：妙传的提醒时间（9:00、14:00、16:30…）都在它前面，能原样换算成“提前多少分钟”
const DDL_AT = [17, 30];

/**
 * 待办 → 手机日程：
 * - 每条没完成、有截止日的待办：一条“截止”日程，提醒和妙传里设的完全一样（提前几天、提醒几次）
 * - 每个没完成的节点：当天 9:00 一条日程，准点提醒
 */
export function calendarItems(todos) {
  const now = Date.now();
  const out = [];
  for (const t of todos) {
    if (t.done) continue;
    const name = t.title || '未命名待办';
    const from = t.mail ? `\n来自邮件：${t.mail.subject || ''}${t.mail.from ? `（${t.mail.from}）` : ''}` : '';
    const rs = reminders(t).filter((r) => r.time > now - MIN);
    if (t.ddl) {
      const start = at(t.ddl, ...DDL_AT);
      const mins = [...new Set(rs.filter((r) => r.kind === 'ddl').map((r) => Math.max(0, Math.round((start - r.time) / MIN))))].sort((a, b) => a - b);
      const nodes = (t.nodes || []).filter((n) => n.date).map((n) => `${n.done ? '✓' : '·'} ${n.title || '节点'} ${shortDate(n.date)}`).join('\n');
      out.push({
        key: `${t.id}:ddl`, title: `【截止】${name}`, allDay: false, start, end: start + 30 * MIN, reminders: mins,
        note: [(t.note || '').trim(), nodes, from.trim(), '—— 妙传待办'].filter(Boolean).join('\n\n'),
      });
    }
    for (const n of t.nodes || []) {
      if (n.done || !n.date) continue;
      const start = at(n.date, 9, 0);
      out.push({
        key: `${t.id}:node:${n.id}`, title: `【节点】${n.title || '节点'} · ${name}`, allDay: false, start, end: start + 30 * MIN,
        reminders: start > now - MIN ? [0] : [],
        note: [`「${name}」的节点${t.ddl ? `，截止 ${shortDate(t.ddl)}` : ''}`, '—— 妙传待办'].join('\n\n'),
      });
    }
  }
  return out;
}

export function usePhoneCalendar(todos, loaded, themeColor) {
  const supported = !!window.api?.phoneCalendar;
  const [settings, setSettingsState] = useState(read);
  const [status, setStatus] = useState({ busy: false, error: '', last: 0, total: 0, calendarId: 0 });
  const timer = useRef(null);
  const warned = useRef(false);
  const latest = useRef({ todos, settings, themeColor });
  latest.current = { todos, settings, themeColor };

  const color = () => (/^#[0-9a-f]{6}$/i.test(latest.current.themeColor || '') ? latest.current.themeColor : '#3071E1');

  const syncNow = useCallback(async () => {
    const { todos: list, settings: s } = latest.current;
    if (!supported || !s.enabled) return null;
    setStatus((x) => ({ ...x, busy: true }));
    try {
      const r = await window.api.phoneCalendar.sync(calendarItems(list), s.calendarId || 0, color());
      setStatus({ busy: false, error: '', last: Date.now(), total: r?.total || 0, calendarId: r?.calendarId || 0 });
      warned.current = false;
      return r;
    } catch (e) {
      const msg = String(e);
      setStatus((x) => ({ ...x, busy: false, error: msg }));
      if (!warned.current) { warned.current = true; toast.error('写入手机日历失败', { description: msg }); }
      return null;
    }
  }, [supported]);

  // 待办一有变动（攒 1.5 秒）就同步一次；每次打开也同步一次，顺带清掉已过去的提醒
  useEffect(() => {
    if (!supported || !loaded || !settings.enabled) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(syncNow, 1500);
    return () => clearTimeout(timer.current);
  }, [todos, loaded, settings.enabled, settings.calendarId, syncNow, supported]);

  /** 改设置：打开时先要日历权限；关掉时把写过的日程删掉；换日历时搬过去 */
  const setSettings = useCallback(async (next) => {
    const prev = latest.current.settings;
    if (next.enabled && !prev.enabled) {
      const p = await window.api.phoneCalendar.permission(true).catch(() => ({ granted: false }));
      if (!p?.granted) { toast.error('没有日历权限', { description: '请在手机的“设置 → 应用 → 妙传 → 权限”里允许访问日历' }); return false; }
    }
    if (!next.enabled && prev.enabled) {
      const r = await window.api.phoneCalendar.clear().catch(() => null);
      if (r?.removed) toast.success(`已从手机日历删除 ${r.removed} 条日程`);
    }
    localStorage.setItem(KEY, JSON.stringify(next));
    latest.current.settings = next;
    setSettingsState(next);
    return true;
  }, []);

  return { supported, settings, setSettings, status, syncNow };
}
