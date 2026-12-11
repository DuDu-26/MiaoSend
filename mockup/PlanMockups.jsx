// 待办 / 日历 分开后的方案图 + 新日期选择器 + 安卓竖屏（只用来出图）
import {
  Bell, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, Diamond, Flag, History, Inbox, ListTodo,
  Mail, Maximize2, MoreHorizontal, Paperclip, PenLine, Plus, Search, Send, Settings, Sun, AlertCircle, CalendarRange,
  Hand, X, Trash2, Minus, Clock, Pencil, CalendarClock,
} from 'lucide-react';

/* ---------------- 假数据（今天 = 2026-12-11 周五） ---------------- */
const TODAY = '2026-12-11';
const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diff = (s) => Math.round((pd(s) - pd(TODAY)) / 86400000);
const md = (s) => `${pd(s).getMonth() + 1}月${pd(s).getDate()}日`;
const wk = (s) => '周' + '日一二三四五六'[pd(s).getDay()];

const TODOS = [
  { id: 1, s: '发票', title: '补交差旅住宿发票', ddl: '2026-12-09', from: '财务部', nodes: [] },
  { id: 2, s: '预算材料', title: '报送 2027 年度预算材料', ddl: '2026-12-11', from: '综合管理部', remind: [3, 2],
    nodes: [{ t: '收集数据', d: '2026-12-08', done: 1 }, { t: '部门审核', d: '2026-12-10', done: 1 }, { t: '报送', d: '2026-12-11' }],
    note: '模板用今年新版，报送前给王主任过目' },
  { id: 3, s: '个人总结', title: '提交年度个人总结', ddl: '2026-12-14', from: '人力资源部', nodes: [], remind: [2, 3] },
  { id: 4, s: '可研报告', title: '可研报告专家意见逐条回复', ddl: '2026-12-15', from: '项目管理部',
    nodes: [{ t: '分工', d: '2026-12-11', done: 1 }, { t: '初稿', d: '2026-12-13' }, { t: '汇总', d: '2026-12-14' }, { t: '反馈', d: '2026-12-15' }] },
  { id: 5, s: '设计图纸', title: '设计图纸第三版复核', ddl: '2026-12-18', from: '设计一所',
    nodes: [{ t: '初看', d: '2026-12-09', done: 1 }, { t: '复核', d: '2026-12-16' }, { t: '回复', d: '2026-12-18' }] },
  { id: 6, s: '会议室', title: '整理 302 会议室借用记录', ddl: '2026-12-22', from: null, nodes: [] },
  { id: 7, s: '自查表', title: '岁末安全生产自查表', ddl: '2026-12-28', from: '综合管理部', nodes: [] },
  { id: 8, s: '公文格式', title: '学习新版公文格式要求', ddl: '', from: null, nodes: [] },
];
const DONE = [{ id: 9, s: '评审材料', title: '项目评审会议材料', ddl: '2026-12-10', from: '项目管理部', nodes: [], done: true }];

const cd = (t) => {
  if (t.done) return { text: '已完成', c: '#10b981' };
  if (!t.ddl) return { text: '未定', c: 'var(--muted)' };
  const n = diff(t.ddl);
  if (n < 0) return { text: `逾期 ${-n} 天`, c: '#ef4444' };
  if (n === 0) return { text: '今天', c: '#ef4444' };
  if (n === 1) return { text: '明天', c: '#ef4444' };
  if (n <= 3) return { text: `${n} 天`, c: '#f59e0b' };
  return { text: `${n} 天`, c: 'var(--accent)' };
};

function events() {
  const m = {};
  const push = (d, e) => (m[d] ||= []).push(e);
  for (const t of [...TODOS, ...DONE]) {
    if (t.ddl) push(t.ddl, { k: 'ddl', t });
    for (const n of t.nodes) if (n.d !== t.ddl) push(n.d, { k: 'node', t, n });
  }
  push('2026-12-12', { k: 'remind', t: TODOS[2], text: '个人总结 · 还剩 2 天' });
  push('2026-12-16', { k: 'remind', t: TODOS[4], text: '图纸复核 · 还剩 2 天' });
  return m;
}
const EV = events();

/* ---------------- 公用 ---------------- */
function QuickSend({ compact }) {
  return (
    <div className="drop-glow flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border-[1.5px] border-dashed border-[var(--accent-line)] bg-[var(--panel)] pl-3 pr-1.5 shadow-[var(--shadow)]">
      <Paperclip size={17} className="shrink-0 text-accent" />
      <span className="muted min-w-0 flex-1 truncate text-[14px] opacity-80">写点文字，或把文件拖到这里快速发送…</span>
      {!compact ? <span className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12.5px] font-medium text-accent"><Check size={13} strokeWidth={2.6} />内网文件柜</span> : null}
      <div className="mx-1 h-5 w-px bg-[var(--line-strong)]" />
      <button className="btn btn-primary h-8 px-3 text-[13px]"><Send size={14} />发送</button>
      <button className="btn btn-ghost icon-btn h-8 w-8"><Maximize2 size={15} /></button>
    </div>
  );
}

