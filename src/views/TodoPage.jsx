// 待办页：左边智能清单，中间分组列表（顶部快速添加），右边详情
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import {
  AlertCircle, Bell, Download, CalendarDays, CalendarRange, Check, CheckCircle2, ChevronRight, Circle, Clock, Hand, Inbox, ListTodo, Mail,
  Pencil, Plus, RotateCcw, Sun, Trash2,
} from 'lucide-react';
import { DatePanel } from '../components/DatePicker.jsx';
import ExportDialog from '../components/ExportDialog.jsx';
import {
  addDays, countdown, dayDiff, eventsByDay, fmtWhen, newTodo, parseQuick, reminders, shortDate, SMART, todayYmd, weekName,
} from '../todo/todos.js';

const SMART_ICON = { all: Inbox, today: Sun, '7d': CalendarRange, overdue: AlertCircle, mail: Mail, manual: Hand, done: CheckCircle2 };

export function Countdown({ t, big }) {
  const c = countdown(t);
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-md font-semibold ${big ? 'px-2.5 py-1 text-[13px]' : 'px-1.5 py-0.5 text-[12px]'}`}
      style={{ color: c.color, background: `color-mix(in srgb, ${c.color} 13%, transparent)` }}>{c.text === '无截止' ? '未定' : c.text}</span>
  );
}

export function NodeDots({ nodes }) {
  if (!nodes?.length) return null;
  const done = nodes.filter((n) => n.done).length;
  return (
    <span className="muted flex shrink-0 items-center gap-1.5 text-[12px]">
      <span className="flex items-center gap-[3px]">
        {[...nodes].sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map((n) => <span key={n.id} className={`h-[6px] w-[14px] rounded-full ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} />)}
      </span>
      {done}/{nodes.length}
    </span>
  );
}

const sortTodos = (list) => [...list].sort((a, b) => (a.done - b.done) || (a.ddl || '9999').localeCompare(b.ddl || '9999') || b.createdAt - a.createdAt);

function groupByDate(list) {
  const g = [
    ['已逾期', (t) => t.ddl && dayDiff(t.ddl) < 0, true],
    ['今天', (t) => t.ddl && dayDiff(t.ddl) === 0],
    ['接下来 7 天', (t) => t.ddl && dayDiff(t.ddl) > 0 && dayDiff(t.ddl) <= 7],
    ['以后', (t) => t.ddl && dayDiff(t.ddl) > 7],
    ['未定日期', (t) => !t.ddl],
  ];
  return g.map(([name, fn, red]) => ({ name, red, list: sortTodos(list.filter(fn)) })).filter((x) => x.list.length);
}
function groupBySource(list) {
  const m = new Map();
  for (const t of sortTodos(list)) {
    const k = t.mail ? t.mail.from || '邮件' : '手动添加';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(t);
  }
  return [...m.entries()].sort((a, b) => (a[0] === '手动添加') - (b[0] === '手动添加')).map(([name, list]) => ({ name, list }));
}

