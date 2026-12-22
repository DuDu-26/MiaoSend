// 邮件 HTML 正文：放在隔离的 iframe 里显示，但 iframe 自己从不滚动。
// 高度（和放不下的宽度）始终撑到和内容一样大，滚动只发生在外层读信区。
// 麒麟的 WebKitGTK 在内层滚到底后不会把滚轮交给外层，所以内层不能留下任何滚动区。
import { useLayoutEffect, useMemo, useRef } from 'react';

const BASE_CSS = `
  html,body{background:#fff;color:#1f2937;font:14px/1.75 "Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;word-wrap:break-word;overflow-wrap:anywhere}
  img{max-width:100%;height:auto} table{max-width:100%} pre{white-space:pre-wrap}
  blockquote{margin:0 0 0 4px;padding-left:12px;border-left:3px solid #e5e7eb;color:#6b7280}`;
const lockCss = (pad) => `
  html,body{position:static!important;float:none!important;height:auto!important;min-height:0!important;max-height:none!important}
  html{margin:0!important;padding:0!important;overflow:hidden!important}
  body{margin:0!important;padding:14px ${pad}px!important;width:auto!important;overflow:visible!important}`;

// 高度写成 vh 的样式会跟着 iframe 一起变高，改成随内容
const VH = /((?:min-|max-)?height\s*:\s*)[\d.]+[sld]?vh/gi;

function dropVh(doc) {
  for (const s of doc.querySelectorAll('style')) if (/vh/i.test(s.textContent)) s.textContent = s.textContent.replace(VH, '$1auto');
  for (const el of doc.querySelectorAll('[style*="vh" i]')) el.setAttribute('style', el.getAttribute('style').replace(VH, '$1auto'));
}

// 转发来的内容常被包在固定高度、自带滚动条的框里：把这些框（以及限制了高度的外层）全部摊开
function flatten(doc) {
  const win = doc.defaultView;
  const free = (el) => {
    el.style.setProperty('height', 'auto', 'important');
    el.style.setProperty('max-height', 'none', 'important');
  };
  for (const el of doc.body.querySelectorAll('*')) {
    if (/^(TEXTAREA|SELECT)$/.test(el.tagName)) continue;
    const cs = win.getComputedStyle(el);
    if (!/auto|scroll|overlay/.test(cs.overflowY + cs.overflowX)) continue;
    const clipped = el.scrollHeight > el.clientHeight + 1;
    el.style.setProperty('overflow', 'visible', 'important');
    if (!clipped) continue;
    free(el);
    for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1) free(p);
  }
}

export default function HtmlBody({ html, compact }) {
  const ref = useRef(null);
  const lock = lockCss(compact ? 16 : 20);
  const doc = useMemo(() => `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>${BASE_CSS}${lock}</style></head><body>${html}</body></html>`, [html, lock]);

  useLayoutEffect(() => {
    const frame = ref.current;
    const holder = frame.parentElement;
    let ro = null;
    let ready = null; // 已经处理过的文档
    let lastWidth = 0;
    let growths = 0;

    const fit = () => {
      const d = frame.contentDocument;
      if (!d?.body || d !== ready) return;
      const root = d.documentElement;
      // 外层变宽变窄时重新排版；放不下的宽表格把 iframe 撑宽，由外层统一横向滚动
      if (holder.clientWidth !== lastWidth) { lastWidth = holder.clientWidth; growths = 0; frame.style.width = '100%'; }
      if (root.scrollWidth > frame.clientWidth + 1) frame.style.width = root.scrollWidth + 'px';
      const natural = Math.max(d.body.scrollHeight, Math.ceil(d.body.getBoundingClientRect().height));
      const h = Math.max(40, root.scrollHeight > frame.clientHeight ? Math.max(natural, root.scrollHeight) : natural);
      const cur = frame.clientHeight;
      if (Math.abs(h - cur) < 1) return;
      if (h > cur && ++growths > 200) return; // 内容高度跟着 iframe 走的极端情况，别无限变高
      frame.style.height = h + 'px';
    };

    const setup = () => {
      const d = frame.contentDocument;
      if (!d?.body || d === ready || d.readyState === 'loading' || d.URL === 'about:blank') return;
      ready = d;
      dropVh(d);
      d.body.appendChild(d.createElement('style')).textContent = lock; // 排在邮件自带样式后面，压过它的 !important
      flatten(d);
      fit();
      ro?.disconnect();
      if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(holder); ro.observe(d.body); }
    };
    const tick = () => { setup(); fit(); };

    frame.addEventListener('load', tick);
    tick();
    // 图片晚到、旧内核没有 ResizeObserver 时兜底
    const timers = [50, 150, 600, 1500, 4000].map((ms) => setTimeout(tick, ms));
    return () => { frame.removeEventListener('load', tick); timers.forEach(clearTimeout); ro?.disconnect(); };
  }, [doc]);

  // 左右留白放在 iframe 里面，浅色下正文和信头连成一片，没有框
  return (
    <div className={compact ? '-mx-4' : '-mx-5'}>
      <iframe ref={ref} title="邮件正文" sandbox="allow-same-origin" scrolling="no" srcDoc={doc}
        className="block rounded-xl border-0 bg-white" style={{ width: '100%', height: 120 }} />
    </div>
  );
}
