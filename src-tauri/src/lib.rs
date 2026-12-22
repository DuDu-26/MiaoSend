#[cfg(desktop)]
mod notify;
mod secret;

use mailcore::{Config, FileInfo, Recipient};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct Pending {
    files: Mutex<Vec<FileInfo>>,
    launched_with_files: Mutex<bool>,
}

// ---------------- 存储 ----------------
fn data_dir(app: &AppHandle) -> PathBuf {
    // 便携模式：exe 同目录有 portable.txt 时，配置放在程序目录的 data 下
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir.join("portable.txt").exists() {
                return dir.join("data");
            }
        }
    }
    let dir = app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from("."));
    migrate_old_config(&dir);
    dir
}

/// 改名前（文件快发）的配置在 com.filequickmail.app 目录，首次运行时搬过来，设置和密码都不用重填
fn migrate_old_config(new_dir: &std::path::Path) {
    if new_dir.join("config.json").exists() {
        return;
    }
    let Some(parent) = new_dir.parent() else { return };
    let old = parent.join("com.filequickmail.app");
    if !old.join("config.json").exists() {
        return;
    }
    let _ = std::fs::create_dir_all(new_dir);
    for f in ["config.json", "history.json"] {
        let _ = std::fs::copy(old.join(f), new_dir.join(f));
    }
}

fn load_config(app: &AppHandle) -> Config { load_config_from(&data_dir(app)) }

fn load_config_from(dir: &std::path::Path) -> Config {
    let path = dir.join("config.json");
    let raw: Value = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(json!({}));
    let mut cfg: Config = serde_json::from_value(raw.clone()).unwrap_or_default();
    cfg.password = raw.get("passwordEnc").and_then(|v| v.as_str()).map(secret::decrypt).unwrap_or_default();
    cfg.todo_sync_key = raw.get("todoSyncKeyEnc").and_then(|v| v.as_str()).map(secret::decrypt).unwrap_or_default();
    cfg.todo_sync_send.password = raw.pointer("/todoSyncSend/passwordEnc").and_then(|v| v.as_str()).map(secret::decrypt).unwrap_or_default();
    cfg.todo_sync_recv.password = raw.pointer("/todoSyncRecv/passwordEnc").and_then(|v| v.as_str()).map(secret::decrypt).unwrap_or_default();
    cfg
}

