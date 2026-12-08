// 待办和日历：月历小卡、待办卡片、待办编辑、日历页（周 / 月）
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell, Check, ChevronLeft, ChevronRight, Circle, CheckCircle2, Diamond, Flag, ListTodo, Mail, Minus, Plus, Trash2,
} from 'lucide-react';
import { Dialog, Label } from '../components/ui.jsx';
import {
  addDays, countdown, ddlColor, dayDiff, fmtWhen, newTodo, parseYmd, reminders, shortDate, todayYmd, uid, weekName, ymd,
} from '../todo/todos.js';

// ---------------- 某天有哪些事 ----------------
function eventsByDay(todos) {
  const map = {};
  const push = (day, e) => (map[day] ||= []).push(e);
  for (const t of todos) {
    if (t.ddl) push(t.ddl, { kind: 'ddl', t });
    for (const n of t.nodes || []) if (n.date) push(n.date, { kind: 'node', t, n });
    for (const r of reminders(t)) if (r.kind === 'ddl' && r.day !== t.ddl) push(r.day, { kind: 'remind', t, r });
  }
  return map;
}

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

export function TodoEditor({ open, onOpenChange, todo, onSave, onDelete, onOpenMail }) {
  const [t, setT] = useState(todo);
  useEffect(() => { if (open) setT(todo); }, [open, todo]);
  if (!t) return null;
  const set = (k, v) => setT((p) => ({ ...p, [k]: v }));
  const setNode = (id, k, v) => setT((p) => ({ ...p, nodes: p.nodes.map((n) => (n.id === id ? { ...n, [k]: v } : n)) }));
  const exists = !!todo?._exists;
  const next = reminders(t).find((r) => r.time > Date.now());
  const save = () => { onSave({ ...t, title: t.title.trim() || '未命名待办', _exists: undefined }); onOpenChange(false); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={exists ? '编辑待办' : '新建待办'} width={520}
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
            <Label htmlFor="td-ddl">截止日期</Label>
            <input id="td-ddl" type="date" className="field" value={t.ddl} onChange={(e) => set('ddl', e.target.value)} />
          </div>
          <div><Label>提醒</Label><Stepper value={t.remindTimes} onChange={(v) => set('remindTimes', v)} max={10} unit="次" /></div>
          <div><Label>提前</Label><Stepper value={t.remindDays} onChange={(v) => set('remindDays', v)} max={30} unit="天" /></div>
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
                <motion.div key={n.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="grid grid-cols-[28px_1fr_150px_32px] items-center gap-2">
                  <button title={n.done ? '标为未完成' : '完成'} onClick={() => setNode(n.id, 'done', !n.done)} className="flex justify-center">
                    <Diamond size={15} className="text-accent" fill={n.done ? 'currentColor' : 'none'} />
                  </button>
                  <input className={`field h-9 ${n.done ? 'muted line-through' : ''}`} value={n.title} autoFocus={!n.title} onChange={(e) => setNode(n.id, 'title', e.target.value)} placeholder="节点名称，如“部门审核”" />
                  <input type="date" className="field h-9 px-2 text-[13px]" value={n.date} onChange={(e) => setNode(n.id, 'date', e.target.value)} />
                  <button className="btn btn-ghost icon-btn h-8 w-8 hover:!text-red-500" onClick={() => setT((p) => ({ ...p, nodes: p.nodes.filter((x) => x.id !== n.id) }))}><Trash2 size={15} /></button>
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

// ---------------- 日历页（方案 C） ----------------
const GROUPS = [
  ['逾期', (t) => t.ddl && dayDiff(t.ddl) < 0],
  ['近三天', (t) => t.ddl && dayDiff(t.ddl) >= 0 && dayDiff(t.ddl) <= 3],
  ['以后', (t) => t.ddl && dayDiff(t.ddl) > 3],
  ['没有截止日期', (t) => !t.ddl],
];

function CalItem({ e, onOpen, compact }) {
  const { t } = e;
  if (e.kind === 'ddl') {
    const c = t.done ? '#10b981' : ddlColor(t);
    return (
      <button onClick={(ev) => { ev.stopPropagation(); onOpen(t); }} className={`w-full rounded-lg text-left ${compact ? 'px-1.5 py-0 leading-5' : 'px-2.5 py-2'}`} style={{ background: `color-mix(in srgb, ${c} 12%, var(--panel))`, borderLeft: `3px solid ${c}` }}>
        {compact ? (
          <div className={`truncate text-[12px] font-medium ${t.done ? 'muted line-through' : ''}`}>{t.title}</div>
        ) : (
          <>
            <div className="flex items-center gap-1 text-[11.5px] font-semibold" style={{ color: c }}>{t.done ? <><Check size={11} />已完成</> : <><Flag size={11} />截止</>}</div>
            <div className={`mt-0.5 text-[13px] font-medium leading-snug ${t.done ? 'muted line-through' : ''}`}>{t.title}</div>
            {t.mail ? <div className="muted mt-1 flex items-center gap-1 truncate text-[11.5px]"><Mail size={11} className="shrink-0" />{t.mail.from}</div> : null}
          </>
        )}
      </button>
    );
  }
  if (e.kind === 'node') return (
    <button onClick={(ev) => { ev.stopPropagation(); onOpen(t); }} className={`w-full rounded-lg border border-dashed border-[var(--accent-line)] text-left ${compact ? 'px-1.5 py-0 text-[12px] leading-5' : 'px-2 py-1.5 text-[12.5px]'} ${e.n.done ? 'muted line-through' : ''}`}>
      <div className="flex items-center gap-1.5"><Diamond size={11} className="shrink-0 text-accent" fill={e.n.done ? 'currentColor' : 'none'} /><span className="truncate font-medium">{e.n.title || '节点'}</span></div>
      {!compact ? <div className="muted mt-0.5 truncate text-[11.5px]">{t.title}</div> : null}
    </button>
  );
  return (
    <button onClick={(ev) => { ev.stopPropagation(); onOpen(t); }} className={`w-full rounded-lg bg-accent-soft text-left text-accent ${compact ? 'px-1.5 py-0 text-[12px] leading-5' : 'px-2 py-1.5 text-[12.5px]'}`}>
      <div className="flex items-center gap-1.5 font-medium"><Bell size={11} className="shrink-0" /><span className="truncate">{compact ? t.title : `还剩 ${dayDiff(t.ddl) - dayDiff(e.r.day)} 天`}</span></div>
      {!compact ? <div className="mt-0.5 truncate text-[11.5px] opacity-80">{t.title}</div> : null}
    </button>
  );
}

export function PlanView({ todos, onOpen, onToggle, onNew, focusDay }) {
  const [mode, setMode] = useState('week');
  const [anchor, setAnchor] = useState(focusDay || todayYmd());
  useEffect(() => { if (focusDay) setAnchor(focusDay); }, [focusDay]);
  const [showDone, setShowDone] = useState(false);
  const events = useMemo(() => eventsByDay(todos), [todos]);
  const today = todayYmd();
  const a = parseYmd(anchor);
  const weekStart = addDays(anchor, -((a.getDay() + 6) % 7));
  let days, title;
  if (mode === 'week') {
    days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const e = parseYmd(days[6]);
    title = `${a.getMonth() + 1} 月 ${parseYmd(days[0]).getDate()} 日 – ${e.getMonth() !== parseYmd(days[0]).getMonth() ? e.getMonth() + 1 + ' 月 ' : ''}${e.getDate()} 日`;
  } else {
    const first = new Date(a.getFullYear(), a.getMonth(), 1);
    const start = addDays(ymd(first), -((first.getDay() + 6) % 7));
    days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
    title = `${a.getFullYear()} 年 ${a.getMonth() + 1} 月`;
  }
  const shift = (n) => setAnchor(mode === 'week' ? addDays(anchor, 7 * n) : ymd(new Date(a.getFullYear(), a.getMonth() + n, 1)));
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done).sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0));

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-2">
      <div className="flex w-[264px] shrink-0 flex-col pl-2">
        <div className="flex items-center px-1 pb-2 pt-1">
          <span className="text-[15px] font-semibold">待办</span>
          <span className="muted ml-2 text-[13px]">{open.length ? `${open.length} 项` : ''}</span>
          <span className="flex-1" />
          <button className="btn btn-ghost h-7 px-2 text-[13px] text-accent" onClick={() => onNew()}><Plus size={15} />新建</button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-1">
          {GROUPS.map(([name, fn]) => {
            const list = sortTodos(open.filter(fn));
            if (!list.length) return null;
            return (
              <div key={name} className="space-y-2">
                <div className={`px-1 pt-1 text-[12px] font-semibold ${name === '逾期' ? 'text-red-500' : 'muted'}`}>{name}</div>
                {list.map((t) => <TodoCard key={t.id} t={t} onOpen={onOpen} onToggle={onToggle} />)}
              </div>
            );
          })}
          {!open.length ? <div className="muted px-2 py-6 text-center text-[13px]">没有待办，点日历上的某一天也能新建</div> : null}
          {done.length ? (
            <div className="space-y-2">
              <button className="muted px-1 pt-2 text-[12px] font-semibold hover:text-[var(--text)]" onClick={() => setShowDone((v) => !v)}>已完成 {done.length} 项 {showDone ? '▴' : '▾'}</button>
              {showDone ? done.slice(0, 30).map((t) => <TodoCard key={t.id} t={t} onOpen={onOpen} onToggle={onToggle} />) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
        <div className="flex h-14 shrink-0 items-center gap-2 px-4">
          <span className="text-[17px] font-semibold">{title}</span>
          <button className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(-1)}><ChevronLeft size={16} /></button>
          <button className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(1)}><ChevronRight size={16} /></button>
          <button className="btn btn-outline h-8 px-3 text-[13px]" onClick={() => setAnchor(today)}>今天</button>
          <span className="flex-1" />
          <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
            {[['week', '周'], ['month', '月']].map(([id, n]) => (
              <button key={id} onClick={() => setMode(id)} className={`flex h-7 items-center rounded-md px-3 ${mode === id ? 'bg-[var(--panel)] font-medium shadow-sm' : 'muted'}`}>{n}</button>
            ))}
          </div>
        </div>
        {mode === 'week' ? (
          <div className="grid min-h-0 flex-1 grid-cols-7 border-t hairline">
            {days.map((d) => (
              <div key={d} onClick={() => onNew({ ddl: d })} title="点空白处在这天新建待办"
                className={`group flex min-h-0 cursor-pointer flex-col gap-1.5 overflow-y-auto border-r hairline p-2 last:border-r-0 ${d === today ? 'bg-accent-soft' : ''}`}>
                <div className="mb-1 flex items-baseline gap-1.5 px-1">
                  <span className={`text-[12px] ${d === today ? 'font-semibold text-accent' : 'muted'}`}>{weekName(d)}</span>
                  <span className={`text-[20px] font-semibold ${d === today ? 'text-accent' : ''}`}>{parseYmd(d).getDate()}</span>
                  <Plus size={14} className="muted ml-auto self-center opacity-0 group-hover:opacity-100" />
                </div>
                {(events[d] || []).map((e, i) => <CalItem key={i} e={e} onOpen={onOpen} />)}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col border-t hairline">
            <div className="muted grid grid-cols-7 border-b hairline text-center text-[12px]">
              {'一二三四五六日'.split('').map((w) => <div key={w} className="py-1.5">周{w}</div>)}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
              {days.map((d) => {
                const ev = events[d] || [];
                const other = parseYmd(d).getMonth() !== a.getMonth();
                return (
                  <div key={d} onClick={() => onNew({ ddl: d })} className={`group flex min-h-0 cursor-pointer flex-col gap-0.5 overflow-hidden border-b border-r hairline p-1 [&:nth-child(7n)]:border-r-0 ${d === today ? 'bg-accent-soft' : ''}`}>
                    <div className={`flex items-center px-1 text-[12.5px] ${d === today ? 'font-semibold text-accent' : other ? 'muted opacity-60' : ''}`}>
                      {parseYmd(d).getDate()}<Plus size={12} className="muted ml-auto opacity-0 group-hover:opacity-100" />
                    </div>
                    {ev.slice(0, 3).map((e, i) => <CalItem key={i} e={e} onOpen={onOpen} compact />)}
                    {ev.length > 3 ? <div className="muted px-1 text-[11.5px]">还有 {ev.length - 3} 项</div> : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export { newTodo };
