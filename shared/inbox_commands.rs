// 收信、写信、待办存储相关的 Tauri 命令。Windows 版（Tauri 2）和麒麟版（Tauri 1）用 include! 共用这一份，
// 依赖外壳里的 load_config / data_dir / add_history。

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    // 放到单独的大栈线程里跑：Windows 上默认线程栈较小，解析复杂邮件时不至于栈溢出直接退出
    tauri::async_runtime::spawn_blocking(move || {
        let h = std::thread::Builder::new().stack_size(16 << 20).spawn(f).map_err(|e| e.to_string())?;
        h.join().unwrap_or_else(|_| Err(format!("程序内部出错：{}", last_panic())))
    }).await.unwrap_or_else(|_| Err(format!("程序内部出错：{}", last_panic())))
}

/// 收信类操作：和服务器的对话偶尔会错位（imap 库会直接报错退出线程），这时换一条新连接再试一次
async fn blocking_retry<T: Send + 'static>(f: impl Fn() -> Result<T, String> + Send + Sync + 'static) -> Result<T, String> {
    let f = std::sync::Arc::new(f);
    for _ in 0..2 {
        let g = f.clone();
        // Ok(结果) = 正常跑完；Err(()) = 中途 panic
        let r: Result<Result<T, String>, ()> = tauri::async_runtime::spawn_blocking(move || {
            match std::thread::Builder::new().stack_size(16 << 20).spawn(move || g()) {
                Ok(h) => h.join().map_err(|_| ()),
                Err(e) => Ok(Err(e.to_string())),
            }
        }).await.unwrap_or(Err(()));
        if let Ok(res) = r { return res; }
    }
    Err(format!("和收信服务器的通信出了问题，请稍后再试（{}）", last_panic()))
}

// ---------------- 崩溃记录 ----------------
// 出错不再直接退出（release 用 panic = "unwind"），出错原因写进临时目录的 miaosend-crash.log，下次打开时提示
static LAST_PANIC: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
fn crash_log_path() -> std::path::PathBuf { std::env::temp_dir().join("miaosend-crash.log") }
fn last_panic() -> String { LAST_PANIC.lock().map(|s| s.clone()).unwrap_or_default() }
fn install_crash_log() {
    std::panic::set_hook(Box::new(|info| {
        let msg = info.payload().downcast_ref::<&str>().map(|s| s.to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "未知错误".into());
        let at = info.location().map(|l| format!("{}:{}", l.file(), l.line())).unwrap_or_default();
        let line = format!("{} @ {}", msg, at);
        if let Ok(mut s) = LAST_PANIC.lock() { *s = line.clone(); }
        let text = format!("[{}] 妙传 {} 出错：{}\n", chrono::Local::now().format("%Y-%m-%d %H:%M:%S"), env!("CARGO_PKG_VERSION"), line);
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(crash_log_path()) { let _ = f.write_all(text.as_bytes()); }
    }));
}
/// 上次运行时记下的出错信息（读完就删）
#[tauri::command]
fn last_crash() -> Option<String> {
    let p = crash_log_path();
    let s = std::fs::read_to_string(&p).ok()?;
    let _ = std::fs::remove_file(&p);
    let s = s.trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

fn folder_of(f: Option<String>) -> String { f.unwrap_or_else(|| "inbox".into()) }

#[tauri::command]
async fn inbox_cached(app: AppHandle, folder: Option<String>) -> Result<Value, String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking(move || {
        let mut v = serde_json::to_value(mailcore::inbox::cached(&dir, &cfg, &f)).unwrap_or(json!({}));
        v["ready"] = json!(cfg.inbox_enabled && mailcore::inbox::imap_ready(&cfg));
        v["root"] = json!(mailcore::inbox::mail_root(&dir, &cfg).to_string_lossy());
        Ok(v)
    }).await
}

#[tauri::command]
async fn inbox_sync(app: AppHandle, folder: Option<String>) -> Result<mailcore::inbox::SyncResult, String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking_retry(move || mailcore::inbox::sync(&dir, &cfg, &f)).await
}

#[tauri::command]
async fn inbox_prefetch(app: AppHandle, folder: Option<String>) -> Result<mailcore::inbox::SyncResult, String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking_retry(move || mailcore::inbox::prefetch(&dir, &cfg, &f)).await
}

#[tauri::command]
async fn inbox_open(app: AppHandle, uid: u64, folder: Option<String>) -> Result<mailcore::inbox::MailDetail, String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking_retry(move || mailcore::inbox::open(&dir, &cfg, &f, uid)).await
}

