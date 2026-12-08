import {
  Inbox, CalendarDays, ListTodo, Paperclip, Send, Settings, History, Reply, Forward, Flag, Bell,
  ChevronDown, ChevronLeft, ChevronRight, Search, Plus, Maximize2, CheckCircle2, Circle, Mail,
  RefreshCw, Sun, CalendarRange, Clock, Diamond, Check, X, CalendarClock, Star,
} from 'lucide-react';
import { FileBadge } from '../src/components/ui.jsx';

/* ---------------- 假数据 ---------------- */
const MAILS = [
  { from: '综合管理部', who: '王建国', subj: '关于报送 2027 年度预算编制材料的通知', snip: '各部门：根据公司年度工作安排，请于 12 月 11 日（周五）前报送本部门 2027 年度预算编制材料…', time: '09:42', unread: true, att: ['2027年度预算编制模板.xlsx', '编制说明.docx'], todo: '12月11日' },
  { from: '项目管理部', who: '张敏', subj: '【会议通知】12 月 10 日项目评审会', snip: '定于 12 月 10 日（周四）14:30 在 302 会议室召开项目评审会，请相关同志准时参加…', time: '09:15', unread: true, att: ['评审议程.pdf'] },
  { from: '信息中心', who: '信息中心', subj: '内网邮箱系统升级公告', snip: '为提升邮件系统稳定性，信息中心将于本周六 22:00 至次日 02:00 进行系统升级…', time: '08:30', unread: false, att: [] },
  { from: '设计一所', who: '刘洋', subj: '回复：设计图纸第三版修改意见', snip: '收到，第 4、7 两处已按意见修改，其余部分本周四前给出新版，届时再请您过目…', time: '昨天', unread: false, att: ['设计图纸-v3.pdf', '现场照片.jpg'], todo: '12月10日' },
  { from: '人力资源部', who: '陈静', subj: '请于本周五前提交年度个人总结', snip: '各位同事：2026 年度个人工作总结请于 12 月 11 日前提交至本部门负责人…', time: '昨天', unread: false, att: ['个人总结模板.docx'] },
  { from: '综合管理部', who: '王建国', subj: '关于做好岁末年初安全生产工作的通知', snip: '各单位：岁末年初是安全生产的关键时期，为切实做好相关工作，现将有关事项通知如下…', time: '12月6日', unread: false, att: [] },
  { from: '财务部', who: '赵丽', subj: '差旅报销单据补充材料', snip: '您 11 月提交的差旅报销单缺少住宿发票原件，请补充后交至财务部 2 楼…', time: '12月5日', unread: false, att: [], todo: '12月9日' },
  { from: '项目管理部', who: '张敏', subj: '可研报告第二轮专家意见汇总', snip: '附件为第二轮专家意见汇总表，请各专业负责人对照逐条回复，12 月 15 日前反馈…', time: '12月4日', unread: false, att: ['专家意见汇总.xlsx'], todo: '12月15日' },
];

const TODOS = [
  { title: '补交差旅住宿发票', ddl: '12月9日', left: 1, from: '财务部', nodes: [], done: 0 },
  { title: '设计图纸第三版复核', ddl: '12月10日', left: 2, from: '设计一所', nodes: ['初看', '复核', '回复'], done: 1 },
  { title: '报送 2027 年度预算材料', ddl: '12月11日', left: 3, from: '综合管理部', nodes: ['收集数据', '部门审核', '报送'], done: 1, remind: '提醒 3 次 · 提前 2 天' },
  { title: '可研报告专家意见逐条回复', ddl: '12月15日', left: 7, from: '项目管理部', nodes: ['分工', '初稿', '汇总', '反馈'], done: 0 },
  { title: '整理 302 会议室借用记录', ddl: '12月18日', left: 10, from: null, nodes: [], done: 0 },
];

const AV_COLORS = ['#3071e1', '#8a63d2', '#14a085', '#ee8a2e', '#e0628c', '#0ea5e9', '#64748b'];
function Avatar({ name, size = 34 }) {
  const c = AV_COLORS[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: c }}>{name[0]}</div>
  );
}

const leftColor = (d) => (d <= 1 ? '#ef4444' : d <= 4 ? '#f59e0b' : 'var(--accent)');

