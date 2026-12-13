// 日期选择：快捷日期 + 宽松的月历，每天下面的小点表示当天已有几件事
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { addDays, dayDiff, parseYmd, shortDate, todayYmd, weekName, ymd } from '../todo/todos.js';

const relText = (d) => {
  if (!d) return '';
  const n = dayDiff(d);
  if (n === 0) return '今天';
  if (n === 1) return '明天';
  if (n === 2) return '后天';
  if (n < 0) return `${-n} 天前`;
  return `${n} 天后`;
};

export function quickDates() {
  const t = todayYmd();
  const wd = (parseYmd(t).getDay() + 6) % 7;
  const nextMon = addDays(t, 7 - wd);
  const d = parseYmd(t);
  const all = [
    ['今天', t], ['明天', addDays(t, 1)], ['下周一', nextMon], ['下周五', addDays(nextMon, 4)],
    ['月底', ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))],
  ];
  return all.filter(([, x], i) => all.findIndex(([, y]) => y === x) === i); // 同一天只留一个
}

/** 月历面板本体 */
export function DatePanel({ value, onChange, busy = {}, onClear, compact }) {
  const today = todayYmd();
  const [base, setBase] = useState(() => { const d = parseYmd(value || today); return new Date(d.getFullYear(), d.getMonth(), 1); });
  useEffect(() => { if (value) { const d = parseYmd(value); setBase(new Date(d.getFullYear(), d.getMonth(), 1)); } }, [value]);
  const start = addDays(ymd(base), -((base.getDay() + 6) % 7));
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((((base.getDay() + 6) % 7) + daysInMonth) / 7);
  const days = Array.from({ length: rows * 7 }, (_, i) => addDays(start, i));
  const shift = (n) => setBase((b) => new Date(b.getFullYear(), b.getMonth() + n, 1));
  const cell = compact ? 'size-[36px]' : 'size-[38px]';
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {quickDates().map(([n, d]) => (
          <button key={n} type="button" onClick={() => onChange(d)}
            className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors ${d === value ? 'bg-accent font-medium text-white' : 'bg-[var(--panel-2)] hover:bg-accent-soft hover:text-accent'}`}>
            {n}<span className={d === value ? 'opacity-80' : 'muted'}>{parseYmd(d).getDate()}日</span>
          </button>
        ))}
      </div>
      <div className="mb-1 flex items-center px-1">
        <span className="text-[16px] font-semibold">{base.getFullYear()} 年 {base.getMonth() + 1} 月</span>
        <span className="flex-1" />
        <button type="button" className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(-1)}><ChevronLeft size={17} /></button>
        <button type="button" className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(1)}><ChevronRight size={17} /></button>
      </div>
      <div className="muted grid grid-cols-7 text-center text-[12.5px]">
        {'一二三四五六日'.split('').map((w) => <div key={w} className="py-1.5">{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {days.map((d) => {
          const other = parseYmd(d).getMonth() !== base.getMonth();
          const sel = d === value;
          const isT = d === today;
          const n = Math.min(busy[d] || 0, 3);
          return (
            <div key={d} className="flex h-[46px] flex-col items-center justify-center">
              <button type="button" onClick={() => onChange(d)}
                className={`flex ${cell} items-center justify-center rounded-xl text-[14.5px] transition-colors ${sel ? 'bg-accent font-semibold text-white shadow-[0_4px_12px_-4px_var(--accent)]' : isT ? 'font-semibold text-accent ring-1 ring-inset ring-[var(--accent-line)] hover:bg-accent-soft' : `hover:bg-[var(--panel-2)] ${other || d < today ? 'muted opacity-50' : ''}`}`}>
                {parseYmd(d).getDate()}
              </button>
              <span className="mt-[2px] flex h-[4px] gap-[2px]">
                {Array.from({ length: n }).map((_, i) => <i key={i} className={`size-[4px] rounded-full ${sel ? 'bg-accent' : 'bg-[var(--muted)] opacity-60'}`} />)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="hairline mt-2 flex min-h-[40px] items-center border-t pt-2.5">
        {value ? (
          <span className="text-[13.5px]"><b className="font-semibold">{shortDate(value)} {weekName(value)}</b><span className="muted"> · {relText(value)}{busy[value] ? ` · 当天已有 ${busy[value]} 件事` : ''}</span></span>
        ) : <span className="muted text-[13.5px]">没有选日期</span>}
        <span className="flex-1" />
        {value && onClear ? <button type="button" className="btn btn-ghost h-8 px-3 text-[13px]" onClick={onClear}>清除</button> : null}
      </div>
    </div>
  );
}

/**
 * 表单里的日期框：点一下在下方展开月历（不浮在上面，避免被弹窗裁掉，旧 WebView 上也稳定）
 * open / onOpenChange 可由外面控制，保证同一时间只展开一个
 */
export function DateField({ value, onChange, busy, open, onOpenChange, placeholder = '选择日期', small, clearable = true }) {
  return (
    <button type="button" onClick={() => onOpenChange(!open)}
      className={`field flex items-center gap-2 text-left ${small ? 'h-9 px-2.5 text-[13px]' : ''} ${open ? '!border-accent !bg-[var(--panel)] shadow-[0_0_0_3px_var(--accent-soft)]' : ''}`}>
      <CalendarDays size={small ? 14 : 16} className={value ? 'shrink-0 text-accent' : 'muted shrink-0'} />
      <span className={`truncate ${value ? '' : 'muted opacity-70'}`}>{value ? `${shortDate(value)} ${weekName(value)}` : placeholder}</span>
      {!small && value ? <span className="muted ml-auto shrink-0 text-[12.5px]">{relText(value)}</span> : null}
      {small && value && clearable ? (
        <span role="button" tabIndex={-1} className="muted ml-auto shrink-0 rounded hover:text-[var(--text)]" onClick={(e) => { e.stopPropagation(); onChange(''); }}><X size={13} /></span>
      ) : null}
    </button>
  );
}

/** 展开的月历卡片（放在 DateField 下面） */
export function DateDrop({ open, value, onPick, busy, onClear }) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
          <div className="mt-2.5 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[0_12px_40px_-14px_rgb(15_23_42/.28)]">
            <DatePanel value={value} onChange={onPick} busy={busy} onClear={onClear} />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
