import { useEffect, useState } from 'react';
import { CheckCircle2, Inbox, Trash2, XCircle } from 'lucide-react';
import { Dialog, FileBadge, TextBadge } from './ui.jsx';
import { formatSize, historyTitle, timeAgo } from '../util.js';

export default function HistoryDialog({ open, onOpenChange, history, onClear }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (!open) setConfirm(false); }, [open]);

  const footer = history.length ? (
    <div className="flex w-full items-center justify-between">
      <span className="muted text-[13px]">共 {history.length} 条</span>
      {confirm ? (
        <div className="flex gap-2">
          <button className="btn btn-outline h-9" onClick={() => setConfirm(false)}>取消</button>
          <button className="btn h-9 bg-red-500 text-white hover:bg-red-600" onClick={async () => { await onClear(); setConfirm(false); }}>确认清除</button>
        </div>
      ) : (
        <button className="btn btn-outline h-9 hover:!text-red-500" onClick={() => setConfirm(true)}><Trash2 size={15} /> 清除记录</button>
      )}
    </div>
  ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="发送记录" width={520} height={560} footer={footer}>
      {!history.length ? (
        <div className="muted flex h-full flex-col items-center justify-center pb-8 text-[14px]">
          <Inbox size={36} strokeWidth={1.4} className="mb-3 opacity-60" />
          还没有发送记录
        </div>
      ) : (
        <div className="space-y-2">
          {history.map((h, i) => (
            <div key={i} className="flex items-start gap-3 rounded-[12px] bg-[var(--panel-2)] px-3.5 py-3">
              {h.files?.length ? <FileBadge name={h.files[0].name} /> : <TextBadge />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1 truncate text-[14px] font-medium">{historyTitle(h)}</div>
                  <div className="muted shrink-0 text-[12px]">{timeAgo(h.time)}</div>
                  {h.ok ? <CheckCircle2 size={16} className="shrink-0 text-accent" /> : <XCircle size={16} className="shrink-0 text-red-500" />}
                </div>
                <div className="muted mt-0.5 text-[13px]">
                  {h.files.length ? `${h.text ? '文字 + ' : ''}${h.files.length} 个文件 · ${formatSize(h.files.reduce((s, f) => s + (f.size || 0), 0))}` : '文字'} · 发给 {h.to.join('、')}
                </div>
                {h.error ? <div className="mt-1 text-[13px] text-red-500">{h.error}</div> : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
