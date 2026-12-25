import test from 'node:test';
import assert from 'node:assert/strict';
import { addToDraft, dropTarget, emptyDraft, removeFromDraft, titleOf } from '../src/draft.js';

const f = (name) => ({ path: '/a/' + name, name, size: 1 });

test('附件名去掉扩展名', () => {
  assert.equal(titleOf('季度报告.docx'), '季度报告');
  assert.equal(titleOf('资料.tar.gz'), '资料');
  assert.equal(titleOf('录像.mp4'), '录像');
  assert.equal(titleOf('方案v1.2'), '方案v1.2');
  assert.equal(titleOf('关于2.0版方案'), '关于2.0版方案');
  assert.equal(titleOf('.gitignore'), '.gitignore');
});

test('主题空着时用第一个附件的名字，再加附件不变', () => {
  let d = addToDraft(emptyDraft(), [f('甲.docx'), f('乙.pdf')]);
  assert.equal(d.subject, '甲');
  d = addToDraft(d, [f('丙.pdf'), f('甲.docx')]);
  assert.equal(d.subject, '甲');
  assert.equal(d.files.length, 3);
});

test('自己写的主题不覆盖，只有空格算没写', () => {
  assert.equal(addToDraft({ ...emptyDraft(), subject: '通知' }, [f('甲.docx')]).subject, '通知');
  assert.equal(addToDraft({ ...emptyDraft(), subject: '  ' }, [f('甲.docx')]).subject, '甲');
  assert.equal(addToDraft(emptyDraft(), []).subject, '');
});

test('删附件时，自动填的主题跟着变，改过的不动', () => {
  let d = addToDraft(emptyDraft(), [f('甲.docx'), f('乙.pdf')]);
  assert.equal(removeFromDraft({ ...d, subject: '甲（终版）' }, '/a/甲.docx').subject, '甲（终版）');
  assert.equal(removeFromDraft({ ...d, subject: '' }, '/a/甲.docx').subject, '');
  d = removeFromDraft(d, '/a/甲.docx');
  assert.equal(d.subject, '乙');
  assert.equal(removeFromDraft(d, '/a/乙.pdf').subject, '');
});

test('回信框开着时，拖进来的文件不走快速发送', () => {
  assert.equal(dropTarget('mail', true), 'reply');
  assert.equal(dropTarget('mail', false), 'quick');
  assert.equal(dropTarget('compose', false), 'compose');
  assert.equal(dropTarget('home', false), 'quick');
});
