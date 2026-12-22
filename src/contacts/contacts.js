// 联系人：来信、已发送自动入库，本机存成 contacts.json。这里只有纯函数，状态在 useContacts.jsx
// 结构：{ people: [{ id, name, named, nameTs, emails, groups, star, count, last, createdAt }], groups: [{ id, name }], removed: [邮箱], notSame: [名字], since }
// named = 名字是用户自己填的，来信不再覆盖；removed = 用户删掉的，不再自动加回来；emails[0] 是默认邮箱

const LETTERS = 'ABCDEFGHJKLMNOPQRSTWXYZ';
const BOUNDS = [...'阿芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝'];
// 作姓氏时读音不同的字
const SURNAME = { 曾: 'Z', 单: 'S', 仇: 'Q', 解: 'X', 查: 'Z', 翟: 'Z', 区: 'O', 朴: 'P', 冼: 'X', 缪: 'M', 覃: 'Q', 盖: 'G' };
const collator = new Intl.Collator('zh-CN-u-co-pinyin');
/** 拼音首字母：张敏 → zm（用系统自带的拼音排序推出来，不带字典） */
export function initials(name = '') {
  return [...name].map((ch, i) => {
    if (!/[\u4e00-\u9fff]/.test(ch)) return /[a-z0-9]/i.test(ch) ? ch : '';
    if (i === 0 && SURNAME[ch]) return SURNAME[ch];
    let k = -1;
    for (let j = 0; j < BOUNDS.length && collator.compare(BOUNDS[j], ch) <= 0; j++) k = j;
    return k < 0 ? '' : LETTERS[k];
  }).join('').toLowerCase();
}

export const isAddr = (s) => /^[^\s@<>]+@[^\s@<>]+$/.test(s);
const low = (s) => (s || '').toLowerCase();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** 拆开输入或粘贴的收件人，认得「张三 <a@b.cn>; 李四 <c@d.cn>」 */
export function parseAddrs(s) {
  if (/<[^<>\s]+@[^<>\s]+>/.test(s)) {
    return s.split(/[,，;；\n]+/).flatMap((part) => {
      const m = part.match(/<([^<>\s]+@[^<>\s]+)>/);
      return m ? [m[1]] : parseAddrs(part);
    });
  }
  return s.split(/[,，;；\s]+/).map((x) => x.trim()).filter(Boolean);
}

export const emptyBook = () => ({ people: [], groups: [], removed: [], notSame: [], since: 0 });
export const readBook = (v) => ({ ...emptyBook(), ...(v && typeof v === 'object' && !Array.isArray(v) ? v : {}) });
export const personLabel = (p) => p.name || p.emails[0];
export const findByAddr = (book, address) => book.people.find((p) => p.emails.some((e) => low(e) === low(address)));

// 系统自动发信的地址不入库
const ROBOT = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)([@+._-]|$)/i;

/** 来信里的名字：去掉引号；其实是邮箱的不算名字 */
function cleanName(name, address) {
  const n = (name || '').trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
  return !n || n.includes('@') || low(n) === low(address) ? '' : n;
}

/**
 * 把新见到的人并进联系人，没有变化时返回原来的 book。
 * recipients = 快速发送的收件人；touched = 刚发过信的地址
 */
