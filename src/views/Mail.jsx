// 收件箱相关界面：左侧筛选、邮件列表、读信、回复
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowDown, CalendarDays, CalendarRange, Clock, CornerUpLeft, Download, Flag, Folder, FolderOpen, FolderSearch, Forward, Inbox, ListTodo, Loader2,
  Mail, Maximize2, Paperclip, ListFilter, Check, PenLine, RefreshCw, Reply, ReplyAll, Search, Send, SendHorizontal, Settings2, Star, Sun, X,
} from 'lucide-react';
import { FileBadge } from '../components/ui.jsx';
import { avatarColor, dayGroup, FILTERS, filterMails, filterName, mailBoxes, formatSize, fullTime, mailTime, notifySent, senderLabel, timeAgo, IS_ANDROID } from '../util.js';
import { shortDate } from '../todo/todos.js';

const whoLabel = (m, folder) => (folder === 'sent' ? '发给 ' + ((m.to || []).join('、') || '（无收件人）') : senderLabel(m));
const avatarName = (m, folder) => (folder === 'sent' ? (m.to || [])[0] || '?' : senderLabel(m));

const FILTER_ICON = { today: Sun, '3d': Clock, '7d': CalendarRange, all: Inbox };

export function Avatar({ name = '?', size = 34 }) {
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: avatarColor(name) }}>{[...name.trim()][0] || '?'}</div>
  );
}

function NavItem({ icon: I, label, count, active, onClick, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className={`flex h-9 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[14px] transition-colors ${active ? 'bg-accent-soft font-semibold text-accent' : 'hover:bg-[var(--panel-2)] disabled:opacity-45 disabled:hover:bg-transparent'}`}>
      {I ? <I size={17} /> : null}
      <span className="flex-1">{label}</span>
      {count ? <span className={`text-[12px] ${active ? 'text-accent' : 'muted'}`}>{count}</span> : null}
    </button>
  );
}

export function Sidebar({ inbox, boxFolders, sentCount, filter, onFilter, page, folder, onSent, onPage, onSettings, onCompose, todoCount }) {
  const boxes = useMemo(() => mailBoxes(inbox.items, boxFolders || []), [inbox.items, boxFolders]);
  const counts = useMemo(() => Object.fromEntries([...FILTERS.map((f) => f.id), ...boxes.map((b) => 'box:' + b)].map((id) => [id, filterMails(inbox.items, id).length])), [inbox.items, boxes]);
  const inMail = page === 'home' || page === 'mail';
  return (
    <div className="flex w-[184px] shrink-0 flex-col pb-2 pl-2">
      <button className={`btn mb-3 h-10 w-full rounded-xl ${page === 'compose' ? 'btn-primary' : 'btn-outline border-[var(--accent-line)] text-accent'}`} onClick={onCompose}><PenLine size={16} />写邮件</button>
      <div className="muted mb-1 px-3 text-[12px] font-semibold tracking-wider">收件箱</div>
      {FILTERS.map((f) => (
        <NavItem key={f.id} icon={FILTER_ICON[f.id]} label={f.name} count={counts[f.id]} active={inMail && folder === 'inbox' && filter === f.id} onClick={() => onFilter(f.id)} />
      ))}
      {boxes.map((b) => (
        <NavItem key={b} icon={Folder} label={b} count={counts['box:' + b]} active={inMail && folder === 'inbox' && filter === 'box:' + b} onClick={() => onFilter('box:' + b)} />
      ))}
      <NavItem icon={SendHorizontal} label="已发送" count={sentCount} active={page === 'mail' && folder === 'sent'} onClick={onSent} />
      <div className="muted mb-1 mt-5 px-3 text-[12px] font-semibold tracking-wider">事项</div>
      <NavItem icon={ListTodo} label="待办" count={todoCount} active={page === 'todo'} onClick={() => onPage('todo')} />
      <NavItem icon={CalendarDays} label="日历" active={page === 'cal'} onClick={() => onPage('cal')} />
      <div className="flex-1" />
      <AccountCard inbox={inbox} onSettings={onSettings} />
    </div>
  );
}

