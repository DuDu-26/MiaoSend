// 待办导出：按时间范围生成 Excel（明细 + 按周汇总）和周报文字
import { addDays, parseYmd, todayYmd, ymd } from './todos.js';

const p2 = (n) => String(n).padStart(2, '0');
const msYmd = (ms) => (ms ? ymd(new Date(ms)) : '');
const md = (s) => { const d = parseYmd(s); return d ? `${d.getMonth() + 1}/${d.getDate()}` : ''; };
/** 某天所在周的周一 */
export const mondayOf = (s) => { const d = parseYmd(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return ymd(d); };

export const RANGES = [
  { id: 'week', name: '本周' },
  { id: 'lastweek', name: '上周' },
  { id: 'month', name: '本月' },
  { id: 'quarter', name: '本季度' },
  { id: 'year', name: '今年' },
  { id: 'custom', name: '自定义' },
];
/** 范围 → [开始, 结束]（含两头，YYYY-MM-DD） */
export function rangeOf(id, from, to) {
  const t = todayYmd(), d = new Date();
  const y = d.getFullYear(), m = d.getMonth();
  switch (id) {
    case 'week': { const s = mondayOf(t); return [s, addDays(s, 6)]; }
    case 'lastweek': { const s = addDays(mondayOf(t), -7); return [s, addDays(s, 6)]; }
    case 'month': return [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))];
    case 'quarter': { const q = Math.floor(m / 3) * 3; return [ymd(new Date(y, q, 1)), ymd(new Date(y, q + 3, 0))]; }
    case 'year': return [`${y}-01-01`, `${y}-12-31`];
    default: return [from || t, to || from || t];
  }
}
export const rangeLabel = ([a, b]) => (a === b ? md(a) : `${a.slice(0, 4)}/${md(a)} – ${a.slice(0, 4) === b.slice(0, 4) ? '' : b.slice(0, 4) + '/'}${md(b)}`);

const created = (t) => msYmd(t.createdAt) || '0000-00-00';
const doneDay = (t) => (t.done ? msYmd(t.doneAt) || msYmd(t.updatedAt) || todayYmd() : '');
/** 范围里有动静的待办：范围结束前就有，且范围开始时还没做完 */
export function inRange(todos, [a, b]) {
  return todos.filter((t) => created(t) <= b && (!t.done || doneDay(t) >= a));
}
function status(t) {
  if (t.done) return '已完成';
  return t.ddl && t.ddl < todayYmd() ? '逾期' : '进行中';
}
function onTime(t) {
  if (!t.done || !t.ddl) return '';
  const late = Math.round((parseYmd(doneDay(t)) - parseYmd(t.ddl)) / 86400000);
  return late <= 0 ? '按期' : `晚 ${late} 天`;
}
const nodesText = (t) => [...(t.nodes || [])].sort((x, y) => (x.date || '9').localeCompare(y.date || '9'))
  .map((n) => `${n.done ? '✓' : '○'} ${n.date ? md(n.date) + ' ' : ''}${n.title || '节点'}`).join('\n');
const source = (t) => (t.mail ? `邮件：${t.mail.from ? t.mail.from + '《' : '《'}${t.mail.subject || '无主题'}》` : '手动添加');

/** 范围里的每一周 [周一, 周日] */
function weeks([a, b]) {
  const out = [];
  for (let s = mondayOf(a); s <= b; s = addDays(s, 7)) out.push([s, addDays(s, 6)]);
  return out;
}

export function buildRows(todos, range) {
  const list = inRange(todos, range).sort((x, y) => (doneDay(x) || '9').localeCompare(doneDay(y) || '9') || (x.ddl || '9').localeCompare(y.ddl || '9'));
  return list.map((t, i) => [i + 1, t.title || '（无标题）', status(t), created(t).replace('0000-00-00', ''), t.ddl || '', doneDay(t), onTime(t), nodesText(t), source(t), t.note || '']);
}
export function buildSummary(todos, range) {
  return weeks(range).map(([s, e]) => {
    const done = todos.filter((t) => t.done && doneDay(t) >= s && doneDay(t) <= e);
    const timed = done.filter((t) => t.ddl);
    const ok = timed.filter((t) => onTime(t) === '按期').length;
    const added = todos.filter((t) => created(t) >= s && created(t) <= e).length;
    const open = todos.filter((t) => created(t) <= e && (!t.done || doneDay(t) > e)).length;
    return [`${md(s)}–${md(e)}`, added, done.length, ok, timed.length ? `${Math.round((ok / timed.length) * 100)}%` : '—', open];
  });
}

