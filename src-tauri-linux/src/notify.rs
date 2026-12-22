//! 麒麟 / Linux 系统通知（桌面通知服务 org.freedesktop.Notifications，UKUI 自带）。
//! 点通知会把窗口叫出来并打开对应的邮件 / 待办。
use notify_rust::{Hint, Notification};
use serde_json::Value;
use tauri::AppHandle;

/// 图标用绝对路径：绿色版没有装到系统图标目录里
fn icon(app: &AppHandle) -> String {
    let p = crate::data_dir(app).join("notify-icon.png");
    if !p.exists() {
        let _ = std::fs::create_dir_all(crate::data_dir(app));
        let _ = std::fs::write(&p, include_bytes!("../../src-tauri/icons/128x128.png"));
    }
    p.to_string_lossy().into_owned()
}

pub fn show(app: &AppHandle, title: &str, body: &str, open: Value) -> Result<(), String> {
    // 有的通知服务把正文当标记语言解析，邮件主题里的 < & 要转义，否则整条显示不出来
    let markup = notify_rust::get_capabilities().map(|c| c.iter().any(|x| x == "body-markup")).unwrap_or(false);
    let body = if markup { body.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;") } else { body.to_string() };
    let handle = Notification::new()
        .appname("妙传")
        .summary(title)
        .body(&body)
        .icon(&icon(app))
        .hint(Hint::DesktopEntry("miaosend".into()))
        .action("default", "打开")
        .show()
        .map_err(|e| format!("系统通知发送失败：{}", e))?;
    // 等用户点击（通知关掉后线程就结束）
    let app = app.clone();
    std::thread::spawn(move || {
        handle.wait_for_action(|a| if a == "default" { crate::notify_clicked(&app, &open) });
    });
    Ok(())
}
