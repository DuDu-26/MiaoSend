// 收件人输入：打名字、拼音首字母或邮箱找人，回车、逗号、分号确认
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Avatar } from './ui.jsx';
import { isAddr, parseAddrs, searchContacts } from '../contacts/contacts.js';
import { IS_ANDROID } from '../util.js';

export default function AddrInput({ id, label, value, onChange, contacts, autoFocus, suggestFrequent, up, className = '', trailing }) {
  const [draft, setDraft] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef(null);
  const hits = useMemo(() => searchContacts(contacts, draft, value), [contacts, draft, value]);
  const frequent = suggestFrequent && !value.length && !draft ? contacts.slice(0, 8) : [];
  const nameOf = (a) => contacts.find((c) => c.address.toLowerCase() === a.toLowerCase())?.name;

  useEffect(() => { setActive(0); }, [draft]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const add = (addrs) => {
    const seen = new Set(value.map((a) => a.toLowerCase()));
    const fresh = addrs.filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
    if (fresh.length) onChange([...value, ...fresh]);
    setDraft('');
  };
  const commit = (s = draft) => add(parseAddrs(s).map((a) => contacts.find((c) => c.name === a)?.address || a));

  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      // 已经是完整邮箱就用它，除非用方向键选了别的
      if (hits.length && !(isAddr(draft.trim()) && active === 0)) add([hits[active].address]); else commit();
    } else if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setActive((i) => (i + 1) % hits.length); }
    else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setActive((i) => (i - 1 + hits.length) % hits.length); }
    else if (e.key === 'Escape' && draft) { e.stopPropagation(); setDraft(''); }
    else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
  };

  return (
    <div className={`relative ${className}`}>
      <div className="flex min-h-[44px] items-center gap-2">
        {label ? <label htmlFor={id} className="muted w-[44px] shrink-0 text-[13px]">{label}</label> : null}
        <div className="flex max-h-[112px] min-w-0 flex-1 flex-wrap items-center gap-1.5 overflow-y-auto py-1.5">
          {value.map((a) => (
            <span key={a} title={a} className={`flex h-7 max-w-full items-center gap-1 rounded-full pl-2.5 pr-1 text-[13px] ${isAddr(a) ? 'bg-accent-soft text-accent' : 'bg-red-500/10 text-red-500'}`}>
              <span className="truncate">{nameOf(a) || a}</span>
              <button aria-label={`移除 ${nameOf(a) || a}`} className="flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-black/5" onClick={() => onChange(value.filter((x) => x !== a))}><X size={12} /></button>
            </span>
          ))}
          <input id={id} value={draft} autoFocus={autoFocus} autoComplete="off" autoCapitalize="none" spellCheck={false}
            role="combobox" aria-expanded={!!hits.length} aria-label={label || '收件人'}
            onChange={(e) => { const v = e.target.value; if (/[,，;；]$/.test(v)) commit(v); else setDraft(v); }}
            onKeyDown={onKeyDown} onBlur={() => commit()} placeholder={value.length ? '' : '姓名、拼音首字母或邮箱'}
            className={`h-7 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--muted)] placeholder:opacity-70 ${value.length ? 'min-w-[40px]' : 'min-w-[160px]'}`} />
        </div>
        {trailing}
      </div>
      {/* 还没填收件人时，一行常联系的人，横着滑 */}
      {frequent.length ? (
        <div className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2.5">
          {frequent.map((c) => (
            <button key={c.address} title={c.address} onMouseDown={(e) => e.preventDefault()} onClick={() => add([c.address])}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[var(--panel-2)] pl-1 pr-3 text-[13px] hover:bg-accent-soft">
              <Avatar name={c.name || c.address} size={24} /><span className="max-w-[120px] truncate">{c.name || c.address}</span>
            </button>
          ))}
        </div>
      ) : null}
      {/* 找到的人：浮在输入框旁边，不把下面的内容往下推；最多露出四五行 */}
      {hits.length ? (
        <div ref={list} role="listbox" onMouseDown={(e) => e.preventDefault()}
          className={`absolute z-30 overflow-y-auto overscroll-contain rounded-xl border hairline bg-[var(--panel)] p-1 shadow-xl ${up ? 'bottom-full mb-1' : 'top-[calc(100%+2px)]'} ${IS_ANDROID ? 'inset-x-0 max-h-[228px]' : 'left-0 max-h-[252px] w-[340px] max-w-full'}`}
          style={!up && label && !IS_ANDROID ? { left: 60 } : undefined}>
          {hits.map((c, i) => (
            <button key={c.address} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => add([c.address])}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 text-left ${IS_ANDROID ? 'h-[50px]' : 'h-11'} ${i === active ? 'bg-accent-soft' : ''}`}>
              <Avatar name={c.name || c.address} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium leading-tight">{c.name || c.address}</span>
                {c.name ? <span className="muted block truncate text-[12px] leading-tight">{c.address}</span> : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
