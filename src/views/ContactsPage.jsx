// 联系人页：左分组、中间列表、右详情；手机上一次只显示一栏
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, Inbox, Mail, Merge, Pencil, PenLine, Plus, SendHorizontal, Star, Trash2, UserPlus, Users, X, Zap } from 'lucide-react';
import { Avatar, Dialog, Label } from '../components/ui.jsx';
import ContactPicker, { ChipRow, SearchField } from '../components/ContactPicker.jsx';
import { useContactBook } from '../contacts/useContacts.jsx';
import { byLetter, frequentPeople, isAddr, membersOf, mergePeople, personLabel, removeGroup, removePerson, saveGroup, savePerson, searchPeople, setMembers } from '../contacts/contacts.js';
import { mailTime } from '../util.js';

const low = (s) => (s || '').toLowerCase();
const isNew = (p) => p.createdAt && Date.now() - p.createdAt < 3 * 864e5;

function Row({ p, on, onClick, big }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-xl px-3 text-left transition-colors ${big ? 'h-[60px]' : 'h-[54px]'} ${on ? 'bg-accent-soft' : 'hover:bg-[var(--panel-2)]'}`}>
      <Avatar name={personLabel(p)} size={big ? 40 : 36} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[14.5px] font-medium"><span className="truncate">{personLabel(p)}</span>{isNew(p) ? <span className="shrink-0 rounded bg-accent-soft px-1.5 py-px text-[11px] text-accent">新</span> : null}</span>
        {p.name ? <span className="muted block truncate text-[12.5px]">{p.emails[0]}</span> : null}
      </span>
      {p.star ? <Star size={15} className="shrink-0 fill-amber-400 text-amber-400" /> : null}
    </button>
  );
}

function SideItem({ icon: I, label, count, on, onClick }) {
  return (
    <button onClick={onClick} className={`flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[14px] ${on ? 'bg-accent-soft font-semibold text-accent' : 'hover:bg-[var(--panel-2)]'}`}>
      <I size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{label}</span>{count ? <span className={`text-[12px] ${on ? '' : 'muted'}`}>{count}</span> : null}
    </button>
  );
}

// ---------------- 新建 / 编辑 ----------------
function PersonEditor({ person, onClose, onSaved, onDelete }) {
  const { groups, update } = useContactBook();
  const [d, setD] = useState(null);
  const [newGroup, setNewGroup] = useState('');
  useEffect(() => { if (person) { setD({ id: person.id, name: person.name || '', emails: person.emails?.length ? [...person.emails] : [''], groups: person.groups || [] }); setNewGroup(''); } }, [person]);
  if (!d) return null;
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const addGroup = () => {
    const name = newGroup.trim();
    if (!name) return;
    const same = groups.find((g) => g.name === name);
    const id = same?.id || 'g' + Date.now().toString(36);
    if (!same) update((b) => saveGroup(b, { id, name }));
    if (!d.groups.includes(id)) set('groups', [...d.groups, id]);
    setNewGroup('');
  };
  const save = () => {
    const seen = new Set();
    const emails = d.emails.map((e) => e.trim()).filter((e) => e && !seen.has(low(e)) && seen.add(low(e)));
    const bad = emails.filter((e) => !isAddr(e));
    if (!emails.length || bad.length) { toast.error(bad.length ? '邮箱地址格式不对' : '请填写邮箱', { description: bad.join('、') || undefined }); return; }
    const { py, ...base } = person;
    const p = { ...base, id: d.id || 'p' + Date.now().toString(36), name: d.name.trim(), emails, groups: d.groups };
    update((b) => savePerson(b, p));
    onSaved(p);
  };
  return (
    <Dialog open={!!person} onOpenChange={(o) => !o && onClose()} title={person?.id ? '编辑联系人' : '新建联系人'} width={440}
      footer={<>
        {person?.id ? <button className="btn btn-ghost hover:!text-red-500" onClick={() => onDelete(person)}><Trash2 size={15} />删除</button> : null}
        <span className="flex-1" />
        <button className="btn btn-outline" onClick={onClose}>取消</button><button className="btn btn-primary min-w-[80px]" onClick={save}>保存</button>
      </>}>
      <div className="space-y-4">
        <div><Label htmlFor="ct-name">姓名</Label><input id="ct-name" className="field" autoFocus={!person?.id} value={d.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div>
          <Label>邮箱</Label>
          <div className="space-y-2">
            {d.emails.map((e, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input className="field" aria-label={`邮箱 ${i + 1}`} inputMode="email" autoCapitalize="none" value={e} onChange={(ev) => set('emails', d.emails.map((x, j) => (j === i ? ev.target.value : x)))} />
                {d.emails.length > 1 ? (
                  <>
                    <button className={`btn h-8 shrink-0 px-2 text-[12.5px] ${i === 0 ? 'text-accent' : 'btn-ghost'}`} disabled={i === 0} style={i === 0 ? { opacity: 1 } : undefined} onClick={() => set('emails', [e, ...d.emails.filter((_, j) => j !== i)])}>{i === 0 ? '默认' : '设为默认'}</button>
                    <button className="btn btn-ghost icon-btn h-8 w-8 shrink-0" aria-label="去掉这个邮箱" onClick={() => set('emails', d.emails.filter((_, j) => j !== i))}><X size={15} /></button>
                  </>
                ) : null}
              </div>
            ))}
            <button className="link flex items-center gap-1" onClick={() => set('emails', [...d.emails, ''])}><Plus size={14} />再加一个邮箱</button>
          </div>
        </div>
        <div>
          <Label>分组</Label>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const on = d.groups.includes(g.id);
              return <button key={g.id} aria-pressed={on} onClick={() => set('groups', on ? d.groups.filter((x) => x !== g.id) : [...d.groups, g.id])} className={`h-8 rounded-full px-3.5 text-[13px] ${on ? 'bg-accent font-medium text-white' : 'bg-[var(--panel-2)]'}`}>{g.name}</button>;
            })}
            <input className="field !h-8 !w-[120px] !rounded-full text-[13px]" placeholder="新分组" aria-label="新分组" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} onBlur={addGroup}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addGroup(); } }} />
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function GroupEditor({ group, onClose, onSaved, onDelete }) {
  const { update } = useContactBook();
  const [name, setName] = useState('');
  useEffect(() => { if (group) setName(group.name || ''); }, [group]);
  const save = () => {
    if (!name.trim()) return;
    const g = { id: group.id || 'g' + Date.now().toString(36), name: name.trim() };
    update((b) => saveGroup(b, g));
    onSaved(g, !group.id);
  };
  return (
    <Dialog open={!!group} onOpenChange={(o) => !o && onClose()} title={group?.id ? '编辑分组' : '新建分组'} width={380}
      footer={<>
        {group?.id ? <button className="btn btn-ghost hover:!text-red-500" onClick={() => onDelete(group)}><Trash2 size={15} />删除分组</button> : null}
        <span className="flex-1" /><button className="btn btn-primary min-w-[80px]" disabled={!name.trim()} onClick={save}>{group?.id ? '保存' : '下一步：选人'}</button>
      </>}>
      <Label htmlFor="cg-name">分组名称</Label>
      <input id="cg-name" className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()} />
    </Dialog>
  );
}

// ---------------- 详情 ----------------
function Detail({ p, groups, quick, onQuick, onStar, onEdit, onCompose, mails, onOpenMail, mobile }) {
  const card = 'rounded-xl bg-[var(--panel-2)] px-4';
  return (
    <div className={`min-h-0 flex-1 overflow-y-auto ${mobile ? 'p-5' : 'p-6'}`}>
      <div className="flex items-center gap-4">
        <Avatar name={personLabel(p)} size={60} />
        <div className="min-w-0 flex-1">
          <div className="select-text break-all text-[20px] font-semibold leading-tight">{personLabel(p)}</div>
          {p.groups.length ? <div className="mt-2 flex flex-wrap gap-1.5">{groups.filter((g) => p.groups.includes(g.id)).map((g) => <span key={g.id} className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] text-accent">{g.name}</span>)}</div> : null}
        </div>
        <div className="flex self-start">
          <button className="btn btn-ghost icon-btn" title={p.star ? '取消星标' : '星标'} aria-pressed={p.star} onClick={onStar}><Star size={18} className={p.star ? 'fill-amber-400 text-amber-400' : ''} /></button>
          <button className="btn btn-ghost icon-btn" title="编辑" onClick={onEdit}><Pencil size={17} /></button>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => onCompose([p.emails[0]])}><PenLine size={15} />写邮件</button>
        <button className={`btn btn-outline ${quick ? '!border-[var(--accent-line)] text-accent' : ''}`} onClick={onQuick}><Zap size={15} className={quick ? 'fill-current' : ''} />{quick ? '已在快速发送' : '加入快速发送'}</button>
      </div>
      <div className={`${card} mt-5 divide-y divide-[var(--line)] text-[14px]`}>
        {p.emails.map((e, i) => (
          <button key={e} className="flex min-h-12 w-full items-center gap-3 py-2 text-left" title="给这个邮箱写信" onClick={() => onCompose([e])}>
            <Mail size={16} className="muted shrink-0" /><span className="min-w-0 flex-1 break-all">{e}</span>{i === 0 && p.emails.length > 1 ? <span className="text-[12px] text-accent">默认</span> : null}
          </button>
        ))}
      </div>
      {mails.length ? (
        <>
          <div className="section-title mb-2 mt-6">往来邮件</div>
          <div className={`${card} divide-y divide-[var(--line)]`}>
            {mails.map(({ m, folder }) => (
              <button key={folder + m.uid} className="flex h-11 w-full items-center gap-2.5 text-left text-[13.5px] hover:text-accent" onClick={() => onOpenMail(m, folder)}>
                {folder === 'sent' ? <SendHorizontal size={15} className="muted shrink-0" /> : <Inbox size={15} className="muted shrink-0" />}
                <span className="min-w-0 flex-1 truncate">{m.subject || '（无主题）'}</span><span className="muted shrink-0 text-[12px]">{mailTime(m.ts)}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function ContactsPage({ inbox, sent, recipients, onRecipients, onCompose, onOpenMail, selected, onSelect, mobile, onBack }) {
  const { people, groups, hints, update } = useContactBook();
  const [tab, setTab] = useState('all'); // all | freq | quick | 分组 id
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [groupEdit, setGroupEdit] = useState(null);
  const [members, setMembersOf] = useState(null); // 正在选成员的分组

  const quickSet = useMemo(() => new Set(recipients.map((r) => low(r.address))), [recipients]);
  const inQuick = (p) => p.emails.some((e) => quickSet.has(low(e)));
  const group = groups.find((g) => g.id === tab);
  const lists = { all: people, freq: frequentPeople(people), quick: people.filter(inQuick) };
  const base = group ? membersOf(people, group.id) : lists[tab] || people;
  const found = q.trim() ? searchPeople(base, q) : base;
  const sections = q.trim() || tab === 'freq' ? [['', found]] : byLetter(found);
  const person = people.find((p) => p.id === selected) || (mobile ? null : sections[0]?.[1][0]);
  const hint = !q.trim() && tab === 'all' ? hints[0] : null;

  const mails = useMemo(() => {
    if (!person) return [];
    const mine = new Set(person.emails.map(low));
    return [...inbox.items.filter((m) => mine.has(low(m.fromAddr))).map((m) => ({ m, folder: 'inbox' })),
      ...sent.items.filter((m) => (m.rcpt || []).some((r) => mine.has(low(r.address)))).map((m) => ({ m, folder: 'sent' }))].sort((a, b) => b.m.ts - a.m.ts).slice(0, 8);
  }, [person, inbox.items, sent.items]);

  const undo = (text, prev) => toast(text, { action: { label: '撤销', onClick: () => update(() => prev) } });
  const del = (p) => {
    const old = recipients;
    const prev = update((b) => removePerson(b, p.id));
    if (inQuick(p)) onRecipients(old.filter((r) => !p.emails.some((e) => low(e) === low(r.address))));
    setEditing(null); onSelect(null);
    toast(`已删除「${personLabel(p)}」`, { action: { label: '撤销', onClick: () => { update(() => prev); if (inQuick(p)) onRecipients(old); } } });
  };
  const toggleQuick = (p) => onRecipients(inQuick(p) ? recipients.filter((r) => !p.emails.some((e) => low(e) === low(r.address))) : [...recipients, { name: p.name, address: p.emails[0], checked: true }]);
  const saved = (p) => {
    setEditing(null); onSelect(p.id);
    // 快速发送里显示的名字跟着改
    if (inQuick(p)) onRecipients(recipients.map((r) => (p.emails.some((e) => low(e) === low(r.address)) ? { ...r, name: p.name } : r)));
  };

  const listPane = (
    <>
      <div className={`flex shrink-0 items-center gap-2 ${mobile ? 'px-4 pb-3 [&_.field]:!h-11 [&_.field]:!bg-[var(--panel)]' : 'p-3 pb-2'}`}>
        <SearchField value={q} onChange={setQ} />
        {!mobile ? <button className="btn btn-outline icon-btn" title="新建联系人" onClick={() => setEditing({ groups: group ? [group.id] : [] })}><Plus size={17} /></button> : null}
      </div>
      {mobile ? <div className="px-4 pb-3 [&_button]:!text-[13.5px]"><ChipRow plain value={tab} onChange={setTab} items={[['all', '全部'], ['freq', '常用'], ['quick', '快速发送'], ...groups.map((g) => [g.id, g.name])]} /></div> : null}
      <div className={mobile ? 'mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-[var(--panel)] pt-1.5' : 'contents'}>
        {group ? (
          <div className="flex shrink-0 items-center gap-1 px-3 pb-1">
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{group.name}</span>
            <button className="btn btn-ghost h-8 px-2 text-[13px]" disabled={!base.length} onClick={() => onCompose(base.map((p) => p.emails[0]))}><PenLine size={14} />写给全组</button>
            <button className="btn btn-ghost icon-btn h-8 w-8" title="选择成员" onClick={() => setMembersOf(group)}><UserPlus size={16} /></button>
            <button className="btn btn-ghost icon-btn h-8 w-8" title="编辑分组" onClick={() => setGroupEdit(group)}><Pencil size={15} /></button>
          </div>
        ) : null}
        {hint ? (
          <div className="mx-3 mb-1 flex shrink-0 items-center gap-2 rounded-xl border border-[var(--accent-line)] bg-accent-soft py-2 pl-3 pr-1.5 text-[13px]" title={hint.emails.join('\n')}>
            <Merge size={16} className="shrink-0 text-accent" /><span className="min-w-0 flex-1">「{hint.name}」有 {hint.emails.length} 个邮箱</span>
            <button className="link px-1" onClick={() => { undo(`已合并「${hint.name}」`, update((b) => mergePeople(b, hint.ids))); }}>合并</button>
            <button className="btn btn-ghost icon-btn h-7 w-7" title="不是同一个人" onClick={() => update((b) => ({ ...b, notSame: [...b.notSame, hint.name] }))}><X size={14} /></button>
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          {sections.map(([l, list]) => (
            <div key={l || 'x'}>
              {l ? <div className="muted px-3 pb-0.5 pt-2 text-[12px] font-semibold">{l}</div> : null}
              {list.map((p) => <Row key={p.id} p={p} big={mobile} on={!mobile && person?.id === p.id} onClick={() => onSelect(p.id)} />)}
            </div>
          ))}
          {!found.length ? <div className="muted px-6 py-16 text-center text-[13.5px]">{q.trim() ? '没找到' : group ? <button className="link" onClick={() => setMembersOf(group)}>选择成员</button> : tab === 'quick' ? '还没有加入快速发送的人' : '收到邮件后，发件人会自动出现在这里'}</div> : null}
        </div>
      </div>
    </>
  );
  const detail = person ? (
    <Detail p={person} groups={groups} quick={inQuick(person)} onQuick={() => toggleQuick(person)} onEdit={() => setEditing(person)} onCompose={onCompose} mails={mails} onOpenMail={onOpenMail} mobile={mobile}
      onStar={() => update((b) => ({ ...b, people: b.people.map((x) => (x.id === person.id ? { ...x, star: !x.star } : x)) }))} />
  ) : null;

  const dialogs = (
    <>
      <PersonEditor person={editing} onClose={() => setEditing(null)} onSaved={saved} onDelete={del} />
      <GroupEditor group={groupEdit} onClose={() => setGroupEdit(null)} onSaved={(g, fresh) => { setGroupEdit(null); setTab(g.id); if (fresh) setMembersOf(g); }}
        onDelete={(g) => { setGroupEdit(null); setTab('all'); undo(`已删除分组「${g.name}」`, update((b) => removeGroup(b, g.id))); }} />
      <ContactPicker open={!!members} onOpenChange={(o) => !o && setMembersOf(null)} title={members ? `「${members.name}」的成员` : ''} withGroups={false}
        value={members ? membersOf(people, members.id).map((p) => p.emails[0]) : []} onDone={(list) => update((b) => setMembers(b, members.id, list))} />
    </>
  );

  if (mobile) {
    const icon = 'flex size-10 items-center justify-center rounded-full active:bg-[var(--panel-2)]';
    return (
      <>
        <header className="flex h-14 shrink-0 items-center gap-0.5 px-2">
          <button className={icon} aria-label="返回" onClick={() => (person ? onSelect(null) : onBack())}><ChevronLeft size={24} /></button>
          <h1 className="flex-1 text-[20px] font-bold">{person ? '' : '联系人'}</h1>
          {!person ? <button className={icon} aria-label="新建分组" onClick={() => setGroupEdit({})}><Users size={20} /></button> : null}
          {!person ? <button className={icon} aria-label="新建联系人" onClick={() => setEditing({ groups: group ? [group.id] : [] })}><Plus size={22} /></button> : null}
        </header>
        {person ? <div className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-[var(--panel)]">{detail}</div> : listPane}
        {dialogs}
      </>
    );
  }
  return (
    <>
      <div className="panel flex w-[164px] shrink-0 flex-col overflow-y-auto rounded-2xl p-2">
        <SideItem icon={Users} label="全部" count={people.length} on={tab === 'all'} onClick={() => setTab('all')} />
        <SideItem icon={Star} label="常用" on={tab === 'freq'} onClick={() => setTab('freq')} />
        <SideItem icon={Zap} label="快速发送" count={lists.quick.length} on={tab === 'quick'} onClick={() => setTab('quick')} />
        <div className="muted mb-1 mt-4 flex items-center pl-2.5 text-[12px] font-semibold tracking-wider"><span className="flex-1">分组</span><button className="btn btn-ghost icon-btn h-7 w-7" title="新建分组" onClick={() => setGroupEdit({})}><Plus size={15} /></button></div>
        {groups.map((g) => <SideItem key={g.id} icon={Users} label={g.name} count={membersOf(people, g.id).length} on={tab === g.id} onClick={() => setTab(g.id)} />)}
      </div>
      <div className="panel flex w-[296px] shrink-0 flex-col overflow-hidden rounded-2xl">{listPane}</div>
      <div className="panel flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">{detail || <div className="muted flex flex-1 items-center justify-center text-[13.5px]">选一个联系人</div>}</div>
      {dialogs}
    </>
  );
}
