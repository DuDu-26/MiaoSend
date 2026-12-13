import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

/**
 * 内外网待办同步（邮件做通道）
 * - 发送：待办改动后先攒着，静默够设置里的分钟数（默认 5）或最早一笔等满 30 分钟才发一封；启动时、退出前有没发的立即发
 * - 接收：每次收完信，把收件箱里的同步邮件解出来合并
 */
export function useTodoSync(cfg, todoApi, inbox) {
  const on = !!(cfg?.todoSyncEnabled && window.api.todoSyncTick);
  const [status, setStatus] = useState(null);
  const pulling = useRef(false);
  const api = useRef(todoApi);
  api.current = todoApi;

  const refresh = useCallback(async () => { try { setStatus(await window.api.todoSyncStatus()); } catch { /* 忽略 */ } }, []);

  const tick = useCallback(async (force = false) => {
    try { const n = await window.api.todoSyncTick(force); if (n) refresh(); return n; } catch (e) { refresh(); throw e; }
  }, [refresh]);

  const pull = useCallback(async () => {
    if (pulling.current) return 0;
    pulling.current = true;
    try {
      const r = await window.api.todoSyncPull();
      if (!r.uids.length) { refresh(); return 0; }
      const { count, tombs } = api.current.applyRemote(r.items);
      await window.api.todoSyncAck(r.uids, tombs, count);
      if (count) toast.success(`已同步另一端的 ${count} 条待办`);
      refresh();
      return count;
    } finally { pulling.current = false; }
  }, [refresh]);

  // 发送：启动时把上次没发完的发掉，之后每 30 秒看一次
  useEffect(() => {
    if (!on || !todoApi.loaded) return;
    refresh();
    tick(true).catch(() => {});
    const t = setInterval(() => tick(false).catch(() => {}), 30000);
    return () => clearInterval(t);
  }, [on, todoApi.loaded, tick, refresh]);

  // 接收：收件箱每同步一次就看看有没有同步邮件
  useEffect(() => {
    if (!on || !todoApi.loaded || !inbox.lastSync) return;
    pull().catch(() => {});
  }, [on, todoApi.loaded, inbox.lastSync, pull]);

  // 单独设置了同步收信邮箱：自己每 5 分钟看一次
  const custom = !!cfg?.todoSyncRecv?.custom;
  useEffect(() => {
    if (!on || !todoApi.loaded || !custom) return;
    pull().catch(() => {});
    const t = setInterval(() => pull().catch(() => {}), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [on, todoApi.loaded, custom, pull]);

  /** 立即同步：先发，再收 */
  const syncNow = useCallback(async () => {
    const sent = await tick(true);
    if (!custom) await inbox.sync();
    const got = await pull();
    return { sent, got };
  }, [tick, pull, inbox, custom]);

  return { on, status, syncNow, refresh };
}
