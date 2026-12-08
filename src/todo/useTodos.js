import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { fmtWhen, reminders, shortDate } from './todos.js';

/** 待办列表（存在数据目录的 todos.json）+ 到点提醒 */
export function useTodos({ onOpen } = {}) {
  const [todos, setTodos] = useState(null);
  const ref = useRef([]);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  useEffect(() => {
    window.api.storeGet?.('todos').then((v) => { const list = Array.isArray(v) ? v : []; ref.current = list; setTodos(list); });
  }, []);

  const commit = useCallback((next) => {
    ref.current = next;
    setTodos(next);
    window.api.storeSet?.('todos', next).catch((e) => toast.error('保存待办失败', { description: String(e) }));
  }, []);

  const upsert = useCallback((t) => {
    const list = ref.current;
    // 新建时，创建之前就已经过去的提醒不再补发
    const fired = new Set(t.fired || []);
    for (const r of reminders(t)) if (r.time < Date.now() - 60000 && !list.some((x) => x.id === t.id && reminders(x).some((o) => o.key === r.key))) fired.add(r.key);
    const item = { ...t, fired: [...fired] };
    commit(list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? item : x)) : [item, ...list]);
  }, [commit]);
  const remove = useCallback((id) => commit(ref.current.filter((x) => x.id !== id)), [commit]);
  const toggle = useCallback((id) => commit(ref.current.map((x) => (x.id === id ? { ...x, done: !x.done, doneAt: x.done ? null : Date.now() } : x))), [commit]);
  const toggleNode = useCallback((id, nodeId) => commit(ref.current.map((x) => (x.id === id ? { ...x, nodes: x.nodes.map((n) => (n.id === nodeId ? { ...n, done: !n.done } : n)) } : x))), [commit]);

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
        const title = r.kind === 'node' ? `节点提醒：${r.node.title || '未命名节点'}` : `待办提醒：${t.title}`;
        const body = r.kind === 'node' ? `「${t.title}」的节点，${shortDate(r.day)}` : t.ddl ? `截止 ${shortDate(t.ddl)}` : '';
        window.api.notify?.(title, body);
        toast(title, { description: body, duration: 60000, action: { label: '查看', onClick: () => openRef.current?.(t) } });
        return { ...t, fired: [...(t.fired || []), ...due.map((d) => d.key)] };
      });
      if (changed) commit(next);
    };
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [todos === null, commit]);

  return { todos: todos || [], loaded: todos !== null, upsert, remove, toggle, toggleNode, fmtWhen };
}
