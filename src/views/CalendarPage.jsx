// 日历页：月 / 周视图，右边是选中那天的日程和接下来几天
import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, Diamond, Flag, Mail, Plus } from 'lucide-react';
import { addDays, countdown, dayDiff, eventsByDay, parseYmd, reminders, shortDate, todayYmd, weekName, ymd } from '../todo/todos.js';

const p2 = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };

function Chip({ e, onOpen, big }) {
  const { t } = e;
  const wrap = big ? 'items-start leading-snug' : 'items-center truncate';
  const txt = big ? '' : 'truncate';
  const click = (ev) => { ev.stopPropagation(); onOpen(t); };
  if (e.kind === 'ddl') {
    const c = t.done ? '#10b981' : countdown(t).color;
    return (
      <button onClick={click} onDoubleClick={(ev) => ev.stopPropagation()} title={t.title}
        className={`flex w-full gap-1 rounded-md text-left ${wrap} ${big ? 'px-2 py-1.5 text-[13px]' : 'px-1.5 text-[12px] leading-[20px]'}`}
        style={{ background: `color-mix(in srgb, ${c} 13%, var(--panel))`, borderLeft: `3px solid ${c}` }}>
        {t.done ? <Check size={11} className={`shrink-0 text-emerald-500 ${big ? 'mt-[3px]' : ''}`} /> : null}
        <span className={`${txt} font-medium ${t.done ? 'muted line-through' : ''}`}>{t.title || '未命名待办'}</span>
      </button>
    );
  }
  if (e.kind === 'node') {
    return (
      <button onClick={click} onDoubleClick={(ev) => ev.stopPropagation()} title={`${e.n.title} · ${t.title}`}
        className={`flex w-full gap-1 rounded-md border border-dashed border-[var(--accent-line)] text-left ${wrap} ${big ? 'px-2 py-1 text-[13px]' : 'px-1.5 text-[12px] leading-[18px]'} ${e.n.done || t.done ? 'muted' : ''}`}>
        <Diamond size={10} className={`shrink-0 text-accent ${big ? 'mt-[4px]' : ''}`} fill={e.n.done ? 'currentColor' : 'none'} />
        <span className={`${txt} ${e.n.done ? 'line-through' : ''}`}>{e.n.title || '节点'} · {t.title}</span>
      </button>
    );
  }
  return (
    <button onClick={click} onDoubleClick={(ev) => ev.stopPropagation()} title={t.title}
      className={`flex w-full gap-1 rounded-md bg-accent-soft text-left text-accent ${wrap} ${big ? 'px-2 py-1 text-[13px]' : 'px-1.5 text-[12px] leading-[20px]'}`}>
      <Bell size={10} className={`shrink-0 ${big ? 'mt-[4px]' : ''}`} />
      <span className={txt}>{t.title} · 还剩 {dayDiff(t.ddl) - dayDiff(e.r.day)} 天</span>
    </button>
  );
}

