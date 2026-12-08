// 收信相关的 Tauri 命令。Windows 版（Tauri 2）和麒麟版（Tauri 1）用 include! 共用这一份，
// 依赖外壳里的 load_config / data_dir / add_history。

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.unwrap_or_else(|e| Err(e.to_string()))
}

#[tauri::command]
fn inbox_cached(app: AppHandle) -> Value {
    let cfg = load_config(&app);
    let mut v = serde_json::to_value(mailcore::inbox::cached(&data_dir(&app), &cfg)).unwrap_or(json!({}));
    v["ready"] = json!(cfg.inbox_enabled && mailcore::inbox::imap_ready(&cfg));
    v
}

#[tauri::command]
async fn inbox_sync(app: AppHandle) -> Result<mailcore::inbox::SyncResult, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || mailcore::inbox::sync(&dir, &cfg)).await
}

#[tauri::command]
async fn inbox_open(app: AppHandle, uid: u32) -> Result<mailcore::inbox::MailDetail, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || mailcore::inbox::open(&dir, &cfg, uid)).await
}

#[tauri::command]
async fn inbox_flag(app: AppHandle, uid: u32, flag: String, on: bool) -> Result<(), String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || mailcore::inbox::set_flag(&dir, &cfg, uid, &flag, on)).await
}

#[tauri::command]
async fn inbox_attachment(app: AppHandle, uid: u32, idx: usize, dest: Option<String>, open: Option<bool>) -> Result<String, String> {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    blocking(move || {
        let p = mailcore::inbox::save_attachment(&dir, &cfg, uid, idx, dest.as_deref().map(std::path::Path::new))?;
        if dest.is_none() && open.unwrap_or(true) { mailcore::inbox::open_path(&p)?; }
        Ok(p.to_string_lossy().to_string())
    }).await
}

#[tauri::command]
async fn inbox_test(cfg: Config) -> Value {
    match blocking(move || mailcore::inbox::test(&cfg)).await {
        Ok(n) => json!({ "ok": true, "count": n }),
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplyPayload {
    uid: Option<u32>,
    to: Vec<Recipient>,
    #[serde(default)]
    cc: Vec<Recipient>,
    subject: String,
    body: String,
    #[serde(default)]
    files: Vec<FileInfo>,
    #[serde(default)]
    reply: Option<mailcore::ReplyTo>,
    #[serde(default)]
    text: String,
}

/// 回复 / 转发 / 写新邮件
#[tauri::command]
async fn mail_reply(app: AppHandle, payload: ReplyPayload) -> Value {
    let (dir, cfg) = (data_dir(&app), load_config(&app));
    let mut entry = json!({
        "time": chrono::Local::now().to_rfc3339(),
        "files": payload.files.iter().map(|f| json!({ "name": f.name, "size": f.size })).collect::<Vec<_>>(),
        "to": payload.to.iter().chain(payload.cc.iter()).map(|r| r.address.clone()).collect::<Vec<_>>(),
        "subject": payload.subject,
    });
    let text = payload.text.trim();
    if !text.is_empty() { entry["text"] = json!(text.chars().take(200).collect::<String>()); }
    let r = blocking(move || {
        mailcore::send_ex(&cfg, &payload.files, &payload.to, &payload.cc, &payload.subject, &payload.body, payload.reply.as_ref())?;
        if let (Some(uid), Some(_)) = (payload.uid, payload.reply.as_ref()) {
            let _ = mailcore::inbox::set_flag(&dir, &cfg, uid, "answered", true);
        }
        Ok(())
    }).await;
    match r {
        Ok(()) => { entry["ok"] = json!(true); json!({ "ok": true, "history": add_history(&app, entry) }) }
        Err(e) => { entry["ok"] = json!(false); entry["error"] = json!(e); json!({ "ok": false, "error": e, "history": add_history(&app, entry) }) }
    }
}
