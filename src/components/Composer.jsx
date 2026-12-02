import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CloudUpload, Paperclip, Send, X } from 'lucide-react';
import { FileBadge } from './ui.jsx';
import { formatSize } from '../util.js';

const spring = { type: 'spring', stiffness: 420, damping: 32 };

/** 自动长高的文本框 */
function AutoText({ value, onChange, placeholder, minRows = 3, maxHeight = 220, disabled, className = '' }) {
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
function DragLayer({ dragging, label }) {
  return (
    <AnimatePresence>
      {dragging && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-[inherit] bg-[color-mix(in_srgb,var(--panel)_82%,var(--accent))]"
        >
          <motion.div initial={{ y: 6, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={spring}
            className="mb-3 flex size-14 items-center justify-center rounded-[16px] bg-accent text-white" style={{ boxShadow: '0 10px 24px -8px var(--accent)' }}>
            <CloudUpload size={28} strokeWidth={1.8} />
          </motion.div>
          <div className="text-[15px] font-semibold text-accent">{label}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * 文字 + 文件 一体输入框
 * variant "a"：像聊天输入框，上面写字、下面放文件，底部一行工具条
 * variant "b"：上半部分是拖放区（文件放进来就排在里面），下半部分写字
 */
export default function Composer({ variant = 'a', text, onText, files, onRemove, onPick, dragging, dragLabel, phase, sendingNames }) {
  const busy = phase !== 'idle';
  const empty = !text && !files.length;

  if (variant === 'b') {
    return (
      <motion.div
        animate={{ scale: dragging ? 1.012 : 1 }}
        transition={spring}
        className={`drop ${dragging ? 'is-over' : ''} relative shrink-0 overflow-hidden rounded-[22px] transition-[background,border-color,box-shadow] duration-200`}
      >
        <div aria-hidden className="drop-glow pointer-events-none absolute inset-0" />
        {/* 上：文件区 */}
        <button type="button" onClick={onPick} disabled={busy} className="relative block w-full text-left">
          {files.length === 0 ? (
            <div className="flex h-[128px] flex-col items-center justify-center">
              <div className="mb-2.5 flex size-[48px] items-center justify-center rounded-[15px] bg-accent-soft text-accent">
                <CloudUpload size={25} strokeWidth={1.7} />
              </div>
              <div className="text-[15px] font-semibold">拖入文件<span className="muted ml-1.5 text-[13px] font-normal">或点击选择</span></div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 p-3.5">
              <AnimatePresence initial={false}>
                {files.map((f) => <FileChip key={f.path} f={f} onRemove={onRemove} disabled={busy} />)}
              </AnimatePresence>
              <div className="muted flex h-[46px] items-center gap-1.5 rounded-[12px] border border-dashed border-[var(--line-strong)] px-3.5 text-[13px] hover:border-[var(--accent)] hover:text-accent">
                <Paperclip size={15} /> 继续添加
              </div>
            </div>
          )}
        </button>
        {/* 下：文字区 */}
        <div className="relative mx-3.5 border-t border-dashed border-[var(--accent-line)]" />
        <div className="relative px-4 pb-3 pt-2.5">
          <AutoText value={text} onChange={onText} disabled={busy} minRows={2} placeholder="也可以直接写点文字…" />
          {text && <div className="muted mt-1 text-right text-[12px] tabular-nums">{text.length} 字</div>}
        </div>
        <DragLayer dragging={dragging} label={dragLabel} />
        <StatusLayer phase={phase} names={sendingNames} />
      </motion.div>
    );
  }

  // variant a
  return (
    <motion.div
      animate={{ scale: dragging ? 1.012 : 1 }}
      transition={spring}
      className={`composer ${dragging ? 'is-over' : ''} relative flex shrink-0 flex-col overflow-hidden rounded-[22px]`}
    >
      {empty && <div aria-hidden className="drop-glow pointer-events-none absolute inset-0" />}
      <div className="relative px-5 pt-4">
        <AutoText value={text} onChange={onText} disabled={busy} minRows={files.length ? 2 : 4} placeholder="写点文字，或把文件拖进来…" />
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
        {empty && <span className="muted text-[13px]">或直接拖进来</span>}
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
