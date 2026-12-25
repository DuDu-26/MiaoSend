import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, Reorder } from 'motion/react';
import { Toaster, toast } from 'sonner';
import {
  Check, CheckCircle2, ChevronLeft, XCircle, History, Plus, Send, Settings, AlertTriangle, Loader2, ListTodo, CalendarDays,
  BookUser, Inbox, PenSquare, RefreshCw, GripVertical, Download,
} from 'lucide-react';
import QuickSend from './components/QuickSend.jsx';
import { MailList, Reader, readHiddenBoxes, Sidebar } from './views/Mail.jsx';
import { MiniMonth, TodoEditor, TodoPanel } from './views/Plan.jsx';
import TodoPage from './views/TodoPage.jsx';
import CalendarPage from './views/CalendarPage.jsx';
import Compose from './views/Compose.jsx';
import { addToDraft, dropTarget, emptyDraft } from './draft.js';
import { useTodos } from './todo/useTodos.js';
import { useTodoSync } from './todo/useTodoSync.js';
import { useReminderAlarms } from './todo/useReminderAlarms.js';
import { useWidget } from './todo/useWidget.js';
import { usePhoneCalendar } from './todo/usePhoneCalendar.js';
import { cleanSubject, guessDdl, newTodo } from './todo/todos.js';
import { ContactsProvider, useContacts } from './contacts/useContacts.jsx';
import ContactPicker from './components/ContactPicker.jsx';
import ContactsPage from './views/ContactsPage.jsx';
import { useInbox } from './inbox/useInbox.js';
import { FileBadge, Switch, TextBadge } from './components/ui.jsx';
import SettingsDialog from './components/SettingsDialog.jsx';
import HistoryDialog from './components/HistoryDialog.jsx';
import CloseAskDialog from './components/CloseAskDialog.jsx';
import Composer from './components/Composer.jsx';
import ExportDialog from './components/ExportDialog.jsx';
import { mergeRecipients } from './contacts/contacts.js';
import { applyMode, applyTheme, historyTitle, formatSize, isReady, notifySent, recipientLabel, timeAgo, FILTERS, IS_ANDROID } from './util.js';

const PREVIEW = new URLSearchParams(location.search);

