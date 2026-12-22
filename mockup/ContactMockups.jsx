// 联系人方案图（只用来出图）：电脑联系人页、手机联系人页、手机写信时多选联系人
import {
  ArrowLeft, BookUser, CalendarDays, CalendarRange, Check, ChevronLeft, ChevronRight, Clock, Inbox, ListTodo, Mail, Merge, Paperclip,
  Pencil, PenLine, Plus, Search, SendHorizontal, Settings, Star, Sun, Users, Zap, History, MoreHorizontal, X,
} from 'lucide-react';
import { Avatar } from '../src/components/ui.jsx';

const P = [
  { n: '陈静', a: 'chenj@cncc.cn', g: '人力资源部', l: 'C' },
  { n: '李四', a: 'lisi@cncc.cn', g: '设计二所', l: 'L', star: 1 },
  { n: '刘洋', a: 'liuyang@cncc.cn', g: '设计二所', l: 'L', star: 1 },
  { n: '王建国', a: 'wangjg@cncc.cn', g: '综合管理部', l: 'W', star: 1 },
  { n: '信息中心', a: 'it@cncc.cn', g: '', l: 'X' },
  { n: '张敏', a: 'zhangmin@cncc.cn', g: '项目管理部', l: 'Z', star: 1 },
  { n: '赵丽', a: 'zhaoli@cncc.cn', g: '财务部', l: 'Z' },
  { n: '综合管理部', a: 'office@cncc.cn', g: '综合管理部', l: 'Z' },
];
const GROUPS = [['设计二所', 12], ['项目评审组', 6], ['财务部', 4]];
const isNew = (p) => p.n === '赵丽';

const Nav = ({ I, t, c, on }) => (
  <div className={`flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[14px] ${on ? 'bg-accent-soft font-semibold text-accent' : ''}`}><I size={17} /><span className="flex-1">{t}</span>{c ? <span className={`text-[12px] ${on ? '' : 'muted'}`}>{c}</span> : null}</div>
);
const Head = ({ t }) => <div className="muted mb-1 mt-5 px-3 text-[12px] font-semibold tracking-wider">{t}</div>;
const NewTag = () => <span className="rounded bg-accent-soft px-1.5 py-px text-[11px] font-medium text-accent">新</span>;

function Row({ p, on, tall, check }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl px-3 ${tall ? 'h-[60px]' : 'h-[54px]'} ${on ? 'bg-accent-soft' : ''}`}>
      {check !== undefined ? <span className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${check ? 'border-transparent bg-accent text-white' : 'border-[var(--line-strong)]'}`}>{check ? <Check size={14} strokeWidth={3} /> : null}</span> : null}
      <Avatar name={p.n} size={tall ? 40 : 36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[14.5px] font-medium">{p.n}{isNew(p) && check === undefined ? <NewTag /> : null}</div>
        <div className="muted truncate text-[12.5px]">{p.a}</div>
      </div>
      {p.star && check === undefined ? <Star size={15} className="fill-amber-400 text-amber-400" /> : null}
    </div>
  );
}
function List({ sel, tall, picked }) {
  let last = '';
  return P.map((p) => {
    const h = p.l !== last ? (last = p.l) : null;
    return <div key={p.a}>{h ? <div className="muted px-3 pb-0.5 pt-2 text-[12px] font-semibold">{h}</div> : null}<Row p={p} tall={tall} on={sel === p.n} check={picked ? picked.includes(p.n) : undefined} /></div>;
  });
}
const SearchBox = ({ cls = 'h-9' }) => <div className={`muted flex flex-1 items-center gap-2 rounded-[10px] bg-[var(--panel-2)] px-3 text-[13.5px] ${cls}`}><Search size={16} />姓名、拼音首字母或邮箱</div>;

function MergeCard() {
  return (
    <div className="mx-3 mb-1 flex items-center gap-2.5 rounded-xl border border-[var(--accent-line)] bg-accent-soft px-3 py-2.5 text-[13px]">
      <Merge size={16} className="shrink-0 text-accent" /><span className="flex-1">合并「张敏」的 2 个邮箱？</span><span className="link">合并</span>
    </div>
  );
}

