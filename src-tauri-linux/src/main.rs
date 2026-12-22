//! 妙传 · 麒麟 / Linux 版（Tauri 1）。命令名和事件名与 Windows 版（../src-tauri）保持一致，界面不用区分。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod notify;
mod secret;

use mailcore::{Config, FileInfo, Recipient};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{
    AppHandle, CustomMenuItem, Manager, State, SystemTray, SystemTrayEvent, SystemTrayMenu, SystemTrayMenuItem,
};

#[derive(Default)]
struct Pending {
    files: Mutex<Vec<FileInfo>>,
    launched_with_files: Mutex<bool>,
}

// ---------------- 存储 ----------------
fn data_dir(app: &AppHandle) -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir.join("portable.txt").exists() {
                return dir.join("data");
            }
        }
    }
    app.path_resolver()
        .app_config_dir()
        .unwrap_or_else(|| home().join(".config/com.miaosend.app"))
}

fn home() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/tmp"))
}

fn load_config(app: &AppHandle) -> Config {
    let dir = data_dir(app);
    let raw: Value = std::fs::read_to_string(dir.join("config.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(json!({}));
    let mut cfg: Config = serde_json::from_value(raw.clone()).unwrap_or_default();
    cfg.password = raw
        .get("passwordEnc")
        .and_then(|v| v.as_str())
        .map(|s| secret::decrypt(&dir, s))
        .unwrap_or_default();
    cfg.todo_sync_key = raw
        .get("todoSyncKeyEnc")
        .and_then(|v| v.as_str())
        .map(|s| secret::decrypt(&dir, s))
        .unwrap_or_default();
    cfg.todo_sync_send.password = raw.pointer("/todoSyncSend/passwordEnc").and_then(|v| v.as_str()).map(|s| secret::decrypt(&dir, s)).unwrap_or_default();
    cfg.todo_sync_recv.password = raw.pointer("/todoSyncRecv/passwordEnc").and_then(|v| v.as_str()).map(|s| secret::decrypt(&dir, s)).unwrap_or_default();
    cfg
}

fn write_private(path: &std::path::Path, text: &str) -> std::io::Result<()> {
    std::fs::write(path, text)?;
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
}

fn save_config_file(app: &AppHandle, cfg: &Config) -> Result<(), String> {
    let dir = data_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut v = serde_json::to_value(cfg).map_err(|e| e.to_string())?;
    if let Some(o) = v.as_object_mut() {
        o.remove("password"); // 明文密码不落盘
        o.insert("passwordEnc".into(), Value::String(secret::encrypt(&dir, &cfg.password)));
        o.remove("todoSyncKey");
        o.insert("todoSyncKeyEnc".into(), Value::String(secret::encrypt(&dir, &cfg.todo_sync_key)));
        for (k, pw) in [("todoSyncSend", &cfg.todo_sync_send.password), ("todoSyncRecv", &cfg.todo_sync_recv.password)] {
            if let Some(acc) = o.get_mut(k).and_then(|v| v.as_object_mut()) {
                acc.remove("password");
                acc.insert("passwordEnc".into(), Value::String(secret::encrypt(&dir, pw)));
            }
        }
    }
    let tmp = dir.join("config.json.tmp");
    write_private(&tmp, &serde_json::to_string_pretty(&v).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("config.json")).map_err(|e| e.to_string())
}

fn read_history(app: &AppHandle) -> Vec<Value> {
    std::fs::read_to_string(data_dir(app).join("history.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn add_history(app: &AppHandle, entry: Value) -> Vec<Value> {
    let mut list = read_history(app);
    list.insert(0, entry);
    list.truncate(200);
    let dir = data_dir(app);
    let _ = std::fs::create_dir_all(&dir);
    let _ = write_private(&dir.join("history.json"), &serde_json::to_string_pretty(&list).unwrap());
    list.truncate(50);
    list
}

/// 命令行里的文件参数。文件管理器“打开方式”可能传 file:// 链接，这里一并转成路径
fn files_from_args(args: &[String]) -> Vec<FileInfo> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| match a.strip_prefix("file://") {
            Some(p) => percent_decode(p),
            None => a.clone(),
        })
        .filter_map(|a| mailcore::file_info(&a))
        .collect()
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

// ---------------- 单实例：已经开着时，把新打开的文件交给原来的窗口 ----------------
fn socket_path() -> PathBuf {
    let base = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    let user = std::env::var("USER").unwrap_or_default();
    base.join(format!("miaosend-{}.sock", user))
}

/// 已有实例在运行就把参数发过去并返回 true
fn forward_to_running(args: &[String]) -> bool {
    let Ok(mut s) = UnixStream::connect(socket_path()) else { return false };
    let msg = serde_json::to_string(args).unwrap_or_default();
    s.write_all(msg.as_bytes()).is_ok() && s.write_all(b"\n").is_ok()
}

fn listen_instances(app: AppHandle) {
    let path = socket_path();
    let _ = std::fs::remove_file(&path);
    let Ok(listener) = UnixListener::bind(&path) else { return };
    std::thread::spawn(move || {
        for conn in listener.incoming().flatten() {
            let mut line = String::new();
            if BufReader::new(conn).read_line(&mut line).is_err() {
                continue;
            }
            let argv: Vec<String> = serde_json::from_str(line.trim()).unwrap_or_default();
            let files = files_from_args(&argv);
            show_main(&app);
            if !files.is_empty() {
                let _ = app.emit_all("files:incoming", files);
            }
        }
    });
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
        "platform": "linux",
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
    let r = tauri::async_runtime::spawn_blocking(move || mailcore::test(&cfg))
        .await
        .unwrap_or_else(|e| Err(e.to_string()));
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

fn exe_path() -> String {
    // 装了 deb 就用 /usr/bin 下的正式路径，绿色版用当前程序路径
    std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|_| "miaosend".into())
}

fn icon_path() -> String {
    for p in ["/usr/share/icons/hicolor/128x128/apps/miaosend.png", "/usr/share/icons/hicolor/256x256@2/apps/miaosend.png"] {
        if std::path::Path::new(p).exists() {
            return p.into();
        }
    }
    "miaosend".into()
}

fn desktop_entry(extra_args: &str) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName=妙传\nComment=把文件和文字一键发到预设邮箱\nExec=\"{}\"{}\nIcon={}\nTerminal=false\nCategories=Utility;Network;\n",
        exe_path(),
        extra_args,
        icon_path()
    )
}

/// 桌面目录：优先读 xdg-user-dirs（中文系统一般是 ~/桌面）
fn desktop_dir() -> PathBuf {
    if let Ok(out) = std::process::Command::new("xdg-user-dir").arg("DESKTOP").output() {
        let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !p.is_empty() && std::path::Path::new(&p).is_dir() {
            return PathBuf::from(p);
        }
    }
    for name in ["桌面", "Desktop"] {
        let p = home().join(name);
        if p.is_dir() {
            return p;
        }
    }
    home().join("桌面")
}

#[tauri::command]
fn create_shortcut(place: String) -> OpResult {
    if place != "desktop" {
        return OpResult { ok: false, error: Some("麒麟上请在文件上右键 →「打开方式」→ 妙传".into()) };
    }
    let dir = desktop_dir();
    let path = dir.join("miaosend.desktop");
    let res = std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&path, desktop_entry(" %F"))).and_then(|_| {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755))
    });
    // 标记为可信，免得桌面上显示成“不受信任的启动器”
    let _ = std::process::Command::new("gio").args(["set", &path.to_string_lossy(), "metadata::trusted", "true"]).status();
    match res {
        Ok(_) => OpResult { ok: true, error: None },
        Err(e) => OpResult { ok: false, error: Some(format!("创建快捷方式失败：{}", e)) },
    }
}