/** 周报文字：每周「完成 / 进行中 / 下周计划」 */
export function weeklyText(todos, range) {
  const out = [];
  for (const [s, e] of weeks(range)) {
    const ns = addDays(e, 1), ne = addDays(e, 7);
    const done = todos.filter((t) => t.done && doneDay(t) >= s && doneDay(t) <= e);
    const open = todos.filter((t) => created(t) <= e && (!t.done || doneDay(t) > e));
    const next = open.filter((t) => (t.ddl >= ns && t.ddl <= ne) || (t.nodes || []).some((n) => !n.done && n.date >= ns && n.date <= ne));
    const doing = open.filter((t) => !next.includes(t));
    const line = (t, extra) => `${t.title || '（无标题）'}${extra ? `（${extra}）` : ''}`;
    const nodeIn = (t, a, b) => (t.nodes || []).filter((n) => n.date >= a && n.date <= b).map((n) => (n.title || '节点') + (n.done ? '已完成' : ''));
    const sec = (name, arr) => (arr.length ? [`${name}`, ...arr.map((x, i) => `  ${i + 1}. ${x}`)] : [`${name}`, '  无']);
    out.push(`【${s.slice(0, 4)}年 ${md(s)}–${md(e)} 周报】`);
    out.push(...sec('一、本周完成', done.map((t) => line(t, [t.ddl ? onTime(t) : '', nodeIn(t, s, e).join('、')].filter(Boolean).join('，')))));
    out.push(...sec('二、进行中', doing.map((t) => line(t, [t.ddl ? `截止 ${md(t.ddl)}${t.ddl < todayYmd() && !t.done ? '，已逾期' : ''}` : '', nodeIn(t, s, e).join('、')].filter(Boolean).join('，')))));
    out.push(...sec('三、下周计划', next.map((t) => line(t, [t.ddl >= ns && t.ddl <= ne ? `${md(t.ddl)} 截止` : '', ...(t.nodes || []).filter((n) => !n.done && n.date >= ns && n.date <= ne).map((n) => `${md(n.date)} ${n.title || '节点'}`)].filter(Boolean).join('，')))));
    out.push('');
  }
  return out.join('\n').trim() + '\n';
}

// ---------------- 最小 xlsx 写入（无依赖） ----------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const col = (i) => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

function sheetXml({ head, rows, widths }) {
  const cell = (v, r, c, style) => {
    const ref = col(c) + (r + 1);
    if (typeof v === 'number') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v ?? '')}</t></is></c>`;
  };
  const all = [head, ...rows];
  const body = all.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c, r === 0 ? 1 : 2)).join('')}</row>`).join('');
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData>${rows.length ? `<autoFilter ref="A1:${col(head.length - 1)}${rows.length + 1}"/>` : ''}</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="微软雅黑"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="微软雅黑"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3071E1"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFDDE3EC"/></left><right style="thin"><color rgb="FFDDE3EC"/></right><top style="thin"><color rgb="FFDDE3EC"/></top><bottom style="thin"><color rgb="FFDDE3EC"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function buildXlsx(sheets) {
  const enc = new TextEncoder();
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.map((s, i) => (s.rows.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name)}'!$A$1:$${col(s.head.length - 1)}$${s.rows.length + 1}</definedName></definedNames>` : '')).slice(0, 1).join('')}</workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  return zip(files.map(([n, s]) => [n, enc.encode(s)]));
}

// 不压缩的 zip（xlsx 允许）
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const csize = central.reduce((n, a) => n + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

export const DETAIL_HEAD = ['序号', '事项', '状态', '创建日期', '截止日期', '完成日期', '是否按期', '节点', '来源', '备注'];
export const SUMMARY_HEAD = ['周', '新增', '完成', '其中按期', '按期率', '周末未完成'];

export function exportXlsx(todos, range) {
  return buildXlsx([
    { name: '明细', head: DETAIL_HEAD, rows: buildRows(todos, range), widths: [6, 36, 9, 12, 12, 12, 10, 26, 34, 30] },
    { name: '按周汇总', head: SUMMARY_HEAD, rows: buildSummary(todos, range), widths: [16, 8, 8, 10, 10, 12] },
  ]);
}
export const exportName = (range, ext) => `妙传待办_${range[0].replace(/-/g, '')}-${range[1].replace(/-/g, '')}.${ext}`;
export { p2 };