function PageTabs({ page }) {
  const tabs = [['todo', ListTodo, '待办', 7], ['cal', CalendarDays, '日历']];
  return (
    <div className="flex h-10 shrink-0 items-center rounded-xl bg-[var(--panel-2)] p-1 text-[14px]">
      {tabs.map(([id, I, n, c]) => (
        <div key={id} className={`flex h-8 items-center gap-1.5 rounded-lg px-3.5 ${page === id ? 'bg-[var(--panel)] font-semibold text-accent shadow-sm' : 'muted'}`}>
          <I size={16} />{n}{c ? <span className={`text-[12px] ${page === id ? '' : 'opacity-70'}`}>{c}</span> : null}
        </div>
      ))}
    </div>
  );
}

function Header({ page }) {
  return (
    <header className="flex h-[60px] shrink-0 items-center gap-3 pl-3 pr-3">
      <button className="btn btn-ghost h-9 gap-1 pl-1.5 pr-2.5"><ChevronLeft size={18} />主界面</button>
      <PageTabs page={page} />
      <div className="w-2" />
      <QuickSend compact />
      <div className="flex items-center gap-1">
        <button className="btn btn-ghost icon-btn h-9"><Search size={18} /></button>
        <button className="btn btn-ghost icon-btn h-9"><History size={18} /></button>
        <button className="btn btn-ghost icon-btn h-9"><Settings size={18} /></button>
      </div>
    </header>
  );
}

function Countdown({ t, big }) {
  const c = cd(t);
  return <span className={`shrink-0 rounded-md font-semibold ${big ? 'px-2.5 py-1 text-[13px]' : 'px-1.5 py-0.5 text-[12px]'}`} style={{ color: c.c, background: `color-mix(in srgb, ${c.c} 13%, transparent)` }}>{c.text}</span>;
}

