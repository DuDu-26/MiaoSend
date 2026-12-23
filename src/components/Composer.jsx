import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CloudUpload, Paperclip, Send, X } from 'lucide-react';
import { FileBadge } from './ui.jsx';
import { formatSize, IS_ANDROID } from '../util.js';

const spring = { type: 'spring', stiffness: 420, damping: 32 };

/** 自动长高的文本框 */
function AutoText({ value, onChange, onSubmit, placeholder, minRows = 3, maxHeight = 220, disabled, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, maxHeight) + 'px';
  }, [value, maxHeight]);
  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSubmit?.(); } }}
      placeholder={placeholder}
      className={`block w-full resize-none bg-transparent text-[15px] leading-[1.7] outline-none placeholder:text-[var(--muted)] placeholder:opacity-70 ${className}`}
    />
  );
}

/** 输入框里的文件小卡片 */
function FileChip({ f, onRemove, disabled }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.18 }}
      title={f.path}
      className="group relative flex h-[46px] max-w-[220px] items-center gap-2.5 rounded-[12px] bg-[var(--panel-2)] py-1.5 pl-1.5 pr-3"
    >
      <FileBadge name={f.name} size={32} />
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium leading-tight">{f.name}</div>
        <div className="muted text-[12px] leading-tight tabular-nums">{formatSize(f.size)}</div>
      </div>
      {!disabled && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(f); }}
          title="移除"
          className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-[var(--text)] text-[var(--panel)] opacity-0 shadow transition-opacity group-hover:opacity-100"
        >
          <X size={12} strokeWidth={3} />
        </button>
      )}
    </motion.div>
  );
}

/** 发送中 / 已送达 时盖在输入框上的状态层 */
function StatusLayer({ phase, names }) {
  return (
    <AnimatePresence>
      {phase !== 'idle' && (
        <motion.div
          key={phase}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-[inherit] bg-[var(--panel)]/95 backdrop-blur-sm"
        >
          {phase === 'sending' ? (
            <>
              <motion.div animate={{ x: [0, 6, 0], y: [0, -6, 0], rotate: [0, -4, 0] }} transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }} className="mb-3 text-accent">
                <Send size={36} strokeWidth={1.7} />
              </motion.div>
              <div className="text-[15px] font-semibold">正在发送</div>
              <div className="muted mt-1 max-w-[80%] truncate text-[13px]">{names.join('、')}</div>
              <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-accent-soft">
                <div className="indeterminate h-full w-1/3 rounded-full bg-accent" />
              </div>
            </>
          ) : (
            <>
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="mb-3 flex size-12 items-center justify-center rounded-full bg-accent text-white" style={{ boxShadow: '0 10px 24px -8px var(--accent)' }}>
                <Check size={24} strokeWidth={3} />
              </motion.div>
              <div className="text-[15px] font-semibold">已送达</div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 拖着文件经过时的提示层 */
export function DragLayer({ dragging, label, hint, framed }) {
  return (
    <AnimatePresence>
      {dragging && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className={`pointer-events-none absolute inset-0 ${framed ? 'z-50' : 'z-10'} flex flex-col items-center justify-center rounded-[inherit] bg-[color-mix(in_srgb,var(--panel)_82%,var(--accent))]`}
        >
          {framed && <div className="absolute inset-3 rounded-xl border-2 border-dashed border-accent" />}
          <motion.div initial={{ y: 6, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={spring}
            className="mb-3 flex size-14 items-center justify-center rounded-[16px] bg-accent text-white" style={{ boxShadow: '0 10px 24px -8px var(--accent)' }}>
            <CloudUpload size={28} strokeWidth={1.8} />
          </motion.div>
          <div className="text-[15px] font-semibold text-accent">{label}</div>
          {hint && <div className="muted mt-1 text-[13px]">{hint}</div>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 文字 + 文件 一体输入框：上面写字、下面放文件，底部一行工具条。Ctrl+Enter 发送 */
export default function Composer({ text, onText, onSubmit, files, onRemove, onPick, dragging, dragLabel, phase, sendingNames }) {
  const busy = phase !== 'idle';
  const empty = !text && !files.length;

  return (
    <motion.div
      animate={{ scale: dragging ? 1.012 : 1 }}
      transition={spring}
      className={`composer ${dragging ? 'is-over' : ''} relative flex shrink-0 flex-col overflow-hidden rounded-[22px]`}
    >
      {empty && <div aria-hidden className="drop-glow pointer-events-none absolute inset-0" />}
      <div className="relative px-5 pt-4">
        <AutoText value={text} onChange={onText} onSubmit={onSubmit} disabled={busy} minRows={files.length ? 2 : 4} placeholder={IS_ANDROID ? '写点文字，或添加文件…' : '写点文字，或把文件拖进来…'} />
      </div>
      <AnimatePresence initial={false}>
        {files.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} className="relative">
            <div className="flex flex-wrap gap-2 px-4 pb-1 pt-2">
              <AnimatePresence initial={false}>
                {files.map((f) => <FileChip key={f.path} f={f} onRemove={onRemove} disabled={busy} />)}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* 工具条 */}
      <div className="relative mt-auto flex items-center gap-2 px-3 pb-3 pt-2">
        <button type="button" onClick={onPick} disabled={busy}
          className="flex h-8 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[13px] font-medium text-accent transition-colors hover:bg-[color-mix(in_srgb,var(--accent)_18%,transparent)]">
          <Paperclip size={15} /> 添加文件
        </button>
        {empty && <span className="muted text-[13px]">{IS_ANDROID ? '也可以在别的应用里分享到妙传' : '或直接拖进来'}</span>}
        <div className="flex-1" />
        {(text || files.length > 0) && (
          <span className="muted text-[12px] tabular-nums">
            {[text && `${text.length} 字`, files.length && `${files.length} 个文件 · ${formatSize(files.reduce((s, f) => s + f.size, 0))}`].filter(Boolean).join('　')}
          </span>
        )}
      </div>
      <DragLayer dragging={dragging} label={dragLabel} />
      <StatusLayer phase={phase} names={sendingNames} />
    </motion.div>
  );
}