/* ---------------- 公用：标题栏 + 快速发送条 ---------------- */
function TopBar({ center }) {
  return (
    <div className="flex h-[60px] shrink-0 items-center gap-4 px-4">
      <div className="flex w-[176px] items-center gap-2.5">
        <img src="/logo.png" className="size-8 rounded-[9px]" />
        <span className="text-[17px] font-semibold tracking-wide">妙传</span>
      </div>
      {center}
      <QuickSend />
      <div className="flex items-center gap-1">
        <button className="btn btn-ghost icon-btn h-9"><Search size={18} /></button>
        <button className="btn btn-ghost icon-btn h-9"><History size={18} /></button>
        <button className="btn btn-ghost icon-btn h-9"><Settings size={18} /></button>
      </div>
    </div>
  );
}

function QuickSend() {
  return (
    <div className="drop-glow flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border-[1.5px] border-dashed border-[var(--accent-line)] bg-[var(--panel)] pl-3 pr-1.5 shadow-[var(--shadow)]">
      <Paperclip size={17} className="shrink-0 text-accent" />
      <span className="muted min-w-0 flex-1 truncate text-[14px] opacity-80">写点文字，或把文件拖到这里快速发送…</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="flex h-7 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12.5px] font-medium text-accent"><Check size={13} strokeWidth={2.6} />内网文件柜</span>
        <span className="flex h-7 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12.5px] font-medium text-accent"><Check size={13} strokeWidth={2.6} />李四（内网）</span>
      </div>
      <div className="mx-1 h-5 w-px bg-[var(--line-strong)]" />
      <button className="btn btn-primary h-8 px-3 text-[13px]"><Send size={14} />发送</button>
      <button className="btn btn-ghost icon-btn h-8 w-8" title="展开发送页"><Maximize2 size={15} /></button>
    </div>
  );
}

/* ---------------- 公用：左侧导航 ---------------- */
function NavItem({ icon: I, label, count, active, sub }) {
  return (
    <div className={`flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[14px] ${active ? 'bg-accent-soft font-semibold text-accent' : 'text-[var(--text)] opacity-85'} ${sub ? 'pl-9' : ''}`}>
      {I ? <I size={17} /> : null}
      <span className="flex-1">{label}</span>
      {count != null ? <span className={`text-[12px] ${active ? 'text-accent' : 'muted'}`}>{count}</span> : null}
    </div>
  );
}

function Sidebar({ active = '今日', compact }) {
  return (
    <div className={`flex ${compact ? 'w-[176px]' : 'w-[192px]'} shrink-0 flex-col px-3 pb-3`}>
      <div className="muted mb-1 mt-1 px-3 text-[12px] font-semibold tracking-wider">邮件</div>
      <NavItem icon={Sun} label="今日" count={3} active={active === '今日'} />
      <NavItem icon={Clock} label="近三日" count={7} active={active === '近三日'} />
      <NavItem icon={CalendarRange} label="近一周" count={12} active={active === '近一周'} />
      <NavItem icon={Inbox} label="全部" count={286} active={active === '全部'} />
      <div className="muted mb-1 mt-5 px-3 text-[12px] font-semibold tracking-wider">事项</div>
      <NavItem icon={ListTodo} label="待办" count={5} active={active === '待办'} />
      <NavItem icon={CalendarDays} label="日历" active={active === '日历'} />
      <div className="flex-1" />
      <div className="panel flex items-center gap-2.5 rounded-xl px-3 py-2.5">
        <div className="relative">
          <Mail size={17} className="text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">内网邮箱</div>
          <div className="muted flex items-center gap-1 text-[11.5px]"><span className="size-1.5 rounded-full bg-emerald-500" />刚刚同步</div>
        </div>
        <RefreshCw size={14} className="muted" />
      </div>
    </div>
  );
}

