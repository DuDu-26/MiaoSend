// 待办和日历：月历小卡、待办卡片、待办编辑、日历页（周 / 月）
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell, Check, ChevronLeft, ChevronRight, Circle, CheckCircle2, Diamond, Flag, ListTodo, Mail, Minus, Plus, Trash2,
} from 'lucide-react';
import { Dialog, Label } from '../components/ui.jsx';
import { DateDrop, DateField } from '../components/DatePicker.jsx';
import {
  addDays, countdown, ddlColor, eventsByDay, fmtWhen, newTodo, parseYmd, reminders, shortDate, todayYmd, uid, ymd,
} from '../todo/todos.js';

// ---------------- 月历小卡（主界面右栏） ----------------
export function MiniMonth({ todos, onOpen, onDay }) {
  const [base, setBase] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const today = todayYmd();
  const first = (base.getDay() + 6) % 7;
  const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(base.getFullYear(), base.getMonth(), i + 1)))];
  while (cells.length % 7) cells.push(null);
  const marks = useMemo(() => {
    const m = {};
    for (const t of todos) {
      if (t.done) continue;
      if (t.ddl) m[t.ddl] = ddlColor(t);
      for (const n of t.nodes || []) if (n.date && !n.done && !m[n.date]) m[n.date] = 'var(--muted)';
    }
    return m;
  }, [todos]);
  const shift = (n) => setBase((b) => new Date(b.getFullYear(), b.getMonth() + n, 1));
  return (
    <div className="panel shrink-0 rounded-2xl p-3.5">
      <div className="mb-1.5 flex items-center">
        <button className="text-[15px] font-semibold hover:text-accent" onClick={onOpen} title="打开日历">{base.getFullYear()} 年 {base.getMonth() + 1} 月</button>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => shift(-1)}><ChevronLeft size={15} /></button>
        <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => shift(1)}><ChevronRight size={15} /></button>
      </div>
      <div className="muted grid grid-cols-7 text-center text-[11.5px]">
        {'一二三四五六日'.split('').map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[13px]">
        {cells.map((d, i) => (
          <div key={i} className="flex h-[34px] items-center justify-center">
            {d ? (
              <button onClick={() => onDay?.(d)} className="flex flex-col items-center">
                <span className={`flex size-[26px] items-center justify-center rounded-full transition-colors ${d === today ? 'bg-accent font-semibold text-white' : `hover:bg-[var(--panel-2)] ${i % 7 >= 5 ? 'muted' : ''}`}`}>{parseYmd(d).getDate()}</span>
                <span className="mt-[1px] size-[4px] rounded-full" style={{ background: marks[d] || 'transparent' }} />
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- 待办卡片 ----------------
function NodeBar({ nodes }) {
  if (!nodes?.length) return null;
  const sorted = [...nodes].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const cur = sorted.findIndex((n) => !n.done);
  return (
    <div className="mt-2.5">
      <div className="flex items-center">
        {sorted.map((n, i) => (
          <div key={n.id} className="flex flex-1 items-center last:flex-none">
            <span title={`${n.title}${n.date ? ' · ' + shortDate(n.date) : ''}`} className={`flex size-[14px] shrink-0 items-center justify-center rounded-full border-2 ${n.done ? 'border-accent bg-accent' : i === cur ? 'border-accent bg-[var(--panel)]' : 'border-[var(--line-strong)] bg-[var(--panel)]'}`}>
              {n.done ? <Check size={9} strokeWidth={3.5} className="text-white" /> : null}
            </span>
            {i < sorted.length - 1 ? <div className={`mx-1 h-[2px] flex-1 rounded ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} /> : null}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between gap-1 text-[11.5px]">
        {sorted.map((n, i) => <span key={n.id} className={`truncate ${n.done || i === cur ? '' : 'muted'}`}>{n.title || '节点'}</span>)}
      </div>
    </div>
  );
}

export function TodoCard({ t, onOpen, onToggle }) {
  const c = countdown(t);
  return (
    <div className="panel cursor-pointer rounded-xl px-3.5 py-3 transition-shadow hover:shadow-md" onClick={() => onOpen(t)}>
      <div className="flex items-start gap-2.5">
        <button className="mt-[1px] shrink-0" title={t.done ? '标为未完成' : '完成'} onClick={(e) => { e.stopPropagation(); onToggle(t.id); }}>
          {t.done ? <CheckCircle2 size={18} className="text-emerald-500" /> : <Circle size={18} className="muted hover:text-accent" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className={`truncate text-[14px] font-medium ${t.done ? 'muted line-through' : ''}`}>{t.title || '未命名待办'}</div>
          <div className="muted mt-0.5 flex items-center gap-1.5 truncate text-[12px]">
            {t.mail ? <><Mail size={12} className="shrink-0" /><span className="truncate">{t.mail.from || '邮件'}</span></> : <><ListTodo size={12} />手动添加</>}
            {t.ddl ? <span className="shrink-0">· {shortDate(t.ddl)}</span> : null}
          </div>
        </div>
        <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-semibold" style={{ color: c.color, background: `color-mix(in srgb, ${c.color} 13%, transparent)` }}>{c.text}</span>
      </div>
      {!t.done && t.nodes?.length ? <div className="pl-[28px]"><NodeBar nodes={t.nodes} /></div> : null}
    </div>
  );
}

export const sortTodos = (list) => [...list].sort((a, b) => (a.done - b.done) || (a.ddl || '9999').localeCompare(b.ddl || '9999') || b.createdAt - a.createdAt);

/** 主界面右栏：近期待办 */
export function TodoPanel({ todos, onOpen, onToggle, onNew, onAll }) {
  const list = sortTodos(todos.filter((t) => !t.done));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center px-1 pb-2 pt-1.5">
        <button className="text-[15px] font-semibold hover:text-accent" onClick={onAll}>待办</button>
        <span className="muted ml-2 text-[13px]">{list.length ? `${list.length} 项` : ''}</span>
        <span className="flex-1" />
        <button className="btn btn-ghost h-7 px-2 text-[13px] text-accent" onClick={() => onNew()}><Plus size={15} />新建</button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-1">
        {list.length ? list.map((t) => <TodoCard key={t.id} t={t} onOpen={onOpen} onToggle={onToggle} />) : (
          <div className="panel flex flex-col items-center justify-center rounded-2xl px-6 py-8 text-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent"><ListTodo size={20} /></div>
            <div className="text-[14px] font-medium">没有待办</div>
            <div className="muted mt-1 text-[12.5px] leading-relaxed">打开一封邮件点「转为待办」，或者点右上角新建</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- 编辑待办 ----------------
function Stepper({ value, onChange, min = 0, max = 30, unit }) {
  return (
    <div className="flex h-[38px] items-center rounded-[10px] bg-[var(--panel-2)] px-1">
      <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => onChange(Math.max(min, value - 1))}><Minus size={14} /></button>
      <span className="min-w-[44px] text-center text-[14px]"><b>{value}</b> {unit}</span>
      <button className="btn btn-ghost icon-btn h-7 w-7" onClick={() => onChange(Math.min(max, value + 1))}><Plus size={14} /></button>
    </div>
  );
}

export function TodoEditor({ open, onOpenChange, todo, onSave, onDelete, onOpenMail, todos = [] }) {
  const [t, setT] = useState(todo);
  const [pick, setPick] = useState(null); // 正在选日期的框：'ddl' 或节点 id
  useEffect(() => { if (open) { setT(todo); setPick(null); } }, [open, todo]);
  const busy = useMemo(() => {
    const m = {};
    for (const [d, list] of Object.entries(eventsByDay(todos.filter((x) => !x.done && x.id !== todo?.id)))) m[d] = list.filter((e) => e.kind !== 'remind').length;
    return m;
  }, [todos, todo]);
  if (!t) return null;
  const set = (k, v) => setT((p) => ({ ...p, [k]: v }));
  const setNode = (id, k, v) => setT((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === id ? { ...n, [k]: v } : n)) }));
  const exists = !!todo?._exists;
  const next = reminders(t).find((r) => r.time > Date.now());
  const save = () => { onSave({ ...t, title: t.title.trim() || '未命名待办', _exists: undefined }); onOpenChange(false); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={exists ? '编辑待办' : '新建待办'} width={560}
      footer={<>
        {exists ? <button className="btn btn-ghost mr-auto hover:!text-red-500" onClick={() => { onDelete(t.id); onOpenChange(false); }}><Trash2 size={15} />删除</button> : null}
        <button className="btn btn-outline" onClick={() => onOpenChange(false)}>取消</button>
        <button className="btn btn-primary min-w-[88px]" onClick={save}>保存</button>
      </>}>
      <div className="space-y-4">
        <div>
          <Label htmlFor="td-title">事项</Label>
          <input id="td-title" className="field" value={t.title} autoFocus={!exists} onChange={(e) => set('title', e.target.value)} placeholder="要做什么" onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        {t.mail ? (
          <button className="flex w-full items-center gap-2 rounded-[10px] bg-accent-soft px-3 py-2 text-left text-[13px] text-accent" onClick={() => onOpenMail?.(t.mail)}>
            <Mail size={15} className="shrink-0" /><span className="truncate">来自邮件：{t.mail.subject}</span><span className="ml-auto shrink-0 font-medium">打开</span>
          </button>
        ) : null}
        <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2.5">
          <div>
            <Label>截止日期</Label>
            <DateField value={t.ddl} onChange={(v) => set('ddl', v)} busy={busy} open={pick === 'ddl'} onOpenChange={(o) => setPick(o ? 'ddl' : null)} placeholder="不设截止日期" />
          </div>
          <div><Label>提醒</Label><Stepper value={t.remindTimes} onChange={(v) => set('remindTimes', v)} max={10} unit="次" /></div>
          <div><Label>提前</Label><Stepper value={t.remindDays} onChange={(v) => set('remindDays', v)} max={30} unit="天" /></div>
          <div className="col-span-3 -mt-2.5"><DateDrop open={pick === 'ddl'} value={t.ddl} busy={busy} onPick={(d) => { set('ddl', d); setPick(null); }} onClear={() => { set('ddl', ''); setPick(null); }} /></div>
        </div>
        <div className="muted -mt-1.5 flex items-center gap-1.5 text-[12.5px]">
          <Bell size={13} />{t.ddl ? (next ? `下次提醒 ${fmtWhen(next.time)}，共 ${reminders(t).length} 次（含节点）` : '没有待提醒的时间') : '设了截止日期才会提醒'}
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--muted)]">节点</span>
            <button className="link flex items-center gap-1" onClick={() => setT((p) => ({ ...p, nodes: [...p.nodes, { id: uid(), title: '', date: p.ddl ? addDays(p.ddl, -1) < todayYmd() ? todayYmd() : addDays(p.ddl, -1) : '', done: false }] }))}><Plus size={14} />添加节点</button>
          </div>
          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {t.nodes.map((n) => (
                <motion.div key={n.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                <div className="grid grid-cols-[28px_1fr_150px_32px] items-center gap-2">
                  <button title={n.done ? '标为未完成' : '完成'} onClick={() => setNode(n.id, 'done', !n.done)} className="flex justify-center">
                    <Diamond size={15} className="text-accent" fill={n.done ? 'currentColor' : 'none'} />
                  </button>
                  <input className={`field h-9 ${n.done ? 'muted line-through' : ''}`} value={n.title} autoFocus={!n.title} onChange={(e) => setNode(n.id, 'title', e.target.value)} placeholder="节点名称，如“部门审核”" />
                  <DateField small value={n.date} onChange={(v) => setNode(n.id, 'date', v)} busy={busy} open={pick === n.id} onOpenChange={(o) => setPick(o ? n.id : null)} placeholder="日期" />
                  <button className="btn btn-ghost icon-btn h-8 w-8 hover:!text-red-500" onClick={() => setT((p) => ({ ...p, nodes: p.nodes.filter((x) => x.id !== n.id) }))}><Trash2 size={15} /></button>
                </div>
                <DateDrop open={pick === n.id} value={n.date} busy={busy} onPick={(d) => { setNode(n.id, 'date', d); setPick(null); }} />
                </motion.div>
              ))}
            </AnimatePresence>
            {!t.nodes.length ? <div className="muted rounded-[10px] border border-dashed border-[var(--line-strong)] px-3 py-2.5 text-center text-[12.5px]">可以把事情拆成几步，每一步有自己的日期，当天会提醒</div> : null}
          </div>
        </div>
        <div>
          <Label htmlFor="td-note">备注</Label>
          <textarea id="td-note" className="field min-h-[64px] resize-y text-[13.5px]" value={t.note} onChange={(e) => set('note', e.target.value)} placeholder="可不填" />
        </div>
      </div>
    </Dialog>
  );
}

export { newTodo };
