import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const SYNC_EVERY = 5 * 60 * 1000;

/**
 * 某个文件夹（inbox / sent）的邮件列表：先显示本地，再联网同步信头，正文在后台一批批补下载。
 * active 为 false 时不联网（比如“已发送”没打开时）。
 */
export function useInbox(cfg, folder = 'inbox', active = true) {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pending, setPending] = useState(0);
  const [lastSync, setLastSync] = useState('');
  const [error, setError] = useState('');
  const [root, setRoot] = useState('');
  const busy = useRef(false);
  const filling = useRef(false);
  const key = cfg ? [cfg.inboxEnabled, cfg.imapHost, cfg.imapPort, cfg.imapSecurity, cfg.smtpHost, cfg.userName, cfg.password, cfg.inboxDays, cfg.mailDir, cfg.attachMode, (cfg.inboxFolders || []).join(',')].join('|') : '';

  // 后台补正文：一批一批下，每批下完刷新列表
  const fill = useCallback(async () => {
    if (filling.current || !window.api.inboxPrefetch) return;
    filling.current = true;
    try {
      for (let i = 0; i < 500; i++) {
        const r = await window.api.inboxPrefetch(folder);
        setItems(r.items);
        setPending(r.pending);
        if (!r.pending) break;
      }
    } catch (e) { if (String(e).includes('程序内部出错')) toast.error('下载邮件出错', { description: String(e), duration: 15000 }); } finally { filling.current = false; }
  }, [folder]);

  const boxErr = useRef('');
  const sync = useCallback(async (manual = false) => {
    if (busy.current || !window.api.inboxSync) return;
    busy.current = true;
    setSyncing(true);
    try {
      const r = await window.api.inboxSync(folder);
      setItems(r.items);
      setLastSync(r.lastSync);
      setPending(r.pending);
      setError('');
      if (r.newCount > 0) toast(`收到 ${r.newCount} 封新邮件`, { description: r.items.filter((m) => !m.seen).slice(0, 2).map((m) => m.subject).join('、') });
      else if (manual) toast.success('已是最新');
      if (r.pending) fill();
      // 勾选的其它文件夹收取失败：手动收信时、或者原因变了时提示一次
      const be = (r.boxErrors || []).join('\n');
      if (be && (manual || be !== boxErr.current)) toast.error('有文件夹没收到', { description: be, duration: 15000 });
      boxErr.current = be;
    } catch (e) {
      setError(String(e));
      if (manual || String(e).includes('程序内部出错')) toast.error('收信失败', { description: String(e), duration: 15000 });
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [folder, fill]);

  useEffect(() => {
    if (!cfg || !window.api.inboxCached) return;
    let alive = true;
    let timer;
    window.api.inboxCached(folder).then((r) => {
      if (!alive) return;
      setItems(r.items || []);
      setLastSync(r.lastSync || '');
      setReady(!!r.ready);
      setRoot(r.root || '');
      setPending(r.pending || 0);
      setError('');
      if (r.ready && active) {
        sync();
        timer = setInterval(() => sync(), SYNC_EVERY);
      }
    });
    return () => { alive = false; clearInterval(timer); };
  }, [key, sync, active]);

  const patch = useCallback((uid, p) => setItems((list) => list.map((m) => (m.uid === uid ? { ...m, ...p } : m))), []);

  const setFlag = useCallback(async (uid, flag, on) => {
    patch(uid, { [flag]: on });
    try { await window.api.inboxFlag(uid, flag, on, folder); } catch { /* 下次同步会纠正 */ }
  }, [patch, folder]);

  return { folder, items, ready, syncing, pending, lastSync, error, root, sync, setFlag, patch };
}
