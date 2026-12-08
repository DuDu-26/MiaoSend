import { Check, Loader2, Maximize2, Paperclip, Send, X, UploadCloud } from 'lucide-react';
import { recipientLabel } from '../util.js';

/** 主界面顶部的窄条：打字或拖文件就能发，点展开进完整发送页 */
export default function QuickSend({ text, onText, files, onClearFiles, onPick, onSend, onExpand, dragging, dragLabel, sending, sendingNames, recipients, onRecipients }) {
  const checked = recipients.filter((r) => r.checked);
  const canSend = !sending && (files.length || text.trim());
  return (
    <div className={`drop-glow flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border-[1.5px] bg-[var(--panel)] pl-1.5 pr-1.5 shadow-[var(--shadow)] transition-[border-color,box-shadow] ${
      dragging ? 'border-solid border-accent shadow-[0_0_0_4px_var(--accent-soft)]' : 'border-dashed border-[var(--accent-line)] focus-within:border-solid focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]'}`}>
      {dragging ? (
        <div className="flex flex-1 items-center gap-2 pl-2 text-[14px] font-medium text-accent"><UploadCloud size={18} />{dragLabel}</div>
      ) : sending ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 pl-2 text-[14px] text-accent"><Loader2 size={16} className="shrink-0 animate-spin" /><span className="truncate">正在发送 {sendingNames.join('、')}</span></div>
      ) : (
        <>
          <button className="btn btn-ghost icon-btn h-8 w-8 shrink-0 text-accent" title="添加文件" onClick={onPick}><Paperclip size={17} /></button>
          {files.length ? (
            <span className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-accent-soft pl-2.5 pr-1 text-[12.5px] font-medium text-accent">
              <button onClick={onExpand} title={files.map((f) => f.name).join('\n')}>{files.length === 1 ? files[0].name.slice(0, 18) : `${files.length} 个文件`}</button>
              <button className="flex size-5 items-center justify-center rounded-full hover:bg-accent-soft" onClick={onClearFiles} title="清空"><X size={12} /></button>
            </span>
          ) : null}
          <input value={text} onChange={(e) => onText(e.target.value)} placeholder="写点文字，或把文件拖到这里快速发送…"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (canSend) onSend(); } }}
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--muted)] placeholder:opacity-80" />
        </>
      )}
      <div className="flex shrink-0 items-center gap-1.5">
        {checked.length ? checked.slice(0, 2).map((r, i) => (
          <button key={r.address + i} onClick={onRecipients} title={r.address} className="flex h-7 max-w-[120px] items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12.5px] font-medium text-accent">
            <Check size={13} strokeWidth={2.6} className="shrink-0" /><span className="truncate">{recipientLabel(r)}</span>
          </button>
        )) : <button onClick={onRecipients} className="link px-1 text-[12.5px]">选择收件人</button>}
        {checked.length > 2 ? <button onClick={onRecipients} className="muted text-[12.5px]">+{checked.length - 2}</button> : null}
      </div>
      <div className="mx-0.5 h-5 w-px bg-[var(--line-strong)]" />
      <button className="btn btn-primary h-8 px-3 text-[13px]" disabled={!canSend} onClick={onSend} title="回车发送"><Send size={14} />发送</button>
      <button className="btn btn-ghost icon-btn h-8 w-8" title="展开发送页" onClick={onExpand}><Maximize2 size={15} /></button>
    </div>
  );
}