export function harvest(book, { inbox = [], sent = [], recipients = [], touched = [], me = [], now = Date.now() }) {
  const skip = new Set([...me, ...book.removed].filter(Boolean).map(low));
  const byAddr = new Map();
  for (const p of book.people) for (const e of p.emails) byAddr.set(low(e), p);
  const seen = new Map(); // 地址 → { address, name, nameTs, count, last, manual }
  const hit = (address, name, ts, weight, manual) => {
    if (!isAddr(address || '') || (skip.has(low(address)) && !manual) || (!manual && ROBOT.test(address))) return;
    const k = low(address);
    const s = seen.get(k) || { address, name: '', nameTs: 0, count: 0, last: 0, manual: false };
    s.count += weight;
    s.last = Math.max(s.last, ts);
    const n = cleanName(name, address);
    if (n && (manual || (!s.manual && ts > s.nameTs))) { s.name = n; s.nameTs = ts; s.manual = !!manual; }
    seen.set(k, s);
  };
  for (const m of inbox) hit(m.fromAddr, m.fromName, m.ts, 1);
  for (const m of sent) for (const r of m.rcpt || []) hit(r.address, r.name, m.ts, 2);
  for (const a of touched) hit(a, '', Math.floor(now / 1000), 0);
  for (const r of recipients) hit(r.address, r.name, 0, 3, true);

  // 开始用联系人之后才来往的人算“新”，第一次入库的一大批不算
  const since = book.since || now;
  const patch = new Map();
  const added = [];
  for (const [k, s] of seen) {
    const p = byAddr.get(k);
    if (!p) {
      added.push({ id: uid(), name: s.name, named: s.manual, nameTs: s.nameTs, emails: [s.address], groups: [], star: false, count: s.count, last: s.last, createdAt: s.last * 1000 > since ? now : 0 });
      continue;
    }
    const cur = patch.get(p.id) || { ...p, sum: 0 };
    cur.sum += s.count;
    cur.last = Math.max(cur.last, s.last);
    if (s.name && !cur.named && s.nameTs > cur.nameTs) { cur.name = s.name; cur.nameTs = s.nameTs; }
    patch.set(p.id, cur);
  }
  let changed = added.length > 0;
  const people = book.people.map((p) => {
    const c = patch.get(p.id);
    if (!c) return p;
    const { sum, ...next } = c;
    next.count = Math.max(p.count, sum);
    if (next.count === p.count && next.last === p.last && next.name === p.name && next.nameTs === p.nameTs) return p;
    changed = true;
    return next;
  });
  return changed ? { ...book, since, people: [...people, ...added] } : book;
}

/** 新建或修改；填的邮箱如果在别人名下，会挪过来 */
export function savePerson(book, person) {
  const p = { id: uid(), nameTs: 0, groups: [], star: false, count: 0, last: 0, createdAt: 0, ...person, named: !!person.name };
  const mine = new Set(p.emails.map(low));
  const old = book.people.find((x) => x.id === p.id);
  const dropped = (old?.emails || []).filter((e) => !mine.has(low(e)));
  const others = book.people.filter((x) => x.id !== p.id).map((x) => (x.emails.some((e) => mine.has(low(e))) ? { ...x, emails: x.emails.filter((e) => !mine.has(low(e))) } : x)).filter((x) => x.emails.length);
  return { ...book, people: [...others, p], removed: [...book.removed.filter((a) => !mine.has(low(a))), ...dropped.map(low)] };
}
export function removePerson(book, id) {
  const p = book.people.find((x) => x.id === id);
  if (!p) return book;
  return { ...book, people: book.people.filter((x) => x.id !== id), removed: [...new Set([...book.removed, ...p.emails.map(low)])] };
}

/** 同名、邮箱不同的人，问要不要合并 */
export function mergeHints(book) {
  const by = new Map();
  for (const p of book.people) if (p.name && !book.notSame.includes(p.name)) by.set(p.name, [...(by.get(p.name) || []), p]);
  return [...by].filter(([, l]) => l.length > 1).map(([name, l]) => ({ name, ids: l.map((p) => p.id), emails: l.flatMap((p) => p.emails) }));
}
export function mergePeople(book, ids) {
  const list = book.people.filter((p) => ids.includes(p.id)).sort((a, b) => b.last - a.last);
  if (list.length < 2) return book;
  const [main] = list;
  const one = {
    ...main, emails: list.flatMap((p) => p.emails), groups: [...new Set(list.flatMap((p) => p.groups))], star: list.some((p) => p.star),
    named: list.some((p) => p.named), count: list.reduce((s, p) => s + p.count, 0), createdAt: Math.min(...list.map((p) => p.createdAt)),
  };
  return { ...book, people: [...book.people.filter((p) => !ids.includes(p.id)), one] };
}

