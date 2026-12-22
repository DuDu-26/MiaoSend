import { useEffect, useState } from 'react';
import { BatteryCharging, BellRing, ListTodo, Mail, Send } from 'lucide-react';
import { Switch } from './ui.jsx';
import { IS_ANDROID } from '../util.js';

const KINDS = [
  ['notifyMail', Mail, '新邮件'],
  ['notifyTodo', ListTodo, '待办提醒'],
  ['notifySend', Send, '发送结果'],
];

/** 设置 → 通知：哪些事情发系统通知，试发一条；安卓上还有通知权限和后台运行 */
export default function NotifyTab({ d, set, open, calendarOn }) {
  const [state, setState] = useState(null); // 安卓：{ granted, battery }
  const [result, setResult] = useState(null); // null | 'ok' | 错误文字

  // 从系统设置页回来时重新看一次
  useEffect(() => {
    if (!open) return;
    setResult(null);
    if (!window.api.notifyPermission) return;
    const load = () => { if (document.visibilityState === 'visible') window.api.notifyPermission(false).then(setState).catch(() => {}); };
    load();
    document.addEventListener('visibilitychange', load);
    return () => document.removeEventListener('visibilitychange', load);
  }, [open]);

  async function allow() {
    const s = await window.api.notifyPermission(true).catch(() => null);
    setState(s);
    if (!s?.granted) window.api.openSystemSettings('notify'); // 以前拒绝过，系统不再弹窗，只能去设置里开
  }
  async function tryOne() {
    try {
      const shown = await window.api.notify({ channel: 'send', title: '妙传', body: '系统通知正常，新邮件和待办会这样提醒你' });
      setResult(shown ? 'ok' : IS_ANDROID ? '没有通知权限，请先允许' : '系统没有接收这条通知');
    } catch (e) { setResult(String(e)); }
  }

  const row = 'flex min-h-[52px] items-center gap-3 px-4 py-2 text-[14px]';
  return (
    <div className="space-y-4">
      {state && !state.granted ? (
        <div className="flex items-center gap-3 rounded-[12px] bg-accent-soft px-4 py-3 text-[14px]">
          <BellRing size={18} className="shrink-0 text-accent" />
          <span className="flex-1">手机还没允许妙传发通知</span>
          <button className="btn btn-primary h-8 px-3 text-[13px]" onClick={allow}>允许</button>
        </div>
      ) : null}

      <div className="divide-y divide-[var(--line)] rounded-[12px] bg-[var(--panel-2)]">
        {KINDS.map(([key, I, name]) => (
          <label key={key} className={row + ' cursor-pointer'}>
            <I size={17} className="shrink-0 text-accent" />
            <span className="flex-1">{name}{key === 'notifyTodo' && calendarOn ? <span className="muted ml-2 text-[12.5px]">已由手机日历提醒</span> : null}</span>
            <Switch checked={d[key] !== false} onCheckedChange={(v) => set(key, v)} />
          </label>
        ))}
      </div>

      {state && !state.battery ? (
        <div className={row + ' rounded-[12px] bg-[var(--panel-2)]'}>
          <BatteryCharging size={17} className="shrink-0 text-accent" />
          <span className="flex-1">允许后台运行<span className="muted mt-0.5 block text-[12.5px]">不允许的话，关掉妙传后新邮件可能来得很晚</span></span>
          <button className="btn btn-outline h-8 px-3 text-[13px]" onClick={() => window.api.openSystemSettings('battery')}>去允许</button>
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <button className="btn btn-outline" onClick={tryOne}><BellRing size={15} />发一条试试</button>
        {result ? <span className={`text-[13px] ${result === 'ok' ? 'text-accent' : 'text-red-500'}`}>{result === 'ok' ? '已发出，请看系统通知' : result}</span> : null}
      </div>
    </div>
  );
}