// 手机全面屏：提示要让出状态栏（--sat 是状态栏高度）
const TOAST_TOP = { top: 'calc(var(--sat, 0px) + 10px)', left: 14, right: 14 };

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
  const [contactSel, setContactSel] = useState(null);
  const [quickPick, setQuickPick] = useState(false); // 选快速发送的收件人
  const viewRef = useRef(view);
  viewRef.current = view;
  // 打开着的回信框（读信页里的回复 / 转发）：登记自己的加附件函数，关掉时注销
  const replyDrop = useRef(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const onReplyDrop = useCallback((add) => {
    replyDrop.current = add;
    setReplyOpen(true);
    // 切换回复 / 转发时新框先登记、旧框后注销，只注销自己
    return () => { if (replyDrop.current === add) { replyDrop.current = null; setReplyOpen(false); } };
  }, []);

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
      if (!c.smtpHost || !c.fromAddress) openSettings('server'); else setQuickPick(true);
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
      const description = '发给 ' + recipients.map(recipientLabel).join('、') + (res.rejected?.length ? `（被拒：${res.rejected.join('，')}）` : '');
      toast.success(`已发送${what}`, { description });
      notifySent(c, `已发送${what}`, description);
      setTimeout(() => setPhase((p) => (p === 'done' ? 'idle' : p)), 1800);
      if (fromMenu && c.closeAfterMenuSend) setTimeout(() => (c.closeAction === 'quit' ? window.api.quit() : window.api.hideToTray()), 1600);
      return true;
    }
    setPhase('idle');
    toast.error('发送失败', { description: res.error, duration: 10000 });
    notifySent(c, '发送失败', res.error);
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
      if (!isReady(r.config)) setTimeout(() => (r.config.smtpHost && r.config.fromAddress ? setQuickPick(true) : openSettings('server')), 350);
      if (r.incoming?.length) setTimeout(() => addFiles(r.incoming, r.launchedWithFiles), 200);
    });
    return window.api.onIncoming((list) => {
      if (attachTo(list, dropTarget(viewRef.current, !!replyDrop.current))) return;
      if (IS_ANDROID) setView('send'); // 手机：从别的应用分享过来，直接到发送页
      addFiles(list, false);
    });
  }, [addFiles]);

  // 手机：分享过来的是一段文字，放进发送框
  useEffect(() => window.api.onSharedText?.((t) => { setText((p) => (p.trim() ? p + '\n' + t : t)); setView('send'); }), []);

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

  // 写信页和回信框：文件当附件，返回 true；其他时候返回 false，走快速发送
  function attachTo(list, target) {
    if (target === 'compose') addAttachments(list);
    else if (target === 'reply') replyDrop.current?.(list);
    return target !== 'quick';
  }
  async function dropPaths(paths) {
    if (!paths.length) return;
    // 松手那一刻就定下去向，读文件信息期间关掉回信框也不会变成快速发送
    const target = dropTarget(viewRef.current, !!replyDrop.current);
    if (target === 'quick' && phaseRef.current === 'sending') { toast.info('正在发送中，请稍候再拖入'); return; }
    const list = await window.api.fileInfo(paths);
    if (!attachTo(list, target)) addFiles(list);
  }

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
        dropPaths(paths);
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
    if (!window.api.pathOf) return; // Tauri 下由 onDragDrop 处理
    // 注意：FileList 不能整个传过 contextBridge（会变成空），必须逐个文件取路径
    const paths = Array.from(e.dataTransfer.files).map((f) => window.api.pathOf(f)).filter(Boolean);
    dropPaths(paths);
  };
  const sendNow = async () => {
    if (phaseRef.current === 'sending') return;
    const list = files, typed = textRef.current;
    if (await doSend(list, typed, false)) { setFiles([]); setText(''); }
  };
  function addAttachments(list) {
    const valid = list.filter((f) => !f.isDir);
    if (valid.length < list.length) toast.info('文件夹不能直接当附件，请先压缩成 zip');
    if (valid.length) setDraft((d) => addToDraft(d, valid));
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
  const todoApi = useTodos({ onOpen: (t) => setEditing({ ...t, _exists: true }), notify: cfg?.notifyTodo !== false });
  const { todos } = todoApi;
  const todoSync = useTodoSync(cfg, todoApi, inbox);
  const phoneCal = usePhoneCalendar(todos, todoApi.loaded, cfg?.themeColor);
  useReminderAlarms(todos, todoApi.loaded, !!cfg && cfg.notifyTodo !== false && !(phoneCal.supported && phoneCal.settings.enabled));

  useWidget(todoApi, inbox.items, cfg, readHiddenBoxes);

  // 点了系统通知或桌面小组件：打开对应的邮件 / 待办（刚启动时等设置和待办读出来再打开）
  const [toOpen, setToOpen] = useState(null);
  useEffect(() => window.api.onNotifyOpen?.(setToOpen), []);
  useEffect(() => {
    if (!toOpen || !cfg || !todoApi.loaded) return;
    setToOpen(null);
    if (toOpen.kind === 'todo') {
      const t = todos.find((x) => x.id === toOpen.id);
      if (t) setEditing({ ...t, _exists: true });
      return;
    }
    if (toOpen.kind === 'newTodo') { setView('todo'); setEditing(newTodo()); return; }
    setEditing(null);
    if (toOpen.kind === 'todos') { setView('todo'); return; }
    if (toOpen.kind === 'cal') { setPlanDay(null); setView('cal'); return; }
    if (toOpen.kind === 'send') { setView('send'); return; }
    setFolder('inbox');
    setFilter('all');
    setSelected(toOpen.kind === 'mail' ? toOpen.uid : null);
    setView(toOpen.kind === 'mail' ? 'mail' : 'home');
  }, [toOpen, cfg, todoApi.loaded]);

  // 手机：设置好邮箱后，第一次打开时申请通知权限（只主动问一次，之后在 设置 → 通知 里开）
  useEffect(() => {
    if (!window.api.notifyPermission || !isReady(cfg) || localStorage.getItem('miaosend.notifyAsked')) return;
    localStorage.setItem('miaosend.notifyAsked', '1');
    window.api.notifyPermission(true).catch(() => {});
  }, [cfg]);

  // 手机返回键：先关弹窗，再回上一页，都没有时交给系统（退到后台）
  const backRef = useRef(null);
  backRef.current = () => {
    // 选联系人、编辑联系人这类弹窗：等同按 Esc，关最上面一个
    if (document.querySelector('[role=dialog][data-state=open]')) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; }
    if (editing) { setEditing(null); return true; }
    if (settingsOpen) { setSettingsOpen(false); return true; }
    if (historyOpen) { setHistoryOpen(false); return true; }
    if (view === 'mail' && folder === 'sent' && selected) { setSelected(null); return true; }
    if (view === 'mail' || view === 'compose') { setSelected(null); setFolder('inbox'); setView('home'); return true; }
    if (view === 'contacts' && contactSel) { setContactSel(null); return true; }
    if (view !== 'home') { setView('home'); return true; }
    return false;
  };
  useEffect(() => { window.__miaosendBack = () => backRef.current?.(); return () => { delete window.__miaosendBack; }; }, []);
  const todoOf = (m) => (m.messageId ? todos.find((t) => t.mail?.messageId === m.messageId) : null);
  const contacts = useContacts(cfg, inbox, sent);
  // 联系人要用到发过信的人：第一次用这一版时把已发送也收一次
  useEffect(() => {
    if (!sent.ready || localStorage.getItem('miaosend.sentHarvest')) return;
    const t = setTimeout(() => { localStorage.setItem('miaosend.sentHarvest', '1'); sent.sync(); }, 15000);
    return () => clearTimeout(t);
  }, [sent.ready, sent.sync]);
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
      dragging={dragging && dropTarget(view, replyOpen) === 'quick'}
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
      onSettings={() => openSettings('inbox')} onCompose={openCompose} todoCount={todos.filter((t) => !t.done).length || null} contactCount={contacts.people.length || null} />
  );
  const setRecipients = (recipients) => saveCfg({ ...cfgRef.current, recipients });
  const contactsPage = (mobile) => (
    <ContactsPage inbox={inbox} sent={sent} recipients={cfg.recipients} onRecipients={setRecipients} selected={contactSel} onSelect={setContactSel} mobile={mobile} onBack={() => setView('home')}
      onOpenMail={(m, f) => { setFolder(f); setFilter('all'); setSelected(m.uid); setView('mail'); }}
      onCompose={(to) => {
        // 有没写完的信就加进收件人，否则开一封新的
        setDraft((d) => (d.subject || d.files.length || d.html.replace(/<[^>]*>|&nbsp;|\s/g, '') ? { ...d, to: [...new Set([...d.to, ...to])] } : { ...d, to }));
        setView('compose');
      }} />
  );

  const sendPage = (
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
              <button className="link" onClick={() => setQuickPick(true)}>管理</button>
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
              <button onClick={() => setQuickPick(true)} title="添加收件人" className="muted flex size-[34px] items-center justify-center rounded-full border border-dashed border-[var(--line-strong)] hover:border-[var(--accent)] hover:text-accent">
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
              onClick={() => (!cfg.smtpHost || !cfg.fromAddress ? openSettings('server') : setQuickPick(true))}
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
            {IS_ANDROID ? '分享即发' : '拖入即发'}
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
  );

  const dialogs = (
    <>
      <TodoEditor open={!!editing} onOpenChange={(o) => !o && setEditing(null)} todo={editing} todos={todos} onSave={todoApi.upsert} onDelete={todoApi.remove} onOpenMail={openLinkedMail} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} tab={settingsTab} onTabChange={setSettingsTab} cfg={cfg} onSave={saveSettings} todoSync={todoSync} phoneCal={phoneCal} mailRoot={inbox.root} onMailRootChanged={async () => { const r = await window.api.init(); setCfg(r.config); cfgRef.current = r.config; }} />
      <ContactPicker open={quickPick} onOpenChange={setQuickPick} title="快速发送给谁" value={cfg.recipients.map((r) => r.address)}
        onDone={(list) => setRecipients(mergeRecipients(cfg.recipients, list, contacts.nameOf))} />
      <CloseAskDialog open={closeAsk} onOpenChange={setCloseAsk} onChoose={chooseClose} />
      <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} history={history} onClear={async () => { setHistory(await window.api.clearHistory()); toast.success('发送记录已清除'); }} />
      <Toaster position="top-center" offset={IS_ANDROID ? TOAST_TOP : 14} mobileOffset={IS_ANDROID ? TOAST_TOP : 14} closeButton theme="system" toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 14 }, classNames: { success: 'toast-ok', error: 'toast-err' } }} />
    </>
  );

  if (IS_ANDROID) {
    return (
      <ContactsProvider value={contacts}><MobileShell {...{ view, setView, narrow, inbox, sent, box, folder, setFolder, filter, setFilter, selected, setSelected, todos, todoApi, todoOf, cfg,
        sendPage, setHistory, openTodoFromMail, openLinkedMail, setEditing, setPlanDay, planDay, openSettings, setHistoryOpen, draft, setDraft, contactsPage, addAttachments, dialogs }} /></ContactsProvider>
    );
  }

  return (
    <ContactsProvider value={contacts}>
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

      {view === 'send' ? sendPage : (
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
              <Reader key={folder} uid={selected} inbox={box} cfg={cfg} onReplyDrop={onReplyDrop} dragging={dragging} onSent={(h) => h && setHistory(h)}
                onTodo={folder === 'inbox' ? openTodoFromMail : null} todo={folder === 'inbox' ? todoOf(box.items.find((x) => x.uid === selected) || {}) : null} />
            </>
          )}
          {view === 'todo' && (
            <TodoPage todos={todos} api={todoApi} narrow={narrow} onEdit={(t) => setEditing({ ...t, _exists: true })} onNew={(p) => setEditing(newTodo(p))} onOpenMail={openLinkedMail} />
          )}
          {view === 'cal' && (
            <CalendarPage todos={todos} focusDay={planDay} narrow={narrow} onOpen={(t) => setEditing({ ...t, _exists: true })} onToggle={todoApi.toggle} onNew={(p) => setEditing(newTodo(p))} />
          )}
          {view === 'contacts' && contactsPage(false)}
          {view === 'compose' && (
            <Compose draft={draft} setDraft={setDraft} cfg={cfg} dragging={dragging}
              onPickFiles={async () => addAttachments(await window.api.pickFiles())}
              onClose={() => setView('home')}
              onSent={(h) => { if (h) setHistory(h); setDraft(emptyDraft()); setView('home'); if (cfg.inboxEnabled) setTimeout(() => sent.sync(), 1500); }} />
          )}
        </div>
      )}

      {dialogs}
    </div>
    </ContactsProvider>
  );
}

