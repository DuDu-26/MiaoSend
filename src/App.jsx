import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Toaster, toast } from 'sonner';
import {
  Check, CheckCircle2, ChevronLeft, XCircle, History, Plus, Send, Settings, AlertTriangle, Loader2, ListTodo, CalendarDays,
} from 'lucide-react';
import QuickSend from './components/QuickSend.jsx';
import { MailList, Reader, Sidebar } from './views/Mail.jsx';
import { MiniMonth, TodoEditor, TodoPanel } from './views/Plan.jsx';
import TodoPage from './views/TodoPage.jsx';
import CalendarPage from './views/CalendarPage.jsx';
import Compose, { emptyDraft } from './views/Compose.jsx';
import { useTodos } from './todo/useTodos.js';
import { useTodoSync } from './todo/useTodoSync.js';
import { cleanSubject, guessDdl, newTodo } from './todo/todos.js';
import { useInbox } from './inbox/useInbox.js';
import { FileBadge, Switch, TextBadge } from './components/ui.jsx';
import SettingsDialog from './components/SettingsDialog.jsx';
import HistoryDialog from './components/HistoryDialog.jsx';
import CloseAskDialog from './components/CloseAskDialog.jsx';
import Composer from './components/Composer.jsx';
import { applyMode, applyTheme, historyTitle, formatSize, isReady, recipientLabel, timeAgo } from './util.js';

const PREVIEW = new URLSearchParams(location.search);

const spring = { type: 'spring', stiffness: 420, damping: 32 };

