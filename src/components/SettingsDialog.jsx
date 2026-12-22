import { useEffect, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { CalendarDays, Check, CheckCircle2, CloudDownload, Eye, EyeOff, FolderOpen, LayoutList, ListTodo, Loader2, UserRound, Monitor, MonitorUp, Moon, MousePointerClick, Pipette, Plug, Plus, Sun, Trash2, XCircle } from 'lucide-react';
import { Dialog, Label, Switch } from './ui.jsx';
import SyncTab from './SyncTab.jsx';
import PhoneCalendarTab from './PhoneCalendarTab.jsx';
import NotifyTab from './NotifyTab.jsx';
import { THEMES, applyMode, applyTheme, decodeMutf7, formatSize, isCustomColor, IS_ANDROID } from '../util.js';

const SECURITY = [
  { id: 'none', name: '无加密', port: 25 },
  { id: 'starttls', name: 'STARTTLS', port: 587 },
  { id: 'ssl', name: 'SSL', port: 465 },
];
const IMAP_SECURITY = [
  { id: 'ssl', name: 'SSL', port: 993 },
  { id: 'starttls', name: 'STARTTLS', port: 143 },
  { id: 'none', name: '无加密', port: 143 },
];
const INBOX_DAYS = [30, 60, 90, 180];
const PLACEHOLDERS = ['{文件名}', '{文件数}', '{总大小}', '{日期}', '{时间}', '{计算机}', '{用户}'];

export default function SettingsDialog({ open, onOpenChange, tab, onTabChange, cfg, onSave, mailRoot, onMailRootChanged, todoSync, phoneCal }) {
  const [moving, setMoving] = useState(false);
  async function changeRoot(to) {
    if (to === null) return;
    setMoving(true);
    try {
      const p = await window.api.inboxMove(to);
      toast.success('邮件存放位置已更改', { description: p });
      await onMailRootChanged?.();
      setD((x) => ({ ...x, mailDir: to }));
    } catch (e) { toast.error('更改失败', { description: String(e) }); }
    setMoving(false);
  }
  const [d, setD] = useState(cfg);
  const [showPass, setShowPass] = useState(false);
  const [test, setTest] = useState(null); // null | 'loading' | {ok, error}
  const [itest, setItest] = useState(null);
  const [focusField, setFocusField] = useState('body');
  const [autostart, setAutostart] = useState(false);
  useEffect(() => { if (open) window.api.getAutostart?.().then(setAutostart); }, [open]);
  async function toggleAutostart(v) {
    try { setAutostart(await window.api.setAutostart(v)); } catch (e) { toast.error(String(e)); }
  }

  useEffect(() => { if (open) { setD({ ...cfg, recipients: cfg.recipients.map((r) => ({ ...r })) }); setTest(null); setItest(null); } }, [open]);
  if (!d) return null;
  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const setR = (i, k, v) => setD((p) => ({ ...p, recipients: p.recipients.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));

  async function runTest() {
    setTest('loading');
    setTest(await window.api.test(d));
  }

  async function save() {
    const recipients = d.recipients
      .map((r) => ({ ...r, name: r.name.trim(), address: r.address.trim() }))
      .filter((r) => r.address || r.name);
    const bad = recipients.filter((r) => !/^[^\s@]+@[^\s@]+$/.test(r.address));
    if (bad.length) {
      onTabChange('recipients');
      toast.error('收件人地址格式不对', { description: bad.map((r) => r.address || r.name).join('、') });
      return;
    }
    if (d.todoSyncEnabled && (!/@/.test(d.todoSyncTo || '') || !d.todoSyncKey)) {
      onTabChange('sync');
      toast.error('请填写“同步到”的邮箱和同步口令');
      return;
    }
    const acc = (a, smtpDef, imapDef) => a ? { ...a, smtpHost: (a.smtpHost || '').trim(), imapHost: (a.imapHost || '').trim(), userName: (a.userName || '').trim(), fromAddress: (a.fromAddress || '').trim(), smtpPort: Number(a.smtpPort) || smtpDef, imapPort: Number(a.imapPort) || imapDef } : a;
    const syncPart = { todoSyncTo: (d.todoSyncTo || '').trim(), todoSyncSend: acc(d.todoSyncSend, 25, 993), todoSyncRecv: acc(d.todoSyncRecv, 25, 993) };
    let fromAddress = d.fromAddress.trim();
    if (!fromAddress && d.userName.includes('@')) fromAddress = d.userName.trim();
    await onSave({ ...d, ...syncPart, imapHost: (d.imapHost || '').trim(), imapPort: Number(d.imapPort) || 993, smtpHost: d.smtpHost.trim(), userName: d.userName.trim(), fromAddress, recipients, smtpPort: Number(d.smtpPort) || 25 });
    toast.success('设置已保存');
    onOpenChange(false);
  }

  async function shortcut(where) {
    const r = await window.api.createShortcut(where);
    if (r.ok) toast.success(where === 'sendto' ? '已添加到“发送到”菜单' : '已创建桌面快捷方式');
    else toast.error(r.error);
  }

  function insertPlaceholder(p) {
    const k = focusField === 'subject' ? 'subjectTemplate' : 'bodyTemplate';
    set(k, d[k] + p);
  }

  const pickTheme = (id) => { set('themeColor', id); applyTheme(id); };
  const pickMode = (m) => { set('appearance', m); applyMode(m); };

  const tabs = [
    ['server', '服务器'],
    ['inbox', '收信'],
    ['recipients', '收件人'],
    ['template', '模板'],
    ['storage', '存储'],
    ['sync', '同步'],
    ...(phoneCal?.supported ? [['phone', '手机日历']] : []),
    ['notify', '通知'],
    ['look', '外观'],
    ['more', '其他'],
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="设置"
      width={600}
      height={620}
      footer={<>
        <button className="btn btn-outline" onClick={() => onOpenChange(false)}>取消</button>
        <button className="btn btn-primary min-w-[88px]" onClick={save}>保存</button>
      </>}
    >
      <Tabs.Root value={tab} onValueChange={onTabChange}>
        <Tabs.List className={`sticky top-0 z-20 mb-5 rounded-[12px] bg-[var(--panel-2)] p-1 shadow-[0_-12px_0_0_var(--panel)] ${IS_ANDROID ? 'flex overflow-x-auto [scrollbar-width:none] [&>button]:shrink-0 [&>button]:px-3.5' : 'grid grid-cols-9'}`}>
          {tabs.map(([id, name]) => (
            <Tabs.Trigger key={id} value={id} className="relative z-10 h-8 rounded-[9px] text-[13px] font-medium transition-colors focus-visible:outline-none data-[state=active]:text-[var(--text)] data-[state=inactive]:text-[var(--muted)]">
              {tab === id && <motion.span layoutId="tab-pill" className="absolute inset-0 -z-10 rounded-[9px] bg-[var(--panel)] shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              {name}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="server" className="space-y-4 outline-none">
          <div className="grid grid-cols-[1fr_96px] gap-3">
            <div>
              <Label htmlFor="host">SMTP 服务器</Label>
              <input id="host" className="field" value={d.smtpHost} onChange={(e) => set('smtpHost', e.target.value)} placeholder="mail.company.com" />
            </div>
            <div>
              <Label htmlFor="port">端口</Label>
              <input id="port" className="field" inputMode="numeric" value={d.smtpPort} onChange={(e) => set('smtpPort', e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
          <div>
            <Label>加密方式</Label>
            <div className="grid grid-cols-3 gap-1 rounded-[12px] bg-[var(--panel-2)] p-1">
              {SECURITY.map((s) => (
                <button key={s.id} onClick={() => setD((p) => ({ ...p, security: s.id, smtpPort: [25, 465, 587].includes(Number(p.smtpPort)) ? s.port : p.smtpPort }))}
                  className={`h-8 rounded-[9px] text-[13px] font-medium transition-colors ${d.security === s.id ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="user">登录账号</Label>
              <input id="user" className="field" value={d.userName} onChange={(e) => set('userName', e.target.value)} placeholder="name@company.com" />
            </div>
            <div>
              <Label htmlFor="pass">客户端专用密码</Label>
              <div className="relative">
                <input id="pass" className="field pr-9" type={showPass ? 'text' : 'password'} value={d.password} onChange={(e) => set('password', e.target.value)} />
                <button className="muted absolute inset-y-0 right-2 my-auto flex h-7 items-center p-1 hover:text-[var(--text)]" onClick={() => setShowPass((v) => !v)} title={showPass ? '隐藏' : '显示'}>
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="from">发件地址</Label>
              <input id="from" className="field" value={d.fromAddress} onChange={(e) => set('fromAddress', e.target.value)} placeholder={d.userName.includes('@') ? d.userName : 'name@company.com'} />
            </div>
            <div>
              <Label htmlFor="fromName">发件人名称</Label>
              <input id="fromName" className="field" value={d.fromName} onChange={(e) => set('fromName', e.target.value)} placeholder="可选" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
              <Switch checked={d.ignoreCertErrors} onCheckedChange={(v) => set('ignoreCertErrors', v)} />
              忽略证书错误
            </label>
            <button className="btn btn-outline" onClick={runTest} disabled={test === 'loading' || !d.smtpHost}>
              {test === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} 测试连接
            </button>
          </div>
          <AnimatePresence mode="wait">
            {test && test !== 'loading' && (
              <motion.div key={String(test.ok)} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className={`flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] ${test.ok ? 'bg-accent-soft text-accent' : 'bg-red-500/10 text-red-500'}`}>
                {test.ok ? <CheckCircle2 size={16} className="mt-px shrink-0" /> : <XCircle size={16} className="mt-px shrink-0" />}
                <span>{test.ok ? (d.userName ? '连接并登录成功' : '连接成功') : test.error}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </Tabs.Content>

        <Tabs.Content value="inbox" className="space-y-4 outline-none">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] bg-[var(--panel-2)] px-4 py-3 text-[14px]">
            <span>在主界面收邮件</span>
            <Switch checked={d.inboxEnabled} onCheckedChange={(v) => set('inboxEnabled', v)} />
          </label>
          <div className={`space-y-4 transition-opacity ${d.inboxEnabled ? '' : 'pointer-events-none opacity-45'}`}>
            <div className="grid grid-cols-[1fr_96px] gap-3">
              <div>
                <Label htmlFor="ihost" hint="留空则和发信服务器相同">IMAP 服务器</Label>
                <input id="ihost" className="field" value={d.imapHost} onChange={(e) => set('imapHost', e.target.value)} placeholder={d.smtpHost || 'mail.company.com'} />
              </div>
              <div>
                <Label htmlFor="iport">端口</Label>
                <input id="iport" className="field" inputMode="numeric" value={d.imapPort} onChange={(e) => set('imapPort', e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>
            <div>
              <Label>加密方式</Label>
              <div className="grid grid-cols-3 gap-1 rounded-[12px] bg-[var(--panel-2)] p-1">
                {IMAP_SECURITY.map((s) => (
                  <button key={s.id} onClick={() => setD((p) => ({ ...p, imapSecurity: s.id, imapPort: [143, 993].includes(Number(p.imapPort)) ? s.port : p.imapPort }))}
                    className={`h-8 rounded-[9px] text-[13px] font-medium transition-colors ${d.imapSecurity === s.id ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`}>
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>收取最近</Label>
              <div className="grid grid-cols-4 gap-1 rounded-[12px] bg-[var(--panel-2)] p-1">
                {INBOX_DAYS.map((n) => (
                  <button key={n} onClick={() => set('inboxDays', n)}
                    className={`h-8 rounded-[9px] text-[13px] font-medium transition-colors ${d.inboxDays === n ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`}>
                    {n} 天
                  </button>
                ))}
              </div>
            </div>
            <FolderPicker d={d} value={d.inboxFolders || []} onChange={(v) => set('inboxFolders', v)} />
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="muted text-[13px]">账号和密码与“服务器”页相同</span>
              <button className="btn btn-outline" onClick={async () => { setItest('loading'); setItest(await window.api.inboxTest(d)); }} disabled={itest === 'loading' || !(d.imapHost || d.smtpHost) || !d.userName}>
                {itest === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} 测试收信
              </button>
            </div>
            <AnimatePresence mode="wait">
              {itest && itest !== 'loading' && (
                <motion.div key={String(itest.ok)} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className={`flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] ${itest.ok ? 'bg-accent-soft text-accent' : 'bg-red-500/10 text-red-500'}`}>
                  {itest.ok ? <CheckCircle2 size={16} className="mt-px shrink-0" /> : <XCircle size={16} className="mt-px shrink-0" />}
                  <span>{itest.ok ? `登录成功，收件箱里有 ${itest.count} 封邮件` : itest.error}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </Tabs.Content>

        <Tabs.Content value="recipients" className="outline-none">
          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {d.recipients.map((r, i) => (
                <motion.div key={i} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="grid grid-cols-[120px_1fr_36px] gap-2">
                  <input className="field" value={r.name} onChange={(e) => setR(i, 'name', e.target.value)} placeholder="名称" />
                  <input className="field" value={r.address} onChange={(e) => setR(i, 'address', e.target.value)} placeholder="邮箱地址" autoFocus={!r.address && !r.name} />
                  <button className="btn btn-ghost icon-btn hover:!text-red-500" title="删除" onClick={() => setD((p) => ({ ...p, recipients: p.recipients.filter((_, j) => j !== i) }))}>
                    <Trash2 size={16} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <button className="btn btn-outline mt-3 w-full border-dashed" onClick={() => setD((p) => ({ ...p, recipients: [...p.recipients, { name: '', address: '', checked: true }] }))}>
            <Plus size={15} /> 添加收件人
          </button>
        </Tabs.Content>

        <Tabs.Content value="template" className="space-y-4 outline-none">
          <div>
            <Label htmlFor="subj">主题</Label>
            <input id="subj" className="field" value={d.subjectTemplate} onFocus={() => setFocusField('subject')} onChange={(e) => set('subjectTemplate', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="bodyT">正文</Label>
            <textarea id="bodyT" className="field min-h-[120px] resize-y" value={d.bodyTemplate} onFocus={() => setFocusField('body')} onChange={(e) => set('bodyTemplate', e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map((p) => (
              <button key={p} onClick={() => insertPlaceholder(p)} title="插入" className="rounded-[8px] bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent transition hover:brightness-95">{p}</button>
            ))}
          </div>
        </Tabs.Content>

        <Tabs.Content value="storage" className="space-y-4 outline-none">
          {/* 安卓上邮件放在应用自己的目录里，不提供改位置 */}
          {!IS_ANDROID ? <div>
            <Label>存放位置</Label>
            <div className="flex items-center gap-2">
              <div className="field flex min-w-0 flex-1 items-center text-[13px]" title={mailRoot}><span className="truncate">{mailRoot || '默认位置'}</span></div>
              <button className="btn btn-outline h-[38px] shrink-0" disabled={moving} onClick={async () => { const p = await window.api.pickFolder(); if (p) changeRoot(Array.isArray(p) ? p[0] : p); }}>
                {moving ? <Loader2 size={15} className="animate-spin" /> : null}更改
              </button>
              <button className="btn btn-ghost icon-btn h-[38px] w-[38px] shrink-0" title="打开文件夹" onClick={() => window.api.openFolder(mailRoot)}><FolderOpen size={16} /></button>
            </div>
            {d.mailDir ? <div className="mt-1.5 flex justify-end"><button className="link text-[12.5px]" disabled={moving} onClick={() => changeRoot('')}>恢复默认位置</button></div> : null}
          </div> : null}
          <div>
            <Label>归类方式</Label>
            <Segmented value={d.mailGroup === 'month' ? 'month' : 'sender'} onChange={(v) => set('mailGroup', v)}
              options={[['sender', '按发件人', <UserRound key="i" size={15} />], ['month', '按月份', <CalendarDays key="i" size={15} />]]} />
          </div>
          <div>
            <Label>附件下载</Label>
            <Segmented value={d.attachMode === 'click' ? 'click' : 'auto'} onChange={(v) => set('attachMode', v)}
              options={[['auto', '收信即下载', <CloudDownload key="i" size={15} />], ['click', '点击才下载', <MousePointerClick key="i" size={15} />]]} />
            {IS_ANDROID ? (
              <div className="mt-2"><Row title="仅 Wi-Fi 下自动下载"><Switch checked={d.attachWifiOnly !== false} onCheckedChange={(v) => set('attachWifiOnly', v)} /></Row></div>
            ) : null}
          </div>
          <StorageUsage open={open} />
        </Tabs.Content>
        <Tabs.Content value="sync" className="outline-none">
          <SyncTab d={d} set={set} open={open} todoSync={todoSync} />
        </Tabs.Content>

        {phoneCal?.supported ? (
          <Tabs.Content value="phone" className="outline-none">
            <PhoneCalendarTab phoneCal={phoneCal} open={open} />
          </Tabs.Content>
        ) : null}
        <Tabs.Content value="notify" className="outline-none">
          <NotifyTab d={d} set={set} open={open && tab === 'notify'} calendarOn={!!phoneCal?.settings?.enabled && !!phoneCal?.supported} />
        </Tabs.Content>

        <Tabs.Content value="look" className="outline-none">
          {window.api.widget ? (
            <div className="mb-5">
              <Label>桌面小组件</Label>
              <div className="mt-1 grid grid-cols-2 gap-2.5">
                {[[false, '待办和邮件', LayoutList], [true, '待办小号', ListTodo]].map(([small, name, Icon]) => (
                  <button key={name} className="flex items-center gap-2.5 rounded-[12px] border border-[var(--line-strong)] px-3 py-2.5 text-[13px] font-medium active:bg-[var(--panel-2)]"
                    onClick={async () => { if (!(await window.api.widget.pin(small).catch(() => false))) toast.info('请长按桌面空白处，在小组件里找“妙传”'); }}>
                    <Icon size={17} className="text-accent" />{name}<Plus size={15} className="muted ml-auto" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <Label>浅色 / 深色</Label>
          <div className="mb-5 mt-1 grid grid-cols-3 gap-2.5">
            {[['system', '跟随系统', Monitor], ['light', '浅色', Sun], ['dark', '深色', Moon]].map(([id, name, Icon]) => {
              const on = (d.appearance === 'light' || d.appearance === 'dark' ? d.appearance : 'system') === id;
              return (
                <button key={id} onClick={() => pickMode(id)}
                  className={`flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-[13px] font-medium transition-colors ${on ? 'border-[var(--accent)] bg-accent-soft text-accent' : 'border-[var(--line-strong)] hover:bg-[var(--panel-2)]'}`}>
                  <Icon size={17} />
                  {name}
                </button>
              );
            })}
          </div>
          <Label>主题色</Label>
          <div className="mt-1 grid grid-cols-3 gap-2.5">
            {THEMES.map((t) => {
              const on = (d.themeColor || 'blue') === t.id;
              return (
                <button key={t.id} onClick={() => pickTheme(t.id)}
                  className={`flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-[13px] font-medium transition-colors ${on ? 'border-[var(--accent)] bg-accent-soft' : 'border-[var(--line-strong)] hover:bg-[var(--panel-2)]'}`}>
                  <span className="flex size-6 items-center justify-center rounded-full text-white shadow-sm" style={{ background: t.color }}>
                    {on ? <Check size={14} strokeWidth={3} /> : null}
                  </span>
                  {t.name}
                </button>
              );
            })}
            {/* 自定义颜色：点开系统取色器 */}
            <label className={`relative flex cursor-pointer items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-[13px] font-medium transition-colors ${isCustomColor(d.themeColor) ? 'border-[var(--accent)] bg-accent-soft' : 'border-[var(--line-strong)] hover:bg-[var(--panel-2)]'}`}>
              <span className="flex size-6 items-center justify-center rounded-full text-white shadow-sm"
                style={{ background: isCustomColor(d.themeColor) ? d.themeColor : 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)' }}>
                {isCustomColor(d.themeColor) ? <Check size={14} strokeWidth={3} /> : null}
              </span>
              自定义
              <Pipette size={14} className="muted ml-auto" />
              <input type="color" className="absolute inset-0 cursor-pointer opacity-0"
                value={isCustomColor(d.themeColor) ? d.themeColor : '#3071e1'}
                onChange={(e) => pickTheme(e.target.value.toLowerCase())} />
            </label>
          </div>
        </Tabs.Content>

        <Tabs.Content value="more" className="space-y-2 outline-none">
          {/* 麒麟上没有“发送到”，装好后在文件上右键 → 打开方式 → 妙传 */}
          {!IS_ANDROID && window.api.platform !== 'linux' && (
            <Row icon={<MousePointerClick size={17} />} title="添加到右键“发送到”菜单">
              <button className="btn btn-outline h-8" onClick={() => shortcut('sendto')}>添加</button>
            </Row>
          )}
          {!IS_ANDROID ? (<>
          <Row icon={<MonitorUp size={17} />} title="创建桌面快捷方式">
            <button className="btn btn-outline h-8" onClick={() => shortcut('desktop')}>创建</button>
          </Row>
          <Row icon={<FolderOpen size={17} />} title="配置和发送记录">
            <button className="btn btn-outline h-8" onClick={() => window.api.openDataDir()}>打开</button>
          </Row>
          <Row title="关闭窗口时">
            <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-[var(--panel)] p-1">
              {[['tray', '缩到托盘'], ['quit', '直接退出']].map(([id, name]) => (
                <button key={id} onClick={() => set('closeAction', id)}
                  className={`h-7 rounded-[7px] px-3 text-[13px] font-medium transition-colors ${(d.closeAction === 'quit' ? 'quit' : 'tray') === id ? 'bg-accent text-white' : 'muted hover:text-[var(--text)]'}`}>{name}</button>
              ))}
            </div>
          </Row>
          <Row title="开机自启（在托盘待命）">
            <Switch checked={autostart} onCheckedChange={toggleAutostart} />
          </Row>
          <Row title="从右键发送后自动关闭">
            <Switch checked={d.closeAfterMenuSend} onCheckedChange={(v) => set('closeAfterMenuSend', v)} />
          </Row>
          </>) : null}
          <Row title="超时（秒）">
            <input className="field h-8 w-20 bg-[var(--panel)] text-center" inputMode="numeric" value={d.timeoutSeconds} onChange={(e) => set('timeoutSeconds', Number(e.target.value.replace(/\D/g, '')) || 60)} />
          </Row>
        </Tabs.Content>
      </Tabs.Root>
    </Dialog>
  );
}


function Segmented({ value, onChange, options }) {
  return (
    <div className="grid gap-1 rounded-[12px] bg-[var(--panel-2)] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([id, name, icon]) => (
        <button key={id} onClick={() => onChange(id)}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-medium transition-colors ${value === id ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`}>
          {icon}{name}
        </button>
      ))}
    </div>
  );
}

const CLEAN_DAYS = [30, 90, 180];

/** 占用空间 + 清理旧附件 */
function StorageUsage({ open }) {
  const [u, setU] = useState(null);
  const [days, setDays] = useState(90);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => window.api.storageUsage?.().then(setU).catch(() => setU(null));
  useEffect(() => { if (open) { load(); setConfirm(false); } }, [open]);
  useEffect(() => { if (!confirm) return; const t = setTimeout(() => setConfirm(false), 4000); return () => clearTimeout(t); }, [confirm]);
  async function clean() {
    if (!confirm) { setConfirm(true); return; }
    setBusy(true); setConfirm(false);
    try {
      const freed = await window.api.storageClean(days);
      toast.success(freed ? `已腾出 ${formatSize(freed)}` : '没有需要清理的附件', { description: freed ? '这些邮件仍在列表里，点开会重新下载' : undefined });
      await load();
    } catch (e) { toast.error('清理失败', { description: String(e) }); }
    setBusy(false);
  }
  const total = u?.total || 0;
  const att = u?.attachments || 0;
  const pct = total ? Math.max(3, Math.round((att / total) * 100)) : 0;
  return (
    <div>
      <Label>占用空间</Label>
      <div className="rounded-[12px] bg-[var(--panel-2)] p-3.5">
        <div className="flex items-baseline gap-2">
          <span className="text-[22px] font-semibold tabular-nums">{u ? formatSize(total) : '…'}</span>
          <span className="muted text-[13px]">{u ? `${u.mails} 封邮件` : ''}</span>
        </div>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--line-strong)]">
          <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 160, damping: 26 }} />
        </div>
        <div className="muted mt-1.5 flex justify-between text-[12.5px]">
          <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-accent" />附件 {formatSize(att)}</span>
          <span>邮件正文 {formatSize(Math.max(0, total - att))}</span>
        </div>
        <div className="mt-3.5 flex items-center gap-2 border-t hairline pt-3.5">
          <span className="text-[13.5px]">清理</span>
          <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[var(--panel)] p-1">
            {CLEAN_DAYS.map((n) => (
              <button key={n} onClick={() => { setDays(n); setConfirm(false); }}
                className={`h-7 rounded-[7px] px-2.5 text-[13px] font-medium transition-colors ${days === n ? 'bg-accent text-white' : 'muted hover:text-[var(--text)]'}`}>{n} 天</button>
            ))}
          </div>
          <span className="text-[13.5px]">前的附件</span>
          <span className="flex-1" />
          <button className={`btn h-8 min-w-[76px] ${confirm ? 'bg-red-500 text-white hover:bg-red-600' : 'btn-outline'}`} disabled={busy || !u} onClick={clean}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}{confirm ? '确认' : '清理'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ icon, title, children }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 rounded-[12px] bg-[var(--panel-2)] px-3.5 py-2">
      {icon ? <div className="text-accent">{icon}</div> : null}
      <div className="min-w-0 flex-1 text-[14px]">{title}</div>
      {children}
    </div>
  );
}

const HIDDEN_BOX = /^(inbox|已发送|已发送邮件|已发邮件|sent( items| messages| mail)?|草稿箱?|drafts?|已删除(邮件)?|deleted( items| messages)?|trash|垃圾邮件|垃圾箱|spam|junk( e-?mail)?|病毒文件夹|广告邮件|订阅邮件)$/i;

function FolderPicker({ d, value, onChange }) {
  const [list, setList] = useState(null); // null | 'loading' | [{raw,name}] | {error}
  const leaf = (n) => n.split(/[/.]/).pop();
  const shown = Array.isArray(list) ? list.filter((f) => !HIDDEN_BOX.test(leaf(f.name).trim()) || value.includes(f.raw)) : [];
  const names = Object.fromEntries((Array.isArray(list) ? list : []).map((f) => [f.raw, f.name]));
  async function load() {
    setList('loading');
    try { setList(await window.api.inboxFolders(d)); } catch (e) { setList({ error: String(e) }); }
  }
  const toggle = (raw) => onChange(value.includes(raw) ? value.filter((x) => x !== raw) : [...value, raw]);
  const chip = (on) => `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${on ? 'border-transparent bg-accent text-white shadow-sm' : 'border-[var(--line)] muted hover:text-[var(--text)]'}`;
  return (
    <div>
      <Label>收取的文件夹</Label>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={chip(true) + ' opacity-80'}><Check size={13} /> 收件箱</span>
        {Array.isArray(list)
          ? shown.map((f) => (
              <button key={f.raw} onClick={() => toggle(f.raw)} className={chip(value.includes(f.raw))}>
                {value.includes(f.raw) && <Check size={13} />}{f.name}
              </button>
            ))
          : value.map((raw) => (
              <button key={raw} onClick={() => toggle(raw)} className={chip(true)} title="点击取消">
                <Check size={13} />{names[raw] || decodeMutf7(raw)}
              </button>
            ))}
        {!Array.isArray(list) && (
          <button className={chip(false) + ' border-dashed'} onClick={load} disabled={list === 'loading' || !(d.imapHost || d.smtpHost) || !d.userName}>
            {list === 'loading' ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} 其它文件夹
          </button>
        )}
      </div>
      {list && list.error && <div className="mt-1.5 text-[12px] text-red-500">{list.error}</div>}
      {Array.isArray(list) && shown.length === 0 && <div className="muted mt-1.5 text-[12px]">邮箱里没有其它文件夹</div>}
    </div>
  );
}