#[tauri::command]
fn open_data_dir(app: AppHandle) {
    let dir = data_dir(&app);
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::process::Command::new("xdg-open").arg(&dir).spawn();
}

#[tauri::command]
fn clear_history(app: AppHandle) -> Vec<Value> {
    let _ = std::fs::remove_file(data_dir(&app).join("history.json"));
    vec![]
}

// ---------------- 托盘 / 关闭 / 开机自启 ----------------
include!("../../shared/inbox_commands.rs");

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 窗口正开着并且在最前面（这时界面里提示就够了，不用再发系统通知）
fn window_active(app: &AppHandle) -> bool {
    app.get_window("main").map_or(false, |w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) && w.is_focused().unwrap_or(false))
}

fn emit_open(app: &AppHandle, open: &Value) {
    let _ = app.emit_all("notify:open", open.clone());
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) {
    if let Some(w) = app.get_window("main") {
        let _ = w.hide();
    }
}

fn autostart_file() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).unwrap_or_else(|| home().join(".config"));
    base.join("autostart").join("miaosend.desktop")
}

fn autostart_enabled() -> bool {
    autostart_file().exists()
}

#[tauri::command]
fn get_autostart() -> bool {
    autostart_enabled()
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let f = autostart_file();
    let r = if enabled {
        std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, desktop_entry(" --hidden")))
    } else if f.exists() {
        std::fs::remove_file(&f)
    } else {
        Ok(())
    };
    r.map_err(|e| format!("设置开机自启失败：{}", e))?;
    let _ = app.tray_handle().get_item("autostart").set_selected(enabled);
    Ok(autostart_enabled())
}

