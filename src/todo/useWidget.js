// 安卓桌面小组件：内容变了通知它重画；在小组件上打的勾写进待办
import { useEffect, useRef } from 'react';

export function useWidget(todoApi, mails, cfg, hiddenBoxes) {
  const { loaded, todos, applyChecks } = todoApi;
  const busy = useRef(false);

  useEffect(() => {
    if (!window.api.widget || !loaded) return;
    const take = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const ops = await window.api.widget.ops();
        if (Object.keys(ops).length && await applyChecks(ops)) await window.api.widget.opsDone(ops);
      } catch { /* 原生组件没准备好时忽略，下次再取 */ }
      busy.current = false;
    };
    take();
    return window.api.widget.onChecked(take);
  }, [loaded, applyChecks]);

  useEffect(() => {
    if (!window.api.widget || !loaded || !cfg) return;
    const timer = setTimeout(() => window.api.widget.refresh(hiddenBoxes()).catch(() => {}), 800); // 等待办先存好
    return () => clearTimeout(timer);
  }, [loaded, todos, mails, cfg]);
}
