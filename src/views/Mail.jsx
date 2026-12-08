// 收件箱相关界面：左侧筛选、邮件列表、读信、回复
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  AlertTriangle, CalendarDays, CalendarRange, ChevronDown, Clock, CornerUpLeft, Download, Forward, Inbox, ListTodo, Loader2,
  Mail, Maximize2, Paperclip, RefreshCw, Reply, ReplyAll, Search, Send, Settings2, Star, Sun, X,
} from 'lucide-react';
import { FileBadge } from '../components/ui.jsx';
import { avatarColor, dayGroup, FILTERS, filterMails, formatSize, fullTime, mailTime, senderLabel, timeAgo } from '../util.js';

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

export function Sidebar({ inbox, filter, onFilter, page, onPage, onSettings }) {
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, filterMails(inbox.items, f.id).length])), [inbox.items]);
  return (
    <div className="flex w-[184px] shrink-0 flex-col pb-2 pl-2">
      <div className="muted mb-1 mt-1 px-3 text-[12px] font-semibold tracking-wider">邮件</div>
      {FILTERS.map((f) => (
        <NavItem key={f.id} icon={FILTER_ICON[f.id]} label={f.name} count={counts[f.id]} active={page !== 'plan' && filter === f.id} onClick={() => onFilter(f.id)} />
      ))}
      <div className="muted mb-1 mt-5 px-3 text-[12px] font-semibold tracking-wider">事项</div>
      <NavItem icon={ListTodo} label="待办" active={page === 'plan'} onClick={() => onPage('plan')} />
      <NavItem icon={CalendarDays} label="日历" onClick={() => onPage('plan')} />
      <div className="flex-1" />
      <AccountCard inbox={inbox} onSettings={onSettings} />
    </div>
  );
}

function AccountCard({ inbox, onSettings }) {
  const { ready, syncing, lastSync, error } = inbox;
  const status = !ready ? '未设置收信' : syncing ? '正在收信…' : error ? '收信失败' : lastSync ? timeAgo(lastSync).replace('刚刚', '刚刚同步') : '等待同步';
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
function MailRow({ m, selected, wide, onClick }) {
  return (
    <button onClick={onClick} className={`relative flex w-full gap-3 rounded-xl px-3 py-3 text-left transition-colors ${selected ? 'bg-accent-soft' : 'hover:bg-[var(--panel-2)]'}`}>
      {!m.seen ? <span className="absolute left-1 top-[22px] size-[6px] rounded-full bg-accent" /> : null}
      <Avatar name={senderLabel(m)} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`truncate text-[14px] ${!m.seen ? 'font-semibold' : 'font-medium'}`}>{senderLabel(m)}</span>
          <span className="flex-1" />
          {m.answered ? <CornerUpLeft size={13} className="muted shrink-0" /> : null}
          {m.flagged ? <Star size={13} className="shrink-0 fill-amber-400 text-amber-400" /> : null}
          {m.attachments?.length ? <Paperclip size={13} className="muted shrink-0" /> : null}
          <span className="muted shrink-0 text-[12px]">{mailTime(m.ts)}</span>
        </div>
        <div className={`mt-0.5 truncate text-[13.5px] ${!m.seen ? 'font-semibold' : ''}`}>{m.subject || '（无主题）'}</div>
        {m.snippet ? <div className="muted mt-0.5 truncate text-[12.5px]">{m.snippet}</div> : null}
        {wide && m.attachments?.length && !m.partial ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {m.attachments.slice(0, 3).map((a, i) => (
              <span key={a + i} className="flex h-[22px] max-w-[200px] items-center gap-1.5 rounded-md bg-[var(--panel-2)] pl-0.5 pr-2 text-[12px]"><FileBadge name={a} size={18} /><span className="truncate">{a}</span></span>
            ))}
            {m.attachments.length > 3 ? <span className="muted text-[12px]">等 {m.attachments.length} 个</span> : null}
          </div>
        ) : null}
      </div>
    </button>
  );
}

