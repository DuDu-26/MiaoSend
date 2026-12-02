import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Toaster, toast } from 'sonner';
import {
  Check, CheckCircle2, XCircle, ChevronDown, CloudUpload, History, Plus, Send, Settings, Trash2, X, AlertTriangle, Loader2,
} from 'lucide-react';
import { FileBadge, Switch } from './components/ui.jsx';
import SettingsDialog from './components/SettingsDialog.jsx';
import HistoryDialog from './components/HistoryDialog.jsx';
import CloseAskDialog from './components/CloseAskDialog.jsx';
import { applyMode, applyTheme, formatSize, isReady, recipientLabel, timeAgo } from './util.js';

const spring = { type: 'spring', stiffness: 420, damping: 32 };

export default function App() {
  const [cfg, setCfg] = useState(null);
  const [files, setFiles] = useState([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | sending | done
  const [sendingNames, setSendingNames] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [history, setHistory] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('server');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [closeAsk, setCloseAsk] = useState(false);
  const launched = useRef(false);
  const cfgRef = useRef(null);
  cfgRef.current = cfg;
  const dragDepth = useRef(0);

  // ---------- 发送 ----------
  const doSend = useCallback(async (list, subj, text, fromMenu) => {
    const c = cfgRef.current;
    const recipients = c.recipients.filter((r) => r.checked);
    if (!isReady(c)) {
      toast.warning('还没设置好', { description: '请先填写邮件服务器、发件地址，并勾选收件人。' });
      openSettings(!c.smtpHost || !c.fromAddress ? 'server' : 'recipients');
      return false;
    }
    setPhase('sending');
    setSendingNames(list.map((f) => f.name));
    const res = await window.api.send({ files: list, recipients, subject: subj, body: text });
    if (res.history) setHistory(res.history);
    if (res.ok) {
      setPhase('done');
      toast.success(`已发送 ${list.length} 个文件`, {
        description: '发给 ' + recipients.map(recipientLabel).join('、') + (res.rejected?.length ? `（被拒：${res.rejected.join('，')}）` : ''),
      });
      setTimeout(() => setPhase((p) => (p === 'done' ? 'idle' : p)), 1800);
      if (fromMenu && c.closeAfterMenuSend) setTimeout(() => (c.closeAction === 'quit' ? window.api.quit() : window.api.hideToTray()), 1600);
      return true;
    }
    setPhase('idle');
    toast.error('发送失败', { description: res.error, duration: 10000 });
    return false;
  }, []);

  const addFiles = useCallback(async (incoming, fromMenu = false) => {
    const dirs = incoming.filter((f) => f.isDir);
    if (dirs.length) toast.info('暂不支持直接发送文件夹', { description: '请先压缩成 zip：' + dirs.map((d) => d.name).join('、') });
    const valid = incoming.filter((f) => !f.isDir);
    if (!valid.length) return;
    const c = cfgRef.current;
    if (c.autoSend && isReady(c)) {
      const subj = await window.api.render(c.subjectTemplate, valid);
      const text = await window.api.render(c.bodyTemplate, valid);
      const ok = await doSend(valid, subj, text, fromMenu);
      if (!ok) mergeFiles(valid); // 失败时留在列表里，方便重试
      return;
    }
    mergeFiles(valid);
  }, [doSend]);

  function mergeFiles(list) {
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => f.path.toLowerCase()));
      return [...prev, ...list.filter((f) => !seen.has(f.path.toLowerCase()))];
    });
  }

  // 文件变化时按模板生成主题和正文
  useEffect(() => {
    if (!cfg) return;
    if (!files.length) { setSubject(''); setBody(''); return; }
    let alive = true;
    Promise.all([window.api.render(cfg.subjectTemplate, files), window.api.render(cfg.bodyTemplate, files)]).then(([s, b]) => {
      if (alive) { setSubject(s); setBody(b); }
    });
    return () => { alive = false; };
  }, [files, cfg?.subjectTemplate, cfg?.bodyTemplate]);

  // ---------- 初始化 ----------
  useEffect(() => {
    if (launched.current) return;
    launched.current = true;
    window.api.init().then((r) => {
      setCfg(r.config);
      cfgRef.current = r.config;
      setHistory(r.history || []);
      if (!isReady(r.config)) setTimeout(() => openSettings(!r.config.smtpHost ? 'server' : 'recipients'), 350);
      if (r.incoming?.length) setTimeout(() => addFiles(r.incoming, r.launchedWithFiles), 200);
    });
    return window.api.onIncoming((list) => addFiles(list, false));
  }, [addFiles]);

  function openSettings(tab = 'server') { setSettingsTab(tab); setSettingsOpen(true); }

  async function saveCfg(next) {
    const saved = await window.api.saveConfig(next);
    setCfg(saved);
    cfgRef.current = saved;
    return saved;
  }

  // ---------- 拖拽 ----------
  useEffect(() => {
    const prevent = (e) => { e.preventDefault(); };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => { window.removeEventListener('dragover', prevent); window.removeEventListener('drop', prevent); };
  }, []);

  // Tauri：系统级拖放事件（带文件路径）
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => {
    if (!window.api.onDragDrop) return;
    return window.api.onDragDrop({
      enter: () => setDragging(true),
      leave: () => setDragging(false),
      drop: async (paths) => {
        setDragging(false);
        if (phaseRef.current === 'sending') { toast.info('正在发送中，请稍候再拖入'); return; }
        if (paths.length) addFiles(await window.api.fileInfo(paths));
      },
    });
  }, [addFiles]);

  const onDragEnter = (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    dragDepth.current++;
    setDragging(true);
  };
  const onDragLeave = () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); };
  const onDrop = async (e) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (phase === 'sending') { toast.info('正在发送中，请稍候再拖入'); return; }
    if (!window.api.pathOf) return; // Tauri 下由 onDragDrop 处理
    // 注意：FileList 不能整个传过 contextBridge（会变成空），必须逐个文件取路径
    const paths = Array.from(e.dataTransfer.files).map((f) => window.api.pathOf(f)).filter(Boolean);
    if (!paths.length) return;
    addFiles(await window.api.fileInfo(paths));
  };
  const pick = async () => { if (phase !== 'sending') addFiles(await window.api.pickFiles()); };

  // 第一次点关闭时询问：缩到托盘还是退出
  useEffect(() => window.api.onCloseAsk?.(() => setCloseAsk(true)), []);
  async function chooseClose(action) {
    setCloseAsk(false);
    await saveCfg({ ...cfgRef.current, closeAction: action });
    if (action === 'tray') {
      await window.api.hideToTray();
      toast('妙传已缩到右下角托盘', { description: '单击托盘里的小猫图标可以重新打开' });
    } else {
      await window.api.quit();
    }
  }

  // 主题色：设置窗口关闭（含取消）时回到已保存的颜色
  useEffect(() => { if (cfg && !settingsOpen) applyTheme(cfg.themeColor); }, [cfg?.themeColor, settingsOpen]);
  useEffect(() => { if (cfg && !settingsOpen) applyMode(cfg.appearance); }, [cfg?.appearance, settingsOpen]);

  if (!cfg) return null;

  const checked = cfg.recipients.filter((r) => r.checked);
  const total = files.reduce((s, f) => s + f.size, 0);
  const sending = phase === 'sending';
  const ready = isReady(cfg);

  const toggleRecipient = (i) => {
    const recipients = cfg.recipients.map((r, j) => (j === i ? { ...r, checked: !r.checked } : r));
    saveCfg({ ...cfg, recipients });
  };

  return (
    <div className="flex h-full flex-col" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
      {/* 顶栏 */}
      <header className="flex items-center justify-between px-6 pb-3 pt-5">
        <div className="flex items-center gap-3">
          <img src="./logo.png" alt="" className="size-9 drop-shadow-sm" draggable={false} />
          <div className="text-[18px] font-semibold tracking-wide">妙传</div>
        </div>
        <div className="flex items-center gap-0.5">
          <button className="btn btn-ghost icon-btn" title="发送记录" onClick={() => setHistoryOpen(true)}><History size={19} /></button>
          <button className="btn btn-ghost icon-btn" title="设置" onClick={() => openSettings('server')}><Settings size={19} /></button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-5 pt-1">
        {/* 拖放区 */}
        <motion.button
          type="button"
          onClick={pick}
          disabled={sending}
          animate={{ scale: dragging ? 1.012 : 1 }}
          transition={spring}
          className={`drop ${dragging ? 'is-over' : ''} relative flex min-h-[200px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[22px] px-6 text-center transition-[background,border-color,box-shadow] duration-200 ${sending ? 'cursor-default' : 'cursor-pointer'}`}
        >
          {/* 柔和的品牌色光晕：主题色 + 图标里的紫与橙 */}
          <div aria-hidden className="drop-glow pointer-events-none absolute inset-0" />
          <AnimatePresence mode="wait" initial={false}>
            {phase === 'sending' ? (
              <motion.div key="sending" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="relative flex w-full flex-col items-center">
                <motion.div animate={{ x: [0, 6, 0], y: [0, -6, 0], rotate: [0, -4, 0] }} transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }} className="mb-4 text-accent">
                  <Send size={40} strokeWidth={1.7} />
                </motion.div>
                <div className="text-[16px] font-semibold">正在发送</div>
                <div className="muted mt-1.5 max-w-full truncate text-[13px]">{sendingNames.join('、')}</div>
                <div className="mt-5 h-1 w-44 overflow-hidden rounded-full bg-accent-soft">
                  <div className="indeterminate h-full w-1/3 rounded-full bg-accent" />
                </div>
              </motion.div>
            ) : phase === 'done' ? (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={spring} className="relative flex flex-col items-center">
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...spring, delay: 0.05 }} className="mb-4 flex size-14 items-center justify-center rounded-full bg-accent text-white shadow-lg" style={{ boxShadow: '0 10px 24px -8px var(--accent)' }}>
                  <Check size={28} strokeWidth={3} />
                </motion.div>
                <div className="text-[16px] font-semibold">已送达</div>
              </motion.div>
            ) : (
              <motion.div key="idle" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="relative flex flex-col items-center">
                <motion.div animate={{ y: dragging ? -5 : 0, scale: dragging ? 1.06 : 1 }} transition={spring}
                  className={`mb-4 flex size-[60px] items-center justify-center rounded-[18px] transition-colors ${dragging ? 'bg-accent text-white' : 'bg-accent-soft text-accent'}`}>
                  <CloudUpload size={30} strokeWidth={1.7} />
                </motion.div>
                <div className="text-[17px] font-semibold">{dragging ? '松开即可' + (cfg.autoSend && ready ? '发送' : '添加') : '拖入文件'}</div>
                <div className="muted mt-1.5 text-[13px]">或点击选择</div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.button>

        {/* 收件人 */}
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="section-title">收件人</h2>
            <button className="link" onClick={() => openSettings('recipients')}>管理</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {cfg.recipients.map((r, i) => (
              <motion.button
                key={r.address + i}
                layout
                whileTap={{ scale: 0.96 }}
                onClick={() => toggleRecipient(i)}
                title={r.address}
                className={`flex h-[34px] items-center gap-1.5 rounded-full border pl-1.5 pr-3.5 text-[13px] font-medium transition-colors ${
                  r.checked ? 'border-transparent bg-accent text-white' : 'border-[var(--line-strong)] bg-[var(--panel)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <span className={`flex size-[22px] items-center justify-center rounded-full ${r.checked ? 'bg-white/25' : 'bg-[var(--panel-2)]'}`}>
                  {r.checked ? <Check size={13} strokeWidth={3} /> : <span className="text-[11px] font-semibold">{recipientLabel(r).slice(0, 1)}</span>}
                </span>
                {recipientLabel(r)}
              </motion.button>
            ))}
            <button onClick={() => openSettings('recipients')} title="添加收件人" className="muted flex size-[34px] items-center justify-center rounded-full border border-dashed border-[var(--line-strong)] hover:border-[var(--accent)] hover:text-accent">
              <Plus size={16} />
            </button>
          </div>
        </section>

        {/* 文件列表 */}
        <AnimatePresence initial={false}>
          {files.length > 0 && (
            <motion.section key="files" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="section-title flex items-center gap-2">
                  待发送
                  <span className="rounded-full bg-accent-soft px-2 py-px text-[12px] font-semibold text-accent">{files.length}</span>
                </h2>
                <button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => setFiles([])} disabled={sending}><Trash2 size={14} /> 清空</button>
              </div>
              <div className="panel overflow-hidden rounded-[16px]">
                <AnimatePresence initial={false}>
                  {files.map((f) => (
                    <motion.div key={f.path} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="hairline group flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                      <FileBadge name={f.name} />
                      <div className="min-w-0 flex-1 truncate text-[14px]" title={f.path}>{f.name}</div>
                      <div className="muted shrink-0 text-[13px] tabular-nums">{formatSize(f.size)}</div>
                      <button className="btn btn-ghost icon-btn h-8 w-8 opacity-0 group-hover:opacity-100" title="移除" disabled={sending} onClick={() => setFiles((p) => p.filter((x) => x.path !== f.path))}>
                        <X size={16} />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <button className="muted mt-3 flex items-center gap-1 text-[13px] hover:text-[var(--text)]" onClick={() => setComposeOpen((v) => !v)}>
                <motion.span animate={{ rotate: composeOpen ? 0 : -90 }} transition={{ duration: 0.2 }}><ChevronDown size={15} /></motion.span>
                主题和正文
              </button>
              <AnimatePresence initial={false}>
                {composeOpen && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
                    <div className="space-y-2 pt-2.5">
                      <input className="field" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="主题" />
                      <textarea className="field min-h-[88px] resize-y" value={body} onChange={(e) => setBody(e.target.value)} placeholder="正文" />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          )}
        </AnimatePresence>

        {/* 最近发送 */}
        {files.length === 0 && history.length > 0 && (
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="section-title">最近发送</h2>
              <button className="link" onClick={() => setHistoryOpen(true)}>全部</button>
            </div>
            <div className="panel overflow-hidden rounded-[16px]">
              {history.slice(0, 4).map((h, i) => (
                <div key={h.time + i} className="hairline flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                  <FileBadge name={h.files[0]?.name || ''} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px]">{h.files.map((f) => f.name).join('、')}</div>
                    <div className={`mt-0.5 truncate text-[13px] ${h.ok ? 'muted' : 'text-red-500'}`} title={h.ok ? h.to.join('、') : h.error}>{h.ok ? '已发给 ' + h.to.join('、') : h.error}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="muted text-[12px]">{timeAgo(h.time)}</span>
                    {h.ok ? <CheckCircle2 size={16} className="text-accent" /> : <XCircle size={16} className="text-red-500" />}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!ready && (
          <button
            onClick={() => openSettings(!cfg.smtpHost || !cfg.fromAddress ? 'server' : 'recipients')}
            className="flex items-center gap-2.5 rounded-[14px] border border-brand-orange/30 bg-brand-orange/10 px-4 py-3 text-left text-[13px] hover:bg-brand-orange/15"
          >
            <AlertTriangle size={16} className="shrink-0 text-brand-orange" />
            <span className="flex-1">{!cfg.smtpHost || !cfg.fromAddress ? '先设置邮件服务器' : '先选择收件人'}</span>
            <span className="link">去设置</span>
          </button>
        )}
      </main>

      {/* 底栏 */}
      <footer className="hairline flex items-center justify-between gap-3 border-t bg-[var(--panel)] px-6 py-3.5">
        <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
          <Switch checked={cfg.autoSend} onCheckedChange={(v) => saveCfg({ ...cfg, autoSend: v })} />
          拖入即发
        </label>
        <button
          className="btn btn-primary h-10 min-w-[120px] rounded-[12px]"
          disabled={sending || !files.length}
          onClick={async () => { const list = files; if (await doSend(list, subject, body, false)) setFiles([]); }}
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
          {sending ? '发送中' : files.length ? `发送 ${files.length} 个` : '发送'}
        </button>
      </footer>

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} tab={settingsTab} onTabChange={setSettingsTab} cfg={cfg} onSave={saveCfg} />
      <CloseAskDialog open={closeAsk} onOpenChange={setCloseAsk} onChoose={chooseClose} />
      <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} history={history} onClear={async () => { setHistory(await window.api.clearHistory()); toast.success('发送记录已清除'); }} />
      <Toaster position="top-center" offset={14} closeButton theme="system" toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 14 }, classNames: { success: 'toast-ok', error: 'toast-err' } }} />
    </div>
  );
}