function NodeDots({ nodes }) {
  if (!nodes.length) return null;
  const done = nodes.filter((n) => n.done).length;
  return (
    <span className="muted flex shrink-0 items-center gap-1.5 text-[12px]">
      <span className="flex items-center gap-[3px]">
        {nodes.map((n, i) => <span key={i} className={`h-[6px] w-[14px] rounded-full ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} />)}
      </span>
      {done}/{nodes.length}
    </span>
  );
}

/* ================= 待办页 ================= */
const SMART = [
  [Inbox, '全部', 8], [Sun, '今天', 2], [CalendarRange, '近 7 天', 5], [AlertCircle, '已逾期', 1, '#ef4444'],
  null, [Mail, '来自邮件', 6], [Hand, '手动添加', 2], null, [CheckCircle2, '已完成', 1],
];

function TodoRow({ t, sel }) {
  return (
    <div className={`flex h-[52px] items-center gap-3 rounded-xl px-3 ${sel ? 'bg-accent-soft ring-1 ring-[var(--accent-line)]' : 'hover:bg-[var(--panel-2)]'}`}>
      {t.done ? <CheckCircle2 size={19} className="shrink-0 text-emerald-500" /> : <Circle size={19} className="muted shrink-0" />}
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[14.5px] ${sel ? 'font-semibold' : 'font-medium'} ${t.done ? 'muted line-through' : ''}`}>{t.title}</div>
      </div>
      <NodeDots nodes={t.nodes} />
      <span className="muted flex w-[92px] shrink-0 items-center gap-1 truncate text-[12.5px]">
        {t.from ? <><Mail size={12} className="shrink-0" />{t.from}</> : <><Hand size={12} />手动</>}
      </span>
      <span className="muted w-[64px] shrink-0 whitespace-nowrap text-right text-[12.5px]">{t.ddl ? md(t.ddl) : ''}</span>
      <span className="flex w-[62px] shrink-0 justify-end"><Countdown t={t} /></span>
    </div>
  );
}

function Group({ name, list, red, sel }) {
  return (
    <div className="mb-3">
      <div className={`flex items-center gap-2 px-3 pb-1 text-[12.5px] font-semibold ${red ? 'text-red-500' : 'muted'}`}>{name}<span className="font-normal opacity-70">{list.length}</span></div>
      {list.map((t) => <TodoRow key={t.id} t={t} sel={t.id === sel} />)}
    </div>
  );
}

function TodoDetail({ t }) {
  return (
    <div className="panel flex w-[372px] shrink-0 flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center gap-1 px-4 pt-3">
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8"><Pencil size={15} /></button>
        <button className="btn btn-ghost icon-btn h-8 w-8"><Trash2 size={15} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-5 pb-4">
        <div className="flex items-start gap-3">
          <Circle size={22} className="muted mt-[3px] shrink-0" />
          <div className="text-[19px] font-semibold leading-snug">{t.title}</div>
        </div>
        <div className="mt-3 flex items-center gap-2 pl-[34px]">
          <Countdown t={t} big />
          <span className="muted text-[13px]">截止 {md(t.ddl)} {wk(t.ddl)}</span>
        </div>

        <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-[var(--panel-2)] px-3 py-2.5">
          <Mail size={16} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">关于报送 2027 年度预算编制材料的通知</div>
            <div className="muted text-[12px]">综合管理部 · 王建国</div>
          </div>
          <ChevronRight size={16} className="muted" />
        </div>

        <div className="mt-5 text-[13px] font-semibold">节点</div>
        <div className="relative mt-2">
          {t.nodes.map((n, i) => {
            const cur = !n.done && t.nodes.slice(0, i).every((x) => x.done);
            return (
              <div key={i} className="relative flex items-center gap-3 pb-3 last:pb-0">
                {i < t.nodes.length - 1 ? <div className={`absolute left-[9px] top-[22px] h-[calc(100%-18px)] w-[2px] rounded ${n.done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} /> : null}
                <span className={`z-10 flex size-[20px] shrink-0 items-center justify-center rounded-full border-2 ${n.done ? 'border-accent bg-accent' : cur ? 'border-accent bg-[var(--panel)]' : 'border-[var(--line-strong)] bg-[var(--panel)]'}`}>
                  {n.done ? <Check size={12} strokeWidth={3.5} className="text-white" /> : cur ? <span className="size-[8px] rounded-full bg-accent" /> : null}
                </span>
                <span className={`flex-1 text-[14px] ${n.done ? 'muted line-through' : cur ? 'font-semibold' : ''}`}>{n.t}</span>
                <span className={`text-[12.5px] ${cur ? 'font-medium text-red-500' : 'muted'}`}>{n.d === TODAY ? '今天' : md(n.d)}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center text-[13px] font-semibold">提醒<span className="muted ml-2 font-normal">3 次 · 提前 2 天</span></div>
        <div className="mt-2 space-y-1.5">
          {[['12月9日 09:00', 1], ['12月10日 14:00', 1], ['今天 09:00', 1], ['今天 16:30', 0]].map(([w, past], i) => (
            <div key={i} className={`flex items-center gap-2 text-[13px] ${past ? 'muted' : ''}`}>
              <Bell size={13} className={past ? '' : 'text-accent'} />
              <span className={past ? 'line-through opacity-70' : 'font-medium'}>{w}</span>
              {!past ? <span className="ml-auto rounded-md bg-accent-soft px-1.5 text-[12px] text-accent">下一次</span> : null}
            </div>
          ))}
        </div>

        <div className="mt-5 text-[13px] font-semibold">备注</div>
        <div className="mt-1.5 rounded-xl bg-[var(--panel-2)] px-3 py-2 text-[13.5px] leading-relaxed">{t.note}</div>
      </div>
      <div className="hairline flex gap-2 border-t px-4 py-3">
        <button className="btn btn-outline flex-1"><Clock size={15} />推迟一天</button>
        <button className="btn btn-primary flex-1"><Check size={16} />完成</button>
      </div>
    </div>
  );
}

function TodoPage() {
  const g = (f) => TODOS.filter(f);
  return (
    <>
      <Header page="todo" />
      <div className="flex min-h-0 flex-1 gap-2 pb-2 pl-2 pr-2">
        <div className="flex w-[184px] shrink-0 flex-col pb-2">
          <button className="btn btn-primary mb-3 h-10 w-full rounded-xl"><Plus size={17} />新建待办</button>
          {SMART.map((s, i) => s ? ((I) => (
            <div key={i} className={`flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[14px] ${i === 0 ? 'bg-accent-soft font-semibold text-accent' : ''}`}>
              <I size={17} style={s[3] ? { color: s[3] } : undefined} /><span className="flex-1">{s[1]}</span>
              <span className={`text-[12px] ${i === 0 ? 'text-accent' : 'muted'}`} style={s[3] ? { color: s[3], fontWeight: 600 } : undefined}>{s[2]}</span>
            </div>
          ))(s[0]) : <div key={i} className="hairline mx-3 my-2 border-t" />)}
        </div>
        <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center gap-3 px-5 pb-3 pt-4">
            <span className="text-[18px] font-semibold">全部待办</span>
            <span className="muted text-[13px]">8 项</span>
            <span className="flex-1" />
            <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
              {['按日期', '按来源'].map((n, i) => <span key={n} className={`flex h-7 items-center rounded-md px-3 ${i === 0 ? 'bg-[var(--panel)] font-medium shadow-sm' : 'muted'}`}>{n}</span>)}
            </div>
          </div>
          <div className="mx-4 mb-3 flex h-11 items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[var(--accent-line)] px-3.5">
            <Plus size={17} className="text-accent" />
            <span className="muted flex-1 text-[14px] opacity-80">添加待办，如“周三前交总结”，回车保存</span>
            <span className="flex items-center gap-1 rounded-md bg-[var(--panel-2)] px-2 py-0.5 text-[12px] muted"><CalendarDays size={12} />日期</span>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden px-2">
            <Group name="已逾期" red list={g((t) => t.ddl && diff(t.ddl) < 0)} />
            <Group name="今天" list={g((t) => t.ddl === TODAY)} sel={2} />
            <Group name="接下来 7 天" list={g((t) => t.ddl && diff(t.ddl) > 0 && diff(t.ddl) <= 7)} />
            <Group name="以后" list={g((t) => t.ddl && diff(t.ddl) > 7)} />
            <Group name="未定日期" list={g((t) => !t.ddl)} />
          </div>
        </div>
        <TodoDetail t={TODOS[1]} />
      </div>
    </>
  );
}

/* ================= 日历页 ================= */
function Chip({ e, big }) {
  const { t } = e;
  if (e.k === 'ddl') {
    const c = cd(t).c;
    return (
      <div className={`flex ${big ? "items-start leading-snug" : "items-center truncate"} gap-1 rounded-md ${big ? 'px-2 py-1.5 text-[13px]' : 'px-1.5 text-[12px] leading-[20px]'}`} style={{ background: `color-mix(in srgb, ${c} 13%, var(--panel))`, borderLeft: `3px solid ${c}` }}>
        {t.done ? <Check size={11} className="mt-[3px] shrink-0 text-emerald-500" /> : null}
        <span className={`${big ? "" : "truncate"} font-medium ${t.done ? 'muted line-through' : ''}`}>{t.title}</span>
      </div>
    );
  }
  if (e.k === 'node') return (
    <div className={`flex ${big ? "items-start leading-snug" : "items-center truncate"} gap-1 rounded-md border border-dashed border-[var(--accent-line)] ${big ? 'px-2 py-1 text-[13px]' : 'px-1.5 text-[12px] leading-[18px]'} ${e.n.done ? 'muted' : ''}`}>
      <Diamond size={10} className="shrink-0 text-accent" fill={e.n.done ? 'currentColor' : 'none'} /><span className={`${big ? '' : 'truncate'} ${e.n.done ? 'line-through' : ''}`}>{e.n.t} · {e.t.s}</span>
    </div>
  );
  return (
    <div className={`flex ${big ? "items-start leading-snug" : "items-center truncate"} gap-1 rounded-md bg-accent-soft text-accent ${big ? 'px-2 py-1 text-[13px]' : 'px-1.5 text-[12px] leading-[20px]'}`}>
      <Bell size={10} className="shrink-0" /><span className={big ? "" : "truncate"}>{e.text}</span>
    </div>
  );
}

function Agenda() {
  const today = EV[TODAY] || [];
  const next = [1, 2, 3, 4].map((n) => add(TODAY, n)).filter((d) => EV[d]);
  return (
    <div className="panel flex w-[300px] shrink-0 flex-col overflow-hidden rounded-2xl">
      <div className="px-5 pb-3 pt-4">
        <div className="flex items-baseline gap-2">
          <span className="text-[34px] font-semibold leading-none text-accent">11</span>
          <div>
            <div className="text-[14px] font-semibold">12 月 · 周五</div>
            <div className="muted text-[12px]">今天 · 3 件事</div>
          </div>
          <span className="flex-1" />
          <button className="btn btn-ghost icon-btn h-8 w-8 text-accent"><Plus size={18} /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-hidden px-4">
        <div className="space-y-2">
          <div className="flex items-start gap-3 rounded-xl px-3 py-2.5" style={{ background: 'color-mix(in srgb, #ef4444 9%, var(--panel))' }}>
            <Flag size={15} className="mt-0.5 shrink-0 text-red-500" />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-red-500">今天截止</div>
              <div className="text-[14px] font-medium">报送 2027 年度预算材料</div>
              <div className="muted mt-1 flex items-center gap-1.5 text-[12px]"><span className="flex gap-[3px]"><i className="h-[5px] w-[12px] rounded-full bg-accent" /><i className="h-[5px] w-[12px] rounded-full bg-accent" /><i className="h-[5px] w-[12px] rounded-full bg-[var(--line-strong)]" /></span>还差「报送」</div>
            </div>
            <Circle size={18} className="muted shrink-0" />
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-[var(--accent-line)] px-3 py-2.5">
            <Diamond size={14} className="mt-0.5 shrink-0 text-accent" fill="currentColor" />
            <div className="min-w-0 flex-1">
              <div className="muted text-[12px]">节点 · 已完成</div>
              <div className="muted text-[14px] line-through">分工</div>
              <div className="muted mt-0.5 truncate text-[12px]">可研报告专家意见逐条回复</div>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-accent-soft px-3 py-2.5 text-accent">
            <Bell size={14} className="shrink-0" />
            <div className="flex-1 text-[13px]"><span className="font-semibold">16:30</span> 提醒 · 预算材料</div>
          </div>
        </div>
        <div>
          <div className="muted mb-2 px-1 text-[12.5px] font-semibold">接下来</div>
          <div className="space-y-2.5">
            {next.map((d) => (
              <div key={d} className="flex gap-3 px-1">
                <div className="w-[38px] shrink-0 text-center">
                  <div className="muted text-[11.5px]">{wk(d)}</div>
                  <div className="text-[17px] font-semibold leading-tight">{pd(d).getDate()}</div>
                </div>
                <div className="min-w-0 flex-1 space-y-1 pt-0.5">{EV[d].map((e, i) => <Chip key={i} e={e} />)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function CalToolbar({ title, mode }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-2 px-4">
      <span className="text-[18px] font-semibold">{title}</span>
      <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronLeft size={16} /></button>
      <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronRight size={16} /></button>
      <button className="btn btn-outline h-8 px-3 text-[13px]">今天</button>
      <span className="flex-1" />
      <div className="muted mr-3 flex items-center gap-3.5 text-[12.5px]">
        <span className="flex items-center gap-1"><i className="h-3 w-[3px] rounded bg-accent" />截止</span>
        <span className="flex items-center gap-1"><Diamond size={11} className="text-accent" />节点</span>
        <span className="flex items-center gap-1"><Bell size={11} className="text-accent" />提醒</span>
      </div>
      <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
        {[['month', '月'], ['week', '周']].map(([id, n]) => <span key={id} className={`flex h-7 items-center rounded-md px-3.5 ${mode === id ? 'bg-[var(--panel)] font-medium shadow-sm' : 'muted'}`}>{n}</span>)}
      </div>
    </div>
  );
}

function MonthGrid() {
  const start = '2026-11-30';
  const days = Array.from({ length: 35 }, (_, i) => add(start, i));
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t hairline">
      <div className="muted grid grid-cols-7 border-b hairline text-center text-[12.5px]">
        {'一二三四五六日'.split('').map((w, i) => <div key={w} className={`py-2 ${i >= 5 ? 'opacity-70' : ''}`}>周{w}</div>)}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-5">
        {days.map((d, i) => {
          const ev = EV[d] || [];
          const other = pd(d).getMonth() !== 11;
          const isT = d === TODAY;
          return (
            <div key={d} className={`flex min-h-0 flex-col gap-[3px] overflow-hidden border-b border-r hairline p-1.5 [&:nth-child(7n)]:border-r-0 ${i % 7 >= 5 ? 'bg-[color-mix(in_srgb,var(--panel-2)_45%,transparent)]' : ''} ${isT ? '!bg-accent-soft' : ''}`}>
              <div className="flex items-center px-0.5 pb-0.5">
                <span className={`flex size-[24px] items-center justify-center rounded-full text-[13px] ${isT ? 'bg-accent font-semibold text-white' : other ? 'muted opacity-50' : 'font-medium'}`}>{pd(d).getDate()}</span>
              </div>
              {ev.slice(0, 3).map((e, j) => <Chip key={j} e={e} />)}
              {ev.length > 3 ? <div className="muted px-1 text-[11.5px]">+{ev.length - 3}</div> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CalPage() {
  return (
    <>
      <Header page="cal" />
      <div className="flex min-h-0 flex-1 gap-2 pb-2 pl-2 pr-2">
        <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
          <CalToolbar title="2026 年 12 月" mode="month" />
          <MonthGrid />
        </div>
        <Agenda />
      </div>
    </>
  );
}

function CalWeekPage() {
  const days = Array.from({ length: 7 }, (_, i) => add('2026-12-07', i));
  return (
    <>
      <Header page="cal" />
      <div className="flex min-h-0 flex-1 gap-2 pb-2 pl-2 pr-2">
        <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
          <CalToolbar title="12 月 7 日 – 13 日" mode="week" />
          <div className="grid min-h-0 flex-1 grid-cols-7 border-t hairline">
            {days.map((d) => (
              <div key={d} className={`flex flex-col gap-1.5 border-r hairline p-2 last:border-r-0 ${d === TODAY ? 'bg-accent-soft' : ''}`}>
                <div className="mb-1 flex items-baseline gap-1.5 px-1">
                  <span className={`text-[12px] ${d === TODAY ? 'font-semibold text-accent' : 'muted'}`}>{wk(d)}</span>
                  <span className={`text-[21px] font-semibold ${d === TODAY ? 'text-accent' : ''}`}>{pd(d).getDate()}</span>
                </div>
                {(EV[d] || []).map((e, i) => <Chip key={i} e={e} big />)}
              </div>
            ))}
          </div>
        </div>
        <Agenda />
      </div>
    </>
  );
}

/* ================= 新日期选择器 ================= */
function Picker({ value, mobile }) {
  const start = '2026-11-30';
  const days = Array.from({ length: 35 }, (_, i) => add(start, i));
  const busy = Object.fromEntries(Object.entries(EV).map(([d, e]) => [d, e.length]));
  const chips = [['今天', TODAY], ['明天', add(TODAY, 1)], ['下周一', '2026-12-14'], ['下周五', '2026-12-18'], ['月底', '2026-12-31']];
  return (
    <div className={mobile ? '' : 'rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[0_12px_40px_-12px_rgb(15_23_42/.25)]'}>
      <div className="mb-3 flex flex-wrap gap-2">
        {chips.map(([n, d]) => (
          <span key={n} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${d === value ? 'bg-accent font-medium text-white' : 'bg-[var(--panel-2)]'}`}>
            {n}<span className={d === value ? 'opacity-80' : 'muted'}>{md(d).replace('12月', '')}</span>
          </span>
        ))}
      </div>
      <div className="mb-1 flex items-center px-1">
        <span className="text-[16px] font-semibold">2026 年 12 月</span>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronLeft size={17} /></button>
        <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronRight size={17} /></button>
      </div>
      <div className="muted grid grid-cols-7 text-center text-[12.5px]">
        {'一二三四五六日'.split('').map((w) => <div key={w} className="py-1.5">{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {days.map((d) => {
          const other = pd(d).getMonth() !== 11;
          const past = d < TODAY;
          const sel = d === value;
          const isT = d === TODAY;
          return (
            <div key={d} className={`flex ${mobile ? 'h-[46px]' : 'h-[44px]'} flex-col items-center justify-center`}>
              <span className={`flex ${mobile ? 'size-[40px]' : 'size-[38px]'} items-center justify-center rounded-xl text-[14.5px] ${sel ? 'bg-accent font-semibold text-white shadow-[0_4px_12px_-4px_var(--accent)]' : isT ? 'font-semibold text-accent ring-1 ring-inset ring-[var(--accent-line)]' : other || past ? 'muted opacity-45' : ''}`}>{pd(d).getDate()}</span>
              <span className="mt-[2px] flex h-[4px] gap-[2px]">
                {Array.from({ length: Math.min(busy[d] || 0, 3) }).map((_, i) => <i key={i} className={`size-[4px] rounded-full ${sel ? 'bg-accent' : 'bg-[var(--muted)] opacity-60'}`} />)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center border-t hairline pt-3">
        <span className="text-[13.5px]"><b className="font-semibold">{md(value)} {wk(value)}</b><span className="muted"> · 还有 {diff(value)} 天 · 当天已有 2 件事</span></span>
        <span className="flex-1" />
        <button className="btn btn-ghost h-8 px-3 text-[13px]">清除</button>
      </div>
    </div>
  );
}

function PickerPage() {
  return (
    <div className="relative h-full">
      <div className="pointer-events-none flex h-full flex-col opacity-100"><TodoPage /></div>
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="panel w-[560px] rounded-2xl shadow-2xl">
          <div className="flex items-center justify-between px-5 pb-3 pt-4">
            <span className="text-[17px] font-semibold">新建待办</span>
            <X size={17} className="muted" />
          </div>
          <div className="space-y-4 px-5 pb-4">
            <div>
              <div className="mb-1.5 text-[13px] font-medium text-[var(--muted)]">事项</div>
              <div className="field flex items-center">岁末安全生产自查表</div>
            </div>
            <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2.5">
              <div>
                <div className="mb-1.5 text-[13px] font-medium text-[var(--muted)]">截止日期</div>
                <div className="field flex items-center gap-2 !border-accent !bg-[var(--panel)] shadow-[0_0_0_3px_var(--accent-soft)]"><CalendarDays size={16} className="text-accent" />12月18日 周五<span className="muted ml-auto text-[12.5px]">7 天后</span></div>
              </div>
              <div><div className="mb-1.5 text-[13px] font-medium text-[var(--muted)]">提醒</div><Stepper v={2} u="次" /></div>
              <div><div className="mb-1.5 text-[13px] font-medium text-[var(--muted)]">提前</div><Stepper v={1} u="天" /></div>
            </div>
            <Picker value="2026-12-18" />
          </div>
          <div className="hairline flex items-center justify-end gap-2 border-t px-5 py-3">
            <button className="btn btn-outline">取消</button>
            <button className="btn btn-primary min-w-[88px]">保存</button>
          </div>
        </div>
      </div>
    </div>
  );
}
function Stepper({ v, u }) {
  return (
    <div className="flex h-[38px] items-center rounded-[10px] bg-[var(--panel-2)] px-1">
      <span className="flex size-7 items-center justify-center muted"><Minus size={14} /></span>
      <span className="min-w-[44px] text-center text-[14px]"><b>{v}</b> {u}</span>
      <span className="flex size-7 items-center justify-center muted"><Plus size={14} /></span>
    </div>
  );
}

/* ================= 安卓竖屏 ================= */
function Phone({ children, label }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-[820px] w-[380px] overflow-hidden rounded-[44px] border-[10px] border-[#1b1c22] bg-[var(--bg)] shadow-2xl">
        <div className="flex h-[34px] items-center justify-between px-7 pt-1 text-[13px] font-semibold"><span>9:41</span><span className="absolute left-1/2 top-[9px] h-[20px] w-[20px] -translate-x-1/2 rounded-full bg-[#1b1c22]" /><span>5G ▮</span></div>
        <div className="flex h-[calc(100%-34px)] flex-col">{children}</div>
      </div>
      <div className="muted text-[15px] font-medium">{label}</div>
    </div>
  );
}
function BottomNav({ on }) {
  const items = [['mail', Inbox, '邮件'], ['todo', ListTodo, '待办'], ['cal', CalendarDays, '日历'], ['send', Send, '发送']];
  return (
    <div className="flex h-[64px] shrink-0 items-start justify-around border-t hairline bg-[var(--panel)] pt-2">
      {items.map(([id, I, n]) => (
        <div key={id} className={`flex flex-col items-center gap-0.5 text-[11.5px] ${on === id ? 'font-semibold text-accent' : 'muted'}`}>
          <span className={`flex h-7 w-14 items-center justify-center rounded-full ${on === id ? 'bg-accent-soft' : ''}`}><I size={19} /></span>{n}
        </div>
      ))}
    </div>
  );
}
function MTodo() {
  const rows = [TODOS[0], TODOS[1], TODOS[2], TODOS[3], TODOS[4], TODOS[5]];
  return (
    <>
      <div className="flex items-center px-5 pb-2 pt-2"><span className="text-[24px] font-bold">待办</span><span className="flex-1" /><Search size={20} className="muted" /></div>
      <div className="flex gap-2 overflow-hidden px-5 pb-3">
        {['全部 8', '今天 2', '近 7 天 5', '逾期 1', '来自邮件'].map((n, i) => <span key={n} className={`flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] ${i === 0 ? 'bg-accent font-medium text-white' : 'bg-[var(--panel)] border border-[var(--line)]'}`}>{n}</span>)}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-hidden px-4">
        {rows.map((t, i) => (
          <div key={t.id}>
            {i === 0 ? <div className="px-1 pb-1.5 text-[12.5px] font-semibold text-red-500">已逾期</div> : i === 1 ? <div className="muted px-1 pb-1.5 pt-1 text-[12.5px] font-semibold">今天</div> : i === 2 ? <div className="muted px-1 pb-1.5 pt-1 text-[12.5px] font-semibold">接下来 7 天</div> : null}
            <div className="panel flex items-center gap-3 rounded-2xl px-3.5 py-3">
              <Circle size={20} className="muted shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium">{t.title}</div>
                <div className="muted mt-0.5 flex items-center gap-2 text-[12px]">{t.from ? <><Mail size={11} />{t.from}</> : '手动'}{t.nodes.length ? <NodeDots nodes={t.nodes} /> : null}</div>
              </div>
              <Countdown t={t} />
            </div>
          </div>
        ))}
      </div>
      <div className="absolute bottom-[80px] right-5 flex size-14 items-center justify-center rounded-2xl bg-accent text-white shadow-[0_8px_24px_-6px_var(--accent)]"><Plus size={26} /></div>
      <BottomNav on="todo" />
    </>
  );
}
function MCal() {
  const start = '2026-11-30';
  const days = Array.from({ length: 35 }, (_, i) => add(start, i));
  return (
    <>
      <div className="flex items-center px-5 pb-1 pt-2"><span className="text-[24px] font-bold">12 月</span><span className="muted ml-2 mt-1.5 text-[14px]">2026</span><span className="flex-1" />
        <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]"><span className="flex h-7 items-center rounded-md bg-[var(--panel)] px-3 font-medium shadow-sm">月</span><span className="muted px-3">周</span></div>
      </div>
      <div className="px-3">
        <div className="muted grid grid-cols-7 text-center text-[12px]">{'一二三四五六日'.split('').map((w) => <div key={w} className="py-1.5">{w}</div>)}</div>
        <div className="grid grid-cols-7 text-center">
          {days.map((d) => {
            const ev = EV[d] || [];
            const isT = d === TODAY;
            const other = pd(d).getMonth() !== 11;
            return (
              <div key={d} className="flex h-[46px] flex-col items-center justify-center">
                <span className={`flex size-[32px] items-center justify-center rounded-full text-[14.5px] ${isT ? 'bg-accent font-semibold text-white' : other ? 'muted opacity-45' : ''}`}>{pd(d).getDate()}</span>
                <span className="mt-[2px] flex h-[5px] gap-[2px]">{ev.slice(0, 3).map((e, i) => <i key={i} className="size-[5px] rounded-full" style={{ background: e.k === 'ddl' ? cd(e.t).c : 'var(--accent-line)' }} />)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mx-auto my-1.5 h-1 w-10 rounded-full bg-[var(--line-strong)]" />
      <div className="min-h-0 flex-1 overflow-hidden rounded-t-3xl bg-[var(--panel)] px-4 pt-4">
        <div className="mb-3 flex items-baseline gap-2 px-1"><span className="text-[16px] font-semibold">12 月 11 日 周五</span><span className="muted text-[13px]">今天 · 3 件事</span><span className="flex-1" /><Plus size={20} className="text-accent" /></div>
        <div className="space-y-2">
          <Chip e={{ k: 'ddl', t: TODOS[1] }} big />
          <Chip e={{ k: 'node', t: TODOS[3], n: TODOS[3].nodes[0] }} big />
          <div className="flex items-center gap-1.5 rounded-md bg-accent-soft px-2 py-1.5 text-[13px] text-accent"><Bell size={11} /><b>16:30</b> 提醒 · 预算材料</div>
        </div>
        <div className="muted mb-2 mt-4 px-1 text-[12.5px] font-semibold">接下来</div>
        <div className="space-y-2">
          {['2026-12-12', '2026-12-13', '2026-12-14'].map((d) => (
            <div key={d} className="flex gap-3 px-1">
              <div className="w-[34px] shrink-0 text-center"><div className="muted text-[11px]">{wk(d)}</div><div className="text-[16px] font-semibold leading-tight">{pd(d).getDate()}</div></div>
              <div className="min-w-0 flex-1 space-y-1 pt-0.5">{EV[d].map((e, i) => <Chip key={i} e={e} />)}</div>
            </div>
          ))}
        </div>
      </div>
      <BottomNav on="cal" />
    </>
  );
}
function MPicker() {
  return (
    <>
      <div className="pointer-events-none flex min-h-0 flex-1 flex-col opacity-40"><div className="px-5 pt-2 text-[24px] font-bold">待办</div></div>
      <div className="absolute inset-0 top-[34px] bg-black/35" />
      <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] bg-[var(--panel)] px-4 pb-6 pt-2">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line-strong)]" />
        <div className="mb-3 flex items-center px-1"><span className="text-[17px] font-semibold">截止日期</span><span className="flex-1" /><span className="text-[15px] font-semibold text-accent">完成</span></div>
        <Picker value="2026-12-18" mobile />
      </div>
    </>
  );
}
function AndroidPage() {
  return (
    <div className="flex h-full items-center justify-center gap-14 bg-[var(--bg)]">
      <Phone label="待办"><MTodo /></Phone>
      <Phone label="日历"><MCal /></Phone>
      <Phone label="选日期（底部弹出）"><MPicker /></Phone>
    </div>
  );
}

export default function PlanMockups({ v }) {
  const P = { todo: TodoPage, cal: CalPage, week: CalWeekPage, picker: PickerPage, android: AndroidPage }[v] || TodoPage;
  return <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)]"><P /></div>;
}
