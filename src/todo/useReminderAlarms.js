// 安卓：把以后的待办提醒交给系统闹钟，妙传没开着也能到点弹通知。
// 已经写进手机日历的由手机日历提醒，这里就清空，免得响两次。
import { useEffect } from 'react';
import { reminders, reminderKey, reminderText } from './todos.js';

const MAX = 200; // 只存最近的一批，打开妙传时会补上后面的

export function useReminderAlarms(todos, loaded, on) {
  useEffect(() => {
    if (!window.api.setReminders || !loaded) return;
    const timer = setTimeout(() => {
      const now = Date.now();
      const items = !on ? [] : todos
        .flatMap((t) => reminders(t).filter((r) => r.time > now).map((r) => ({ key: reminderKey(t, r), time: r.time, ...reminderText(t, r), open: { kind: 'todo', id: t.id } })))
        .sort((a, b) => a.time - b.time).slice(0, MAX);
      window.api.setReminders(items).catch(() => {});
    }, 800);
    return () => clearTimeout(timer);
  }, [todos, loaded, on]);
}
