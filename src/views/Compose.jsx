// 写邮件：收件人 / 抄送 / 密送、带格式的正文（字体、字号、颜色、缩进、行距）、附件、模板
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, IndentIncrease, Italic, List, ListOrdered, Loader2,
  Paperclip, RemoveFormatting, Save, Send, Star, Trash2, Underline, X, LayoutTemplate,
} from 'lucide-react';
import { Dialog, FileBadge, Label } from '../components/ui.jsx';
import { formatSize, notifySent } from '../util.js';

const FONTS = [
  ['默认', ''], ['微软雅黑', '"Microsoft YaHei", "微软雅黑", sans-serif'], ['宋体', 'SimSun, "宋体", serif'], ['仿宋', 'FangSong, "仿宋", "仿宋_GB2312", serif'],
  ['黑体', 'SimHei, "黑体", sans-serif'], ['楷体', 'KaiTi, "楷体", "楷体_GB2312", serif'], ['Arial', 'Arial, sans-serif'],
];
const SIZES = [['五号', '10.5pt'], ['小四', '12pt'], ['四号', '14pt'], ['小三', '15pt'], ['三号', '16pt'], ['小二', '18pt'], ['二号', '22pt']];
const LINES = [['单倍', '1.5'], ['1.75 倍', '1.75'], ['2 倍', '2'], ['固定 28 磅', '28pt']];
const COLORS = ['#111827', '#6b7280', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#2563eb', '#7c3aed'];

const BUILTIN = [
  { id: 'plain', name: '普通邮件', subject: '', html: '<p>您好：</p><p><br></p><p><br></p>', builtin: true },
  {
    id: 'gongwen', name: '公文格式（仿宋三号，首行缩进）', subject: '', builtin: true,
    html: '<div style="font-family: FangSong, &quot;仿宋&quot;, &quot;仿宋_GB2312&quot;, serif; font-size: 16pt; line-height: 28pt;"><p>各位领导、同事：</p><p style="text-indent: 2em;"><br></p><p style="text-indent: 2em;"><br></p></div>',
  },
];

const parseAddrs = (s) => s.split(/[,，;；\s]+/).map((x) => x.trim()).filter(Boolean);
const isAddr = (s) => /^[^\s@]+@[^\s@]+$/.test(s);

// ---------------- 收件人输入：回车、逗号、分号都能确认 ----------------
function AddrInput({ label, value, onChange, contacts, autoFocus }) {
  const [draft, setDraft] = useState('');
  const commit = (s = draft) => {
    const add = parseAddrs(s).map((a) => { const c = contacts.find((x) => x.name === a); return c ? c.address : a; });
    if (add.length) onChange([...value, ...add.filter((a) => !value.includes(a))]);
    setDraft('');
  };
  const name = (a) => contacts.find((c) => c.address.toLowerCase() === a.toLowerCase())?.name;
  const id = 'addr-' + label;
  return (
    <div className="flex min-h-[44px] items-center gap-2 border-b hairline px-4">
      <label htmlFor={id} className="muted w-[44px] shrink-0 text-[13px]">{label}</label>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-1.5">
        {value.map((a) => (
          <span key={a} title={a} className={`flex h-7 items-center gap-1 rounded-full pl-2.5 pr-1 text-[13px] ${isAddr(a) ? 'bg-accent-soft text-accent' : 'bg-red-500/10 text-red-500'}`}>
            {name(a) || a}
            <button className="flex size-5 items-center justify-center rounded-full hover:bg-black/5" onClick={() => onChange(value.filter((x) => x !== a))}><X size={12} /></button>
          </span>
        ))}
        <input id={id} list="miaosend-all-contacts" value={draft} autoFocus={autoFocus} onChange={(e) => { const v = e.target.value; if (/[,，;；]$/.test(v)) commit(v); else setDraft(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit(); } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)); }}
          onBlur={() => commit()} placeholder={value.length ? '' : '输入邮箱，回车确认'} className="h-7 min-w-[160px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--muted)] placeholder:opacity-70" />
      </div>
    </div>
  );
}

