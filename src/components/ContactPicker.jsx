// 选联系人：搜索、按分组看、整组勾选；快速发送、写信、分组成员都用它
import { useEffect, useMemo, useState } from 'react';
import { Check, Search, UserPlus, Users } from 'lucide-react';
import { Avatar, Dialog } from './ui.jsx';
import { useContactBook } from '../contacts/useContacts.jsx';
import { byLetter, frequentPeople, isAddr, membersOf, personLabel, searchPeople } from '../contacts/contacts.js';

const low = (s) => s.toLowerCase();

export function Tick({ on }) {
  return (
    <span className={`flex size-[21px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors ${on ? 'border-transparent bg-accent text-white' : 'border-[var(--line-strong)]'}`}>
      {on ? <Check size={13} strokeWidth={3} /> : null}
    </span>
  );
}

export function SearchField({ value, onChange, onKeyDown }) {
  return (
    <label className="relative block min-w-0 flex-1">
      <Search size={16} className="muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
      <input className="field !pl-9" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} placeholder="姓名、拼音首字母或邮箱" aria-label="搜索联系人" autoComplete="off" autoCapitalize="none" spellCheck={false} />
    </label>
  );
}

export function ChipRow({ items, value, onChange, plain }) {
  return (
    <div className="no-bar flex shrink-0 gap-2 overflow-x-auto">
      {items.map(([id, name]) => (
        <button key={id} onClick={() => onChange(id)} className={`h-8 shrink-0 rounded-full px-3.5 text-[13px] transition-colors ${value === id ? 'bg-accent font-medium text-white' : plain ? 'bg-[var(--panel)]' : 'bg-[var(--panel-2)]'}`}>{name}</button>
      ))}
    </div>
  );
}

export default function ContactPicker({ open, onOpenChange, title = '选择收件人', value, onDone, withGroups = true }) {
  const { people, groups, nameOf } = useContactBook();
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  useEffect(() => { if (open) { setPicked(value); setQ(''); setTab('all'); } }, [open]);

  const has = (a) => picked.some((x) => low(x) === low(a));
  const drop = (list) => { const s = new Set(list.map(low)); setPicked((p) => p.filter((x) => !s.has(low(x)))); };
  const add = (list) => setPicked((p) => { const s = new Set(p.map(low)); return [...p, ...list.filter((a) => !s.has(low(a)) && s.add(low(a)))]; });
  const toggle = (p) => (p.emails.some(has) ? drop(p.emails) : add([p.emails[0]]));

  const searching = !!q.trim();
  const base = tab === 'all' ? people : tab === 'freq' ? frequentPeople(people) : membersOf(people, tab);
  const sections = useMemo(() => (searching ? [['', searchPeople(people, q)]] : tab === 'freq' ? [['', base]] : byLetter(base)), [people, q, tab]);
  const typed = isAddr(q.trim()) && !people.some((p) => p.emails.some((e) => low(e) === low(q.trim()))) ? q.trim() : '';
  const shownGroups = withGroups && !searching && tab === 'all' ? groups.map((g) => [g, membersOf(people, g.id)]).filter(([, m]) => m.length) : [];
  const useTyped = () => { add([typed]); setQ(''); };
  const empty = !typed && !sections.some(([, l]) => l.length);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} width={460} height={600}
      footer={<>
        <div className="flex min-w-0 flex-1 items-center -space-x-2">
          {picked.slice(0, 6).map((a) => <span key={a} title={nameOf(a) || a} className="rounded-full ring-2 ring-[var(--panel)]"><Avatar name={nameOf(a) || a} size={30} /></span>)}
          {picked.length > 6 ? <span className="muted !ml-2 text-[13px]">+{picked.length - 6}</span> : null}
        </div>
        <button className="btn btn-primary min-w-[110px]" onClick={() => { onDone(picked); onOpenChange(false); }}><Check size={16} />选好了{picked.length ? `（${picked.length}）` : ''}</button>
      </>}>
      <div className="sticky top-0 z-10 space-y-2.5 bg-[var(--panel)] pb-2">
        <SearchField value={q} onChange={setQ} onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          const first = sections[0]?.[1][0];
          if (typed) useTyped(); else if (searching && first) { toggle(first); setQ(''); }
        }} />
        {!searching ? <ChipRow value={tab} onChange={setTab} items={[['all', '全部'], ['freq', '常用'], ...(withGroups ? groups.map((g) => [g.id, g.name]) : [])]} /> : null}
      </div>
      <div className="-mx-2">
        {typed ? (
          <button className="flex h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left text-accent hover:bg-[var(--panel-2)]" onClick={useTyped}>
            <span className="flex size-[21px] items-center justify-center"><UserPlus size={18} /></span><span className="truncate text-[14px] font-medium">添加 {typed}</span>
          </button>
        ) : null}
        {shownGroups.map(([g, m]) => {
          const all = m.every((p) => p.emails.some(has));
          return (
            <button key={g.id} role="checkbox" aria-checked={all} className="flex h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-[var(--panel-2)]"
              onClick={() => (all ? drop(m.flatMap((p) => p.emails)) : add(m.filter((p) => !p.emails.some(has)).map((p) => p.emails[0])))}>
              <Tick on={all} />
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Users size={17} /></span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{g.name}</span><span className="muted text-[12.5px]">{m.length} 人</span>
            </button>
          );
        })}
        {sections.map(([l, list]) => (
          <div key={l || 'x'}>
            {l ? <div className="muted px-2 pb-0.5 pt-2 text-[12px] font-semibold">{l}</div> : null}
            {list.map((p) => {
              const on = p.emails.some(has);
              return (
                <button key={p.id} role="checkbox" aria-checked={on} onClick={() => toggle(p)} className="flex h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-[var(--panel-2)]">
                  <Tick on={on} /><Avatar name={personLabel(p)} size={36} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{personLabel(p)}</span>{p.name ? <span className="muted block truncate text-[12.5px]">{p.emails.find(has) || p.emails[0]}</span> : null}</span>
                </button>
              );
            })}
          </div>
        ))}
        {empty ? <div className="muted py-14 text-center text-[13.5px]">{searching ? '没找到，输入完整邮箱可以直接添加' : '还没有联系人'}</div> : null}
      </div>
    </Dialog>
  );
}
