// node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { byLetter, emptyBook, findByAddr, harvest, initials, mergeHints, mergePeople, mergeRecipients, parseAddrs, removePerson, saveGroup, savePerson, searchPeople, setMembers, suggest } from '../src/contacts/contacts.js';

const mail = (fromName, fromAddr, ts = 1) => ({ fromName, fromAddr, ts });
const withPy = (b) => b.people.map((p) => ({ ...p, py: initials(p.name) }));

test('拼音首字母', () => {
  assert.equal(initials('张敏'), 'zm');
  assert.equal(initials('曾小贤'), 'zxx');
  assert.equal(initials('Tom 李'), 'toml');
});
test('粘贴带名字的收件人', () => {
  assert.deepEqual(parseAddrs('张三 <a@b.cn>; 李四 <c@d.cn>, e@f.cn'), ['a@b.cn', 'c@d.cn', 'e@f.cn']);
});
test('来信入库：用最近的名字，不收自己和自动发信地址，重复收取不产生变化', () => {
  const src = { inbox: [mail('旧名', 'A@x.cn', 1), mail('"张敏"', 'a@x.cn', 2), mail('我', 'me@x.cn'), mail('系统', 'no-reply@x.cn'), mail('b@x.cn', 'b@x.cn')], sent: [{ ts: 3, rcpt: [{ name: '李四', address: 'l@x.cn' }] }], me: ['ME@x.cn'] };
  const b = harvest(emptyBook(), src);
  assert.deepEqual(b.people.map((p) => p.name).sort(), ['', '张敏', '李四'].sort());
  assert.equal(harvest(b, src), b);
  // 邮件从列表里消失后人还在
  assert.equal(harvest(b, { inbox: [] }), b);
});
test('自己改的名字不被覆盖，没改过的跟着来信更新', () => {
  let b = harvest(emptyBook(), { inbox: [mail('张敏', 'a@x.cn', 1), mail('李四', 'l@x.cn', 1)] });
  b = savePerson(b, { ...findByAddr(b, 'a@x.cn'), name: '张主任' });
  b = harvest(b, { inbox: [mail('zhangmin', 'a@x.cn', 9), mail('李四（二所）', 'l@x.cn', 9)] });
  assert.equal(findByAddr(b, 'a@x.cn').name, '张主任');
  assert.equal(findByAddr(b, 'l@x.cn').name, '李四（二所）');
});
test('删掉的人不会自己回来，手动添加可以', () => {
  const src = { inbox: [mail('张敏', 'a@x.cn')] };
  let b = harvest(emptyBook(), src);
  b = removePerson(b, b.people[0].id);
  assert.equal(harvest(b, src).people.length, 0);
  b = savePerson(b, { name: '张敏', emails: ['a@x.cn'] });
  assert.equal(b.removed.length, 0);
  assert.equal(b.people.length, 1);
});
test('第一次入库的不标“新”，之后新来信的才标', () => {
  let b = harvest(emptyBook(), { recipients: [{ name: '甲', address: 'a@x.cn' }], now: 1000e3 });
  b = harvest(b, { inbox: [mail('旧人', 'old@x.cn', 900), mail('新人', 'new@x.cn', 1100)], now: 1200e3 });
  assert.equal(findByAddr(b, 'old@x.cn').createdAt, 0);
  assert.equal(findByAddr(b, 'new@x.cn').createdAt, 1200e3);
});
test('同名合并', () => {
  let b = harvest(emptyBook(), { inbox: [mail('刘洋', 'a@x.cn', 5), mail('刘洋', 'b@163.com', 1)] });
  const [h] = mergeHints(b);
  b = mergePeople(b, h.ids);
  assert.deepEqual(b.people.map((p) => p.emails), [['a@x.cn', 'b@163.com']]);
  assert.equal(mergeHints(b).length, 0);
  assert.equal(harvest(b, { inbox: [mail('刘洋', 'b@163.com', 1)] }).people.length, 1);
});
test('分组：选成员、候选里能整组选', () => {
  let b = harvest(emptyBook(), { inbox: [mail('张敏', 'a@x.cn'), mail('李四', 'l@x.cn')] });
  b = saveGroup(b, { id: 'g', name: '评审组' });
  b = setMembers(b, 'g', ['a@x.cn', 'new@x.cn']);
  assert.equal(b.people.filter((p) => p.groups.includes('g')).length, 2);
  // 顺手加进来的人之后来信还能补上名字
  assert.equal(findByAddr(harvest(b, { inbox: [mail('新人', 'new@x.cn', 3)] }), 'new@x.cn').name, '新人');
  const [g] = suggest({ people: withPy(b), groups: b.groups }, 'psz');
  assert.deepEqual(g.addresses.sort(), ['a@x.cn', 'new@x.cn']);
  b = setMembers(b, 'g', ['l@x.cn']);
  assert.deepEqual(b.people.filter((p) => p.groups.includes('g')).map((p) => p.name), ['李四']);
});
test('搜索：一个字母不匹配域名；按字母分段', () => {
  const p = withPy(harvest(emptyBook(), { inbox: [mail('张敏', 'zm@cncc.cn'), mail('陈静', 'j@cncc.cn'), mail('', '10086@cncc.cn')] }));
  assert.deepEqual(searchPeople(p, 'c').map((x) => x.name), ['陈静']);
  assert.equal(searchPeople(p, 'cncc').length, 3);
  assert.deepEqual(byLetter(p).map(([l]) => l), ['C', 'Z', '#']);
});
test('快速发送：保留原来的勾选', () => {
  const r = mergeRecipients([{ name: '甲', address: 'a@x.cn', checked: false }, { name: '乙', address: 'b@x.cn', checked: true }], ['A@x.cn', 'c@x.cn'], () => '丙');
  assert.deepEqual(r, [{ name: '甲', address: 'a@x.cn', checked: false }, { name: '丙', address: 'c@x.cn', checked: true }]);
});
