import { LogOut, PanelBottomClose } from 'lucide-react';
import { Dialog } from './ui.jsx';

// 第一次关闭窗口时询问；选择后记住，可在 设置 → 其他 里改
export default function CloseAskDialog({ open, onOpenChange, onChoose }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="关闭窗口时" width={420}>
      <div className="space-y-2.5 pb-1">
        <Choice icon={<PanelBottomClose size={20} />} title="缩到右下角托盘" desc="妙传在后台待命，右键「发送到」更快" primary onClick={() => onChoose('tray')} />
        <Choice icon={<LogOut size={20} />} title="直接退出" onClick={() => onChoose('quit')} />
        <p className="muted pt-1 text-center text-[12px]">之后可以在 设置 → 其他 里修改</p>
      </div>
    </Dialog>
  );
}

function Choice({ icon, title, desc, primary, onClick }) {
  return (
    <button onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left transition-colors ${primary ? 'border-[var(--accent)] bg-accent-soft hover:brightness-[0.98]' : 'border-[var(--line-strong)] hover:bg-[var(--panel-2)]'}`}>
      <span className={`flex size-10 items-center justify-center rounded-[12px] ${primary ? 'bg-accent text-white' : 'bg-[var(--panel-2)] text-[var(--muted)]'}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{title}</span>
        {desc ? <span className="muted block text-[13px]">{desc}</span> : null}
      </span>
    </button>
  );
}