// ---------------- 手机界面 ----------------
const TABS = [['home', Inbox, '邮件'], ['todo', ListTodo, '待办'], ['cal', CalendarDays, '日历'], ['send', Send, '发送']];

function MobileShell(p) {
  const { view, setView, inbox, sent, box, folder, setFolder, filter, setFilter, selected, setSelected, todos, todoApi, todoOf, cfg, sendPage, setHistory,
    openTodoFromMail, openLinkedMail, setEditing, setPlanDay, planDay, openSettings, setHistoryOpen, draft, setDraft, contactsPage, addAttachments, dialogs } = p;
  const tab = view === 'mail' || view === 'compose' || view === 'contacts' ? 'home' : view;
  const sub = (view === 'mail' && selected) || view === 'compose' || view === 'contacts';
  const reading = view === 'mail' && selected;
  const unread = inbox.items.filter((m) => !m.seen).length;
  const open = todos.filter((t) => !t.done).length;
  const go = (v) => { setSelected(null); setFolder('inbox'); setPlanDay(null); setView(v); };
  const iconBtn = 'flex size-10 items-center justify-center rounded-full active:bg-[var(--panel-2)]';
  const [exporting, setExporting] = useState(false);

  const header = (title, extra) => (
    <header className="flex h-14 shrink-0 items-center gap-1 pl-5 pr-2">
      <h1 className="flex-1 text-[24px] font-bold tracking-wide">{title}</h1>
      {extra}
      <button className={iconBtn} aria-label="设置" onClick={() => openSettings(tab === 'todo' || tab === 'cal' ? 'phone' : 'server')}><Settings size={21} /></button>
    </header>
  );

  let body;
  if (reading) {
    body = (
      <>
        <header className="flex h-12 shrink-0 items-center px-1.5">
          <button className="flex h-10 items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[15px] active:bg-[var(--panel-2)]" onClick={() => setSelected(null)}><ChevronLeft size={22} />{folder === 'sent' ? '已发送' : '收件箱'}</button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
          <Reader key={folder} uid={selected} inbox={box} cfg={cfg} onReplyDrop={onReplyDrop} onSent={(h) => h && setHistory(h)} compact
            onTodo={folder === 'inbox' ? openTodoFromMail : null} todo={folder === 'inbox' ? todoOf(box.items.find((x) => x.uid === selected) || {}) : null} />
        </div>
      </>
    );
  } else if (view === 'contacts') {
    body = contactsPage(true);
  } else if (view === 'compose') {
    body = (
      <div className="flex min-h-0 flex-1 flex-col px-2 pb-2 pt-2">
        <Compose draft={draft} setDraft={setDraft} cfg={cfg}
          onPickFiles={async () => addAttachments(await window.api.pickFiles())}
          onClose={() => setView('home')}
          onSent={(h) => { if (h) setHistory(h); setDraft(emptyDraft()); setView('home'); if (cfg.inboxEnabled) setTimeout(() => sent.sync(), 1500); }} />
      </div>
    );
  } else if (view === 'home' || view === 'mail') {
    // 时间筛选 + 勾选收取的其他文件夹（如 top）+ 已发送
    const chips = [...FILTERS.map((f) => [f.id, f.name]), ['sent', '已发送']];
    const cur = folder === 'sent' ? 'sent' : filter;
    body = (
      <>
        {header('邮件', <>
          <button className={iconBtn} aria-label="收信" onClick={() => box.sync(true)} disabled={box.syncing}><RefreshCw size={20} className={box.syncing ? 'animate-spin' : ''} /></button>
          <button className={iconBtn} aria-label="联系人" onClick={() => setView('contacts')}><BookUser size={20} /></button>
          <button className={iconBtn} aria-label="写信" onClick={() => setView('compose')}><PenSquare size={20} /></button>
        </>)}
        <ChipBar chips={chips} cur={cur} onPick={(id) => { setSelected(null); if (id === 'sent') { setFolder('sent'); setView('mail'); } else { setFilter(id); setFolder('inbox'); setView('home'); } }} />
        <div className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-[var(--panel)]">
          <MailList inbox={box} filter={filter} selected={null} onSelect={(m) => { setSelected(m.uid); setView('mail'); }} todoOf={todoOf} boxFolders={cfg.inboxFolders} onSettings={() => openSettings('inbox')} />
        </div>
      </>
    );
  } else if (view === 'todo') {
    body = (
      <>
        {header('待办', <button className={iconBtn} aria-label="导出" onClick={() => setExporting(true)}><Download size={20} /></button>)}
        <ExportDialog open={exporting} onOpenChange={setExporting} todos={todos} />
        <TodoPage todos={todos} api={todoApi} narrow onEdit={(t) => setEditing({ ...t, _exists: true })} onNew={(x) => setEditing(newTodo(x))} onOpenMail={openLinkedMail} />
      </>
    );
  } else if (view === 'cal') {
    body = (
      <div className="flex min-h-0 flex-1 flex-col pt-2">
        <CalendarPage todos={todos} focusDay={planDay} narrow onOpen={(t) => setEditing({ ...t, _exists: true })} onToggle={todoApi.toggle} onNew={(x) => setEditing(newTodo(x))} />
      </div>
    );
  } else {
    body = (
      <>
        {header('发送', <button className={iconBtn} aria-label="发送记录" onClick={() => setHistoryOpen(true)}><History size={20} /></button>)}
        {sendPage}
      </>
    );
  }

  return (
    <div className="safe-top kb-pad flex h-full flex-col" style={{ paddingLeft: 'var(--sas, 0px)', paddingRight: 'var(--sas, 0px)' }}>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
      {!sub ? (
        <nav className="hide-on-kb safe-bottom hairline flex shrink-0 border-t bg-[var(--panel)]">
          {TABS.map(([id, I, name]) => {
            const on = tab === id;
            const badge = id === 'home' ? unread : id === 'todo' ? open : 0;
            return (
              <button key={id} onClick={() => go(id)} className={`flex h-[62px] flex-1 flex-col items-center justify-center gap-1 text-[11.5px] ${on ? 'font-semibold text-accent' : 'muted'}`}>
                <span className={`relative flex h-7 w-14 items-center justify-center rounded-full transition-colors ${on ? 'bg-accent-soft' : ''}`}>
                  <I size={21} />
                  {badge ? <span className="absolute -top-1 right-1.5 min-w-[17px] rounded-full bg-red-500 px-1 text-center text-[10.5px] font-semibold leading-[17px] text-white">{badge > 99 ? '99+' : badge}</span> : null}
                </span>
                {name}
              </button>
            );
          })}
        </nav>
      ) : null}
      {dialogs}
    </div>
  );
}

