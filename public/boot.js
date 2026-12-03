// 界面脚本出错时不要留白屏，把原因显示出来，方便排查
(function () {
  function show(msg) {
    var root = document.getElementById('root');
    if (root && root.childElementCount) return;
    document.body.innerHTML = '<div style="font:14px/1.7 \'Microsoft YaHei UI\',sans-serif;padding:28px;color:#334">' +
      '<b style="font-size:16px">妙传界面加载失败</b><br>请把下面这段信息截图发给开发者：<pre style="white-space:pre-wrap;background:#f2f4f9;padding:12px;border-radius:8px;margin-top:10px">' +
      String(msg).replace(/</g, '&lt;') + '\n\n' + navigator.userAgent + '</pre></div>';
  }
  window.addEventListener('error', function (e) { show(e.message + (e.filename ? ' @ ' + e.filename + ':' + e.lineno : '')); });
  window.addEventListener('unhandledrejection', function (e) { show(e.reason && (e.reason.stack || e.reason.message) || e.reason); });
  setTimeout(function () { var r = document.getElementById('root'); if (r && !r.childElementCount) show('界面 8 秒内没有加载出来'); }, 8000);
})();
