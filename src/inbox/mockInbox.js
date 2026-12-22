// 浏览器预览用的假邮件
const now = Math.floor(Date.now() / 1000);
const today = Math.floor(new Date(new Date().toDateString()).getTime() / 1000);
const D = [
  ['王建国', 'wangjg@cncc.cn', '关于报送 2027 年度预算编制材料的通知', '各部门：根据公司年度工作安排，现启动 2027 年度预算编制工作。请各部门按照附件模板，结合本部门 2027 年重点工作计划，于 12 月 11 日（周五）前报送本部门预算编制材料。', today + 9.7 * 3600, false, ['2027年度预算编制模板.xlsx', '编制说明.docx']],
  ['张敏', 'zhangmin@cncc.cn', '【会议通知】12 月 10 日项目评审会', '定于 12 月 10 日（周四）14:30 在 302 会议室召开项目评审会，请相关同志准时参加。', today + 9.25 * 3600, false, ['评审议程.pdf'], true],
  ['信息中心', 'it@cncc.cn', '内网邮箱系统升级公告', '为提升邮件系统稳定性，信息中心将于本周六 22:00 至次日 02:00 进行系统升级，期间邮件收发可能中断。', today + 8.5 * 3600, true, []],
  ['刘洋', 'liuyang@cncc.cn', '回复：设计图纸第三版修改意见', '收到，第 4、7 两处已按意见修改，其余部分本周四前给出新版，届时再请您过目。', today - 86400 + 16 * 3600, true, ['设计图纸-v3.pdf', '现场照片.jpg']],
  ['陈静', 'chenj@cncc.cn', '请于本周五前提交年度个人总结', '各位同事：2026 年度个人工作总结请于 12 月 11 日前提交至本部门负责人。', today - 86400 + 10 * 3600, true, ['个人总结模板.docx']],
  ['王建国', 'wangjg@cncc.cn', '关于做好岁末年初安全生产工作的通知', '各单位：岁末年初是安全生产的关键时期，为切实做好相关工作，现将有关事项通知如下。', today - 2 * 86400 + 15 * 3600, true, []],
  ['赵丽', 'zhaoli@cncc.cn', '差旅报销单据补充材料', '您 11 月提交的差旅报销单缺少住宿发票原件，请补充后交至财务部 2 楼。', today - 3 * 86400 + 11 * 3600, true, []],
  ['张敏', 'zhangmin@cncc.cn', '可研报告第二轮专家意见汇总', '附件为第二轮专家意见汇总表，请各专业负责人对照逐条回复，12 月 15 日前反馈。', today - 4 * 86400 + 9 * 3600, true, ['专家意见汇总.xlsx']],
  ['刘洋', 'liuyang_design@163.com', '现场照片补充', '内网附件太大，从外网邮箱发您。', today - 5 * 86400, true, []],
  ['综合管理部', 'office@cncc.cn', '关于 2027 年元旦放假安排的通知', '根据国务院办公厅通知精神，结合公司实际，现将 2027 年元旦放假安排通知如下。', today - 9 * 86400, true, []],
];
export const MOCK_MAILS = D.map(([fromName, fromAddr, subject, snippet, ts, seen, attachments, html], i) => ({
  uid: 100 - i, fromName, fromAddr, subject, snippet, ts: Math.min(ts, now - 60 * (i + 1)), date: '', seen, answered: false, flagged: false,
  size: 40000, attachments, partial: false, messageId: `m${i}@cncc.cn`, html: !!html, to: ['张三'], boxName: i === 1 ? '工作TOP' : '',
}));
export function mockDetail(uid) {
  const m = [...MOCK_MAILS, ...MOCK_SENT].find((x) => x.uid === uid);
  const text = m.snippet + '\n\n如有疑问，请联系' + m.fromName + '，分机 8021。\n\n' + m.fromName + '\n' + new Date(m.ts * 1000).toLocaleDateString('zh-CN');
  return {
    meta: m,
    to: [{ name: '张三', address: 'zhangsan@cncc.cn' }],
    cc: [{ name: '综合管理部全体', address: 'office-all@cncc.cn' }],
    replyTo: null,
    html: m.html ? `<div style="font-family:SimSun,serif;font-size:14px"><p>各位同事：</p><p>定于 <b style="color:#c00">12月10日（周四）14:30</b> 在 302 会议室召开项目评审会，请准时参加。</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>时间</th><th>议题</th></tr><tr><td>14:30</td><td>可研报告评审</td></tr><tr><td>15:30</td><td>设计方案讨论</td></tr></table><p>项目管理部</p></div>` : null,
    text,
    attachments: m.attachments.map((name, idx) => ({ idx, name, size: 30000 + idx * 41000, mime: '', ready: idx === 0 })),
    references: `<${m.messageId}>`,
  };
}
export const MOCK_SENT = [
  ['张三', 'zhangsan@cncc.cn', '回复：【会议通知】12 月 10 日项目评审会', '收到，我准时参加。', now - 3600, true, [], false, ['张敏']],
  ['张三', 'zhangsan@cncc.cn', '2027 年度预算编制材料（设计二所）', '王主任：附件是我们所的预算编制材料，请审阅。', now - 86400 - 7200, true, ['设计二所预算.xlsx'], false, ['王建国']],
].map(([fromName, fromAddr, subject, snippet, ts, seen, attachments, html, to], i) => ({
  uid: 500 - i, fromName, fromAddr, subject, snippet, ts, date: '', seen, answered: false, flagged: false, size: 2000, attachments, partial: false, messageId: `s${i}@cncc.cn`, to, rcpt: to.map((name) => ({ name, address: D.find((x) => x[0] === name)[1] })),
}));
