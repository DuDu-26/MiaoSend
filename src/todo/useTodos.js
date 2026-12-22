import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { fmtWhen, reminderKey, reminders, reminderText } from './todos.js';
import { phoneCalendarOn } from './usePhoneCalendar.js';

/** 待办列表（存在数据目录的 todos.json）+ 到点提醒 */
export function useTodos({ onOpen, notify = true } = {}) {
  const [todos, setTodos] = useState(null);
  const ref = useRef([]);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    window.api.storeGet?.('todos').then((v) => { const list = Array.isArray(v) ? v : []; ref.current = list; setTodos(list); });
  }, []);

  // sync：{ changed, deleted } 记给内外网同步；提醒触发、收到同步这类不算改动
  const commit = useCallback((next, sync) => {
    ref.current = next;
    setTodos(next);
    const saved = window.api.storeSet?.('todos', next);
    return saved?.then(() => {
      if (sync && window.api.todoSyncMark) window.api.todoSyncMark(sync.changed || [], sync.deleted || []).catch(() => {});
      return true;
    }).catch((e) => { toast.error('保存待办失败', { description: String(e) }); return false; });
  }, []);
  const stamp = (t) => ({ ...t, updatedAt: Date.now() });

  const upsert = useCallback((t) => {
    const list = ref.current;
    // 新建时，创建之前就已经过去的提醒不再补发
    const fired = new Set(t.fired || []);
    for (const r of reminders(t)) if (r.time < Date.now() - 60000 && !list.some((x) => x.id === t.id && reminders(x).some((o) => o.key === r.key))) fired.add(r.key);
    const item = stamp({ ...t, fired: [...fired] });
    commit(list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? item : x)) : [item, ...list], { changed: [t.id] });
  }, [commit]);
  const remove = useCallback((id) => commit(ref.current.filter((x) => x.id !== id), { deleted: [id] }), [commit]);
  const toggle = useCallback((id) => commit(ref.current.map((x) => (x.id === id ? stamp({ ...x, done: !x.done, doneAt: x.done ? null : Date.now() }) : x)), { changed: [id] }), [commit]);
  const toggleNode = useCallback((id, nodeId) => commit(ref.current.map((x) => (x.id === id ? stamp({ ...x, nodes: x.nodes.map((n) => (n.id === nodeId ? { ...n, done: !n.done } : n)) }) : x)), { changed: [id] }), [commit]);

  /**
   * 合并另一端发来的改动：按“最后修改为准”。返回 { count, tombs }
   * - 新待办：直接加进来（已经过去的提醒不补发）
   * - 修改：对方的修改时间更新才覆盖，本机的提醒记录保留
   * - 删除：本机没有在那之后改过才删
   */
  const applyRemote = useCallback((items) => {
    let list = ref.current;
    let count = 0;
    const tombs = [];
    const ver = (t) => t.updatedAt || t.createdAt || 0;
    for (const it of items || []) {
      if (!it?.id) continue;
      const local = list.find((x) => x.id === it.id);
      if (it.deleted) {
        tombs.push([it.id, it.updatedAt || 0]);
        if (local && ver(local) <= (it.updatedAt || 0)) { list = list.filter((x) => x.id !== it.id); count++; }
        continue;
      }
      if (local && ver(local) >= ver(it)) continue;
      const mail = it.mail ? { ...it.mail, uid: null } : null; // 对方收件箱的编号在本机没意义，只按邮件 ID 找
      const now = Date.now();
      const fired = new Set(local?.fired || []);
      for (const r of reminders(it)) if (r.time < now - 60000) fired.add(r.key);
      const item = { ...it, mail, fired: [...fired] };
      list = local ? list.map((x) => (x.id === it.id ? item : x)) : [item, ...list];
      count++;
    }
    if (count) commit(list);
    return { count, tombs };
  }, [commit]);

  /** 在安卓桌面小组件上打的勾：{ id: { done, at } }。之后在别处改过的以别处为准。返回存好了没有 */
  const applyChecks = useCallback(async (ops) => {
    const changed = [];
    const next = ref.current.map((t) => {
      const o = ops[t.id];
      if (!o || !!t.done === !!o.done || o.at < (t.updatedAt || t.createdAt || 0)) return t;
      changed.push(t.id);
      return { ...t, done: o.done, doneAt: o.done ? o.at : null, updatedAt: o.at };
    });
    return changed.length ? (await commit(next, { changed })) !== false : true;
  }, [commit]);

  /** 开启同步时，把现有待办全部发给另一端一次 */
  const markAll = useCallback(() => window.api.todoSyncMark?.(ref.current.map((t) => t.id), []), []);

  // 每 30 秒看一次有没有到点的提醒
  useEffect(() => {
    if (!todos) return;
    const check = () => {
      const now = Date.now();
      let changed = false;
      const next = ref.current.map((t) => {
        const due = reminders(t).filter((r) => r.time <= now && now - r.time < 3 * 86400000 && !(t.fired || []).includes(r.key));
        if (!due.length) return t;
        changed = true;
        const r = due[due.length - 1];
        const { title, body } = reminderText(t, r);
        // 写进手机日历的由手机日历提醒
        if (notifyRef.current && !phoneCalendarOn()) window.api.notify?.({ channel: 'todo', key: reminderKey(t, r), title, body, open: { kind: 'todo', id: t.id } })?.catch(() => {});
        toast(title, { description: body, duration: 60000, action: { label: '查看', onClick: () => openRef.current?.(t) } });
        return { ...t, fired: [...(t.fired || []), ...due.map((d) => d.key)] };
      });
      if (changed) commit(next);
    };
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [todos === null, commit]);

  return { todos: todos || [], loaded: todos !== null, upsert, remove, toggle, toggleNode, fmtWhen, applyRemote, applyChecks, markAll };
}