/** 窄屏（手机、窗口拉得很窄）时待办和日历换成竖屏布局 */
function useNarrow(px = 760) {
  const [n, setN] = useState(() => window.innerWidth < px);
  useEffect(() => {
    const on = () => setN(window.innerWidth < px);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [px]);
  return n;
}

function PageTabs({ view, onView, todoCount }) {
  const tabs = [['todo', ListTodo, '待办', todoCount], ['cal', CalendarDays, '日历']];
  return (
    <div className="flex h-10 shrink-0 items-center rounded-xl bg-[var(--panel-2)] p-1 text-[14px]">
      {tabs.map(([id, I, n, c]) => (
        <button key={id} onClick={() => onView(id)}
          className={`flex h-8 items-center gap-1.5 rounded-lg px-3.5 transition-colors ${view === id ? 'bg-[var(--panel)] font-semibold text-accent shadow-sm' : 'muted hover:text-[var(--text)]'}`}>
          <I size={16} />{n}{c ? <span className={`text-[12px] ${view === id ? '' : 'opacity-70'}`}>{c}</span> : null}
        </button>
      ))}
    </div>
  );
}

export default function App() {
  const [cfg, setCfg] = useState(null);
  const [files, setFiles] = useState([]);
  const [text, setText] = useState(PREVIEW.get('text') || '');
  const [phase, setPhase] = useState('idle'); // idle | sending | done
  const [sendingNames, setSendingNames] = useState([]);
  const [dragging, setDragging] = useState(PREVIEW.get('drag') === '1');
  const [history, setHistory] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(!!PREVIEW.get('settings'));
  const [settingsTab, setSettingsTab] = useState(PREVIEW.get('settings') || 'server');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [closeAsk, setCloseAsk] = useState(false);
  const launched = useRef(false);
  const cfgRef = useRef(null);
  cfgRef.current = cfg;
  const textRef = useRef('');
  textRef.current = text;
  const dragDepth = useRef(0);
  // 页面：home（主界面：邮件 + 月历待办）| mail（三栏邮箱）| todo（待办）| cal（日历）| compose（写信）| send（完整发送页）
  const [view, setView] = useState(() => { const v = PREVIEW.get('view') || 'home'; return v === 'plan' ? 'todo' : v; });
  const narrow = useNarrow();
  const [filter, setFilter] = useState('today');
  const [selected, setSelected] = useState(null);
  const [folder, setFolder] = useState('inbox');
  const [draft, setDraft] = useState(emptyDraft);
  const [editing, setEditing] = useState(null); // 正在编辑的待办
  const [planDay, setPlanDay] = useState(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  // ---------- 发送 ----------
  // 生成主题和正文：写了文字就用文字当正文；只发文字时主题取第一行
  const compose = async (c, list, typed) => {
    const t = typed.trim();
    const firstLine = t.split(/\r?\n/).find((l) => l.trim())?.trim() || '';
    const subj = list.length
      ? await window.api.render(c.subjectTemplate, list)
      : firstLine.length > 30 ? firstLine.slice(0, 30) + '…' : firstLine;
    const body = t || await window.api.render(c.bodyTemplate, list);
    return [subj, body];
  };

  const doSend = useCallback(async (list, typed, fromMenu) => {
    const c = cfgRef.current;
    const recipients = c.recipients.filter((r) => r.checked);
    if (!isReady(c)) {
      toast.warning('还没设置好', { description: '请先填写邮件服务器、发件地址，并勾选收件人。' });
      openSettings(!c.smtpHost || !c.fromAddress ? 'server' : 'recipients');
      return false;
    }
    if (!list.length && !typed.trim()) return false;
    setPhase('sending');
    setSendingNames(list.length ? list.map((f) => f.name) : [typed.trim().slice(0, 40)]);
    const [subject, body] = await compose(c, list, typed);
    const res = await window.api.send({ files: list, recipients, subject, body, text: typed.trim() });
    if (res.history) setHistory(res.history);
    if (res.ok) {
      setPhase('done');
      const what = [typed.trim() && '文字', list.length && `${list.length} 个文件`].filter(Boolean).join('和');
      toast.success(`已发送${what}`, {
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
      // 框里已经写了文字的话，和文件一起发
      const typed = fromMenu ? '' : textRef.current;
      const ok = await doSend(valid, typed, fromMenu);
      if (!ok) mergeFiles(valid); // 失败时留在列表里，方便重试
      else if (typed) setText('');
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

  // ---------- 初始化 ----------
  useEffect(() => {
    if (launched.current) return;
    launched.current = true;
    window.api.lastCrash?.().then((t) => { if (t) toast.error('上次异常退出', { description: t.split('\n').slice(-3).join('\n'), duration: Infinity }); }).catch(() => {});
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

  // 设置里刚打开待办同步（或换了同步地址/口令）：把现有待办全部发给另一端一次
  async function saveSettings(next) {
    const prev = cfgRef.current || {};
    const saved = await saveCfg(next);
    const turnedOn = saved.todoSyncEnabled && (!prev.todoSyncEnabled || prev.todoSyncTo !== saved.todoSyncTo || prev.todoSyncKey !== saved.todoSyncKey);
    if (turnedOn) { await todoApi.markAll(); window.api.todoSyncTick?.(true).then(() => todoSync.refresh()).catch(() => todoSync.refresh()); }
    return saved;
  }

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
        if (!paths.length) return;
        const list = await window.api.fileInfo(paths);
        // 写信页：拖进来的文件当附件
        if (viewRef.current === 'compose') { addAttachments(list); return; }
        addFiles(list);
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
  const sendNow = async () => {
    if (phaseRef.current === 'sending') return;
    const list = files, typed = textRef.current;
    if (await doSend(list, typed, false)) { setFiles([]); setText(''); }
  };
  function addAttachments(list) {
    const valid = list.filter((f) => !f.isDir);
    if (valid.length < list.length) toast.info('文件夹不能直接当附件，请先压缩成 zip');
    setDraft((d) => ({ ...d, files: [...d.files, ...valid.filter((f) => !d.files.some((x) => x.path === f.path))] }));
  }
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

  const inbox = useInbox(cfg, 'inbox');
  const sent = useInbox(cfg, 'sent', view === 'mail' && folder === 'sent');
  const todoApi = useTodos({ onOpen: (t) => setEditing({ ...t, _exists: true }) });
  const { todos } = todoApi;
  const todoSync = useTodoSync(cfg, todoApi, inbox);
  const todoOf = (m) => (m.messageId ? todos.find((t) => t.mail?.messageId === m.messageId) : null);
  const contacts = (() => {
    const map = new Map();
    for (const r of cfg?.recipients || []) if (r.address) map.set(r.address.toLowerCase(), { name: r.name, address: r.address });
    for (const m of inbox.items) if (m.fromAddr && !map.has(m.fromAddr.toLowerCase())) map.set(m.fromAddr.toLowerCase(), { name: m.fromName !== m.fromAddr ? m.fromName : '', address: m.fromAddr });
    return [...map.values()];
  })();
  useEffect(() => {
    // 预览用：?view=mail 时自动选中第一封
    if (PREVIEW.get('view') === 'mail' && !selected && inbox.items.length) setSelected(inbox.items[0].uid);
  }, [inbox.items]);

  if (!cfg) return null;

  const checked = cfg.recipients.filter((r) => r.checked);
  const total = files.reduce((s, f) => s + f.size, 0);
  const sending = phase === 'sending';
  const ready = isReady(cfg);

  const toggleRecipient = (i) => {
    const recipients = cfg.recipients.map((r, j) => (j === i ? { ...r, checked: !r.checked } : r));
    saveCfg({ ...cfg, recipients });
  };

  const quick = (
    <QuickSend
      text={text}
      onText={setText}
      files={files}
      onClearFiles={() => setFiles([])}
      onPick={pick}
      onSend={sendNow}
      onExpand={() => setView('send')}
      dragging={dragging}
      dragLabel={'松开即可' + (cfg.autoSend && ready ? '发送' : '添加')}
      sending={sending}
      sendingNames={sendingNames}
      recipients={cfg.recipients}
      onRecipients={() => setView('send')}
    />
  );
  const goFilter = (id) => { setFilter(id); setFolder('inbox'); if (view !== 'home' && view !== 'mail') setView('home'); else if (folder === 'sent') setView('home'); };
  const openMail = (m) => { setFolder('inbox'); setSelected(m.uid); setView('mail'); };
  const box = folder === 'sent' ? sent : inbox;
  const openTodoFromMail = (detail, existing) => {
    if (existing) { setEditing({ ...existing, _exists: true }); return; }
    const m = detail.meta;
    setEditing(newTodo({
      title: cleanSubject(m.subject),
      ddl: guessDdl(m.subject + '\n' + (detail.text || '')),
      note: (detail.text || '').trim().slice(0, 200),
      mail: { uid: m.uid, messageId: m.messageId, subject: m.subject, from: m.fromName || m.fromAddr, folder },
    }));
  };
  const openLinkedMail = (mail) => {
    setEditing(null);
    const hit = inbox.items.find((x) => x.messageId === mail.messageId) || inbox.items.find((x) => x.uid === mail.uid);
    if (!hit) { toast.info('这封邮件已不在最近的收件箱里'); return; }
    setFolder('inbox'); setFilter('all'); setSelected(hit.uid); setView('mail');
  };
  const openCompose = () => setView('compose');
  const sidebar = (
    <Sidebar inbox={inbox} boxFolders={cfg?.inboxFolders} sentCount={sent.items.length || null} filter={filter} onFilter={goFilter} page={view} folder={folder}
      onSent={() => { setFolder('sent'); setSelected(null); setView('mail'); }} onPage={(p) => { setPlanDay(null); setView(p); }}
      onSettings={() => openSettings('inbox')} onCompose={openCompose} todoCount={todos.filter((t) => !t.done).length || null} />
  );

  return (
    <div className="flex h-full flex-col" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
      {/* 顶栏 */}
      <header className="flex h-[60px] shrink-0 items-center gap-4 pl-4 pr-3">
        <div className="flex w-[176px] shrink-0 items-center gap-1">
          {view !== 'home' ? (
            <button className="btn btn-ghost h-9 gap-1 pl-1.5 pr-2.5" onClick={() => setView('home')} title="回到主界面"><ChevronLeft size={18} />主界面</button>
          ) : (
            <div className="flex items-center gap-2.5 pl-0.5">
              <img src="./logo.png" alt="" className="size-8 drop-shadow-sm" draggable={false} />
              <div className="text-[17px] font-semibold tracking-wide">妙传</div>
            </div>
          )}
        </div>
        {view === 'todo' || view === 'cal' ? <PageTabs view={view} onView={(v) => { setPlanDay(null); setView(v); }} todoCount={todos.filter((t) => !t.done).length || null} /> : null}
        {view === 'send' ? <div className="flex-1 text-center text-[15px] font-semibold">发送文件和文字</div> : narrow && (view === 'todo' || view === 'cal') ? <div className="flex-1" /> : quick}
        <div className="flex items-center gap-0.5">
          <button className="btn btn-ghost icon-btn" title="发送记录" onClick={() => setHistoryOpen(true)}><History size={19} /></button>
          <button className="btn btn-ghost icon-btn" title="设置" onClick={() => openSettings('server')}><Settings size={19} /></button>
        </div>
      </header>

      {view === 'send' ? (
        <div className="mx-auto flex min-h-0 w-full max-w-[640px] flex-1 flex-col">
        <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-5 pt-3">
          {/* 文字 + 文件 一体输入框 */}
          <Composer
            text={text}
            onText={setText}
            onSubmit={() => sendNow()}
            files={files}
            onRemove={(f) => setFiles((p) => p.filter((x) => x.path !== f.path))}
            onPick={pick}
            dragging={dragging}
            dragLabel={'松开即可' + (cfg.autoSend && ready ? '发送' : '添加')}
            phase={phase}
            sendingNames={sendingNames}
          />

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

          {/* 最近发送 */}
          {files.length === 0 && !text && history.length > 0 && (
            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="section-title">最近发送</h2>
                <button className="link" onClick={() => setHistoryOpen(true)}>全部</button>
              </div>
              <div className="panel overflow-hidden rounded-[16px]">
                {history.slice(0, 4).map((h, i) => (
                  <div key={h.time + i} className="hairline flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                    {h.files?.length ? <FileBadge name={h.files[0].name} /> : <TextBadge />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px]">{historyTitle(h)}</div>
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
        <footer className="panel mx-6 mb-3 flex items-center justify-between gap-3 rounded-2xl px-5 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
            <Switch checked={cfg.autoSend} onCheckedChange={(v) => saveCfg({ ...cfg, autoSend: v })} />
            拖入即发
          </label>
          <button
            className="btn btn-primary h-10 min-w-[120px] rounded-[12px]"
            disabled={sending || (!files.length && !text.trim())}
            onClick={() => sendNow()}
            title="Ctrl+Enter 也可以发送"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
            {sending ? '发送中' : '发送'}
          </button>
        </footer>

        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-2 pb-2 pr-2">
          {view !== 'todo' && view !== 'cal' ? sidebar : null}
          {view === 'home' && (
            <>
              <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl pt-1">
                <MailList inbox={inbox} filter={filter} selected={null} onSelect={openMail} wide todoOf={todoOf} boxFolders={cfg.inboxFolders} onExpand={() => { setFolder('inbox'); setView('mail'); }} onSettings={() => openSettings('inbox')} />
              </div>
              <div className="flex w-[300px] shrink-0 flex-col gap-2">
                <MiniMonth todos={todos} onOpen={() => { setPlanDay(null); setView('cal'); }} onDay={(d) => { setPlanDay(d); setView('cal'); }} />
                <TodoPanel todos={todos} onOpen={(t) => setEditing({ ...t, _exists: true })} onToggle={todoApi.toggle} onNew={(p) => setEditing(newTodo(p))} onAll={() => setView('todo')} />
              </div>
            </>
          )}
          {view === 'mail' && (
            <>
              <div className="panel flex w-[360px] shrink-0 flex-col overflow-hidden rounded-2xl pt-1">
                <MailList inbox={box} filter={filter} selected={selected} onSelect={(m) => setSelected(m.uid)} todoOf={todoOf} boxFolders={cfg.inboxFolders} onSettings={() => openSettings('inbox')} />
              </div>
              <Reader key={folder} uid={selected} inbox={box} cfg={cfg} onSent={(h) => h && setHistory(h)}
                onTodo={folder === 'inbox' ? openTodoFromMail : null} todo={folder === 'inbox' ? todoOf(box.items.find((x) => x.uid === selected) || {}) : null} />
            </>
          )}
          {view === 'todo' && (
            <TodoPage todos={todos} api={todoApi} narrow={narrow} onEdit={(t) => setEditing({ ...t, _exists: true })} onNew={(p) => setEditing(newTodo(p))} onOpenMail={openLinkedMail} />
          )}
          {view === 'cal' && (
            <CalendarPage todos={todos} focusDay={planDay} narrow={narrow} onOpen={(t) => setEditing({ ...t, _exists: true })} onToggle={todoApi.toggle} onNew={(p) => setEditing(newTodo(p))} />
          )}
          {view === 'compose' && (
            <Compose draft={draft} setDraft={setDraft} cfg={cfg} contacts={contacts}
              onPickFiles={async () => addAttachments(await window.api.pickFiles())}
              onClose={() => setView('home')}
              onSent={(h) => { if (h) setHistory(h); setDraft(emptyDraft()); setView('home'); if (cfg.inboxEnabled) setTimeout(() => sent.sync(), 1500); }} />
          )}
        </div>
      )}

      <TodoEditor open={!!editing} onOpenChange={(o) => !o && setEditing(null)} todo={editing} todos={todos} onSave={todoApi.upsert} onDelete={todoApi.remove} onOpenMail={openLinkedMail} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} tab={settingsTab} onTabChange={setSettingsTab} cfg={cfg} onSave={saveSettings} todoSync={todoSync} mailRoot={inbox.root} onMailRootChanged={async () => { const r = await window.api.init(); setCfg(r.config); cfgRef.current = r.config; }} />
      <CloseAskDialog open={closeAsk} onOpenChange={setCloseAsk} onChoose={chooseClose} />
      <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} history={history} onClear={async () => { setHistory(await window.api.clearHistory()); toast.success('发送记录已清除'); }} />
      <Toaster position="top-center" offset={14} closeButton theme="system" toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 14 }, classNames: { success: 'toast-ok', error: 'toast-err' } }} />
    </div>
  );
}