// ---------------- 编辑器工具 ----------------
function blocksInSelection(root) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !root.contains(sel.anchorNode)) return [];
  const range = sel.getRangeAt(0);
  const isBlock = (n) => n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE)$/.test(n.tagName) && n !== root;
  const blockOf = (n) => { while (n && n !== root) { if (isBlock(n) && ![...n.children].some(isBlock)) return n; n = n.parentNode; } return null; };
  const all = [...root.querySelectorAll('p,div,li,h1,h2,h3,blockquote')].filter((b) => ![...b.children].some(isBlock));
  const res = all.filter((b) => range.intersectsNode(b));
  if (!res.length) { const b = blockOf(range.startContainer); if (b) res.push(b); }
  return res;
}

function ToolBtn({ title, onClick, children, active }) {
  return (
    <button title={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-[13px] transition-colors ${active ? 'bg-accent-soft text-accent' : 'muted hover:bg-[var(--panel-2)] hover:text-[var(--text)]'}`}>{children}</button>
  );
}

function Menu({ label, items, onPick, width = 120 }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)} className="muted flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] hover:bg-[var(--panel-2)] hover:text-[var(--text)]">
        {label}<ChevronDown size={13} />
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-30" onMouseDown={() => setOpen(false)} />
          <div className="absolute left-0 top-9 z-40 rounded-xl border hairline bg-[var(--panel)] p-1 shadow-xl" style={{ width }}>
            {items.map(([n, v, style]) => (
              <button key={n} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onPick(v); }} style={style}
                className="flex h-8 w-full items-center rounded-lg px-2.5 text-left text-[13px] hover:bg-[var(--panel-2)]">{n}</button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------------- 写信页 ----------------
export function emptyDraft() { return { to: [], cc: [], bcc: [], subject: '', html: '', files: [], showCc: false }; }

export default function Compose({ draft, setDraft, cfg, contacts, onSent, onPickFiles, onClose }) {
  const ed = useRef(null);
  const [sending, setSending] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [tplOpen, setTplOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const allTemplates = useMemo(() => [...templates, ...BUILTIN], [templates]);

  useEffect(() => { window.api.storeGet('templates').then((v) => setTemplates(Array.isArray(v) ? v : [])); }, []);
  // 打开时把草稿内容放进编辑器；新信自动套用默认模板
  useEffect(() => {
    if (!ed.current) return;
    if (draft.html) { ed.current.innerHTML = draft.html; return; }
    window.api.storeGet('templates').then((v) => {
      const def = (Array.isArray(v) ? v : []).find((t) => t.isDefault);
      if (def && ed.current && !ed.current.innerText.trim()) applyTemplate(def, true);
    });
  }, []);
  useEffect(() => { try { document.execCommand('styleWithCSS', false, true); document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* 旧内核忽略 */ } }, []);

  const sync = () => setDraft((d) => ({ ...d, html: ed.current?.innerHTML || '' }));
  const exec = (cmd, val = null) => { ed.current.focus(); document.execCommand(cmd, false, val); sync(); };
  const ensureSelection = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.current.contains(sel.anchorNode)) { const r = document.createRange(); r.selectNodeContents(ed.current); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
  };
  const fontSize = (pt) => {
    ed.current.focus(); ensureSelection();
    document.execCommand('fontSize', false, '7');
    ed.current.querySelectorAll('font[size="7"]').forEach((f) => { const s = document.createElement('span'); s.style.fontSize = pt; s.innerHTML = f.innerHTML; f.replaceWith(s); });
    ed.current.querySelectorAll('[style*="xxx-large"]').forEach((el) => { el.style.fontSize = pt; });
    sync();
  };
  const fontName = (f) => { if (!f) return exec('removeFormat'); exec('fontName', f); };
  const blockStyle = (k, v) => {
    ed.current.focus(); ensureSelection();
    let blocks = blocksInSelection(ed.current);
    if (!blocks.length) { document.execCommand('formatBlock', false, 'p'); blocks = blocksInSelection(ed.current); }
    const off = blocks.length && blocks.every((b) => b.style[k] === v);
    blocks.forEach((b) => { b.style[k] = off && k === 'textIndent' ? '' : v; });
    sync();
  };

  function applyTemplate(t, silent) {
    if (!silent && ed.current.innerText.trim() && !confirm('套用模板会替换现在写的正文，继续吗？')) return;
    ed.current.innerHTML = t.html;
    setDraft((d) => ({ ...d, html: t.html, subject: d.subject || t.subject || '' }));
    setTplOpen(false);
    if (!silent) toast.success('已套用「' + t.name + '」');
  }
  async function saveTemplates(list) { setTemplates(list); await window.api.storeSet('templates', list); }
  async function saveAsTemplate() {
    const name = tplName.trim();
    if (!name) return;
    const t = { id: Date.now().toString(36), name, subject: draft.subject, html: ed.current.innerHTML, isDefault: false };
    await saveTemplates([t, ...templates.filter((x) => x.name !== name)]);
    setSaveOpen(false); setTplName('');
    toast.success('已存为模板「' + name + '」');
  }

  async function send() {
    const all = [...draft.to, ...draft.cc, ...draft.bcc];
    const bad = all.filter((a) => !isAddr(a));
    if (!draft.to.length && !draft.cc.length && !draft.bcc.length) { toast.warning('请填写收件人'); return; }
    if (bad.length) { toast.error('邮箱地址格式不对', { description: bad.join('、') }); return; }
    const text = ed.current.innerText.trim();
    if (!draft.subject.trim() && !confirm('还没写主题，确定发送吗？')) return;
    if (!text && !draft.files.length) { toast.warning('正文是空的'); return; }
    setSending(true);
    const rcp = (list) => list.map((address) => ({ name: contacts.find((c) => c.address === address)?.name || '', address, checked: true }));
    // 段落间距统一为 0（和编辑时看到的一样），否则 Outlook 等会给每段加空行
    const clone = ed.current.cloneNode(true);
    clone.querySelectorAll('p').forEach((el) => { if (!el.style.margin) el.style.margin = '0'; });
    const html = `<div style="font-family: 'Microsoft YaHei', sans-serif; font-size: 14px; line-height: 1.6;">${clone.innerHTML}</div>`;
    const res = await window.api.reply({ to: rcp(draft.to), cc: rcp(draft.cc), bcc: rcp(draft.bcc), subject: draft.subject.trim(), body: text, html, files: draft.files, text: draft.subject.trim() || text.slice(0, 60) });
    setSending(false);
    if (res.ok) {
      toast.success('邮件已发出', { description: '发给 ' + all.join('、') + (res.sentWarning ? `（${res.sentWarning}）` : '') });
      notifySent(cfg, '邮件已发出', '发给 ' + all.join('、'));
      onSent(res.history);
    } else { toast.error('发送失败', { description: res.error, duration: 10000 }); notifySent(cfg, '发送失败', res.error); }
  }

  const total = draft.files.reduce((s, f) => s + f.size, 0);
  return (
    <div className="panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
      <datalist id="miaosend-all-contacts">{contacts.map((c) => <option key={c.address} value={c.address}>{c.name}</option>)}</datalist>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b hairline px-4">
        <span className="text-[16px] font-semibold">写邮件</span>
        <span className="flex-1" />
        <div className="relative">
          <button className="btn btn-ghost h-8 px-2.5 text-[13px]" onClick={() => setTplOpen((v) => !v)}><LayoutTemplate size={15} />模板<ChevronDown size={13} /></button>
          {tplOpen ? (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setTplOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-[300px] rounded-xl border hairline bg-[var(--panel)] p-1.5 shadow-xl">
                {allTemplates.map((t) => (
                  <div key={t.id} className="group flex items-center gap-1 rounded-lg hover:bg-[var(--panel-2)]">
                    <button className="flex h-9 min-w-0 flex-1 items-center gap-2 px-2.5 text-left text-[13px]" onClick={() => applyTemplate(t)}>
                      <span className="truncate">{t.name}</span>{t.isDefault ? <span className="shrink-0 rounded bg-accent-soft px-1.5 text-[11px] text-accent">默认</span> : null}
                    </button>
                    {!t.builtin ? (
                      <>
                        <button title={t.isDefault ? '取消默认' : '设为默认（新邮件自动套用）'} className="btn btn-ghost icon-btn h-7 w-7 opacity-0 group-hover:opacity-100" onClick={() => saveTemplates(templates.map((x) => ({ ...x, isDefault: x.id === t.id ? !x.isDefault : false })))}>
                          <Star size={14} className={t.isDefault ? 'fill-amber-400 text-amber-400' : ''} />
                        </button>
                        <button title="删除模板" className="btn btn-ghost icon-btn h-7 w-7 opacity-0 hover:!text-red-500 group-hover:opacity-100" onClick={() => saveTemplates(templates.filter((x) => x.id !== t.id))}><Trash2 size={14} /></button>
                      </>
                    ) : null}
                  </div>
                ))}
                <div className="my-1 border-t hairline" />
                <button className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-accent hover:bg-[var(--panel-2)]" onClick={() => { setTplOpen(false); setSaveOpen(true); }}><Save size={14} />把当前邮件存为模板</button>
              </div>
            </>
          ) : null}
        </div>
        {!draft.showCc ? <button className="btn btn-ghost h-8 px-2.5 text-[13px]" onClick={() => set('showCc', true)}>抄送 / 密送</button> : null}
        <button className="btn btn-ghost icon-btn h-8 w-8" title="关闭（草稿会保留）" onClick={onClose}><X size={16} /></button>
      </div>
      <AddrInput label="收件人" value={draft.to} onChange={(v) => set('to', v)} contacts={contacts} autoFocus={!draft.to.length} />
      {draft.showCc ? <AddrInput label="抄送" value={draft.cc} onChange={(v) => set('cc', v)} contacts={contacts} /> : null}
      {draft.showCc ? <AddrInput label="密送" value={draft.bcc} onChange={(v) => set('bcc', v)} contacts={contacts} /> : null}
      <div className="flex h-11 items-center gap-2 border-b hairline px-4">
        <label htmlFor="cp-subj" className="muted w-[44px] shrink-0 text-[13px]">主题</label>
        <input id="cp-subj" value={draft.subject} onChange={(e) => set('subject', e.target.value)} className="h-full flex-1 bg-transparent text-[14px] font-medium outline-none" />
      </div>
      {/* 工具栏 */}
      <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b hairline px-2.5 py-1.5">
        <Menu label="字体" items={FONTS.map(([n, v]) => [n, v, v ? { fontFamily: v } : undefined])} onPick={fontName} />
        <Menu label="字号" width={110} items={SIZES.map(([n, v]) => [`${n}（${v}）`, v])} onPick={fontSize} />
        <div className="mx-1 h-5 w-px bg-[var(--line-strong)]" />
        <ToolBtn title="加粗 Ctrl+B" onClick={() => exec('bold')}><Bold size={15} /></ToolBtn>
        <ToolBtn title="斜体 Ctrl+I" onClick={() => exec('italic')}><Italic size={15} /></ToolBtn>
        <ToolBtn title="下划线 Ctrl+U" onClick={() => exec('underline')}><Underline size={15} /></ToolBtn>
        <Menu label={<span className="flex items-center gap-1"><span className="size-3.5 rounded-full border border-black/10" style={{ background: 'linear-gradient(135deg,#dc2626,#2563eb)' }} />颜色</span>} width={150}
          items={COLORS.map((c) => [<span key={c} className="flex items-center gap-2"><span className="size-4 rounded-full" style={{ background: c }} />{c === '#111827' ? '默认黑色' : c}</span>, c])} onPick={(c) => exec('foreColor', c)} />
        <div className="mx-1 h-5 w-px bg-[var(--line-strong)]" />
        <ToolBtn title="左对齐" onClick={() => exec('justifyLeft')}><AlignLeft size={15} /></ToolBtn>
        <ToolBtn title="居中" onClick={() => exec('justifyCenter')}><AlignCenter size={15} /></ToolBtn>
        <ToolBtn title="右对齐" onClick={() => exec('justifyRight')}><AlignRight size={15} /></ToolBtn>
        <ToolBtn title="两端对齐" onClick={() => exec('justifyFull')}><AlignJustify size={15} /></ToolBtn>
        <ToolBtn title="首行缩进两字" onClick={() => blockStyle('textIndent', '2em')}><IndentIncrease size={15} /><span className="ml-1">首行缩进</span></ToolBtn>
        <Menu label="行距" width={130} items={LINES} onPick={(v) => blockStyle('lineHeight', v)} />
        <ToolBtn title="编号列表" onClick={() => exec('insertOrderedList')}><ListOrdered size={15} /></ToolBtn>
        <ToolBtn title="项目符号" onClick={() => exec('insertUnorderedList')}><List size={15} /></ToolBtn>
        <ToolBtn title="清除格式" onClick={() => exec('removeFormat')}><RemoveFormatting size={15} /></ToolBtn>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--panel)]" onClick={(e) => { if (e.target === e.currentTarget) ed.current.focus(); }}>
        <div ref={ed} contentEditable suppressContentEditableWarning onInput={sync} onBlur={sync} data-placeholder="写正文…"
          className="compose-editor min-h-full select-text px-6 py-4 text-[14px] leading-[1.6] outline-none" />
      </div>
      {draft.files.length ? (
        <div className="flex max-h-[96px] shrink-0 flex-wrap gap-2 overflow-y-auto border-t hairline px-4 py-2.5">
          {draft.files.map((f) => (
            <span key={f.path} className="flex h-9 max-w-[240px] items-center gap-2 rounded-lg bg-[var(--panel-2)] pl-1.5 pr-1 text-[12.5px]">
              <FileBadge name={f.name} size={26} /><span className="truncate">{f.name}</span><span className="muted shrink-0">{formatSize(f.size)}</span>
              <button className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-black/5" onClick={() => set('files', draft.files.filter((x) => x.path !== f.path))}><X size={13} /></button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex shrink-0 items-center gap-2 border-t hairline px-4 py-3">
        <button className="btn btn-outline h-9" onClick={onPickFiles}><Paperclip size={15} />添加附件</button>
        <span className="muted text-[12.5px]">{draft.files.length ? `${draft.files.length} 个附件 · ${formatSize(total)}` : '也可以把文件直接拖进来'}</span>
        <span className="flex-1" />
        <span className="muted text-[12px]">从 {cfg.fromName ? `${cfg.fromName} <${cfg.fromAddress}>` : cfg.fromAddress}</span>
        <button className="btn btn-primary h-10 min-w-[110px] rounded-[12px]" disabled={sending} onClick={send}>
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}{sending ? '发送中' : '发送'}
        </button>
      </div>
      <Dialog open={saveOpen} onOpenChange={setSaveOpen} title="存为模板" width={400}
        footer={<><button className="btn btn-outline" onClick={() => setSaveOpen(false)}>取消</button><button className="btn btn-primary" disabled={!tplName.trim()} onClick={saveAsTemplate}>保存</button></>}>
        <Label htmlFor="tpl-name">模板名称</Label>
        <input id="tpl-name" className="field" autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveAsTemplate()} placeholder="如：周报、会议通知" />
        <div className="muted mt-2 text-[12.5px]">会保存现在的主题、正文和所有格式</div>
      </Dialog>
    </div>
  );
}
