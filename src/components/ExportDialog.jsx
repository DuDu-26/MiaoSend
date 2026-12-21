// 导出待办：选时间范围，预览周报文字（可复制 / 存 txt），或导出 Excel
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Clock, Copy, FileSpreadsheet, FileText, ListTodo, Loader2 } from 'lucide-react';
import { Dialog } from './ui.jsx';
import { DateDrop, DateField } from './DatePicker.jsx';
import { buildSummary, exportName, exportXlsx, inRange, RANGES, rangeLabel, rangeOf, weeklyText } from '../todo/exportTodos.js';

export default function ExportDialog({ open, onOpenChange, todos }) {
  const [rid, setRid] = useState('week');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(null);
  const range = rangeOf(rid, from, to);
  const text = useMemo(() => weeklyText(todos, range), [todos, range[0], range[1]]);
  const stats = useMemo(() => {
    const rows = buildSummary(todos, range);
    return { total: inRange(todos, range).length, done: rows.reduce((n, r) => n + r[2], 0), added: rows.reduce((n, r) => n + r[1], 0) };
  }, [todos, range[0], range[1]]);

  async function save(kind) {
    const ext = kind === 'xlsx' ? 'xlsx' : 'txt';
    const name = exportName(range, ext);
    try {
      setBusy(kind);
      const path = await window.api.pickExportPath?.(name, ext, kind === 'xlsx' ? 'Excel 表格' : '文本');
      if (!path) return;
      const bytes = kind === 'xlsx' ? exportXlsx(todos, range) : new TextEncoder().encode('\ufeff' + text.replace(/\n/g, '\r\n'));
      await window.api.writeExport(path, bytes);
      toast.success(kind === 'xlsx' ? '已导出 Excel' : '已保存周报', { description: window.api.platform === 'android' ? undefined : path });
    } catch (e) { toast.error('导出失败', { description: String(e) }); } finally { setBusy(null); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text); toast.success('周报已复制'); }
    catch { toast.error('复制失败'); }
  }

  const chip = (on) => `h-8 rounded-[9px] text-[13px] font-medium transition-colors ${on ? 'bg-accent text-white shadow-sm' : 'muted hover:text-[var(--text)]'}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="导出待办" width={640}
      footer={
        <div className="flex items-center gap-2">
          <button className="btn btn-outline" onClick={() => save('txt')} disabled={!!busy}>{busy === 'txt' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}存为 txt</button>
          <span className="flex-1" />
          <button className="btn btn-primary" onClick={() => save('xlsx')} disabled={!!busy}>{busy === 'xlsx' ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}导出 Excel</button>
        </div>
      }>
      <div className="flex flex-col gap-4 px-5 pb-2">
        <div className="grid grid-cols-6 gap-1 rounded-[12px] bg-[var(--panel-2)] p-1">
          {RANGES.map((r) => <button key={r.id} className={chip(rid === r.id)} onClick={() => { setRid(r.id); setPick(null); if (r.id === 'custom' && !from) { const [a, b] = range; setFrom(a); setTo(b); } }}>{r.name}</button>)}
        </div>
        {rid === 'custom' ? (
          <div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <DateField small value={from} onChange={setFrom} open={pick === 'from'} onOpenChange={(o) => setPick(o ? 'from' : null)} clearable={false} />
              <span className="muted text-[13px]">至</span>
              <DateField small value={to} onChange={setTo} open={pick === 'to'} onOpenChange={(o) => setPick(o ? 'to' : null)} clearable={false} />
            </div>
            <DateDrop open={!!pick} value={pick === 'from' ? from : to} onPick={(d) => {
              if (pick === 'from') { setFrom(d); if (to && d > to) setTo(d); } else { setTo(d); if (from && d < from) setFrom(d); }
              setPick(null);
            }} />
          </div>
        ) : null}

        <div className="grid grid-cols-3 gap-2">
          {[[ListTodo, '涉及待办', stats.total], [Clock, '期间新增', stats.added], [CheckCircle2, '期间完成', stats.done]].map(([I, n, v]) => (
            <div key={n} className="flex items-center gap-3 rounded-xl bg-[var(--panel-2)] px-3.5 py-3">
              <span className="flex size-9 items-center justify-center rounded-[10px] bg-accent-soft text-accent"><I size={17} /></span>
              <div><div className="text-[20px] font-semibold leading-none">{v}</div><div className="muted mt-1 text-[12px]">{n}</div></div>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--line)]">
          <div className="flex h-10 items-center gap-2 border-b border-[var(--line)] bg-[var(--panel-2)] pl-3.5 pr-1.5">
            <span className="text-[13px] font-medium">周报文字</span>
            <span className="muted text-[12px]">{rangeLabel(range)}</span>
            <span className="flex-1" />
            <button className="btn btn-ghost h-8 px-2.5 text-[13px]" onClick={copy}><Copy size={14} />复制</button>
          </div>
          <pre className="max-h-[260px] overflow-auto whitespace-pre-wrap px-4 py-3 font-[inherit] text-[13px] leading-[1.75]">{text}</pre>
        </div>
      </div>
    </Dialog>
  );
}
