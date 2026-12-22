import { avatarColor, extColor, IS_ANDROID } from '../util.js';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { FileText, MessageSquareText, X } from 'lucide-react';

export function Switch({ checked, onCheckedChange, id }) {
  return (
    <SwitchPrimitive.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="relative h-[22px] w-[38px] shrink-0 cursor-pointer rounded-full bg-[var(--line-strong)] transition-colors duration-200 data-[state=checked]:bg-accent"
    >
      <SwitchPrimitive.Thumb className="block size-[18px] translate-x-[2px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out-quint data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, footer, width = 520, height }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" />
        {/* 用 flex 居中，不用 translate：旧版 WebView2 / 麒麟的 WebKit 上 translate 和动画叠加会让弹窗从右下角飞进来 */}
        {/* 手机上铺满全屏，让出状态栏、导航栏和键盘 */}
        <div className={`pointer-events-none fixed inset-0 z-50 flex items-center justify-center ${IS_ANDROID ? 'mobile-sheet' : 'p-4'}`}>
          <DialogPrimitive.Content
            className={`dialog-content panel pointer-events-auto flex max-h-full w-full flex-col outline-none ${IS_ANDROID ? 'h-full' : 'rounded-2xl shadow-2xl'}`}
            style={IS_ANDROID ? undefined : { maxWidth: width, height: height ? `min(${height}px, calc(100vh - 32px))` : undefined }}
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <div className="flex items-center justify-between gap-4 px-5 pb-3 pt-4">
              <div>
                <DialogPrimitive.Title className="text-[17px] font-semibold">{title}</DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="muted mt-0.5 text-[13px]">{description}</DialogPrimitive.Description>
                ) : (
                  <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
                )}
              </div>
              <DialogPrimitive.Close className="btn btn-ghost icon-btn -mr-2 h-8 w-8" aria-label="关闭">
                <X size={17} />
              </DialogPrimitive.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
            {footer ? <div className="hairline flex items-center justify-end gap-2 border-t px-5 py-3">{footer}</div> : null}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Avatar({ name = '?', size = 34 }) {
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: avatarColor(name) }}>{[...name.trim()][0] || '?'}</div>
  );
}

export function TextBadge({ size = 36 }) {
  return (
    <div className="flex shrink-0 items-center justify-center rounded-[10px] bg-accent text-white"
      style={{ width: size, height: size, boxShadow: 'inset 0 -2px 0 rgb(0 0 0 / .12)' }}>
      <MessageSquareText size={size * 0.5} strokeWidth={2} />
    </div>
  );
}

export function FileBadge({ name, size = 36 }) {
  const [color, ext] = extColor(name);
  if (size < 24) {
    return (
      <div className="flex shrink-0 items-center justify-center rounded-[5px] text-white" style={{ width: size, height: size, background: color }}>
        <FileText size={size * 0.62} strokeWidth={2.2} />
      </div>
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-[10px] font-bold uppercase tracking-wide text-white"
      style={{ width: size, height: size, fontSize: size >= 34 ? 10 : 9, background: color, boxShadow: 'inset 0 -2px 0 rgb(0 0 0 / .12)' }}
    >
      {ext.slice(0, 4)}
    </div>
  );
}

export function Label({ children, hint, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-[var(--muted)]">
      {children}
      {hint ? <span className="muted ml-1.5 font-normal">{hint}</span> : null}
    </label>
  );
}