export function saveGroup(book, group) {
  const g = { id: uid(), ...group };
  return { ...book, groups: book.groups.some((x) => x.id === g.id) ? book.groups.map((x) => (x.id === g.id ? g : x)) : [...book.groups, g] };
}
export function removeGroup(book, id) {
  return { ...book, groups: book.groups.filter((g) => g.id !== id), people: book.people.map((p) => (p.groups.includes(id) ? { ...p, groups: p.groups.filter((g) => g !== id) } : p)) };
}
/** 分组成员改成这些邮箱对应的人；还不在联系人里的顺便加进来 */
export function setMembers(book, id, addresses) {
  let b = book;
  for (const a of addresses) if (!findByAddr(b, a)) b = savePerson(b, { name: '', emails: [a] });
  const want = new Set(addresses.map(low));
  return {
    ...b,
    people: b.people.map((p) => {
      const on = p.emails.some((e) => want.has(low(e)));
      return on === p.groups.includes(id) ? p : { ...p, groups: on ? [...p.groups, id] : p.groups.filter((g) => g !== id) };
    }),
  };
}

export const membersOf = (people, groupId) => people.filter((p) => p.groups.includes(groupId));
const freq = (a, b) => (b.star - a.star) || b.count - a.count || b.last - a.last;
/** 常用：加星的，再加上往来最多的几个 */
export const frequentPeople = (people, n = 8) => [...people].sort(freq).slice(0, Math.max(n, people.filter((p) => p.star).length));

/** 按拼音分段：[['C', [陈静]], …]，字母以外的归到 # */
export function byLetter(people) {
  const letter = (p) => { const c = (p.py || low(p.emails[0]))[0]?.toUpperCase(); return /[A-Z]/.test(c || '') ? c : '#'; };
  const map = new Map();
  for (const p of [...people].sort((a, b) => collator.compare(personLabel(a), personLabel(b)))) { const l = letter(p); map.set(l, [...(map.get(l) || []), p]); }
  return [...map].sort(([a], [b]) => (a === '#') - (b === '#') || (a < b ? -1 : 1));
}

const rankOf = (q, name, py, emails) => {
  const n = low(name);
  if (n.startsWith(q) || py.startsWith(q)) return 0;
  if (emails.some((e) => low(e).startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  // 域名大家都一样，打到三个字母以上才拿来比
  if (py.includes(q) || emails.some((e) => (q.length > 2 ? low(e) : low(e).split('@')[0]).includes(q))) return 3;
  return -1;
};
/** 按名字、拼音首字母、邮箱找人 */
export function searchPeople(people, query) {
  const q = low(query.trim());
  if (!q) return people;
  return people.map((p) => [rankOf(q, p.name, p.py, p.emails), p]).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0] || freq(a[1], b[1])).map(([, p]) => p);
}
/** 写信输入框的候选：分组 + 每个邮箱一行 */
export function suggest({ people, groups }, query, exclude = [], limit = 20) {
  const q = low(query.trim());
  if (!q) return [];
  const skip = new Set(exclude.map(low));
  const g = groups.map((x) => ({ key: x.id, name: x.name, group: true, addresses: membersOf(people, x.id).map((p) => p.emails[0]) }))
    .filter((x) => x.addresses.some((a) => !skip.has(low(a))) && [0, 2].includes(rankOf(q, x.name, initials(x.name), [])));
  const one = searchPeople(people, q).flatMap((p) => p.emails.filter((e) => !skip.has(low(e))).map((e) => ({ key: e, name: p.name, addresses: [e] })));
  return [...g, ...one].slice(0, limit);
}

/** 快速发送的收件人改成这些邮箱：原来有的保留勾选状态，新加的默认勾上 */
export function mergeRecipients(old, addresses, nameOf) {
  return addresses.map((a) => old.find((r) => low(r.address) === low(a)) || { name: nameOf(a), address: a, checked: true });
}
