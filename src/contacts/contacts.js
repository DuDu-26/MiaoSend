// 写信时可选的人：设置里的收件人 + 来信自带的名字 + 发过信的地址

const LETTERS = 'ABCDEFGHJKLMNOPQRSTWXYZ';
const BOUNDS = [...'阿芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝'];
// 作姓氏时读音不同的字
const SURNAME = { 曾: 'Z', 单: 'S', 仇: 'Q', 解: 'X', 查: 'Z', 翟: 'Z', 区: 'O', 朴: 'P', 冼: 'X', 缪: 'M', 覃: 'Q', 盖: 'G' };
let collator;
/** 拼音首字母：张敏 → zm（用系统自带的拼音排序推出来，不带字典） */
export function initials(name = '') {
  collator ||= new Intl.Collator('zh-CN-u-co-pinyin');
  return [...name].map((ch, i) => {
    if (!/[\u4e00-\u9fff]/.test(ch)) return /[a-z0-9]/i.test(ch) ? ch : '';
    if (i === 0 && SURNAME[ch]) return SURNAME[ch];
    let k = -1;
    for (let j = 0; j < BOUNDS.length && collator.compare(BOUNDS[j], ch) <= 0; j++) k = j;
    return k < 0 ? '' : LETTERS[k];
  }).join('').toLowerCase();
}

export const isAddr = (s) => /^[^\s@<>]+@[^\s@<>]+$/.test(s);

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

/** 汇总联系人，常来往的排前面。名字优先用设置里填的，其次用最近一封来信自带的 */
export function buildContacts({ recipients = [], inbox = [], sent = [], me = [] }) {
  const map = new Map();
  const self = new Set(me.filter(Boolean).map((a) => a.toLowerCase()));
  const get = (address) => {
    const key = address.toLowerCase();
    if (!map.has(key)) map.set(key, { address, name: '', nameTs: 0, count: 0, last: 0 });
    return map.get(key);
  };
  for (const r of recipients) {
    if (!isAddr(r.address || '')) continue;
    const c = get(r.address);
    if (r.name) { c.name = r.name; c.nameTs = Infinity; }
    c.count += 3;
  }
  for (const m of inbox) {
    if (!isAddr(m.fromAddr || '') || self.has(m.fromAddr.toLowerCase())) continue;
    const c = get(m.fromAddr);
    c.count += 1;
    c.last = Math.max(c.last, m.ts);
    if (m.fromName && m.fromName !== m.fromAddr && m.ts > c.nameTs) { c.name = m.fromName; c.nameTs = m.ts; }
  }
  // 已发送的列表里只有显示名；没有名字时才是地址
  for (const m of sent) {
    for (const t of m.to || []) {
      const c = isAddr(t) ? (self.has(t.toLowerCase()) ? null : get(t)) : [...map.values()].find((x) => x.name === t);
      if (c) { c.count += 2; c.last = Math.max(c.last, m.ts); }
    }
  }
  return [...map.values()]
    .map(({ address, name, count, last }) => ({ address, name, count, last, py: initials(name) }))
    .sort((a, b) => b.count - a.count || b.last - a.last);
}

/** 按名字、拼音首字母、邮箱找人；开头就对上的排前面 */
export function searchContacts(contacts, query, exclude = [], limit = 20) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const skip = new Set(exclude.map((a) => a.toLowerCase()));
  const rank = (c) => {
    const name = c.name.toLowerCase(), addr = c.address.toLowerCase();
    if (name.startsWith(q) || c.py.startsWith(q)) return 0;
    if (addr.startsWith(q)) return 1;
    if (name.includes(q)) return 2;
    // 域名大家都一样，打到三个字母以上才拿来比
    if (c.py.includes(q) || (q.length > 2 ? addr : addr.split('@')[0]).includes(q)) return 3;
    return -1;
  };
  return contacts.filter((c) => !skip.has(c.address.toLowerCase())).map((c) => [rank(c), c]).filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, c]) => c);
}