/** 右侧：某天的日程 */
function Agenda({ day, todos, events, onOpen, onNew, onToggle, onPickDay, narrow }) {
  const today = todayYmd();
  const ddls = todos.filter((t) => t.ddl === day);
  const nodes = (events[day] || []).filter((e) => e.kind === 'node');
  const rems = todos.flatMap((t) => reminders(t).filter((r) => r.kind === 'ddl' && r.day === day).map((r) => ({ t, r }))).sort((x, y) => x.r.time - y.r.time);
  const count = ddls.length + nodes.length + rems.length;
  const next = [];
  for (let i = 1; i <= 14 && next.length < 5; i++) {
    const d = addDays(day, i);
    if (events[d]?.length) next.push(d);
  }
  const d = parseYmd(day);
  return (
    <div className={narrow ? 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-3xl bg-[var(--panel)] pt-1' : 'panel flex w-[300px] shrink-0 flex-col overflow-hidden rounded-2xl'}>
      <div className="flex items-center gap-2.5 px-5 pb-3 pt-4">
        <span className={`text-[34px] font-semibold leading-none ${day === today ? 'text-accent' : ''}`}>{d.getDate()}</span>
        <div>
          <div className="text-[14px] font-semibold">{d.getMonth() + 1} 月 · {weekName(day)}</div>
          <div className="muted text-[12px]">{day === today ? '今天' : dayDiff(day) === 1 ? '明天' : dayDiff(day) > 0 ? `${dayDiff(day)} 天后` : `${-dayDiff(day)} 天前`}{count ? ` · ${count} 件事` : ''}</div>
        </div>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8 text-accent" title="在这天新建待办" onClick={() => onNew({ ddl: day })}><Plus size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div className="space-y-2">
          {ddls.map((t) => {
            const c = t.done ? '#10b981' : countdown(t).color;
            const ns = t.nodes || [];
            const left = ns.filter((n) => !n.done);
            return (
              <div key={t.id} onClick={() => onOpen(t)} className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5" style={{ background: `color-mix(in srgb, ${c} 10%, var(--panel))` }}>
                <Flag size={15} className="mt-0.5 shrink-0" style={{ color: c }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-semibold" style={{ color: c }}>{t.done ? '已完成' : day === today ? '今天截止' : '截止'}</div>
                  <div className={`text-[14px] font-medium leading-snug ${t.done ? 'muted line-through' : ''}`}>{t.title || '未命名待办'}</div>
                  {t.mail ? <div className="muted mt-0.5 flex items-center gap-1 truncate text-[12px]"><Mail size={11} className="shrink-0" />{t.mail.from}</div> : null}
                  {!t.done && ns.length ? (
                    <div className="muted mt-1 flex items-center gap-1.5 text-[12px]">
                      <span className="flex gap-[3px]">{ns.map((n) => <i key={n.id} className={`h-[5px] w-[12px] rounded-full ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} />)}</span>
                      {left.length ? `还差「${left.map((n) => n.title || '节点').join('」「')}」` : '节点都完成了'}
                    </div>
                  ) : null}
                </div>
                <button className="shrink-0" onClick={(e) => { e.stopPropagation(); onToggle(t.id); }}>
                  {t.done ? <CheckCircle2 size={18} className="text-emerald-500" /> : <Circle size={18} className="muted hover:text-accent" />}
                </button>
              </div>
            );
          })}
          {nodes.map((e) => (
            <div key={e.n.id} onClick={() => onOpen(e.t)} className="flex cursor-pointer items-start gap-3 rounded-xl border border-dashed border-[var(--accent-line)] px-3 py-2.5">
              <Diamond size={14} className="mt-0.5 shrink-0 text-accent" fill={e.n.done ? 'currentColor' : 'none'} />
              <div className="min-w-0 flex-1">
                <div className="muted text-[12px]">节点{e.n.done ? ' · 已完成' : ''}</div>
                <div className={`text-[14px] ${e.n.done ? 'muted line-through' : 'font-medium'}`}>{e.n.title || '节点'}</div>
                <div className="muted mt-0.5 truncate text-[12px]">{e.t.title}</div>
              </div>
            </div>
          ))}
          {rems.map(({ t, r }) => (
            <div key={r.key} onClick={() => onOpen(t)} className={`flex cursor-pointer items-center gap-3 rounded-xl bg-accent-soft px-3 py-2.5 text-accent ${r.time < Date.now() ? 'opacity-60' : ''}`}>
              <Bell size={14} className="shrink-0" />
              <div className="min-w-0 flex-1 truncate text-[13px]"><span className="font-semibold">{hm(r.time)}</span> 提醒 · {r.kind === 'node' ? r.node.title || '节点' : t.title}</div>
            </div>
          ))}
          {!count ? (
            <button className="muted flex w-full flex-col items-center rounded-xl border border-dashed border-[var(--line-strong)] py-6 text-[13px] hover:border-[var(--accent-line)] hover:text-accent" onClick={() => onNew({ ddl: day })}>
              <Plus size={18} className="mb-1" />这天没有安排
            </button>
          ) : null}
        </div>
        {next.length ? (
          <div>
            <div className="muted mb-2 px-1 text-[12.5px] font-semibold">接下来</div>
            <div className="space-y-2.5">
              {next.map((nd) => (
                <div key={nd} className="flex gap-3 px-1">
                  <button className="w-[38px] shrink-0 text-center hover:text-accent" onClick={() => onPickDay(nd)}>
                    <div className="muted text-[11.5px]">{weekName(nd)}</div>
                    <div className="text-[17px] font-semibold leading-tight">{parseYmd(nd).getDate()}</div>
                  </button>
                  <div className="min-w-0 flex-1 space-y-1 pt-0.5">{events[nd].map((e, i) => <Chip key={i} e={e} onOpen={onOpen} />)}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function CalendarPage({ todos, focusDay, onOpen, onNew, onToggle, narrow }) {
  const today = todayYmd();
  const [mode, setMode] = useState('month');
  const [day, setDay] = useState(focusDay || today);
  const [anchor, setAnchor] = useState(focusDay || today);
  useEffect(() => { if (focusDay) { setDay(focusDay); setAnchor(focusDay); } }, [focusDay]);
  // 格子里只放截止和节点（和截止同一天的节点不重复显示），提醒放在右边当天日程里
  const events = useMemo(() => {
    const m = {};
    for (const [d, list] of Object.entries(eventsByDay(todos))) {
      const l = list.filter((e) => e.kind === 'ddl' || (e.kind === 'node' && e.n.date !== e.t.ddl));
      if (l.length) m[d] = l.sort((x, y) => (x.kind === 'ddl' ? 0 : 1) - (y.kind === 'ddl' ? 0 : 1));
    }
    return m;
  }, [todos]);
  const m = mode === 'week' && !narrow ? 'week' : 'month';
  const a = parseYmd(anchor);
  let days, title;
  if (m === 'week') {
    const ws = addDays(anchor, -((a.getDay() + 6) % 7));
    days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const s = parseYmd(days[0]), e = parseYmd(days[6]);
    title = `${s.getMonth() + 1} 月 ${s.getDate()} 日 – ${e.getMonth() !== s.getMonth() ? e.getMonth() + 1 + ' 月 ' : ''}${e.getDate()} 日`;
  } else {
    const first = new Date(a.getFullYear(), a.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    const n = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    const rows = Math.ceil((lead + n) / 7);
    const start = addDays(ymd(first), -lead);
    days = Array.from({ length: rows * 7 }, (_, i) => addDays(start, i));
    title = narrow ? `${a.getMonth() + 1} 月` : `${a.getFullYear()} 年 ${a.getMonth() + 1} 月`;
  }
  const shift = (n) => setAnchor(m === 'week' ? addDays(anchor, 7 * n) : ymd(new Date(a.getFullYear(), a.getMonth() + n, 1)));
  const goToday = () => { setAnchor(today); setDay(today); };
  const pickDay = (d) => { setDay(d); if (m === 'month' && parseYmd(d).getMonth() !== a.getMonth()) setAnchor(d); if (m === 'week' && !days.includes(d)) setAnchor(d); };
  const rows = days.length / 7;

  const toolbar = (
    <div className={`flex shrink-0 items-center gap-2 ${narrow ? 'px-4 pb-1 pt-1' : 'h-14 px-4'}`}>
      <span className={`${narrow ? 'text-[22px] font-bold' : 'text-[18px] font-semibold'}`}>{title}</span>
      {narrow ? <span className="muted mt-1 text-[13px]">{a.getFullYear()}</span> : null}
      <button className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(-1)}><ChevronLeft size={16} /></button>
      <button className="btn btn-ghost icon-btn h-8 w-8" onClick={() => shift(1)}><ChevronRight size={16} /></button>
      <button className="btn btn-outline h-8 px-3 text-[13px]" onClick={goToday}>今天</button>
      <span className="flex-1" />
      {!narrow ? (
        <>
          <div className="muted mr-3 hidden items-center gap-3.5 text-[12.5px] min-[1100px]:flex">
            <span className="flex items-center gap-1"><i className="h-3 w-[3px] rounded bg-accent" />截止</span>
            <span className="flex items-center gap-1"><Diamond size={11} className="text-accent" />节点</span>
          </div>
          <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
            {[['month', '月'], ['week', '周']].map(([id, n]) => (
              <button key={id} onClick={() => { setMode(id); setAnchor(day); }} className={`flex h-7 items-center rounded-md px-3.5 ${m === id ? 'bg-[var(--panel)] font-medium shadow-sm' : 'muted'}`}>{n}</button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );

  const agenda = <Agenda day={day} todos={todos} events={events} onOpen={onOpen} onNew={onNew} onToggle={onToggle} onPickDay={pickDay} narrow={narrow} />;

  if (narrow) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {toolbar}
        <div className="shrink-0 px-3">
          <div className="muted grid grid-cols-7 text-center text-[12px]">{'一二三四五六日'.split('').map((w) => <div key={w} className="py-1.5">{w}</div>)}</div>
          <div className="grid grid-cols-7 text-center">
            {days.map((d) => {
              const ev = (events[d] || []).slice(0, 3);
              const other = parseYmd(d).getMonth() !== a.getMonth();
              return (
                <button key={d} onClick={() => pickDay(d)} className="flex h-[46px] flex-col items-center justify-center">
                  <span className={`flex size-[32px] items-center justify-center rounded-full text-[14.5px] ${d === day ? 'bg-accent font-semibold text-white' : d === today ? 'font-semibold text-accent ring-1 ring-inset ring-[var(--accent-line)]' : other ? 'muted opacity-45' : ''}`}>{parseYmd(d).getDate()}</span>
                  <span className="mt-[2px] flex h-[5px] gap-[2px]">{ev.map((e, i) => <i key={i} className="size-[5px] rounded-full" style={{ background: e.kind === 'ddl' ? (e.t.done ? '#10b981' : countdown(e.t).color) : 'var(--accent-line)' }} />)}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mx-auto my-1.5 h-1 w-10 shrink-0 rounded-full bg-[var(--line-strong)]" />
        {agenda}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-2">
      <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
        {toolbar}
        {m === 'week' ? (
          <div className="grid min-h-0 flex-1 grid-cols-7 border-t hairline">
            {days.map((d) => (
              <div key={d} onClick={() => pickDay(d)} onDoubleClick={() => onNew({ ddl: d })} title="双击新建待办"
                className={`flex min-h-0 cursor-pointer flex-col gap-1.5 overflow-y-auto border-r hairline p-2 last:border-r-0 ${d === today ? 'bg-accent-soft' : ''} ${d === day ? 'shadow-[inset_0_0_0_2px_var(--accent-line)]' : ''}`}>
                <div className="mb-1 flex items-baseline gap-1.5 px-1">
                  <span className={`text-[12px] ${d === today ? 'font-semibold text-accent' : 'muted'}`}>{weekName(d)}</span>
                  <span className={`text-[21px] font-semibold ${d === today ? 'text-accent' : ''}`}>{parseYmd(d).getDate()}</span>
                </div>
                {(events[d] || []).map((e, i) => <Chip key={i} e={e} onOpen={onOpen} big />)}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col border-t hairline">
            <div className="muted grid grid-cols-7 border-b hairline text-center text-[12.5px]">
              {'一二三四五六日'.split('').map((w, i) => <div key={w} className={`py-2 ${i >= 5 ? 'opacity-70' : ''}`}>周{w}</div>)}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
              {days.map((d, i) => {
                const ev = events[d] || [];
                const other = parseYmd(d).getMonth() !== a.getMonth();
                const isT = d === today;
                const max = rows > 5 ? 2 : 3;
                return (
                  <div key={d} onClick={() => pickDay(d)} onDoubleClick={() => onNew({ ddl: d })}
                    className={`flex min-h-0 cursor-pointer flex-col gap-[3px] overflow-hidden border-b border-r hairline p-1.5 transition-colors [&:nth-child(7n)]:border-r-0 ${isT ? 'bg-accent-soft' : i % 7 >= 5 ? 'bg-[color-mix(in_srgb,var(--panel-2)_45%,transparent)]' : ''} ${d === day && !isT ? 'shadow-[inset_0_0_0_2px_var(--accent-line)]' : 'hover:bg-[var(--panel-2)]'}`}>
                    <div className="flex items-center px-0.5 pb-0.5">
                      <span className={`flex size-[24px] items-center justify-center rounded-full text-[13px] ${isT ? 'bg-accent font-semibold text-white' : d === day ? 'font-semibold text-accent' : other ? 'muted opacity-50' : 'font-medium'}`}>{parseYmd(d).getDate()}</span>
                    </div>
                    {ev.slice(0, max).map((e, j) => <Chip key={j} e={e} onOpen={onOpen} />)}
                    {ev.length > max ? <div className="muted px-1 text-[11.5px]">还有 {ev.length - max} 项</div> : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {agenda}
    </div>
  );
}