#[tauri::command]
fn quit(app: AppHandle) {
    todo_sync_before_exit(&app);
    let _ = std::fs::remove_file(socket_path());
    app.exit(0);
}

fn tray() -> SystemTray {
    let mut auto = CustomMenuItem::new("autostart", "开机自启");
    auto.selected = autostart_enabled();
    let menu = SystemTrayMenu::new()
        .add_item(CustomMenuItem::new("open", "打开妙传"))
        .add_item(auto)
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(CustomMenuItem::new("devtools", "调试工具（排查问题用）"))
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(CustomMenuItem::new("quit", "退出"));
    SystemTray::new().with_menu(menu).with_tooltip("妙传")
}

fn main() {
    install_crash_log();
    let args: Vec<String> = std::env::args().collect();
    if forward_to_running(&args) {
        return;
    }
    let initial = files_from_args(&args);
    let pending = Pending::default();
    *pending.launched_with_files.lock().unwrap() = !initial.is_empty();
    *pending.files.lock().unwrap() = initial;
    let start_hidden = args.iter().any(|a| a == "--hidden");

    tauri::Builder::default()
        .manage(pending)
        .system_tray(tray())
        .on_system_tray_event(|app, e| match e {
            SystemTrayEvent::LeftClick { .. } => show_main(app),
            SystemTrayEvent::MenuItemClick { id, .. } => match id.as_str() {
                "open" => show_main(app),
                "quit" => quit(app.clone()),
                "devtools" => {
                    show_main(app);
                    if let Some(w) = app.get_window("main") {
                        w.open_devtools();
                    }
                }
                "autostart" => {
                    let now = !autostart_enabled();
                    let _ = set_autostart(app.clone(), now);
                    let _ = app.emit_all("autostart:changed", now);
                }
                _ => {}
            },
            _ => {}
        })
        .setup(move |app| {
            listen_instances(app.handle());
            if !start_hidden {
                show_main(&app.handle());
            }
            Ok(())
        })
        .on_window_event(|e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e.event() {
                let window = e.window();
                let app = window.app_handle();
                match load_config(&app).close_action.as_str() {
                    "quit" => quit(app.clone()),
                    "tray" => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    _ => {
                        api.prevent_close();
                        let _ = app.emit_all("close:ask", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            inbox_cached, inbox_sync, inbox_prefetch, inbox_open, inbox_flag, inbox_attachment, inbox_test, inbox_folders, inbox_move, write_export, open_folder, reveal_file, storage_usage, storage_clean, mail_reply, store_get, store_set, show_window,
            last_crash, todo_sync_mark, todo_sync_status, todo_sync_tick, todo_sync_pull, todo_sync_ack,
            app_init, save_config, file_info, render, mail_test, mail_send, create_shortcut, open_data_dir,
            clear_history, notify, hide_to_tray, get_autostart, set_autostart, quit
        ])
        .run(tauri::generate_context!())
        .expect("启动失败");
}