#[tauri::command]
async fn inbox_flag(app: AppHandle, uid: u64, flag: String, on: bool, folder: Option<String>) -> Result<(), String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking_retry(move || mailcore::inbox::set_flag(&dir, &cfg, &f, uid, &flag, on)).await
}

#[tauri::command]
async fn inbox_attachment(app: AppHandle, uid: u64, idx: usize, dest: Option<String>, open: Option<bool>, reveal: Option<bool>, folder: Option<String>) -> Result<String, String> {
    let (dir, cfg, f) = (data_dir(&app), load_config(&app), folder_of(folder));
    blocking(move || {
        let p = mailcore::inbox::save_attachment(&dir, &cfg, &f, uid, idx, dest.as_deref().map(std::path::Path::new))?;
        if reveal.unwrap_or(false) { mailcore::inbox::reveal_path(&p)?; }
        else if dest.is_none() && open.unwrap_or(true) { mailcore::inbox::open_path(&p)?; }
        Ok(p.to_string_lossy().to_string())
    }).await
}

/// 导出的文件（待办 Excel / 周报）写到用户选的位置，写完在文件夹里显示
#[tauri::command]
fn write_export(path: String, data: Vec<u8>, reveal: Option<bool>) -> Result<(), String> {
    std::fs::write(&path, &data).map_err(|e| format!("保存失败：{}", e))?;
    if reveal.unwrap_or(true) { let _ = mailcore::inbox::reveal_path(std::path::Path::new(&path)); }
    Ok(())
}

/// 用资源管理器打开一个目录（邮件存放目录）
#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let p = std::path::PathBuf::from(&path);
    let _ = std::fs::create_dir_all(&p);
    mailcore::inbox::open_path(&p)
}

/// 在文件夹中显示（选中这个文件）
#[tauri::command]
fn reveal_file(path: String) -> Result<(), String> { mailcore::inbox::reveal_path(std::path::Path::new(&path)) }

/// 邮件和附件占用的空间
#[tauri::command]
async fn storage_usage(app: AppHandle) -> Result<mailcore::inbox::Usage, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || Ok(mailcore::inbox::usage(&dir, &cfg))).await
}

/// 清理 days 天前带附件的邮件的本地文件，返回腾出的字节数
#[tauri::command]
async fn storage_clean(app: AppHandle, days: u32) -> Result<u64, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || mailcore::inbox::clean(&dir, &cfg, days)).await
}