// 邮件页的筛选标签：长按进入排序，拖动调整顺序，顺序记在本机
const CHIP_ORDER = 'miaosend.chipOrder';
function ChipBar({ chips, cur, onPick }) {
  const [order, setOrder] = useState(() => { try { return JSON.parse(localStorage.getItem(CHIP_ORDER) || '[]'); } catch { return []; } });
  const [sorting, setSorting] = useState(false);
  const press = useRef(null);
  // 按保存的顺序排，新出现的标签（比如刚勾选的文件夹）排在后面
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 1000 + chips.findIndex((c) => c[0] === id) : i; };
  const sorted = [...chips].sort((a, b) => rank(a[0]) - rank(b[0]));
  const ids = sorted.map((c) => c[0]);
  const save = (next) => { setOrder(next); localStorage.setItem(CHIP_ORDER, JSON.stringify(next)); };
  const startPress = () => { clearTimeout(press.current); press.current = setTimeout(() => { setSorting(true); navigator.vibrate?.(15); }, 450); };
  const cancelPress = () => clearTimeout(press.current);
  const chipCls = (on) => `h-8 shrink-0 select-none rounded-full px-3.5 text-[13.5px] ${on ? 'bg-accent font-medium text-white' : 'border border-[var(--line)] bg-[var(--panel)]'}`;

  if (sorting) {
    return (
      <div className="shrink-0 px-4 pb-2">
        <div className="mb-1.5 flex items-center text-[12.5px]">
          <span className="muted flex-1">拖动标签调整顺序</span>
          <button className="link" onClick={() => save([])}>恢复默认</button>
          <button className="ml-4 font-semibold text-accent" onClick={() => setSorting(false)}>完成</button>
        </div>
        {/* 排序时竖着排，按住右边的把手上下拖 */}
        <Reorder.Group axis="y" values={ids} onReorder={save} className="panel overflow-hidden rounded-2xl border hairline">
          {sorted.map(([id, name]) => (
            <Reorder.Item key={id} value={id} whileDrag={{ scale: 1.02, zIndex: 10, boxShadow: '0 10px 24px -8px rgba(0,0,0,.35)' }}
              className="hairline relative flex h-12 select-none items-center gap-3 border-b bg-[var(--panel)] px-4 text-[14.5px] last:border-b-0" style={{ touchAction: 'none' }}>
              <span className="flex-1">{name}</span>
              <GripVertical size={18} className="muted" />
            </Reorder.Item>
          ))}
        </Reorder.Group>
      </div>
    );
  }
  return (
    <div className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
      {sorted.map(([id, name]) => (
        <button key={id} onClick={() => onPick(id)} onPointerDown={startPress} onPointerUp={cancelPress} onPointerLeave={cancelPress} onPointerCancel={cancelPress}
          onContextMenu={(e) => e.preventDefault()} className={chipCls(cur === id)}>{name}</button>
      ))}
    </div>
  );
}
