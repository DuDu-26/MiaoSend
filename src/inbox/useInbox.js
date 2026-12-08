import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const SYNC_EVERY = 5 * 60 * 1000;

/** 收件箱状态：先显示本地缓存，再联网同步；每 5 分钟自动同步一次 */
export function useInbox(cfg) {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const key = cfg ? [cfg.inboxEnabled, cfg.imapHost, cfg.imapPort, cfg.imapSecurity, cfg.smtpHost, cfg.userName, cfg.password, cfg.inboxDays].join('|') : '';

  const sync = useCallback(async (manual = false) => {
    if (busy.current || !window.api.inboxSync) return;
    busy.current = true;
    setSyncing(true);
    try {
      const r = await window.api.inboxSync();
      setItems(r.items);
      setLastSync(r.lastSync);
      setError('');
      if (r.newCount > 0) toast(`收到 ${r.newCount} 封新邮件`, { description: r.items.filter((m) => !m.seen).slice(0, 2).map((m) => m.subject).join('、') });
      else if (manual) toast.success('已是最新');
    } catch (e) {
      setError(String(e));
      if (manual) toast.error('收信失败', { description: String(e), duration: 8000 });
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!cfg || !window.api.inboxCached) return;
    let alive = true;
    let timer;
    window.api.inboxCached().then((r) => {
      if (!alive) return;
      setItems(r.items || []);
      setLastSync(r.lastSync || '');
      setReady(!!r.ready);
      setError('');
      if (r.ready) {
        sync();
        timer = setInterval(() => sync(), SYNC_EVERY);
      }
    });
    return () => { alive = false; clearInterval(timer); };
  }, [key, sync]);

  const patch = useCallback((uid, p) => setItems((list) => list.map((m) => (m.uid === uid ? { ...m, ...p } : m))), []);

  const setFlag = useCallback(async (uid, flag, on) => {
    patch(uid, { [flag]: on });
    try { await window.api.inboxFlag(uid, flag, on); } catch { /* 下次同步会纠正 */ }
  }, [patch]);

  return { items, ready, syncing, lastSync, error, sync, setFlag, patch };
}
