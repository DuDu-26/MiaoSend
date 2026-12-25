// 写信草稿：附件的增删，以及用附件名自动填主题（主题空着时才填，自己写的主题不动）

/** 拖进来的文件该去哪：写信页和打开着的回信框都当附件，其他时候才是快速发送 */
export function dropTarget(view, replyOpen) {
  if (view === 'compose') return 'compose';
  return view === 'mail' && replyOpen ? 'reply' : 'quick';
}

/** 去掉扩展名的附件名，用来当主题：季度报告.docx → 季度报告，资料.tar.gz → 资料 */
export function titleOf(name) {
  const base = name.replace(/\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,8}$/i, '').replace(/\.tar$/i, '');
  return base.trim() || name;
}

export function emptyDraft() { return { to: [], cc: [], bcc: [], subject: '', autoSubject: '', html: '', files: [], showCc: false }; }

/** 主题是自动填的，并且没有被改过 */
export const isAutoSubject = (d) => !!d.autoSubject && d.subject === d.autoSubject;

/** 合并附件列表，同一个文件只留一份 */
export function mergeAttachments(files, list) {
  const seen = new Set(files.map((f) => f.path));
  const out = [...files];
  for (const f of list) if (!seen.has(f.path)) { seen.add(f.path); out.push(f); }
  return out;
}

/** 加附件；主题空着时填第一个附件的名字 */
export function addToDraft(d, list) {
  const files = mergeAttachments(d.files, list);
  if (!files.length || d.subject.trim()) return { ...d, files };
  const subject = titleOf(files[0].name);
  return { ...d, files, subject, autoSubject: subject };
}

/** 去掉附件；自动填的主题跟着换成剩下的第一个附件，没有附件了就清空 */
export function removeFromDraft(d, path) {
  const files = d.files.filter((f) => f.path !== path);
  if (!isAutoSubject(d)) return { ...d, files };
  const subject = files.length ? titleOf(files[0].name) : '';
  return { ...d, files, subject, autoSubject: subject };
}
