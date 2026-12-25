import { X } from 'lucide-react';
import { FileBadge } from './ui.jsx';
import { formatSize } from '../util.js';

/** 要发出去的附件：写信页和回信框共用 */
export default function AttachChips({ files, onRemove, className = '' }) {
  return (
    <div className={`flex max-h-[96px] flex-wrap gap-2 overflow-y-auto ${className}`}>
      {files.map((f) => (
        <span key={f.path} className="flex h-9 max-w-[240px] items-center gap-2 rounded-lg bg-[var(--panel-2)] pl-1.5 pr-1 text-[12.5px]">
          <FileBadge name={f.name} size={26} /><span className="truncate">{f.name}</span><span className="muted shrink-0">{formatSize(f.size)}</span>
          <button aria-label="移除附件" className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-black/5" onClick={() => onRemove(f.path)}><X size={13} /></button>
        </span>
      ))}
    </div>
  );
}
