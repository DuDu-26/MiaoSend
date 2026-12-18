import { useEffect, useState } from 'react';
import { BellRing, CalendarCheck2, Check, Loader2, RefreshCw } from 'lucide-react';
import { Switch } from './ui.jsx';
import { timeAgo } from '../util.js';

/** 设置 → 手机日历（安卓）：待办写进系统日历，由手机日历负责提醒 */
export default function PhoneCalendarTab({ phoneCal, open }) {
  const { settings, setSettings, status, syncNow } = phoneCal;
  const [cals, setCals] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !settings.enabled) return;
    window.api.phoneCalendar.list().then((r) => setCals(r?.calendars || [])).catch(() => setCals([]));
  }, [open, settings.enabled, status.calendarId]);

  const toggle = async (v) => { setBusy(true); await setSettings({ ...settings, enabled: v }); setBusy(false); };
  const own = (cals || []).find((c) => c.own);
  const others = (cals || []).filter((c) => !c.own);
  const current = settings.calendarId || 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl bg-[var(--panel-2)] px-4 py-3.5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"><CalendarCheck2 size={20} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium">写入手机日历</div>
          <div className="muted mt-0.5 text-[12.5px] leading-snug">由手机日历按时提醒，妙传没打开也不会漏</div>
        </div>
        {busy ? <Loader2 size={18} className="animate-spin text-accent" /> : <Switch checked={settings.enabled} onCheckedChange={toggle} />}
      </div>

      {settings.enabled ? (
        <>
          <div>
            <div className="mb-2 px-1 text-[13px] font-medium">写到哪个日历</div>
            <div className="panel overflow-hidden rounded-2xl border hairline">
              <CalRow name="妙传待办" sub={own ? '只在本机，不上传' : '会新建一个本机日历'} color="var(--accent)" on={!current || current === own?.id}
                onClick={() => setSettings({ ...settings, calendarId: 0 })} />
              {cals === null ? <div className="muted flex items-center gap-2 px-4 py-3 text-[13px]"><Loader2 size={14} className="animate-spin" />正在读取手机里的日历…</div> : null}
              {others.map((c) => (
                <CalRow key={c.id} name={prettyName(c.name) || c.account} sub={c.account !== c.name ? c.account : ''} color={c.color} on={current === c.id}
                  onClick={() => setSettings({ ...settings, calendarId: c.id })} />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border hairline px-4 py-3">
            <BellRing size={18} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1 text-[13px]">
              {status.error ? <span className="text-red-500">{status.error}</span>
                : status.last ? <>已写入 <b>{status.total}</b> 条日程<span className="muted"> · {timeAgo(new Date(status.last).toISOString())}</span></>
                  : <span className="muted">还没有写入</span>}
            </div>
            <button className="btn btn-outline h-8 px-3 text-[13px]" disabled={status.busy} onClick={syncNow}>
              {status.busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}同步
            </button>
          </div>

          <ul className="muted space-y-1.5 px-1 text-[12.5px] leading-relaxed">
            <li>· 截止日写成当天 17:30 的「【截止】…」日程，节点写成当天 9:00 的日程</li>
            <li>· 提醒次数、提前几天和妙传里设的一样；完成或删除后日程自动去掉</li>
            <li>· 有的手机要在系统设置里允许「日历」发通知，提醒才会弹出来</li>
          </ul>
        </>
      ) : null}
    </div>
  );
}

// 有的系统返回的是资源代号（如 calendar_displayname_xiaomi），换成能看懂的名字
const prettyName = (n = '') => {
  const m = n.match(/^calendar_displayname_(\w+)$/i);
  if (!m) return n;
  const map = { xiaomi: '小米日历', huawei: '华为日历', honor: '荣耀日历', oppo: 'OPPO 日历', vivo: 'vivo 日历', local: '本机日历' };
  return map[m[1].toLowerCase()] || '系统日历';
};

function CalRow({ name, sub, color, on, onClick }) {
  return (
    <button onClick={onClick} className="hairline flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-b-0 active:bg-[var(--panel-2)]">
      <span className="size-3 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px]">{name}</span>
        {sub ? <span className="muted block truncate text-[12px]">{sub}</span> : null}
      </span>
      {on ? <Check size={18} className="shrink-0 text-accent" /> : null}
    </button>
  );
}
