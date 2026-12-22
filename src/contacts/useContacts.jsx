import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { emptyBook, findByAddr, harvest, initials, mergeHints, readBook } from './contacts.js';

const Ctx = createContext(null);
export const ContactsProvider = Ctx.Provider;
/** { people, groups, hints, nameOf(邮箱), update(fn), touch(邮箱们) } */
export const useContactBook = () => useContext(Ctx);

/** 联系人：读本机存的，来信和已发送有新人时自动补进来 */
export function useContacts(cfg, inbox, sent) {
  const [book, setBook] = useState(emptyBook);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(book);

  useEffect(() => {
    // 读取出错时不标记 loaded，也就不会用空的盖掉原来的
    window.api.storeGet('contacts').then((v) => { ref.current = readBook(v); setBook(ref.current); setLoaded(true); })
      .catch((e) => toast.error('读取联系人失败', { description: String(e) }));
  }, []);

  /** 改联系人并存盘；返回改之前的，撤销时用 */
  const update = useCallback((fn) => {
    const prev = ref.current;
    const next = fn(prev);
    if (next === prev) return prev;
    ref.current = next;
    setBook(next);
    window.api.storeSet('contacts', next).catch((e) => toast.error('保存联系人失败', { description: String(e) }));
    return prev;
  }, []);

  const me = useMemo(() => [cfg?.fromAddress, cfg?.userName], [cfg?.fromAddress, cfg?.userName]);
  useEffect(() => {
    if (loaded && cfg) update((b) => harvest(b, { inbox: inbox.items, sent: sent.items, recipients: cfg.recipients, me }));
  }, [loaded, inbox.items, sent.items, cfg?.recipients, me, update]);
  const touch = useCallback((touched) => { if (loaded) update((b) => harvest(b, { touched, me })); }, [loaded, me, update]);

  return useMemo(() => {
    const people = book.people.map((p) => ({ ...p, py: initials(p.name) }));
    return { people, groups: book.groups, hints: mergeHints(book), nameOf: (a) => findByAddr(book, a)?.name || '', update, touch };
  }, [book, update, touch]);
}