export function MailList({ inbox, filter, selected, onSelect, wide, onExpand, onSettings }) {
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(false);
  const list = useMemo(() => filterMails(inbox.items, filter, q, unread), [inbox.items, filter, q, unread]);
  const title = FILTERS.find((f) => f.id === filter)?.name;
  const unreadCount = list.filter((m) => !m.seen).length;
  let lastGroup = null;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-2">
        <span className="text-[16px] font-semibold">{title}</span>
        {unreadCount ? <span className="muted text-[13px]">{unreadCount} 封未读</span> : null}
        <span className="flex-1" />
        <div className="relative">
          <Search size={14} className="muted pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索" className="field h-8 w-[132px] rounded-lg pl-8 text-[13px] focus:w-[180px]" />
        </div>
        <button className={`btn h-8 px-2.5 text-[13px] ${unread ? 'bg-accent-soft text-accent' : 'btn-ghost'}`} onClick={() => setUnread((v) => !v)}>仅未读</button>
        {onExpand ? <button className="btn btn-ghost icon-btn h-8 w-8" title="展开邮箱" onClick={onExpand}><Maximize2 size={15} /></button> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {!inbox.ready ? (
          <Empty icon={Mail} title="还没有设置收信" desc="在设置的“收信”里填好服务器，就能在这里看邮件" action={<button className="btn btn-primary mt-4" onClick={onSettings}>去设置</button>} />
        ) : !list.length ? (
          inbox.syncing && !inbox.items.length ? <Empty icon={Loader2} spin title="正在收信…" desc="第一次收信会慢一点" />
            : inbox.error && !inbox.items.length ? <Empty icon={AlertTriangle} title="收信失败" desc={inbox.error} action={<button className="btn btn-outline mt-4" onClick={() => inbox.sync(true)}>重试</button>} />
              : <Empty icon={Inbox} title={q ? '没有找到' : unread ? '没有未读邮件' : '这里还没有邮件'} />
        ) : list.map((m) => {
          const g = dayGroup(m.ts);
          const label = g !== lastGroup && filter !== 'today' ? g : null;
          lastGroup = g;
          return (
            <div key={m.uid}>
              {label ? <div className="muted px-3 pb-1 pt-3 text-[12px] font-semibold first:pt-1">{label}</div> : null}
              <MailRow m={m} wide={wide} selected={m.uid === selected} onClick={() => onSelect(m)} />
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

export function Reader({ uid, inbox, cfg, onSent }) {
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');
  const [compose, setCompose] = useState(null); // null | 'reply' | 'all' | 'forward'
  const scroller = useRef(null);
  const meta = inbox.items.find((m) => m.uid === uid);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    setDetail(null); setErr(''); setCompose(null);
    scroller.current?.scrollTo(0, 0);
    window.api.inboxOpen(uid).then((d) => {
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
  const openAtt = async (a) => {
    const t = toast.loading('正在打开 ' + a.name);
    try { await window.api.inboxAttachment(uid, a.idx); toast.dismiss(t); } catch (e) { toast.error('打开失败', { id: t, description: String(e) }); }
  };
  const saveAtt = async (a) => {
    const dest = await window.api.pickSavePath(a.name);
    if (!dest) return;
    try { await window.api.inboxAttachment(uid, a.idx, dest, false); toast.success('已保存', { description: dest }); } catch (e) { toast.error('保存失败', { description: String(e) }); }
  };

  return (
    <div className="panel relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
      <div className="flex shrink-0 items-center gap-1.5 px-5 pb-1 pt-4">
        <button className="btn btn-outline h-8 px-3 text-[13px]" disabled={!detail} onClick={() => setCompose('reply')}><Reply size={15} />回复</button>
        <button className="btn btn-outline h-8 px-3 text-[13px]" disabled={!detail} onClick={() => setCompose('all')}><ReplyAll size={15} />回复全部</button>
        <button className="btn btn-outline h-8 px-3 text-[13px]" disabled={!detail} onClick={() => setCompose('forward')}><Forward size={15} />转发</button>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8" title={m.flagged ? '取消星标' : '星标'} onClick={() => inbox.setFlag(uid, 'flagged', !m.flagged)}>
          <Star size={16} className={m.flagged ? 'fill-amber-400 text-amber-400' : ''} />
        </button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        <div className="select-text pt-4 text-[20px] font-semibold leading-snug">{m.subject || '（无主题）'}</div>
        <div className="mt-3.5 flex items-center gap-3">
          <Avatar name={senderLabel(m)} size={38} />
          <div className="min-w-0 flex-1">
            <div className="select-text truncate text-[14px] font-medium">{senderLabel(m)} <span className="muted font-normal">&lt;{m.fromAddr}&gt;</span></div>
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
                    <div key={a.idx} className="group flex w-[248px] items-center gap-2.5 rounded-xl border hairline bg-[var(--panel-2)] p-2.5">
                      <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => openAtt(a)} title="打开">
                        <FileBadge name={a.name} size={34} />
                        <div className="min-w-0"><div className="truncate text-[13px] font-medium">{a.name}</div><div className="muted text-[12px]">{formatSize(a.size)}</div></div>
                      </button>
                      <button className="btn btn-ghost icon-btn h-8 w-8 shrink-0 opacity-60 group-hover:opacity-100" title="另存为" onClick={() => saveAtt(a)}><Download size={15} /></button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
      <AnimatePresence>
        {compose && detail ? (
          <ReplyBox key={compose + uid} mode={compose} detail={detail} cfg={cfg} onClose={() => setCompose(null)}
            onSent={(h) => { setCompose(null); if (compose !== 'forward') inbox.patch(uid, { answered: true }); onSent?.(h); }} />
        ) : null}
      </AnimatePresence>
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

function ReplyBox({ mode, detail, cfg, onClose, onSent }) {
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
        for (const a of detail.attachments) paths.push(await window.api.inboxAttachment(m.uid, a.idx, null, false));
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
    if (res.ok) { toast.success(mode === 'forward' ? '已转发' : '已回复', { description: '发给 ' + addrs.join('、') }); onSent(res.history); }
    else toast.error('发送失败', { description: res.error, duration: 10000 });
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

// ---------------- 右侧：月历 + 待办（待办下一版上线） ----------------
export function MiniMonth({ onOpen }) {
  const [base, setBase] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const today = new Date();
  const first = (base.getDay() + 6) % 7; // 周一开头
  const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const isToday = (d) => d && today.getFullYear() === base.getFullYear() && today.getMonth() === base.getMonth() && today.getDate() === d;
  const shift = (n) => setBase((b) => new Date(b.getFullYear(), b.getMonth() + n, 1));
  return (
    <div className="panel rounded-2xl p-3.5">
      <div className="mb-1.5 flex items-center">
        <button className="text-[15px] font-semibold hover:text-accent" onClick={onOpen} title="打开日历">{base.getFullYear()} 年 {base.getMonth() + 1} 月</button>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => shift(-1)}><ChevronDown size={15} className="rotate-90" /></button>
        <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => shift(1)}><ChevronDown size={15} className="-rotate-90" /></button>
      </div>
      <div className="muted grid grid-cols-7 text-center text-[11.5px]">
        {'一二三四五六日'.split('').map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[13px]">
        {cells.map((d, i) => (
          <div key={i} className="flex h-[32px] items-center justify-center">
            {d ? <span className={`flex size-[26px] items-center justify-center rounded-full ${isToday(d) ? 'bg-accent font-semibold text-white' : i % 7 >= 5 ? 'muted' : ''}`}>{d}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TodoTeaser({ onOpen }) {
  return (
    <div className="panel flex flex-1 flex-col items-center justify-center rounded-2xl px-6 py-8 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"><ListTodo size={22} /></div>
      <div className="text-[14px] font-medium">待办和日历</div>
      <div className="muted mt-1 text-[12.5px] leading-relaxed">邮件转待办、截止日、节点和提醒，下一版加上</div>
      {onOpen ? <button className="link mt-3" onClick={onOpen}>看看</button> : null}
    </div>
  );
}
