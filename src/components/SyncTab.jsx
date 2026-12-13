import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, Clock3, Eye, EyeOff, Loader2, Plug, RefreshCw, XCircle } from 'lucide-react';
import { Label, Switch } from './ui.jsx';

const DELAYS = [1, 5, 10, 15];
const SMTP_SEC = [['none', '无加密', 25], ['starttls', 'STARTTLS', 587], ['ssl', 'SSL', 465]];
const IMAP_SEC = [['ssl', 'SSL', 993], ['starttls', 'STARTTLS', 143], ['none', '无加密', 143]];
const EMPTY = { custom: false, smtpHost: '', smtpPort: 25, security: 'none', imapHost: '', imapPort: 993, imapSecurity: 'ssl', userName: '', password: '', fromAddress: '' };

const p2 = (n) => String(n).padStart(2, '0');
function ago(ms) {
  if (!ms) return '还没有';
  const d = new Date(ms), now = new Date();
  const hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

function Seg({ items, value, onChange, cols }) {
  return (
    <div className="grid gap-1 rounded-[12px] bg-[var(--panel-2)] p-1" style={{ gridTemplateColumns: `repeat(${cols || items.length}, minmax(0, 1fr))` }}>
      {items.map(([id, name]) => (
        <button key={id} onClick={() => onChange(id)}
          className={`h-8 rounded-[9px] text-[13px] font-medium transition-colors ${value === id ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`}>{name}</button>
      ))}
    </div>
  );
}

function Secret({ value, onChange, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="field pr-9" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <button className="muted absolute inset-y-0 right-2 my-auto flex h-7 items-center p-1 hover:text-[var(--text)]" onClick={() => setShow((v) => !v)} title={show ? '隐藏' : '显示'}>
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

function Result({ r, ok }) {
  return (
    <AnimatePresence mode="wait">
      {r && r !== 'loading' && (
        <motion.div key={String(r.ok)} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          className={`flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] ${r.ok ? 'bg-accent-soft text-accent' : 'bg-red-500/10 text-red-500'}`}>
          {r.ok ? <CheckCircle2 size={16} className="mt-px shrink-0" /> : <XCircle size={16} className="mt-px shrink-0" />}
          <span>{r.ok ? ok : r.error}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 单独设置的同步邮箱：kind = send（发信，SMTP）| recv（收信，IMAP） */
function Account({ kind, d, set }) {
  const key = kind === 'send' ? 'todoSyncSend' : 'todoSyncRecv';
  const a = { ...EMPTY, ...(d[key] || {}) };
  const up = (p) => set(key, { ...a, ...p });
  const [t, setT] = useState(null);
  const send = kind === 'send';
  const host = send ? 'smtpHost' : 'imapHost', port = send ? 'smtpPort' : 'imapPort', sec = send ? 'security' : 'imapSecurity';
  const SEC = send ? SMTP_SEC : IMAP_SEC;
  const ports = SEC.map((x) => x[2]);

  async function test() {
    setT('loading');
    const c = { ...d, userName: a.userName.trim(), password: a.password };
    if (send) setT(await window.api.test({ ...c, smtpHost: a.smtpHost.trim(), smtpPort: Number(a.smtpPort) || 25, security: a.security, fromAddress: a.fromAddress || a.userName }));
    else setT(await window.api.inboxTest({ ...c, imapHost: a.imapHost.trim(), smtpHost: a.imapHost.trim(), imapPort: Number(a.imapPort) || 993, imapSecurity: a.imapSecurity }));
  }

  return (
    <div className="space-y-3">
      <Seg items={send ? [['main', '用主账号发'], ['custom', '单独设置']] : [['main', '看主收件箱'], ['custom', '单独设置']]}
        value={a.custom ? 'custom' : 'main'} onChange={(v) => up({ custom: v === 'custom' })} />
      <AnimatePresence initial={false}>
        {a.custom && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="space-y-3 rounded-[14px] border border-[var(--line-strong)] p-3.5">
              <div className="grid grid-cols-[1fr_88px] gap-2.5">
                <input className="field" value={a[host]} onChange={(e) => up({ [host]: e.target.value })} placeholder={send ? 'SMTP 服务器' : 'IMAP 服务器'} />
                <input className="field text-center" inputMode="numeric" value={a[port]} onChange={(e) => up({ [port]: e.target.value.replace(/\D/g, '') })} />
              </div>
              <Seg items={SEC} value={a[sec]} onChange={(v) => { const n = SEC.find((x) => x[0] === v)[2]; up({ [sec]: v, [port]: ports.includes(Number(a[port])) ? n : a[port] }); }} />
              <div className="grid grid-cols-2 gap-2.5">
                <input className="field" value={a.userName} onChange={(e) => up({ userName: e.target.value })} placeholder="登录账号" />
                <Secret value={a.password} onChange={(v) => up({ password: v })} placeholder="客户端专用密码" />
              </div>
              <div className="flex items-center gap-2.5">
                {send ? <input className="field min-w-0 flex-1" value={a.fromAddress} onChange={(e) => up({ fromAddress: e.target.value })} placeholder={a.userName.includes('@') ? a.userName : '发件地址'} /> : <div className="flex-1" />}
                <button className="btn btn-outline h-[38px] shrink-0" onClick={test} disabled={t === 'loading' || !a[host] || !a.userName}>
                  {t === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} 测试
                </button>
              </div>
              <Result r={t} ok={send ? '连接并登录成功' : `登录成功，收件箱里有 ${t?.count ?? 0} 封邮件`} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function SyncTab({ d, set, open, todoSync }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => window.api.todoSyncStatus?.().then(setSt).catch(() => {});
  useEffect(() => { if (open) load(); }, [open, todoSync?.status]);

  const on = !!d.todoSyncEnabled;
  const saved = todoSync?.on; // 已保存并开启
  const recvOff = !d.inboxEnabled && !d.todoSyncRecv?.custom;

  async function syncNow() {
    setBusy(true);
    try {
      const r = await todoSync.syncNow();
      toast.success(r.sent || r.got ? `已发出 ${r.sent} 条，收到 ${r.got} 条` : '已是最新');
    } catch (e) { toast.error('同步失败', { description: String(e), duration: 8000 }); }
    setBusy(false);
    load();
  }

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] bg-[var(--panel-2)] px-4 py-3 text-[14px]">
        <span>内外网同步待办</span>
        <Switch checked={on} onCheckedChange={(v) => set('todoSyncEnabled', v)} />
      </label>

      <div className={`space-y-4 transition-opacity ${on ? '' : 'pointer-events-none opacity-45'}`}>
        {saved && st ? (
          <div className="rounded-[14px] bg-accent-soft px-4 py-3">
            <div className="flex items-center gap-4 text-[13px]">
              <span className="flex items-center gap-1.5"><ArrowUpRight size={15} className="text-accent" />{ago(st.lastSent)}{st.lastSent ? `（${st.lastSentCount} 条）` : ''}</span>
              <span className="flex items-center gap-1.5"><ArrowDownLeft size={15} className="text-accent" />{ago(st.lastRecv)}{st.lastRecv ? `（${st.lastRecvCount} 条）` : ''}</span>
              {st.pending ? <span className="flex items-center gap-1.5 text-amber-600"><Clock3 size={15} />{st.pending} 条待发</span> : null}
              <button className="btn btn-primary ml-auto h-8 shrink-0" onClick={syncNow} disabled={busy}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} 立即同步
              </button>
            </div>
            {st.lastError ? <div className="mt-2 flex items-start gap-1.5 text-[12.5px] text-red-500"><XCircle size={14} className="mt-px shrink-0" />{st.lastError}</div> : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="syncTo">同步到</Label>
            <input id="syncTo" className="field" value={d.todoSyncTo || ''} onChange={(e) => set('todoSyncTo', e.target.value)} placeholder="另一端收信的邮箱" />
          </div>
          <div>
            <Label>同步口令</Label>
            <Secret value={d.todoSyncKey || ''} onChange={(v) => set('todoSyncKey', v)} placeholder="两端填一样的" />
          </div>
        </div>

        <div>
          <Label>改动后等待</Label>
          <Seg items={DELAYS.map((n) => [n, `${n} 分钟`])} value={d.todoSyncDelay || 5} onChange={(v) => set('todoSyncDelay', v)} />
        </div>

        <div>
          <Label>发同步邮件</Label>
          <Account kind="send" d={d} set={set} />
        </div>
        <div>
          <Label>收同步邮件</Label>
          <Account kind="recv" d={d} set={set} />
          {recvOff ? <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-amber-600"><AlertTriangle size={14} />收信没开，收不到另一端的同步</div> : null}
        </div>
      </div>
    </div>
  );
}