function AccountCard({ inbox, onSettings }) {
  const { ready, syncing, lastSync, error } = inbox;
  const status = !ready ? '未设置收信' : syncing ? '正在收信…' : error ? '收信失败' : inbox.pending ? `正在下载 ${inbox.pending} 封` : lastSync ? timeAgo(lastSync).replace('刚刚', '刚刚同步') : '等待同步';
  return (
    <div className="panel flex items-center gap-2.5 rounded-xl px-3 py-2.5" title={error || ''}>
      <Mail size={17} className={error ? 'text-red-500' : 'text-accent'} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">收件箱</div>
        <div className="muted flex items-center gap-1 truncate text-[11.5px]">
          <span className={`size-1.5 shrink-0 rounded-full ${!ready ? 'bg-[var(--line-strong)]' : error ? 'bg-red-500' : 'bg-emerald-500'}`} />{status}
        </div>
      </div>
      {ready ? (
        <button className="btn btn-ghost icon-btn -mr-1 h-7 w-7" title="立即收信" onClick={() => inbox.sync(true)} disabled={syncing}>
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
        </button>
      ) : (
        <button className="btn btn-ghost icon-btn -mr-1 h-7 w-7" title="设置收信" onClick={onSettings}><Settings2 size={14} /></button>
      )}
    </div>
  );
}

// ---------------- 列表 ----------------
function MailRow({ m, selected, wide, onClick, folder, todo }) {
  return (
    <button onClick={onClick} className={`relative flex w-full gap-3 rounded-xl px-3 py-3 text-left transition-colors ${selected ? 'bg-accent-soft' : 'hover:bg-[var(--panel-2)]'}`}>
      {!m.seen ? <span className="absolute left-1 top-[22px] size-[6px] rounded-full bg-accent" /> : null}
      <Avatar name={avatarName(m, folder)} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`truncate text-[14px] ${!m.seen ? 'font-semibold' : 'font-medium'}`}>{whoLabel(m, folder)}</span>
          <span className="flex-1" />
          {m.boxName ? <span className="flex h-[18px] max-w-[96px] shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium" style={{ color: avatarColor(m.boxName), background: `color-mix(in srgb, ${avatarColor(m.boxName)} 13%, transparent)` }}><Folder size={11} className="shrink-0" /><span className="truncate">{m.boxName}</span></span> : null}
          {m.answered ? <CornerUpLeft size={13} className="muted shrink-0" /> : null}
          {m.flagged ? <Star size={13} className="shrink-0 fill-amber-400 text-amber-400" /> : null}
          {m.attachments?.length ? <Paperclip size={13} className="muted shrink-0" /> : null}
          <span className="muted shrink-0 text-[12px]">{mailTime(m.ts)}</span>
        </div>
        <div className={`mt-0.5 truncate text-[13.5px] ${!m.seen ? 'font-semibold' : ''}`}>{m.subject || '（无主题）'}</div>
        {m.snippet ? <div className="muted mt-0.5 truncate text-[12.5px]">{m.snippet}</div> : null}
        {todo || (wide && m.attachments?.length && !m.partial) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {todo ? <span className="flex h-[22px] items-center gap-1 rounded-md px-2 text-[12px] font-medium" style={{ color: todo.done ? '#10b981' : '#d97706', background: `color-mix(in srgb, ${todo.done ? '#10b981' : '#f59e0b'} 14%, transparent)` }}><Flag size={12} />{todo.done ? '待办已完成' : `待办${todo.ddl ? ' · ' + shortDate(todo.ddl) : ''}`}</span> : null}
            {wide && !m.partial ? m.attachments.slice(0, 3).map((a, i) => (
              <span key={a + i} className="flex h-[22px] max-w-[200px] items-center gap-1.5 rounded-md bg-[var(--panel-2)] pl-0.5 pr-2 text-[12px]"><FileBadge name={a} size={18} /><span className="truncate">{a}</span></span>
            )) : null}
            {wide && m.attachments.length > 3 ? <span className="muted text-[12px]">等 {m.attachments.length} 个</span> : null}
          </div>
        ) : null}
      </div>
    </button>
  );
}

// 合并列表里显示哪些文件夹（''＝收件箱），记在本机
const HIDDEN_BOXES = 'miaosend.hiddenBoxes';
export const readHiddenBoxes = () => { try { return JSON.parse(localStorage.getItem(HIDDEN_BOXES) || '[]'); } catch { return []; } };