function TodoRow({ t, sel, onSelect, onToggle, narrow }) {
  return (
    <motion.div layout="position" onClick={() => onSelect(t)}
      className={`group flex cursor-pointer items-center gap-3 rounded-xl px-3 ${narrow ? 'panel mb-2 py-3' : 'h-[50px]'} ${sel ? 'bg-accent-soft ring-1 ring-[var(--accent-line)]' : narrow ? '' : 'hover:bg-[var(--panel-2)]'}`}>
      <button className="shrink-0" title={t.done ? '标为未完成' : '完成'} onClick={(e) => { e.stopPropagation(); onToggle(t.id); }}>
        {t.done ? <CheckCircle2 size={19} className="text-emerald-500" /> : <Circle size={19} className="muted hover:text-accent" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[14.5px] ${sel ? 'font-semibold' : 'font-medium'} ${t.done ? 'muted line-through' : ''}`}>{t.title || '未命名待办'}</div>
        {narrow ? (
          <div className="muted mt-0.5 flex items-center gap-2 truncate text-[12px]">
            {t.mail ? <><Mail size={11} className="shrink-0" />{t.mail.from || '邮件'}</> : '手动'}
            {t.ddl ? <span>· {shortDate(t.ddl)}</span> : null}
            <NodeDots nodes={t.nodes} />
          </div>
        ) : null}
      </div>
      {!narrow ? (
        <>
          <NodeDots nodes={t.nodes} />
          <span className="muted hidden w-[100px] shrink-0 items-center gap-1 truncate text-[12.5px] min-[1100px]:flex">
            {t.mail ? <><Mail size={12} className="shrink-0" /><span className="truncate">{t.mail.from || '邮件'}</span></> : <><Hand size={12} />手动</>}
          </span>
          <span className="muted w-[64px] shrink-0 whitespace-nowrap text-right text-[12.5px]">{t.ddl ? shortDate(t.ddl) : ''}</span>
        </>
      ) : null}
      <span className={`flex shrink-0 justify-end ${narrow ? '' : 'w-[66px]'}`}><Countdown t={t} /></span>
    </motion.div>
  );
}

/** 顶部快速添加：一句话，自动认出日期 */
function QuickAdd({ onAdd, defaults }) {
  const [text, setText] = useState('');
  const [pickOpen, setPickOpen] = useState(false);
  const [date, setDate] = useState('');
  const parsed = useMemo(() => parseQuick(text), [text]);
  const ddl = date || parsed.ddl;
  const submit = () => {
    if (!text.trim()) return;
    const title = date ? text.trim() : parsed.title;
    onAdd(newTodo({ ...defaults, title, ddl: ddl || defaults?.ddl || '' }));
    setText(''); setDate(''); setPickOpen(false);
  };
  return (
    <div className="relative mx-4 mb-3">
      <div className="flex h-11 items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[var(--accent-line)] pl-3.5 pr-1.5 transition-colors focus-within:border-solid focus-within:border-accent focus-within:bg-[var(--panel)] focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
        <Plus size={17} className="shrink-0 text-accent" />
        <input className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--muted)] placeholder:opacity-80"
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="添加待办，如“周三前交总结”，回车保存" />
        <button onClick={() => setPickOpen((v) => !v)}
          className={`flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12.5px] ${ddl ? 'bg-accent-soft font-medium text-accent' : 'muted bg-[var(--panel-2)] hover:text-[var(--text)]'}`}>
          <CalendarDays size={13} />{ddl ? `${shortDate(ddl)} ${weekName(ddl)}` : '日期'}
        </button>
      </div>
      <AnimatePresence>
        {pickOpen ? (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}
            className="absolute right-0 top-[50px] z-30 w-[380px] max-w-full rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[0_16px_48px_-12px_rgb(15_23_42/.3)]">
            <DatePanel value={ddl} onChange={(d) => { setDate(d); setPickOpen(false); }} onClear={() => { setDate(''); setPickOpen(false); }} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** 右侧详情 */
function Detail({ t, api, onEdit, onOpenMail }) {
  if (!t) {
    return (
      <div className="panel hidden w-[360px] shrink-0 flex-col items-center justify-center rounded-2xl text-center min-[980px]:flex">
        <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"><ListTodo size={22} /></div>
        <div className="muted text-[13.5px]">选一条待办查看详情</div>
      </div>
    );
  }
  const nodes = [...(t.nodes || [])].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const cur = nodes.findIndex((n) => !n.done);
  const rs = t.done ? [] : reminders(t).filter((r) => r.kind === 'ddl');
  const nextIdx = rs.findIndex((r) => r.time > Date.now());
  const postpone = () => {
    const base = t.ddl && dayDiff(t.ddl) >= 0 ? t.ddl : todayYmd();
    api.upsert({ ...t, ddl: addDays(base, 1) });
    toast.success(`已推迟到 ${shortDate(addDays(base, 1))}`);
  };
  return (
    <div className="panel hidden w-[360px] shrink-0 flex-col overflow-hidden rounded-2xl min-[980px]:flex">
      <div className="flex items-center gap-1 px-4 pt-3">
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8" title="编辑" onClick={() => onEdit(t)}><Pencil size={15} /></button>
        <button className="btn btn-ghost icon-btn h-8 w-8 hover:!text-red-500" title="删除" onClick={() => { api.remove(t.id); toast('已删除', { action: { label: '撤销', onClick: () => api.upsert(t) } }); }}><Trash2 size={15} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <div className="flex items-start gap-3">
          <button className="mt-[3px] shrink-0" onClick={() => api.toggle(t.id)}>
            {t.done ? <CheckCircle2 size={22} className="text-emerald-500" /> : <Circle size={22} className="muted hover:text-accent" />}
          </button>
          <div className={`select-text text-[19px] font-semibold leading-snug ${t.done ? 'muted line-through' : ''}`}>{t.title || '未命名待办'}</div>
        </div>
        <div className="mt-3 flex items-center gap-2 pl-[34px]">
          <Countdown t={t} big />
          <span className="muted text-[13px]">{t.ddl ? `截止 ${shortDate(t.ddl)} ${weekName(t.ddl)}` : '没有截止日期'}</span>
        </div>

        {t.mail ? (
          <button className="mt-4 flex w-full items-center gap-2.5 rounded-xl bg-[var(--panel-2)] px-3 py-2.5 text-left hover:bg-accent-soft" onClick={() => onOpenMail(t.mail)}>
            <Mail size={16} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">{t.mail.subject || '（无主题）'}</div>
              <div className="muted truncate text-[12px]">{t.mail.from}</div>
            </div>
            <ChevronRight size={16} className="muted shrink-0" />
          </button>
        ) : null}

        {nodes.length ? (
          <>
            <div className="mt-5 text-[13px] font-semibold">节点</div>
            <div className="mt-2">
              {nodes.map((n, i) => {
                const isCur = !t.done && i === cur;
                const late = !n.done && n.date && dayDiff(n.date) < 0;
                return (
                  <div key={n.id} className="relative flex items-center gap-3 pb-3 last:pb-0">
                    {i < nodes.length - 1 ? <div className={`absolute left-[9px] top-[22px] h-[calc(100%-18px)] w-[2px] rounded ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} /> : null}
                    <button onClick={() => api.toggleNode(t.id, n.id)} title={n.done ? '标为未完成' : '完成这个节点'}
                      className={`z-10 flex size-[20px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${n.done ? 'border-accent bg-accent' : isCur ? 'border-accent bg-[var(--panel)]' : 'border-[var(--line-strong)] bg-[var(--panel)] hover:border-accent'}`}>
                      {n.done ? <Check size={12} strokeWidth={3.5} className="text-white" /> : isCur ? <span className="size-[8px] rounded-full bg-accent" /> : null}
                    </button>
                    <span className={`flex-1 text-[14px] ${n.done ? 'muted line-through' : isCur ? 'font-semibold' : ''}`}>{n.title || '节点'}</span>
                    <span className={`text-[12.5px] ${late || (isCur && n.date && dayDiff(n.date) <= 0) ? 'font-medium text-red-500' : 'muted'}`}>{n.date ? (n.date === todayYmd() ? '今天' : shortDate(n.date)) : ''}</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        {t.ddl && t.remindTimes > 0 ? (
          <>
            <div className="mt-5 flex items-center text-[13px] font-semibold">提醒<span className="muted ml-2 font-normal">{t.remindTimes} 次 · 提前 {t.remindDays} 天</span></div>
            <div className="mt-2 space-y-1.5">
              {rs.map((r, i) => {
                const past = r.time <= Date.now();
                return (
                  <div key={r.key} className={`flex items-center gap-2 text-[13px] ${past ? 'muted' : ''}`}>
                    <Bell size={13} className={past ? '' : 'text-accent'} />
                    <span className={past ? 'line-through opacity-70' : 'font-medium'}>{fmtWhen(r.time).replace(`${shortDate(todayYmd())} `, '今天 ')}</span>
                    {i === nextIdx ? <span className="ml-auto rounded-md bg-accent-soft px-1.5 text-[12px] text-accent">下一次</span> : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        {t.note ? (
          <>
            <div className="mt-5 text-[13px] font-semibold">备注</div>
            <div className="mt-1.5 select-text whitespace-pre-wrap rounded-xl bg-[var(--panel-2)] px-3 py-2 text-[13.5px] leading-relaxed">{t.note}</div>
          </>
        ) : null}
      </div>
      <div className="hairline flex gap-2 border-t px-4 py-3">
        {t.done ? (
          <button className="btn btn-outline flex-1" onClick={() => api.toggle(t.id)}><RotateCcw size={15} />标为未完成</button>
        ) : (
          <>
            <button className="btn btn-outline flex-1" onClick={postpone}><Clock size={15} />推迟一天</button>
            <button className="btn btn-primary flex-1" onClick={() => api.toggle(t.id)}><Check size={16} />完成</button>
          </>
        )}
      </div>
    </div>
  );
}

export default function TodoPage({ todos, api, onEdit, onNew, onOpenMail, narrow }) {
  const [exporting, setExporting] = useState(false);
  const [smart, setSmart] = useState('all');
  const [by, setBy] = useState('date');
  const [selId, setSelId] = useState(null);
  const counts = useMemo(() => Object.fromEntries(SMART.filter(Boolean).map((s) => [s.id, todos.filter(s.fn).length])), [todos]);
  const cur = SMART.find((s) => s && s.id === smart);
  const list = todos.filter(cur.fn);
  const groups = smart === 'done'
    ? [{ name: '已完成', list: [...list].sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)) }]
    : by === 'date' ? groupByDate(list) : groupBySource(list);
  const sel = todos.find((t) => t.id === selId) || null;
  // 默认选中第一条
  const first = groups[0]?.list[0];
  useEffect(() => { if (!narrow && (!sel || !cur.fn(sel)) && first) setSelId(first.id); }, [smart, first?.id]);
  const select = (t) => (narrow ? onEdit(t) : setSelId(t.id));
  const defaults = smart === 'today' ? { ddl: todayYmd() } : {};
  const add = (t) => { api.upsert(t); setSelId(t.id); };

  const listPane = (
    <div className={`flex min-w-0 flex-1 flex-col overflow-hidden ${narrow ? '' : 'panel rounded-2xl'}`}>
      {!narrow ? (
        <div className="flex items-center gap-3 px-5 pb-3 pt-4">
          <span className="text-[18px] font-semibold">{smart === 'all' ? '全部待办' : cur.name}</span>
          <span className="muted text-[13px]">{list.length} 项</span>
          <span className="flex-1" />
          {smart !== 'done' ? (
            <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
              {[['date', '按日期'], ['source', '按来源']].map(([id, n]) => (
                <button key={id} onClick={() => setBy(id)} className={`flex h-7 items-center rounded-md px-3 ${by === id ? 'bg-[var(--panel)] font-medium shadow-sm' : 'muted'}`}>{n}</button>
              ))}
            </div>
          ) : null}
          <button className="btn btn-ghost h-8 px-2.5 text-[13px]" title="导出待办，写周报、绩效用" onClick={() => setExporting(true)}><Download size={15} />导出</button>
        </div>
      ) : null}
      {smart !== 'done' ? <QuickAdd onAdd={add} defaults={defaults} /> : null}
      <div className={`min-h-0 flex-1 overflow-y-auto pb-3 ${narrow ? 'px-3' : 'px-2'}`}>
        {groups.map((g) => (
          <div key={g.name} className="mb-3">
            <div className={`flex items-center gap-2 px-3 pb-1 text-[12.5px] font-semibold ${g.red ? 'text-red-500' : 'muted'}`}>{g.name}<span className="font-normal opacity-70">{g.list.length}</span></div>
            {g.list.map((t) => <TodoRow key={t.id} t={t} sel={!narrow && t.id === selId} onSelect={select} onToggle={api.toggle} narrow={narrow} />)}
          </div>
        ))}
        {!groups.length ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"><ListTodo size={22} /></div>
            <div className="text-[14px] font-medium">{smart === 'done' ? '还没有完成的事' : '这里没有待办'}</div>
          </div>
        ) : null}
      </div>
    </div>
  );

  if (narrow) {
    return (
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 gap-2 overflow-x-auto px-3 pb-3 pt-1">
          {SMART.filter(Boolean).map((s) => (
            <button key={s.id} onClick={() => setSmart(s.id)}
              className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] ${smart === s.id ? 'bg-accent font-medium text-white' : 'border border-[var(--line)] bg-[var(--panel)]'}`}>
              {s.name}{counts[s.id] ? <span className="opacity-75">{counts[s.id]}</span> : null}
            </button>
          ))}
        </div>
        {listPane}
        <button className="absolute bottom-4 right-4 flex size-14 items-center justify-center rounded-2xl bg-accent text-white shadow-[0_8px_24px_-6px_var(--accent)]" onClick={() => onNew(defaults)}><Plus size={26} /></button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-2">
      <div className="flex w-[184px] shrink-0 flex-col pb-2 pl-2">
        <button className="btn btn-primary mb-3 h-10 w-full rounded-xl" onClick={() => onNew(defaults)}><Plus size={17} />新建待办</button>
        {SMART.map((s, i) => {
          if (!s) return <div key={i} className="hairline mx-3 my-2 border-t" />;
          const I = SMART_ICON[s.id];
          const on = smart === s.id;
          const red = s.id === 'overdue' && counts.overdue;
          return (
            <button key={s.id} onClick={() => setSmart(s.id)}
              className={`flex h-9 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[14px] transition-colors ${on ? 'bg-accent-soft font-semibold text-accent' : 'hover:bg-[var(--panel-2)]'}`}>
              <I size={17} className={red && !on ? 'text-red-500' : ''} />
              <span className="flex-1">{s.name}</span>
              {counts[s.id] ? <span className={`text-[12px] ${on ? 'text-accent' : red ? 'font-semibold text-red-500' : 'muted'}`}>{counts[s.id]}</span> : null}
            </button>
          );
        })}
      </div>
      {listPane}
      <Detail t={sel} api={api} onEdit={onEdit} onOpenMail={onOpenMail} />
      <ExportDialog open={exporting} onOpenChange={setExporting} todos={todos} />
    </div>
  );
}