fn save_config_file(app: &AppHandle, cfg: &Config) -> Result<(), String> {
    let dir = data_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut v = serde_json::to_value(cfg).map_err(|e| e.to_string())?;
    if let Some(o) = v.as_object_mut() {
        o.remove("password"); // 明文密码不落盘
        o.insert("passwordEnc".into(), Value::String(secret::encrypt(&cfg.password)));
        o.remove("todoSyncKey");
        o.insert("todoSyncKeyEnc".into(), Value::String(secret::encrypt(&cfg.todo_sync_key)));
        for (k, pw) in [("todoSyncSend", &cfg.todo_sync_send.password), ("todoSyncRecv", &cfg.todo_sync_recv.password)] {
            if let Some(acc) = o.get_mut(k).and_then(|v| v.as_object_mut()) {
                acc.remove("password");
                acc.insert("passwordEnc".into(), Value::String(secret::encrypt(pw)));
            }
        }
    }
    let tmp = dir.join("config.json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&v).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("config.json")).map_err(|e| e.to_string())
}

fn read_history(app: &AppHandle) -> Vec<Value> {
    std::fs::read_to_string(data_dir(app).join("history.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn add_history(app: &AppHandle, entry: Value) -> Vec<Value> {
    let mut list = read_history(app);
    list.insert(0, entry);
    list.truncate(200);
    let dir = data_dir(app);
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(dir.join("history.json"), serde_json::to_string_pretty(&list).unwrap());
    list.truncate(50);
    list
}

fn files_from_args(args: &[String]) -> Vec<FileInfo> {
    args.iter().skip(1).filter(|a| !a.starts_with('-')).filter_map(|a| mailcore::file_info(a)).collect()
}

// ---------------- 命令 ----------------
#[tauri::command]
fn app_init(app: AppHandle, pending: State<Pending>) -> Value {
    let files: Vec<FileInfo> = std::mem::take(&mut *pending.files.lock().unwrap());
    json!({
        "config": load_config(&app),
        "history": read_history(&app).into_iter().take(50).collect::<Vec<_>>(),
        "incoming": files,
        "launchedWithFiles": *pending.launched_with_files.lock().unwrap(),
        "version": app.package_info().version.to_string(),
        "platform": std::env::consts::OS,
    })
}

#[tauri::command]
fn save_config(app: AppHandle, cfg: Config) -> Result<Config, String> {
    save_config_file(&app, &cfg)?;
    Ok(load_config(&app))
}

#[tauri::command]
fn file_info(paths: Vec<String>) -> Vec<FileInfo> {
    paths.iter().filter_map(|p| mailcore::file_info(p)).collect()
}

#[tauri::command]
fn render(template: String, files: Vec<FileInfo>) -> String {
    mailcore::render(&template, &files)
}

#[tauri::command]
async fn mail_test(cfg: Config) -> Value {
    let r = tauri::async_runtime::spawn_blocking(move || mailcore::test(&cfg)).await.unwrap_or_else(|e| Err(e.to_string()));
    match r {
        Ok(()) => json!({ "ok": true }),
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

#[derive(Deserialize)]
struct SendPayload {
    files: Vec<FileInfo>,
    recipients: Vec<Recipient>,
    subject: String,
    body: String,
    /// 用户自己输入的文字（记录里显示用）
    #[serde(default)]
    text: String,
}

#[tauri::command]
async fn mail_send(app: AppHandle, payload: SendPayload) -> Value {
    let cfg = load_config(&app);
    let started = std::time::Instant::now();
    let mut entry = json!({
        "time": chrono::Local::now().to_rfc3339(),
        "files": payload.files.iter().map(|f| json!({ "name": f.name, "size": f.size })).collect::<Vec<_>>(),
        "to": payload.recipients.iter().map(|r| r.address.clone()).collect::<Vec<_>>(),
        "subject": payload.subject,
    });
    let text = payload.text.trim();
    if !text.is_empty() {
        entry["text"] = json!(text.chars().take(200).collect::<String>());
    }
    let mail_data = data_dir(&app);
    let r = tauri::async_runtime::spawn_blocking(move || {
        let res = mailcore::send(&cfg, &payload.files, &payload.recipients, &payload.subject, &payload.body)?;
        // 存一份到邮箱的“已发送”（失败不影响发送结果）
        let _ = mailcore::inbox::append_sent(&mail_data, &cfg, &res.raw);
        Ok(res)
    })
    .await
    .unwrap_or_else(|e| Err(e.to_string()));
    match r {
        Ok(_) => {
            entry["ok"] = json!(true);
            entry["ms"] = json!(started.elapsed().as_millis() as u64);
            json!({ "ok": true, "rejected": [], "history": add_history(&app, entry) })
        }
        Err(e) => {
            entry["ok"] = json!(false);
            entry["error"] = json!(e);
            json!({ "ok": false, "error": e, "history": add_history(&app, entry) })
        }
    }
}

#[derive(Serialize)]
struct OpResult {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[tauri::command]
fn create_shortcut(app: AppHandle, place: String) -> OpResult {
    #[cfg(windows)]
    {
        let dir = if place == "sendto" {
            std::env::var("APPDATA").map(|a| PathBuf::from(a).join("Microsoft\\Windows\\SendTo")).ok()
        } else {
            app.path().desktop_dir().ok()
        };
        let Some(dir) = dir else { return OpResult { ok: false, error: Some("找不到目标文件夹".into()) } };
        let exe = match std::env::current_exe() { Ok(p) => p, Err(e) => return OpResult { ok: false, error: Some(e.to_string()) } };
        let res = mslnk::ShellLink::new(&exe).and_then(|mut l| {
            if let Some(d) = exe.parent() { l.set_working_dir(Some(d.to_string_lossy().to_string())); }
            l.set_name(Some("把文件一键发到预设邮箱".into()));
            l.set_icon_location(Some(exe.to_string_lossy().to_string()));
            l.create_lnk(dir.join("妙传.lnk"))
        });
        // 改名前创建的旧快捷方式一并清掉
        let _ = std::fs::remove_file(dir.join("文件快发.lnk"));
        return match res { Ok(_) => OpResult { ok: true, error: None }, Err(e) => OpResult { ok: false, error: Some(format!("创建快捷方式失败：{}", e)) } };
    }
    #[allow(unreachable_code)]
    { let _ = (app, place); OpResult { ok: false, error: Some("只支持 Windows".into()) } }
}

#[tauri::command]
fn open_data_dir(app: AppHandle) {
    let dir = data_dir(&app);
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    { let _ = std::process::Command::new("explorer").arg(&dir).spawn(); }
}

#[tauri::command]
fn clear_history(app: AppHandle) -> Vec<Value> {
    let _ = std::fs::remove_file(data_dir(&app).join("history.json"));
    vec![]
}

include!("../../shared/inbox_commands.rs");

// ---------------- 托盘 / 关闭 / 开机自启 ----------------
fn show_main(app: &AppHandle) {
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 窗口正开着并且在最前面（这时界面里提示就够了，不用再发系统通知）
fn window_active(app: &AppHandle) -> bool {
    #[cfg(desktop)]
    return app.get_webview_window("main").map_or(false, |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) && w.is_focused().unwrap_or(false));
    #[allow(unreachable_code)]
    { let _ = app; false }
}

#[cfg(desktop)]
fn emit_open(app: &AppHandle, open: &Value) {
    let _ = app.emit("notify:open", open.clone());
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) {
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

#[cfg(desktop)]
fn autostart_enabled(app: &AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    #[cfg(desktop)]
    return autostart_enabled(&app);
    #[allow(unreachable_code)]
    { let _ = app; false }
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let m = app.autolaunch();
        let r = if enabled { m.enable() } else { m.disable() };
        r.map_err(|e| format!("设置开机自启失败：{}", e))?;
        if let Some(item) = app.try_state::<TrayAutostart>() {
            let _ = item.0.set_checked(enabled);
        }
        return Ok(autostart_enabled(&app));
    }
    #[allow(unreachable_code)]
    { let _ = (app, enabled); Ok(false) }
}

#[cfg(desktop)]
struct TrayAutostart(tauri::menu::CheckMenuItem<tauri::Wry>);

#[cfg(desktop)]
fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let open = MenuItem::with_id(app, "open", "打开妙传", true, None::<&str>)?;
    let auto = CheckMenuItem::with_id(app, "autostart", "开机自启", true, autostart_enabled(app.handle()), None::<&str>)?;
    let devtools = MenuItem::with_id(app, "devtools", "调试工具（排查问题用）", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &auto, &sep, &devtools, &sep2, &quit])?;
    app.manage(TrayAutostart(auto.clone()));

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("缺少图标"))
        .tooltip("妙传")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => show_main(app),
            "quit" => { todo_sync_before_exit(app); app.exit(0) }
            "devtools" => {
                show_main(app);
                if let Some(w) = app.get_webview_window("main") {
                    w.open_devtools();
                }
            }
            "autostart" => {
                let now = autostart_enabled(app);
                let _ = set_autostart(app.clone(), !now);
                let _ = app.emit("autostart:changed", !now);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// 安卓原生能力（写手机日历、分享、选文件、打开附件），转给 Kotlin 插件
#[tauri::command]
async fn android_call(app: AppHandle, method: String, args: Option<Value>) -> Result<Value, String> {
    #[cfg(target_os = "android")]
    {
        let h = app.try_state::<tauri_plugin_miaosend::Native<tauri::Wry>>().ok_or("安卓组件没有加载")?.0.clone();
        let native = tauri_plugin_miaosend::Native(h);
        return tauri::async_runtime::spawn_blocking(move || native.call(&method, args.unwrap_or(json!({}))))
            .await
            .unwrap_or_else(|e| Err(e.to_string()));
    }
    #[allow(unreachable_code)]
    { let _ = (app, method, args); Err("只在安卓上可用".into()) }
}

/// 安卓：妙传没开着时，系统每隔一会儿叫醒一次 Kotlin 的 MailCheckJob，由它调到这里收一次信。
/// 返回要弹的通知（JSON，空字符串 = 没有新邮件或没开通知）。没开通知时也会收，给桌面小组件用。这时没有界面也没有 AppHandle，目录由启动时存下的传进来。
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_miaosend_plugin_MailCheck_check(mut env: jni::JNIEnv, _class: jni::objects::JClass, data: jni::objects::JString, cache: jni::objects::JString, metered: jni::sys::jboolean) -> jni::sys::jstring {
    let data: String = env.get_string(&data).map(|s| s.into()).unwrap_or_default();
    let cache: String = env.get_string(&cache).map(|s| s.into()).unwrap_or_default();
    let out = std::panic::catch_unwind(|| background_check(&data, &cache, metered != 0)).unwrap_or_default();
    env.new_string(out).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
}

#[cfg(target_os = "android")]
fn background_check(data: &str, cache: &str, metered: bool) -> String {
    if data.is_empty() { return String::new(); }
    std::env::set_var("TMPDIR", cache);
    let dir = PathBuf::from(data);
    secret::set_key_dir(dir.clone());
    set_metered(metered);
    let cfg = load_config_from(&dir);
    if !cfg.inbox_enabled || !mailcore::inbox::imap_ready(&cfg) { return String::new(); }
    match mailcore::inbox::sync(&dir, &cfg, "inbox") {
        Ok(r) => r.notice.filter(|_| cfg.notify_mail).map(|n| serde_json::to_string(&n).unwrap_or_default()).unwrap_or_default(),
        Err(_) => String::new(), // 没网或服务器没回应：下次再收
    }
}

/// 安卓：用流量时“仅 Wi-Fi 下自动下载附件”生效
#[tauri::command]
fn set_metered(metered: bool) {
    mailcore::inbox::METERED.store(metered, std::sync::atomic::Ordering::Relaxed);
}

#[tauri::command]
fn quit(app: AppHandle) {
    todo_sync_before_exit(&app);
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_crash_log();
    let args: Vec<String> = std::env::args().collect();
    let initial = files_from_args(&args);
    let pending = Pending::default();
    *pending.launched_with_files.lock().unwrap() = !initial.is_empty();
    *pending.files.lock().unwrap() = initial;

    let mut builder = tauri::Builder::default();
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        // 单实例：从右键“发送到”再次打开时，把文件交给已经开着的窗口
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files = files_from_args(&argv);
            show_main(app);
            if !files.is_empty() {
                let _ = app.emit("files:incoming", files);
            }
        }));
    }
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ));
    }
    #[cfg(target_os = "android")]
    {
        builder = builder.plugin(tauri_plugin_miaosend::init());
    }
    let start_hidden = args.iter().any(|a| a == "--hidden");
    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(pending)
        .setup(move |app| {
            #[cfg(target_os = "android")]
            {
                // 安卓没有公共临时目录：出错记录放应用缓存；密码密钥放应用私有目录
                if let Ok(c) = app.path().app_cache_dir() { let _ = std::fs::create_dir_all(&c); std::env::set_var("TMPDIR", c); }
                secret::set_key_dir(data_dir(app.handle()));
                // 把目录告诉原生那边，后台收信时要用（原生调用会等主线程，不能直接在这里等）
                let (h, data, cache) = (app.handle().clone(), data_dir(app.handle()), app.path().app_cache_dir().unwrap_or_default());
                std::thread::spawn(move || {
                    if let Some(n) = h.try_state::<tauri_plugin_miaosend::Native<tauri::Wry>>() {
                        let _ = n.call("backgroundInit", json!({ "data": data, "cache": cache }));
                    }
                });
            }
            #[cfg(desktop)]
            setup_tray(app)?;
            #[cfg(windows)]
            notify::register(app.handle());
            // 开机自启时只待在托盘，不弹窗口
            if !start_hidden {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                match load_config(app).close_action.as_str() {
                    "quit" => { todo_sync_before_exit(app); app.exit(0) }
                    "tray" => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    _ => {
                        // 第一次关闭：让界面问一下用户
                        api.prevent_close();
                        let _ = app.emit("close:ask", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            inbox_cached, inbox_sync, inbox_prefetch, inbox_open, inbox_flag, inbox_attachment, inbox_test, inbox_folders, inbox_move, write_export, open_folder, reveal_file, storage_usage, storage_clean, mail_reply, store_get, store_set, show_window,
            last_crash, todo_sync_mark, todo_sync_status, todo_sync_tick, todo_sync_pull, todo_sync_ack,
            app_init, save_config, file_info, render, mail_test, mail_send, create_shortcut, open_data_dir, clear_history, notify,
            hide_to_tray, get_autostart, set_autostart, quit, android_call, set_metered
        ])
        .run(tauri::generate_context!())
        .expect("启动失败");
}