export function MailList({ inbox, filter, selected, onSelect, wide, onExpand, onSettings, todoOf, boxFolders }) {
  const folder = inbox.folder;
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(false);
  const [hidden, setHiddenState] = useState(readHiddenBoxes);
  const [boxMenu, setBoxMenu] = useState(false);
  const setHidden = (v) => { setHiddenState(v); localStorage.setItem(HIDDEN_BOXES, JSON.stringify(v)); };
  const boxes = folder === 'sent' ? [] : mailBoxes(inbox.items, boxFolders || []);
  const f = folder === 'sent' ? 'all' : filter;
  // 所有勾选的文件夹都并进今日 / 近几天，只按时间排；筛选按钮里可以只看某几个文件夹
  const list = useMemo(() => filterMails(inbox.items, f, q, unread).filter((m) => folder === 'sent' || f?.startsWith('box:') || !hidden.includes(m.boxName || '')),
    [inbox.items, f, q, unread, hidden, folder]);
  const hiding = boxes.length > 0 && ['', ...boxes].some((b) => hidden.includes(b));
  const title = folder === 'sent' ? '已发送' : filterName(filter);
  const unreadCount = list.filter((m) => !m.seen).length;
  let lastGroup = null;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-2">
        <span className="shrink-0 whitespace-nowrap text-[16px] font-semibold">{title}</span>
        {folder !== 'sent' && unreadCount ? <span className="muted shrink-0 whitespace-nowrap text-[13px]">{unreadCount} 封未读</span> : null}
        {folder === 'sent' ? <span className="muted shrink-0 whitespace-nowrap text-[13px]">{list.length} 封</span> : null}
        <span className="flex-1" />
        <div className="relative min-w-0 shrink">
          <Search size={14} className="muted pointer-events-none absolute inset-y-0 left-2.5 my-auto" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索" className={`field h-8 rounded-lg max-w-full pl-8 text-[13px] ${IS_ANDROID ? 'w-[96px] focus:w-[140px]' : 'w-[132px] focus:w-[180px]'}`} />
        </div>
        {folder !== 'sent' ? <button className={`btn h-8 shrink-0 whitespace-nowrap px-2.5 text-[13px] ${unread ? 'bg-accent-soft text-accent' : 'btn-ghost'}`} onClick={() => setUnread((v) => !v)}>仅未读</button> : null}
        {boxes.length && !f?.startsWith('box:') ? (
          <div className="relative">
            <button className={`btn icon-btn h-8 w-8 ${hiding ? 'bg-accent-soft text-accent' : 'btn-ghost'}`} title="选择显示哪些文件夹" onClick={() => setBoxMenu((v) => !v)}><ListFilter size={16} /></button>
            {boxMenu ? (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setBoxMenu(false)} />
                <div className="panel absolute right-0 top-10 z-40 w-[210px] overflow-hidden rounded-2xl border hairline p-1.5 shadow-xl">
                  <div className="muted px-2.5 pb-1 pt-1.5 text-[12px]">显示这些文件夹的邮件</div>
                  {['', ...boxes].map((b) => {
                    const on = !hidden.includes(b);
                    return (
                      <button key={b || 'inbox'} className="flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[14px] hover:bg-[var(--panel-2)]"
                        onClick={() => { const next = on ? [...hidden, b] : hidden.filter((x) => x !== b); if (['', ...boxes].every((x) => next.includes(x))) return; setHidden(next); }}>
                        <span className={`flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border ${on ? 'border-transparent bg-accent text-white' : 'border-[var(--line-strong)]'}`}>{on ? <Check size={13} strokeWidth={3} /> : null}</span>
                        {b ? <Folder size={15} style={{ color: avatarColor(b) }} /> : <Inbox size={15} className="text-accent" />}
                        <span className="min-w-0 flex-1 truncate">{b || '收件箱'}</span>
                      </button>
                    );
                  })}
                  {hiding ? <button className="link w-full px-2.5 py-2 text-left text-[13px]" onClick={() => { setHidden([]); setBoxMenu(false); }}>全部显示</button> : null}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
        {onExpand ? <button className="btn btn-ghost icon-btn h-8 w-8" title="展开邮箱" onClick={onExpand}><Maximize2 size={15} /></button> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {!inbox.ready ? (
          <Empty icon={Mail} title="还没有设置收信" desc="在设置的“收信”里填好服务器，就能在这里看邮件" action={<button className="btn btn-primary mt-4" onClick={onSettings}>去设置</button>} />
        ) : !list.length ? (
          inbox.syncing && !inbox.items.length ? <Empty icon={Loader2} spin title="正在收信…" desc="第一次收信会慢一点" />
            : inbox.error && !inbox.items.length ? <Empty icon={AlertTriangle} title="收信失败" desc={inbox.error} action={<button className="btn btn-outline mt-4" onClick={() => inbox.sync(true)}>重试</button>} />
              : <Empty icon={Inbox} title={q ? '没有找到' : unread ? '没有未读邮件' : folder === 'sent' ? '还没有已发送的邮件' : '这里还没有邮件'} desc={folder === 'sent' && !q ? '会同步邮箱里的“已发送”，用妙传发的信也会存进去' : ''} />
        ) : list.map((m) => {
          const g = dayGroup(m.ts);
          const label = g !== lastGroup && f !== 'today' ? g : null;
          lastGroup = g;
          return (
            <div key={m.uid}>
              {label ? <div className="muted px-3 pb-1 pt-3 text-[12px] font-semibold first:pt-1">{label}</div> : null}
              <MailRow m={m} wide={wide} folder={folder} todo={todoOf?.(m)} selected={m.uid === selected} onClick={() => onSelect(m)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Empty({ icon: I, title, desc, action, spin }) {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-8 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"><I size={22} className={spin ? 'animate-spin' : ''} /></div>
      <div className="text-[14px] font-medium">{title}</div>
      {desc ? <div className="muted mt-1 max-w-[320px] text-[12.5px] leading-relaxed">{desc}</div> : null}
      {action}
    </div>
  );
}

// ---------------- 读信 ----------------
const personLabel = (p) => p.name || p.address;

function HtmlBody({ html }) {
  const ref = useRef(null);
  const [h, setH] = useState(120);
  const doc = useMemo(() => `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
    html,body{margin:0;background:#fff;color:#1f2937;font:14px/1.75 "Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;word-wrap:break-word;overflow-wrap:anywhere}
    body{padding:18px 20px} img{max-width:100%;height:auto} table{max-width:100%} pre{white-space:pre-wrap}
    blockquote{margin:0 0 0 4px;padding-left:12px;border-left:3px solid #e5e7eb;color:#6b7280}
  </style></head><body>${html}</body></html>`, [html]);
  const measure = () => {
    try { const b = ref.current?.contentDocument?.documentElement; if (b) setH(Math.max(80, b.scrollHeight)); } catch { /* 跨源时忽略 */ }
  };
  useEffect(() => { const t = [150, 600, 1500].map((ms) => setTimeout(measure, ms)); return () => t.forEach(clearTimeout); }, [doc]);
  return (
    <iframe ref={ref} title="邮件正文" sandbox="allow-same-origin" srcDoc={doc} onLoad={measure}
      className="w-full rounded-xl border hairline bg-white" style={{ height: h }} />
  );
}

function TextBody({ text }) {
  return <div className="select-text whitespace-pre-wrap break-words text-[14px] leading-[1.85]">{text.trim() || '（没有正文）'}</div>;
}

export function Reader({ uid, inbox, cfg, onSent, onTodo, todo, compact }) {
  const folder = inbox.folder;
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');
  const [compose, setCompose] = useState(null); // null | 'reply' | 'all' | 'forward'
  const [busyAtt, setBusyAtt] = useState({});
  const scroller = useRef(null);
  const meta = inbox.items.find((m) => m.uid === uid);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    setDetail(null); setErr(''); setCompose(null); setBusyAtt({});
    scroller.current?.scrollTo(0, 0);
    window.api.inboxOpen(uid, folder).then((d) => {
      if (!alive) return;
      setDetail(d);
      inbox.patch(uid, { snippet: d.meta.snippet, attachments: d.attachments.map((a) => a.name), partial: false });
    }).catch((e) => alive && setErr(String(e)));
    const m = inbox.items.find((x) => x.uid === uid);
    if (m && !m.seen) inbox.setFlag(uid, 'seen', true);
    return () => { alive = false; };
  }, [uid]);

  if (!uid) return <div className="panel flex min-w-0 flex-1 items-center justify-center rounded-2xl"><Empty icon={Mail} title="选一封邮件来看" /></div>;

  const m = detail?.meta || meta || {};
  // 附件动作：没下载的先下载（显示转圈），下完标成已就绪
  const attAction = async (a, kind) => {
    let dest = null;
    if (kind === 'save') { dest = await window.api.pickSavePath(a.name); if (!dest) return; }
    setBusyAtt((b) => ({ ...b, [a.idx]: true }));
    try {
      if (kind === 'reveal') await window.api.inboxReveal(uid, a.idx, folder);
      else await window.api.inboxAttachment(uid, a.idx, dest, kind === 'open', folder);
      setDetail((d) => (d && d.meta.uid === uid ? { ...d, attachments: d.attachments.map((x) => (x.idx === a.idx ? { ...x, ready: true } : x)) } : d));
      if (kind === 'save') toast.success('已保存', { description: dest });
    } catch (e) {
      toast.error({ open: '打开失败', save: '保存失败', reveal: '定位失败' }[kind], { description: String(e) });
    }
    setBusyAtt((b) => ({ ...b, [a.idx]: false }));
  };

  return (
    <div className="panel relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
      <div className={`flex shrink-0 items-center gap-1.5 pb-1 ${compact ? 'px-3 pt-3' : 'px-5 pt-4'}`}>
        {folder !== 'sent' ? <button className={`btn btn-outline h-8 text-[13px] ${compact ? 'w-9 px-0' : 'px-3'}`} title="回复" disabled={!detail} onClick={() => setCompose('reply')}><Reply size={15} />{compact ? null : '回复'}</button> : null}
        {folder !== 'sent' ? <button className={`btn btn-outline h-8 text-[13px] ${compact ? 'w-9 px-0' : 'px-3'}`} title="回复全部" disabled={!detail} onClick={() => setCompose('all')}><ReplyAll size={15} />{compact ? null : '回复全部'}</button> : null}
        <button className={`btn btn-outline h-8 text-[13px] ${compact ? 'w-9 px-0' : 'px-3'}`} title="转发" disabled={!detail} onClick={() => setCompose('forward')}><Forward size={15} />{compact ? null : '转发'}</button>
        <span className="flex-1" />
        {detail?.dir && !IS_ANDROID ? <button className="btn btn-ghost icon-btn h-8 w-8" title="打开这封邮件的文件夹" onClick={() => window.api.openFolder(detail.dir)}><FolderOpen size={16} /></button> : null}
        {folder !== 'sent' ? <button className="btn btn-ghost icon-btn h-8 w-8" title={m.flagged ? '取消星标' : '星标'} onClick={() => inbox.setFlag(uid, 'flagged', !m.flagged)}>
          <Star size={16} className={m.flagged ? 'fill-amber-400 text-amber-400' : ''} />
        </button> : null}
        {onTodo ? (
          <button className={`btn h-8 px-3 text-[13px] ${todo ? 'btn-outline' : 'btn-primary'}`} disabled={!detail} onClick={() => onTodo(detail, todo)}>
            <Flag size={15} />{todo ? (todo.done ? '待办已完成' : `待办 · ${todo.ddl ? shortDate(todo.ddl) : '无截止'}`) : '转为待办'}
          </button>
        ) : null}
      </div>
      <div ref={scroller} className={`min-h-0 flex-1 overflow-y-auto pb-6 ${compact ? 'px-4' : 'px-6'}`}>
        <div className="select-text pt-4 text-[20px] font-semibold leading-snug">{m.subject || '（无主题）'}</div>
        <div className="mt-3.5 flex items-center gap-3">
          <Avatar name={avatarName(m, folder)} size={38} />
          <div className="min-w-0 flex-1">
            <div className="select-text truncate text-[14px] font-medium">{folder === 'sent' ? '我' : senderLabel(m)} <span className="muted font-normal">&lt;{m.fromAddr}&gt;</span></div>
            <div className="muted truncate text-[12.5px]">
              {detail ? '发给 ' + [...detail.to, ...detail.cc].map(personLabel).join('、') + ' · ' : ''}{m.ts ? fullTime(m.ts) : ''}
            </div>
          </div>
        </div>
        <div className="mt-4 border-t hairline" />
        {err ? (
          <div className="mt-6 flex items-start gap-2 rounded-xl bg-red-500/10 px-4 py-3 text-[13px] text-red-500"><AlertTriangle size={16} className="mt-px shrink-0" />{err}</div>
        ) : !detail ? (
          <div className="muted mt-10 flex items-center justify-center gap-2 text-[13px]"><Loader2 size={16} className="animate-spin" />正在打开…</div>
        ) : (
          <div className="pt-4">
            {detail.html ? <HtmlBody html={detail.html} /> : <TextBody text={detail.text} />}
            {detail.attachments.length ? (
              <div className="pt-5">
                <div className="muted mb-2 text-[12.5px] font-medium">附件 {detail.attachments.length} 个 · {formatSize(detail.attachments.reduce((s, a) => s + a.size, 0))}</div>
                <div className="flex flex-wrap gap-2.5">
                  {detail.attachments.map((a) => (
                    <AttCard key={a.idx} a={a} busy={!!busyAtt[a.idx]} onAction={(k) => attAction(a, k)} />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
      <AnimatePresence>
        {compose && detail ? (
          <ReplyBox key={compose + uid} folder={folder} mode={compose} detail={detail} cfg={cfg} onClose={() => setCompose(null)}
            onSent={(h) => { setCompose(null); if (compose !== 'forward') inbox.patch(uid, { answered: true }); onSent?.(h); }} />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ---------------- 附件卡片 ----------------

function AttCard({ a, busy, onAction }) {
  const ready = a.ready !== false;
  return (
    <div className="group flex w-[260px] max-w-full items-center gap-2.5 rounded-xl border hairline bg-[var(--panel-2)] p-2.5 transition-colors hover:border-[var(--line-strong)]">
      <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => onAction('open')} disabled={busy} title={ready ? '打开' : '下载并打开'}>
        <div className="relative shrink-0">
          <div className={`transition-opacity ${ready ? '' : 'opacity-45'}`}><FileBadge name={a.name} size={34} /></div>
          {busy ? (
            <div className="absolute inset-0 flex items-center justify-center rounded-[9px] bg-[var(--panel)]/70"><Loader2 size={16} className="animate-spin text-accent" /></div>
          ) : !ready ? (
            <div className="absolute -bottom-1 -right-1 flex size-[17px] items-center justify-center rounded-full bg-accent text-white shadow-sm ring-2 ring-[var(--panel-2)]"><ArrowDown size={11} strokeWidth={3} /></div>
          ) : null}
        </div>
        <div className="min-w-0"><div className="truncate text-[13px] font-medium">{a.name}</div><div className="muted text-[12px] tabular-nums">{formatSize(a.size)}</div></div>
      </button>
      <div className="flex shrink-0 items-center opacity-55 transition-opacity group-hover:opacity-100">
        <button className="btn btn-ghost icon-btn h-8 w-8" disabled={busy} title={IS_ANDROID ? '分享' : '在文件夹中显示'} onClick={() => onAction('reveal')}><FolderSearch size={15} /></button>
        {IS_ANDROID ? null : <button className="btn btn-ghost icon-btn h-8 w-8" disabled={busy} title="另存为" onClick={() => onAction('save')}><Download size={15} /></button>}
      </div>
    </div>
  );
}

// ---------------- 回复 / 转发 ----------------
const parseAddrs = (s) => s.split(/[,，;；\s]+/).map((x) => x.trim()).filter(Boolean);
const isAddr = (s) => /^[^\s@]+@[^\s@]+$/.test(s);

function quote(detail) {
  const m = detail.meta;
  const head = ['', '', '------------------ 原始邮件 ------------------',
    `发件人：${senderLabel(m)} <${m.fromAddr}>`,
    `发送时间：${fullTime(m.ts)}`,
    `收件人：${detail.to.map((p) => (p.name ? `${p.name} <${p.address}>` : p.address)).join('; ')}`,
    `主题：${m.subject}`, '', ''].join('\n');
  return head + (detail.text || '').trim();
}

function ReplyBox({ mode, detail, cfg, onClose, onSent, folder }) {
  const m = detail.meta;
  const me = (cfg.fromAddress || cfg.userName || '').toLowerCase();
  const initialTo = useMemo(() => {
    if (mode === 'forward') return '';
    const main = detail.replyTo?.address || m.fromAddr;
    const list = [main];
    if (mode === 'all') for (const p of [...detail.to, ...detail.cc]) if (p.address && p.address.toLowerCase() !== me && !list.includes(p.address)) list.push(p.address);
    return list.join('; ');
  }, [mode]);
  const [to, setTo] = useState(initialTo);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [withAtt, setWithAtt] = useState(true);
  const area = useRef(null);
  useLayoutEffect(() => { (mode === 'forward' ? document.getElementById('fw-to') : area.current)?.focus(); }, []);
  const prefix = mode === 'forward' ? '转发：' : '回复：';
  const subject = /^(回复|答复|re|转发|fw|fwd)\s*[:：]/i.test(m.subject) && mode !== 'forward' ? m.subject : prefix + m.subject;

  async function send() {
    const addrs = parseAddrs(to);
    const bad = addrs.filter((a) => !isAddr(a));
    if (!addrs.length) { toast.warning('请填写收件人'); return; }
    if (bad.length) { toast.error('邮箱地址格式不对', { description: bad.join('、') }); return; }
    if (mode !== 'forward' && !text.trim()) { toast.warning('写点回复内容吧'); return; }
    setSending(true);
    let files = [];
    try {
      if (mode === 'forward' && withAtt && detail.attachments.length) {
        const paths = [];
        for (const a of detail.attachments) paths.push(await window.api.inboxAttachment(m.uid, a.idx, null, false, folder));
        files = await window.api.fileInfo(paths);
      }
    } catch (e) { setSending(false); toast.error('准备附件失败', { description: String(e) }); return; }
    const res = await window.api.reply({
      uid: m.uid,
      to: addrs.map((address) => ({ name: '', address, checked: true })),
      cc: [],
      subject,
      body: text.trim() + quote(detail),
      files,
      reply: mode === 'forward' ? null : { inReplyTo: m.messageId, references: detail.references },
      text: text.trim(),
    });
    setSending(false);
    if (res.ok) { toast.success(mode === 'forward' ? '已转发' : '已回复', { description: '发给 ' + addrs.join('、') }); notifySent(cfg, mode === 'forward' ? '已转发' : '已回复', '发给 ' + addrs.join('、')); onSent(res.history); }
    else { toast.error('发送失败', { description: res.error, duration: 10000 }); notifySent(cfg, '发送失败', res.error); }
  }

  return (
    <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className="absolute inset-x-3 bottom-3 rounded-2xl border hairline bg-[var(--panel)] p-3.5 shadow-2xl">
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-[13px] font-semibold">{mode === 'forward' ? '转发' : mode === 'all' ? '回复全部' : '回复'}</span>
        <input id="fw-to" className="field h-8 flex-1 text-[13px]" value={to} onChange={(e) => setTo(e.target.value)} placeholder="收件人邮箱，多个用分号隔开"
          list="miaosend-contacts" />
        <datalist id="miaosend-contacts">{cfg.recipients.map((r) => <option key={r.address} value={r.address}>{r.name}</option>)}</datalist>
        <button className="btn btn-ghost icon-btn h-8 w-8" title="关闭" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="muted mt-2 truncate px-1 text-[12.5px]">主题：{subject}</div>
      <textarea ref={area} className="field mt-2 h-[110px] resize-none text-[14px]" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={mode === 'forward' ? '附言（可不写）' : '写回复…'} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} />
      <div className="mt-2.5 flex items-center gap-2">
        {mode === 'forward' && detail.attachments.length ? (
          <label className="flex cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" checked={withAtt} onChange={(e) => setWithAtt(e.target.checked)} className="accent-[var(--accent)]" />
            带上原附件（{detail.attachments.length} 个）
          </label>
        ) : <span className="muted text-[12px]">原邮件会附在下面 · Ctrl+Enter 发送</span>}
        <span className="flex-1" />
        <button className="btn btn-primary h-9 min-w-[96px]" disabled={sending} onClick={send}>
          {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={14} />}{sending ? '发送中' : '发送'}
        </button>
      </div>
    </motion.div>
  );
}

