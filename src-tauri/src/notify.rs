//! Windows 系统通知（右下角弹出，之后留在通知中心）。点通知会把窗口叫出来并打开对应的邮件 / 待办。
//! 安卓的通知在 plugins/miaosend 里（Kotlin），不走这里。
use serde_json::Value;
use tauri::AppHandle;

/// 通知要挂在一个应用身份（AppUserModelID）下才弹得出来。安装版的开始菜单快捷方式自带，
/// 绿色版没有，所以启动时在当前用户的注册表里登记一份名字和图标。
#[cfg(windows)]
pub fn register(app: &AppHandle) {
    let id = &app.config().identifier;
    let icon = crate::data_dir(app).join("notify-icon.png");
    if !icon.exists() {
        let _ = std::fs::create_dir_all(crate::data_dir(app));
        let _ = std::fs::write(&icon, include_bytes!("../icons/128x128.png"));
    }
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    if let Ok((key, _)) = hkcu.create_subkey(format!("Software\\Classes\\AppUserModelId\\{}", id)) {
        let _ = key.set_value("DisplayName", &"妙传");
        let _ = key.set_value("IconUri", &icon.to_string_lossy().as_ref());
    }
}

#[cfg(windows)]
pub fn show(app: &AppHandle, title: &str, body: &str, open: Value) -> Result<(), String> {
    use tauri_winrt_notification::Toast;
    let handle = app.clone();
    Toast::new(&app.config().identifier)
        .title(title)
        .text1(body)
        .on_activated(move |_| {
            crate::notify_clicked(&handle, &open);
            Ok(())
        })
        .show()
        .map_err(|e| format!("系统通知发送失败：{}", e))
}

#[cfg(not(windows))]
pub fn show(_app: &AppHandle, _title: &str, _body: &str, _open: Value) -> Result<(), String> {
    Err("这个系统不支持".into())
}
