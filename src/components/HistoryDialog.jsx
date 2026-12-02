import { CheckCircle2, Inbox, XCircle } from 'lucide-react';
import { Dialog } from './ui.jsx';
import { formatSize, timeAgo } from '../util.js';

export default function HistoryDialog({ open, onOpenChange, history }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="发送记录" width={520}>
      {!history.length ? (
        <div className="muted flex flex-col items-center py-10 text-[13px]">
          <Inbox size={32} strokeWidth={1.5} className="mb-2 opacity-60" />
          还没有发送过文件
        </div>
      ) : (
        <div className="space-y-2">
          {history.map((h, i) => (
            <div key={i} className="rounded-[12px] bg-[var(--panel-2)] px-3.5 py-3">
              <div className="flex items-center gap-2">
                {h.ok ? <CheckCircle2 size={16} className="shrink-0 text-accent" /> : <XCircle size={16} className="shrink-0 text-red-500" />}
                <div className="min-w-0 flex-1 truncate text-[13px] font-medium">{h.files.map((f) => f.name).join('、')}</div>
                <div className="muted shrink-0 text-[12px]">{timeAgo(h.time)}</div>
              </div>
              <div className="muted mt-1 pl-6 text-[12px]">
                {h.files.length} 个文件 · {formatSize(h.files.reduce((s, f) => s + (f.size || 0), 0))} → {h.to.join('、')}
              </div>
              {h.error ? <div className="mt-1 pl-6 text-[12px] text-red-500">{h.error}</div> : null}
              {h.warning ? <div className="mt-1 pl-6 text-[12px] text-amber-600">{h.warning}</div> : null}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