/// 换邮件存放位置：把已有邮件搬过去，再保存设置
#[tauri::command]
async fn inbox_move(app: AppHandle, to: String) -> Result<String, String> {
    let (dir, mut cfg) = (data_dir(&app), load_config(&app));
    let from = mailcore::inbox::mail_root(&dir, &cfg);
    let target = if to.trim().is_empty() { dir.join("mail") } else { std::path::PathBuf::from(to.trim()) };
    let t2 = target.clone();
    blocking(move || mailcore::inbox::move_root(&from, &t2)).await?;
    cfg.mail_dir = to.trim().to_string();
    save_config_file(&app, &cfg)?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn inbox_test(cfg: Config) -> Value {
    match blocking(move || mailcore::inbox::test(&cfg)).await {
        Ok(n) => json!({ "ok": true, "count": n }),
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

#[tauri::command]
async fn inbox_folders(cfg: Config) -> Result<Vec<Value>, String> {
    let list = blocking(move || mailcore::inbox::list_folders(&cfg)).await?;
    Ok(list.into_iter().map(|(raw, name)| json!({ "raw": raw, "name": name })).collect())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ComposePayload {
    uid: Option<u64>,
    #[serde(flatten)]
    mail: mailcore::Outgoing,
    #[serde(default)]
    text: String,
}

/// 写信 / 回复 / 转发：发出去后存一份到“已发送”
#[tauri::command]
async fn mail_reply(app: AppHandle, payload: ComposePayload) -> Value {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    let o = &payload.mail;
    let mut entry = json!({
        "time": chrono::Local::now().to_rfc3339(),
        "files": o.files.iter().map(|f| json!({ "name": f.name, "size": f.size })).collect::<Vec<_>>(),
        "to": o.to.iter().chain(o.cc.iter()).chain(o.bcc.iter()).map(|r| r.address.clone()).collect::<Vec<_>>(),
        "subject": o.subject,
        "kind": "mail",
    });
    let text = payload.text.trim();
    if !text.is_empty() { entry["text"] = json!(text.chars().take(200).collect::<String>()); }
    let r = blocking(move || {
        let res = mailcore::send_mail(&cfg, &payload.mail)?;
        if let (Some(uid), Some(_)) = (payload.uid, payload.mail.reply.as_ref()) {
            let _ = mailcore::inbox::set_flag(&dir, &cfg, "inbox", uid, "answered", true);
        }
        Ok(mailcore::inbox::append_sent(&dir, &cfg, &res.raw).err())
    }).await;
    match r {
        Ok(warn) => { entry["ok"] = json!(true); json!({ "ok": true, "sentWarning": warn, "history": add_history(&app, entry) }) }
        Err(e) => { entry["ok"] = json!(false); entry["error"] = json!(e); json!({ "ok": false, "error": e, "history": add_history(&app, entry) }) }
    }
}

// ---------------- 小型本地存储：待办、写信模板 ----------------
fn store_file(app: &AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    if !["todos", "templates", "contacts"].contains(&name) { return Err("未知的数据".into()); }
    Ok(data_dir(app).join(format!("{}.json", name)))
}

#[tauri::command]
fn store_get(app: AppHandle, name: String) -> Result<Value, String> {
    let p = store_file(&app, &name)?;
    Ok(std::fs::read_to_string(p).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null))
}

#[tauri::command]
fn store_set(app: AppHandle, name: String, value: Value) -> Result<(), String> {
    let p = store_file(&app, &name)?;
    std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&value).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// 提醒到点时把窗口叫出来（托盘里也能看到）
#[tauri::command]
fn show_window(app: AppHandle) { show_main(&app); }

// ---------------- 系统通知 ----------------
/// 发一条系统通知。only_away：窗口正在最前面时不发（返回 false，由界面自己提示）。
/// open：点通知后打开什么，如 {"kind":"mail","uid":1}
#[tauri::command]
async fn notify(app: AppHandle, title: String, body: String, open: Option<Value>, only_away: Option<bool>) -> Result<bool, String> {
    if only_away.unwrap_or(false) && window_active(&app) { return Ok(false); }
    #[cfg(not(target_os = "android"))]
    {
        // 放到普通线程里发：通知服务没反应时不卡住界面
        let r = tauri::async_runtime::spawn_blocking(move || notify::show(&app, &title, &body, open.unwrap_or(Value::Null))).await;
        return r.unwrap_or_else(|e| Err(e.to_string())).map(|_| true);
    }
    #[allow(unreachable_code)]
    { let _ = (title, body, open); Ok(false) }
}

/// 点了通知：叫出窗口，告诉界面打开哪一条
#[cfg(not(target_os = "android"))]
fn notify_clicked(app: &AppHandle, open: &Value) {
    show_main(app);
    if !open.is_null() { emit_open(app, open); }
}

// ---------------- 内外网待办同步 ----------------
#[tauri::command]
fn todo_sync_mark(app: AppHandle, changed: Vec<String>, deleted: Vec<String>) -> Result<(), String> {
    mailcore::todosync::mark(&data_dir(&app), &changed, &deleted)
}

#[tauri::command]
fn todo_sync_status(app: AppHandle) -> Value {
    let cfg = load_config(&app);
    let mut v = mailcore::todosync::status(&data_dir(&app));
    v["ready"] = json!(mailcore::todosync::ready(&cfg));
    v
}

/// 定时调用：到时间了就把攒着的改动发出去；force 时立即发
#[tauri::command]
async fn todo_sync_tick(app: AppHandle, force: Option<bool>) -> Result<usize, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || mailcore::todosync::flush(&dir, &cfg, force.unwrap_or(false))).await
}

/// 收件箱里新到的同步邮件，解出来交给界面合并
#[tauri::command]
async fn todo_sync_pull(app: AppHandle) -> Result<Value, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || {
        let (uids, batches) = mailcore::inbox::sync_pull(&dir, &cfg)?;
        let items = mailcore::todosync::filter_incoming(&dir, batches);
        Ok(json!({ "uids": uids, "items": items }))
    }).await
}

/// 界面合并完成：标记这些邮件已导入，记下收到的删除
#[tauri::command]
fn todo_sync_ack(app: AppHandle, uids: Vec<u64>, tombs: Vec<(String, i64)>, count: usize) -> Result<(), String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    mailcore::todosync::record_tombs(&dir, &tombs)?;
    mailcore::todosync::note_received(&dir, count, None);
    mailcore::inbox::sync_ack(&dir, &cfg, &uids)
}

/// 退出前把还没发的改动发掉（最多等一个发信超时）
fn todo_sync_before_exit(app: &AppHandle) {
    let (dir, cfg) = (data_dir(app), load_config(app));
    let _ = mailcore::todosync::flush(&dir, &cfg, true);
}