/* ---------------- 公用：邮件列表 ---------------- */
function MailRow({ m, selected, wide }) {
  return (
    <div className={`relative flex gap-3 rounded-xl px-3 py-3 ${selected ? 'bg-accent-soft' : ''}`}>
      {m.unread ? <span className="absolute left-1 top-[22px] size-[6px] rounded-full bg-accent" /> : null}
      <Avatar name={m.who} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`truncate text-[14px] ${m.unread ? 'font-semibold' : 'font-medium'}`}>{m.who === m.from ? m.from : `${m.who} · ${m.from}`}</span>
          <span className="flex-1" />
          {m.att.length ? <Paperclip size={13} className="muted shrink-0" /> : null}
          <span className="muted shrink-0 text-[12px]">{m.time}</span>
        </div>
        <div className={`mt-0.5 truncate text-[13.5px] ${m.unread ? 'font-semibold' : ''}`}>{m.subj}</div>
        <div className="muted mt-0.5 truncate text-[12.5px]">{m.snip}</div>
        {(m.todo || (wide && m.att.length)) ? (
          <div className="mt-2 flex items-center gap-1.5">
            {m.todo ? <span className="flex h-[22px] items-center gap-1 rounded-md bg-amber-500/12 px-2 text-[12px] font-medium text-amber-600" style={{ background: 'color-mix(in srgb, #f59e0b 14%, transparent)' }}><Flag size={12} />待办 · {m.todo}</span> : null}
            {wide ? m.att.map((a) => (
              <span key={a} className="flex h-[22px] max-w-[180px] items-center gap-1.5 rounded-md bg-[var(--panel-2)] pl-0.5 pr-2 text-[12px]"><FileBadge name={a} size={18} /><span className="truncate">{a}</span></span>
            )) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MailList({ title = '今日', wide, selected = 0, count = 8 }) {
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 px-3">
        <span className="text-[16px] font-semibold">{title}</span>
        <span className="muted text-[13px]">2 封未读</span>
        <span className="flex-1" />
        <button className="btn btn-ghost h-8 px-2.5 text-[13px]">仅未读<ChevronDown size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-hidden px-1.5">
        {MAILS.slice(0, count).map((m, i) => (
          <div key={i}>
            {i === 3 ? <DayLabel>昨天</DayLabel> : i === 5 ? <DayLabel>更早</DayLabel> : null}
            <MailRow m={m} selected={i === selected} wide={wide} />
          </div>
        ))}
      </div>
    </div>
  );
}
const DayLabel = ({ children }) => <div className="muted px-3 pb-1 pt-3 text-[12px] font-semibold">{children}</div>;

/* ---------------- 公用：迷你里程碑条 ---------------- */
function Nodes({ nodes, done }) {
  if (!nodes.length) return null;
  return (
    <div className="mt-2.5 flex items-center">
      {nodes.map((n, i) => (
        <div key={n} className="flex flex-1 items-center last:flex-none">
          <div className="flex flex-col items-center gap-1">
            <span className={`flex size-[14px] items-center justify-center rounded-full border-2 ${i < done ? 'border-accent bg-accent' : i === done ? 'border-accent bg-[var(--panel)]' : 'border-[var(--line-strong)] bg-[var(--panel)]'}`}>
              {i < done ? <Check size={9} strokeWidth={3.5} className="text-white" /> : null}
            </span>
          </div>
          {i < nodes.length - 1 ? <div className={`mx-1 h-[2px] flex-1 rounded ${i < done ? 'bg-accent' : 'bg-[var(--line-strong)]'}`} /> : null}
        </div>
      ))}
    </div>
  );
}
function NodeLabels({ nodes, done }) {
  if (!nodes.length) return null;
  return (
    <div className="mt-1 flex justify-between text-[11.5px]">
      {nodes.map((n, i) => <span key={n} className={i <= done ? 'text-[var(--text)]' : 'muted'}>{n}</span>)}
    </div>
  );
}

function TodoCard({ t }) {
  return (
    <div className="panel rounded-xl px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <Circle size={18} className="muted mt-[1px] shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{t.title}</div>
          <div className="muted mt-0.5 flex items-center gap-1.5 text-[12px]">
            {t.from ? <><Mail size={12} />{t.from}</> : <><ListTodo size={12} />手动添加</>}
          </div>
        </div>
        <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-semibold" style={{ color: leftColor(t.left), background: `color-mix(in srgb, ${leftColor(t.left)} 13%, transparent)` }}>
          {t.left === 1 ? '明天' : `${t.left} 天`}
        </span>
      </div>
      {t.nodes.length ? <div className="pl-[28px]"><Nodes nodes={t.nodes} done={t.done} /><NodeLabels nodes={t.nodes} done={t.done} /></div> : null}
    </div>
  );
}

/* ---------------- 迷你月历 ---------------- */
function MiniMonth() {
  // 2026 年 12 月 1 日是周二
  const marks = { 9: '#ef4444', 10: '#f59e0b', 11: '#f59e0b', 15: 'var(--accent)', 18: 'var(--accent)' };
  const cells = [null, ...Array.from({ length: 31 }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="panel rounded-2xl p-3.5">
      <div className="mb-2 flex items-center">
        <span className="text-[15px] font-semibold">2026 年 12 月</span>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-7 w-7"><ChevronLeft size={15} /></button>
        <button className="btn btn-ghost icon-btn h-7 w-7"><ChevronRight size={15} /></button>
      </div>
      <div className="muted grid grid-cols-7 text-center text-[11.5px]">
        {'一二三四五六日'.split('').map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[13px]">
        {cells.map((d, i) => (
          <div key={i} className="flex h-[34px] flex-col items-center justify-center">
            {d ? (
              <>
                <span className={`flex size-[26px] items-center justify-center rounded-full ${d === 8 ? 'bg-accent font-semibold text-white' : (i % 7 >= 5 ? 'muted' : '')}`}>{d}</span>
                <span className="mt-[1px] size-[4px] rounded-full" style={{ background: marks[d] || 'transparent' }} />
              </>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= 方案 A：经典三栏 ================= */
function Reader() {
  const m = MAILS[0];
  return (
    <div className="panel relative m-2 ml-0 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center gap-1 px-5 pt-4">
        <button className="btn btn-outline h-8 px-3 text-[13px]"><Reply size={15} />回复</button>
        <button className="btn btn-outline h-8 px-3 text-[13px]"><Forward size={15} />转发</button>
        <span className="flex-1" />
        <button className="btn btn-ghost icon-btn h-8 w-8"><Star size={16} /></button>
        <button className="btn btn-primary h-8 px-3 text-[13px]"><Flag size={15} />转为待办</button>
      </div>
      <div className="px-6 pt-5">
        <div className="text-[20px] font-semibold leading-snug">{m.subj}</div>
        <div className="mt-3.5 flex items-center gap-3">
          <Avatar name={m.who} size={38} />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium">{m.who} <span className="muted font-normal">&lt;wangjg@cncc.cn&gt;</span></div>
            <div className="muted text-[12.5px]">发给 我、综合管理部全体 · 今天 09:42</div>
          </div>
        </div>
      </div>
      <div className="mx-6 mt-4 border-t hairline" />
      <div className="space-y-3 px-6 pt-4 text-[14px] leading-[1.85]">
        <p>各部门：</p>
        <p>根据公司年度工作安排，现启动 2027 年度预算编制工作。请各部门按照附件模板，结合本部门 2027 年重点工作计划，于 <b className="text-accent">12 月 11 日（周五）前</b> 报送本部门预算编制材料。</p>
        <p>如有疑问，请联系综合管理部王建国，分机 8021。</p>
      </div>
      <div className="px-6 pt-4">
        <div className="muted mb-2 text-[12.5px] font-medium">附件 2 个 · 96 KB</div>
        <div className="flex gap-2.5">
          {[['2027年度预算编制模板.xlsx', '64 KB'], ['编制说明.docx', '32 KB']].map(([n, s]) => (
            <div key={n} className="flex w-[230px] items-center gap-2.5 rounded-xl border hairline bg-[var(--panel-2)] p-2.5">
              <FileBadge name={n} size={34} />
              <div className="min-w-0"><div className="truncate text-[13px] font-medium">{n}</div><div className="muted text-[12px]">{s}</div></div>
            </div>
          ))}
        </div>
      </div>
      <TodoPopover />
    </div>
  );
}

function TodoPopover() {
  return (
    <div className="absolute right-4 top-[52px] w-[318px] rounded-2xl border hairline bg-[var(--panel)] p-4 shadow-2xl">
      <div className="flex items-center gap-2">
        <Flag size={16} className="text-accent" />
        <span className="text-[15px] font-semibold">转为待办</span>
        <span className="flex-1" />
        <X size={16} className="muted" />
      </div>
      <div className="field mt-3 flex items-center text-[13.5px]">报送 2027 年度预算材料</div>
      <div className="mt-3 flex items-center gap-2">
        <div className="field flex flex-1 items-center gap-2 text-[13.5px]"><CalendarClock size={15} className="text-accent" />截止 12月11日 周五</div>
      </div>
      <div className="mt-2 flex gap-2">
        <div className="field flex flex-1 items-center gap-1.5 text-[13px]"><Bell size={14} className="muted" />提醒 <b>3</b> 次</div>
        <div className="field flex flex-1 items-center gap-1.5 text-[13px]">提前 <b>2</b> 天</div>
      </div>
      <div className="muted mb-1.5 mt-3.5 text-[12.5px] font-medium">节点</div>
      <div className="space-y-1.5">
        {[['收集各科室数据', '12月9日'], ['部门负责人审核', '12月10日']].map(([n, d], i) => (
          <div key={n} className="flex items-center gap-2 text-[13px]">
            <Diamond size={12} className="text-accent" fill={i === 0 ? 'currentColor' : 'none'} />
            <span className="flex-1">{n}</span>
            <span className="muted">{d}</span>
          </div>
        ))}
        <div className="flex items-center gap-2 text-[13px] text-accent"><Plus size={14} />添加节点</div>
      </div>
      <button className="btn btn-primary mt-4 h-9 w-full">加入待办</button>
    </div>
  );
}

function SchemeA() {
  return (
    <>
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="panel m-2 ml-0 mr-2 flex w-[372px] shrink-0 flex-col overflow-hidden rounded-2xl pt-1">
          <MailList />
        </div>
        <Reader />
      </div>
    </>
  );
}

/* ================= 方案 B：邮件 + 待办日历常驻 ================= */
function SchemeB() {
  return (
    <>
      <TopBar />
      <div className="flex min-h-0 flex-1 gap-2 pb-2 pr-2">
        <Sidebar compact />
        <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl pt-1">
          <MailList wide count={7} />
        </div>
        <div className="flex w-[330px] shrink-0 flex-col gap-2">
          <MiniMonth />
          <div className="flex items-center px-1 pt-1.5">
            <span className="text-[15px] font-semibold">待办</span>
            <span className="muted ml-2 text-[13px]">5 项</span>
            <span className="flex-1" />
            <button className="btn btn-ghost h-7 px-2 text-[13px] text-accent"><Plus size={15} />新建</button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-hidden">
            {TODOS.slice(0, 4).map((t) => <TodoCard key={t.title} t={t} />)}
          </div>
        </div>
      </div>
    </>
  );
}

/* ================= 方案 C：分页签 + 周日历 ================= */
function Tabs() {
  return (
    <div className="flex h-9 shrink-0 items-center rounded-xl bg-[var(--panel-2)] p-1">
      {[['邮件', Inbox, '3'], ['待办', ListTodo, '5'], ['日历', CalendarDays]].map(([n, I, c]) => (
        <div key={n} className={`flex h-7 items-center gap-1.5 rounded-lg px-3 text-[13.5px] ${n === '日历' ? 'bg-[var(--panel)] font-semibold text-accent shadow-sm' : 'muted'}`}>
          <I size={15} />{n}{c ? <span className="text-[11.5px] opacity-80">{c}</span> : null}
        </div>
      ))}
    </div>
  );
}

const WEEK = [
  { d: 7, w: '周一', items: [{ k: 'done', t: '回复信息中心升级通知' }] },
  { d: 8, w: '周二', today: true, items: [{ k: 'remind', t: '预算材料 · 还剩 3 天' }, { k: 'mail', t: '3 封新邮件' }] },
  { d: 9, w: '周三', items: [{ k: 'ddl', t: '补交差旅住宿发票', c: '#ef4444', from: '财务部' }, { k: 'node', t: '预算 · 收集数据' }] },
  { d: 10, w: '周四', items: [{ k: 'event', t: '项目评审会 14:30', from: '302 会议室' }, { k: 'ddl', t: '设计图纸第三版复核', c: '#f59e0b', from: '设计一所' }, { k: 'node', t: '预算 · 部门审核' }] },
  { d: 11, w: '周五', items: [{ k: 'ddl', t: '报送 2027 年度预算材料', c: '#f59e0b', from: '综合管理部' }, { k: 'ddl', t: '提交年度个人总结', c: 'var(--accent)', from: '人力资源部' }] },
  { d: 12, w: '周六', items: [{ k: 'node', t: '可研意见 · 初稿' }] },
  { d: 13, w: '周日', items: [] },
];

function CalItem({ it }) {
  if (it.k === 'ddl') return (
    <div className="rounded-lg px-2.5 py-2" style={{ background: `color-mix(in srgb, ${it.c} 12%, var(--panel))`, borderLeft: `3px solid ${it.c}` }}>
      <div className="flex items-center gap-1 text-[11.5px] font-semibold" style={{ color: it.c }}><Flag size={11} />截止</div>
      <div className="mt-0.5 text-[13px] font-medium leading-snug">{it.t}</div>
      <div className="muted mt-1 flex items-center gap-1 text-[11.5px]"><Mail size={11} />{it.from}</div>
    </div>
  );
  if (it.k === 'node') return (
    <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--accent-line)] px-2.5 py-1.5 text-[12.5px]">
      <Diamond size={11} className="mt-[3px] shrink-0 self-start text-accent" /><span className="leading-snug">{it.t}</span>
    </div>
  );
  if (it.k === 'event') return (
    <div className="rounded-lg bg-[var(--panel-2)] px-2.5 py-2">
      <div className="text-[13px] font-medium leading-snug">{it.t}</div>
      <div className="muted mt-0.5 text-[11.5px]">{it.from}</div>
    </div>
  );
  if (it.k === 'remind') return (
    <div className="flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1.5 text-[12.5px] font-medium text-accent"><Bell size={12} className="mt-[3px] shrink-0 self-start" /><span className="leading-snug">{it.t}</span></div>
  );
  if (it.k === 'mail') return (
    <div className="muted flex items-center gap-1.5 px-1 text-[12.5px]"><Mail size={12} />{it.t}</div>
  );
  return <div className="muted flex items-center gap-1.5 px-1 text-[12.5px] line-through"><CheckCircle2 size={13} className="text-emerald-500" />{it.t}</div>;
}

function SchemeC() {
  return (
    <>
      <TopBar center={<Tabs />} />
      <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
        <div className="flex w-[264px] shrink-0 flex-col gap-2">
          <div className="flex items-center px-2 pt-1">
            <span className="text-[15px] font-semibold">待办</span>
            <span className="flex-1" />
            <button className="btn btn-ghost h-7 px-2 text-[13px] text-accent"><Plus size={15} />新建</button>
          </div>
          <div className="space-y-2">{TODOS.slice(1, 5).map((t) => <TodoCard key={t.title} t={t} />)}</div>
        </div>
        <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
          <div className="flex h-14 shrink-0 items-center gap-2 px-4">
            <span className="text-[17px] font-semibold">12 月 7 日 – 13 日</span>
            <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronLeft size={16} /></button>
            <button className="btn btn-ghost icon-btn h-8 w-8"><ChevronRight size={16} /></button>
            <button className="btn btn-outline h-8 px-3 text-[13px]">今天</button>
            <span className="flex-1" />
            <div className="flex h-8 items-center rounded-lg bg-[var(--panel-2)] p-0.5 text-[13px]">
              <span className="flex h-7 items-center rounded-md bg-[var(--panel)] px-3 font-medium shadow-sm">周</span>
              <span className="muted flex h-7 items-center px-3">月</span>
            </div>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-7 border-t hairline">
            {WEEK.map((c) => (
              <div key={c.d} className={`flex flex-col gap-1.5 border-r hairline p-2 last:border-r-0 ${c.today ? 'bg-accent-soft' : ''}`}>
                <div className="mb-1 flex items-baseline gap-1.5 px-1">
                  <span className={`text-[12px] ${c.today ? 'font-semibold text-accent' : 'muted'}`}>{c.w}</span>
                  <span className={`text-[20px] font-semibold ${c.today ? 'text-accent' : ''}`}>{c.d}</span>
                </div>
                {c.items.map((it, i) => <CalItem key={i} it={it} />)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export default function Mockups({ v }) {
  const S = { A: SchemeA, B: SchemeB, C: SchemeC }[v] || SchemeA;
  return (
    <div className="flex h-screen flex-col bg-[var(--bg)]">
      <S />
    </div>
  );
}