function Desktop() {
  const card = 'rounded-xl bg-[var(--panel-2)] px-4';
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[60px] shrink-0 items-center gap-4 pl-4 pr-3">
        <div className="muted flex w-[176px] items-center gap-1 text-[14px] font-medium"><ChevronLeft size={18} />主界面</div>
        <div className="flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-dashed border-[var(--accent-line)] bg-[var(--panel)] px-4 text-[14px]"><Paperclip size={16} className="text-accent" /><span className="muted flex-1">写点文字，或把文件拖到这里快速发送…</span>
          {['李四', '王建国'].map((n) => <span key={n} className="flex h-7 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[12.5px] text-accent"><Check size={12} />{n}</span>)}</div>
        <div className="muted flex gap-4 px-2"><History size={19} /><Settings size={19} /></div>
      </header>
      <div className="flex min-h-0 flex-1 gap-2 pb-2 pr-2">
        <div className="flex w-[184px] shrink-0 flex-col pl-2">
          <div className="btn btn-outline mb-3 h-10 rounded-xl border-[var(--accent-line)] text-accent"><PenLine size={16} />写邮件</div>
          <div className="muted mb-1 px-3 text-[12px] font-semibold tracking-wider">收件箱</div>
          <Nav I={Sun} t="今日" c={3} /><Nav I={Clock} t="近三日" c={6} /><Nav I={CalendarRange} t="近一周" c={8} /><Nav I={Inbox} t="全部" c={9} /><Nav I={SendHorizontal} t="已发送" c={2} />
          <Nav I={BookUser} t="联系人" c={86} on />
          <Head t="事项" /><Nav I={ListTodo} t="待办" c={5} /><Nav I={CalendarDays} t="日历" />
        </div>
        <div className="panel flex w-[190px] shrink-0 flex-col rounded-2xl p-2.5">
          <Nav I={Users} t="全部" c={86} on /><Nav I={Star} t="常用" c={4} /><Nav I={Zap} t="快速发送" c={2} />
          <div className="muted mb-1 mt-4 flex items-center px-3 text-[12px] font-semibold tracking-wider"><span className="flex-1">分组</span><Plus size={15} /></div>
          {GROUPS.map(([g, c]) => <Nav key={g} I={Users} t={g} c={c} />)}
        </div>
        <div className="panel flex w-[318px] shrink-0 flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center gap-2 p-3 pb-2"><SearchBox /><div className="btn btn-outline icon-btn"><Plus size={17} /></div></div>
          <MergeCard />
          <div className="min-h-0 flex-1 overflow-hidden px-1.5"><List sel="刘洋" /></div>
        </div>
        <div className="panel flex min-w-0 flex-1 flex-col rounded-2xl p-6">
          <div className="flex items-center gap-4">
            <Avatar name="刘洋" size={64} />
            <div className="flex-1"><div className="flex items-center gap-2 text-[21px] font-semibold">刘洋<Star size={18} className="fill-amber-400 text-amber-400" /></div><div className="mt-1.5 flex gap-1.5"><span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] text-accent">设计二所</span><span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] text-accent">项目评审组</span></div></div>
            <div className="muted flex gap-4 self-start"><Pencil size={17} /><MoreHorizontal size={18} /></div>
          </div>
          <div className="mt-5 flex gap-2"><div className="btn btn-primary"><PenLine size={15} />写邮件</div><div className="btn btn-outline"><Zap size={15} />加入快速发送</div></div>
          <div className={`${card} mt-5 divide-y divide-[var(--line)] text-[14px]`}>
            <div className="flex h-12 items-center gap-3"><Mail size={16} className="muted" /><span className="flex-1">liuyang@cncc.cn</span><span className="text-[12px] text-accent">默认</span></div>
            <div className="flex h-12 items-center gap-3"><Mail size={16} className="muted" /><span className="flex-1">liuyang_design@163.com</span></div>
          </div>
          <div className="section-title mb-2 mt-6">往来邮件</div>
          <div className={`${card} divide-y divide-[var(--line)]`}>
            {[['回复：设计图纸第三版修改意见', '昨天', 0], ['设计图纸第三版', '12月18日', 1], ['二所下周出差安排', '12月15日', 0], ['现场照片补充', '12月11日', 0]].map(([t, d, out]) => (
              <div key={t} className="flex h-11 items-center gap-2.5 text-[13.5px]">{out ? <SendHorizontal size={15} className="muted" /> : <Inbox size={15} className="muted" />}<span className="flex-1 truncate">{t}</span><span className="muted text-[12px]">{d}</span></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const Phone = ({ children }) => <div className="relative flex h-[844px] w-[390px] flex-col overflow-hidden rounded-[44px] border-[9px] border-[#1b1d24] bg-[var(--bg)] shadow-2xl"><div className="flex h-9 shrink-0 items-center justify-between px-7 text-[13px] font-semibold"><span>9:41</span><span className="muted text-[11px]">5G</span></div>{children}</div>;
const Chips = ({ list, on }) => <div className="flex shrink-0 gap-2 overflow-hidden px-4 pb-2.5">{list.map((t, i) => <span key={t} className={`flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13.5px] ${i === on ? 'bg-accent font-medium text-white' : 'bg-[var(--panel)]'}`}>{t}</span>)}</div>;

function Android() {
  const icon = 'flex size-10 items-center justify-center';
  return (
    <div className="flex h-full items-center justify-center gap-12">
      <Phone>
        <header className="flex h-14 shrink-0 items-center gap-1 pl-2 pr-2"><span className={icon}><ArrowLeft size={21} /></span><h1 className="flex-1 text-[21px] font-bold">联系人</h1><span className={icon}><Plus size={22} /></span></header>
        <div className="flex shrink-0 px-4 pb-3"><div className="flex h-11 flex-1 rounded-xl bg-[var(--panel)]"><SearchBox cls="h-11 !bg-transparent" /></div></div>
        <Chips list={['全部', '常用', '设计二所', '项目评审组', '财务部']} on={0} />
        <div className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] bg-[var(--panel)] px-1 pt-3"><MergeCard /><List tall /></div>
      </Phone>
      <Phone>
        <header className="flex h-14 shrink-0 items-center gap-1 pl-2 pr-4"><span className={icon}><X size={21} /></span><h1 className="flex-1 text-[18px] font-semibold">选择收件人</h1></header>
        <div className="flex shrink-0 px-4 pb-3"><div className="flex h-11 flex-1 rounded-xl bg-[var(--panel)]"><SearchBox cls="h-11 !bg-transparent" /></div></div>
        <Chips list={['全部', '常用', '分组']} on={0} />
        <div className="mx-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] bg-[var(--panel)] px-1 pt-2">
          <div className="flex h-[60px] shrink-0 items-center gap-3 rounded-xl px-3"><span className="size-[22px] rounded-full border-[1.5px] border-[var(--line-strong)]" /><span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent"><Users size={19} /></span><span className="flex-1 text-[14.5px] font-medium">项目评审组</span><span className="muted text-[13px]">6 人</span><ChevronRight size={16} className="muted" /></div>
          <List tall picked={['刘洋', '王建国', '张敏']} />
        </div>
        <div className="flex h-[84px] shrink-0 items-center gap-3 bg-[var(--panel)] px-5 shadow-[0_-6px_20px_-8px_rgb(0_0_0/.15)]">
          <div className="flex flex-1 -space-x-2">{['刘洋', '王建国', '张敏'].map((n) => <span key={n} className="rounded-full ring-2 ring-[var(--panel)]"><Avatar name={n} size={36} /></span>)}</div>
          <div className="btn btn-primary h-11 rounded-xl px-6"><Check size={16} />选好了（3）</div>
        </div>
      </Phone>
    </div>
  );
}
export default function ContactMockups({ v }) { return v === 'android' ? <Android /> : <Desktop />; }
