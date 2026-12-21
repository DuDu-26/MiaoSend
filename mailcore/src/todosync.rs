//! 内外网待办同步：把待办的改动打包成一封带固定标记的邮件发给另一端，另一端收信时认出来、导入，并在收件箱里隐藏。
//!
//! 邮件格式（不限发件地址，只认格式）：
//!   主题：[MiaoSend-Sync] 妙传待办同步（N 条）          —— 主题只用来快速认出，转发加了“Fw:”也认得
//!   正文：一句说明；数据放在附件「妙传待办同步.txt」里（2.2.8 起，免得正文里的编码被邮件系统误判）：
//!         -----BEGIN MIAOSEND SYNC-----
//!         <base64url( 12 字节随机数 + AES-256-GCM 密文 )，每行 64 字>
//!         -----END MIAOSEND SYNC-----
//!   收的时候正文、附件里都找，旧版本发的（块在正文里）也认得；旧版本也会在附件里找，所以能读新格式。
//!   密钥 = SHA-256("MiaoSend.todo-sync.v1" + 共享口令)。口令不对就解不开，等于同时做了防伪造和加密。
//!   明文是 JSON：{ v:1, device, sentAt, items:[ 待办 | {id, deleted:true, updatedAt} ] }
//!
//! 本地状态存在 <数据目录>/todosync.json：本机 ID、待发送的改动、删除记录（墓碑）、上次收发时间。

use crate::{Config, Outgoing, Recipient};
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const MARK: &str = "MiaoSend-Sync";
const BEGIN: &str = "-----BEGIN MIAOSEND SYNC-----";
const END: &str = "-----END MIAOSEND SYNC-----";
/// 不管有没有新改动，攒着的改动最多等这么久就发
const MAX_WAIT_MS: i64 = 30 * 60 * 1000;
/// 墓碑保留 120 天
const TOMB_KEEP_MS: i64 = 120 * 86_400_000;

static LOCK: Mutex<()> = Mutex::new(());

pub fn now_ms() -> i64 { chrono::Utc::now().timestamp_millis() }

/// 主题里带标记就是同步邮件
pub fn is_sync_subject(s: &str) -> bool { s.contains(MARK) }

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct State {
    pub device_id: String,
    /// 待发送：待办 ID → 最后一次改动的时间
    pub dirty: BTreeMap<String, i64>,
    /// 这一批改动里最早的一次
    pub first_dirty_at: i64,
    /// 删除记录：待办 ID → 删除时间
    pub tombs: BTreeMap<String, i64>,
    pub last_sent: i64,
    pub last_sent_count: usize,
    pub last_recv: i64,
    pub last_recv_count: usize,
    pub last_error: String,
    /// 单独的同步收信邮箱：看到哪一封了
    pub recv_account: String,
    pub recv_validity: u32,
    pub recv_last_uid: u32,
}

fn state_path(data: &Path) -> PathBuf { data.join("todosync.json") }

fn load(data: &Path) -> State {
    let mut s: State = std::fs::read_to_string(state_path(data)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    if s.device_id.is_empty() {
        let mut b = [0u8; 8];
        let _ = getrandom::getrandom(&mut b);
        s.device_id = b.iter().map(|x| format!("{:02x}", x)).collect();
        let _ = save(data, &s);
    }
    s
}

fn save(data: &Path, s: &State) -> Result<(), String> {
    std::fs::create_dir_all(data).map_err(|e| e.to_string())?;
    let p = state_path(data);
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(s).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

pub fn device_id(data: &Path) -> String {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    load(data).device_id
}

/// 记下改动：changed 是新建/修改的待办 ID，deleted 是删掉的
pub fn mark(data: &Path, changed: &[String], deleted: &[String]) -> Result<(), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(data);
    let now = now_ms();
    if s.dirty.is_empty() { s.first_dirty_at = now; }
    for id in changed.iter().chain(deleted.iter()) { s.dirty.insert(id.clone(), now); }
    for id in deleted { s.tombs.insert(id.clone(), now); }
    for id in changed { s.tombs.remove(id); }
    save(data, &s)
}

/// 收到另一端的删除时也记一笔墓碑，免得更早的修改晚到时又把它变回来
pub fn record_tombs(data: &Path, tombs: &[(String, i64)]) -> Result<(), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(data);
    for (id, ts) in tombs {
        let e = s.tombs.entry(id.clone()).or_insert(0);
        if *ts > *e { *e = *ts; }
    }
    save(data, &s)
}

pub fn status(data: &Path) -> Value {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let s = load(data);
    json!({
        "deviceId": s.device_id, "pending": s.dirty.len(), "firstDirtyAt": s.first_dirty_at,
        "lastSent": s.last_sent, "lastSentCount": s.last_sent_count,
        "lastRecv": s.last_recv, "lastRecvCount": s.last_recv_count, "lastError": s.last_error,
    })
}

/// “同步到”可以填多个，逗号、分号、空格分开
pub fn targets(cfg: &Config) -> Vec<String> {
    cfg.todo_sync_to.split(|c: char| c == ',' || c == '，' || c == ';' || c == '；' || c.is_whitespace())
        .map(|s| s.trim().to_string()).filter(|s| s.contains('@')).collect()
}

pub fn ready(cfg: &Config) -> bool {
    cfg.todo_sync_enabled && !targets(cfg).is_empty() && !cfg.todo_sync_key.is_empty()
}

/// 该不该发了：最后一次改动后静默够 delay 分钟，或者这批改动最早的一次已经等了 30 分钟
fn due(cfg: &Config, s: &State, now: i64) -> bool {
    if s.dirty.is_empty() { return false; }
    let quiet = cfg.todo_sync_delay.max(1) as i64 * 60_000;
    let last = s.dirty.values().copied().max().unwrap_or(0);
    now - last >= quiet || now - s.first_dirty_at >= MAX_WAIT_MS
}

// ---------------- 加密 ----------------
fn cipher(pass: &str) -> Aes256Gcm {
    let mut h = Sha256::new();
    h.update(b"MiaoSend.todo-sync.v1");
    h.update(pass.as_bytes());
    Aes256Gcm::new_from_slice(&h.finalize()).expect("32 字节密钥")
}

pub fn seal(pass: &str, plain: &[u8]) -> String {
    let mut nonce = [0u8; 12];
    let _ = getrandom::getrandom(&mut nonce);
    let ct = cipher(pass).encrypt(Nonce::from_slice(&nonce), plain).expect("加密");
    let mut all = nonce.to_vec();
    all.extend(ct);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(all)
}

pub fn unseal(pass: &str, b64: &str) -> Option<Vec<u8>> {
    let clean: String = b64.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    let all = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(clean).ok()?;
    if all.len() < 13 { return None; }
    cipher(pass).decrypt(Nonce::from_slice(&all[..12]), &all[12..]).ok()
}

const NOTE: &str = "这是妙传自动发送的待办同步邮件，另一端的妙传收到后会自动导入，请勿回复或修改。";
/// 同步数据附件的文件名
pub const ATTACH_NAME: &str = "妙传待办同步.txt";

/// 标记块（附件内容）
pub fn block_of(sealed: &str) -> String {
    let lines: Vec<String> = sealed.as_bytes().chunks(64).map(|c| String::from_utf8_lossy(c).to_string()).collect();
    format!("{}\r\n{}\r\n{}\r\n", BEGIN, lines.join("\r\n"), END)
}

/// 旧格式（2.2.7 及以前）：说明 + 标记块都在正文里。只留着测兼容
pub fn body_of(sealed: &str) -> String { format!("{}\r\n\r\n{}", NOTE, block_of(sealed)) }

/// 在一段文字里找标记块
fn block_in(text: &str) -> Option<String> {
    let i = text.find(BEGIN)? + BEGIN.len();
    let j = text[i..].find(END)? + i;
    Some(text[i..j].to_string())
}

/// 从整封邮件里找标记块：正文（纯文本 / HTML 转出来的文字）、作为附件转发的原邮件都找
pub fn extract(raw: &[u8]) -> Option<String> {
    let msg = mail_parser::MessageParser::default().parse(raw)?;
    extract_msg(&msg, 0)
}

fn extract_msg(msg: &mail_parser::Message, depth: usize) -> Option<String> {
    for i in 0..msg.text_body.len().max(1) {
        if let Some(t) = msg.body_text(i) { if let Some(b) = block_in(&t) { return Some(b); } }
    }
    for i in 0..msg.html_body.len() {
        if let Some(t) = msg.body_html(i) {
            let plain = strip_tags(&t);
            if let Some(b) = block_in(&plain) { return Some(b); }
        }
    }
    if depth < 3 {
        for p in msg.attachments() {
            if let Some(m) = p.message() { if let Some(b) = extract_msg(m, depth + 1) { return Some(b); } }
            if let Some(t) = p.text_contents() { if let Some(b) = block_in(t) { return Some(b); } }
        }
    }
    // 实在不行就在原文里找（没有编码的纯文本邮件）
    block_in(&String::from_utf8_lossy(msg.raw_message()))
}

fn strip_tags(h: &str) -> String {
    let mut out = String::with_capacity(h.len());
    let mut in_tag = false;
    for c in h.chars() {
        match c { '<' => { in_tag = true; out.push('\n'); } '>' => in_tag = false, _ if !in_tag => out.push(c), _ => {} }
    }
    out
}

/// 解出一封同步邮件里的内容。口令不对或格式不对返回 None
pub fn decode(cfg: &Config, raw: &[u8]) -> Option<Value> {
    let b = extract(raw)?;
    let plain = unseal(&cfg.todo_sync_key, &b)?;
    let v: Value = serde_json::from_slice(&plain).ok()?;
    if v.get("v").and_then(|x| x.as_i64()) != Some(1) { return None; }
    Some(v)
}

// ---------------- 发送 ----------------
fn read_todos(data: &Path) -> Vec<Value> {
    std::fs::read_to_string(data.join("todos.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

/// 把攒着的改动发出去。force=false 时只在“该发了”的时候发；返回发出去几条（没发返回 0）
pub fn flush(data: &Path, cfg: &Config, force: bool) -> Result<usize, String> {
    if !ready(cfg) { return Ok(0); }
    let (snapshot, device) = {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let s = load(data);
        if s.dirty.is_empty() || (!force && !due(cfg, &s, now_ms())) { return Ok(0); }
        (s.dirty.clone(), s.device_id.clone())
    };
    let todos = read_todos(data);
    let tombs = { let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner()); load(data).tombs };
    let mut items = vec![];
    for (id, at) in &snapshot {
        match todos.iter().find(|t| t.get("id").and_then(|x| x.as_str()) == Some(id)) {
            Some(t) => {
                let mut t = t.clone();
                if let Some(o) = t.as_object_mut() {
                    o.remove("fired"); // 提醒记录各端自己管
                    if o.get("updatedAt").and_then(|x| x.as_i64()).unwrap_or(0) == 0 { o.insert("updatedAt".into(), json!(at)); }
                }
                items.push(t);
            }
            None => items.push(json!({ "id": id, "deleted": true, "updatedAt": tombs.get(id).copied().unwrap_or(*at) })),
        }
    }
    let n = items.len();
    let payload = json!({ "v": 1, "device": device, "sentAt": now_ms(), "items": items });
    let sealed = seal(&cfg.todo_sync_key, serde_json::to_string(&payload).unwrap().as_bytes());
    // 数据写成 txt 附件，正文只留一句说明
    let dir = data.join("sync-out").join(format!("{}", now_ms()));
    let file = dir.join(ATTACH_NAME);
    std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&file, block_of(&sealed))).map_err(|e| format!("写同步文件失败：{}", e))?;
    let out = Outgoing {
        to: targets(cfg).into_iter().map(|a| Recipient { name: String::new(), address: a, checked: true }).collect(),
        subject: format!("[{}] 妙传待办同步（{} 条）", MARK, n),
        body: NOTE.to_string(),
        files: crate::file_info(&file.to_string_lossy()).into_iter().collect(),
        ..Default::default()
    };
    let r = crate::send_mail(&cfg.sync_send_config(), &out);
    let _ = std::fs::remove_dir_all(data.join("sync-out"));
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(data);
    match r {
        Ok(_) => {
            // 发送期间又改过的留着下次发
            s.dirty.retain(|id, at| snapshot.get(id).map(|a| *at > *a).unwrap_or(true));
            if !s.dirty.is_empty() { s.first_dirty_at = now_ms(); }
            s.last_sent = now_ms();
            s.last_sent_count = n;
            s.last_error.clear();
            let cut = now_ms() - TOMB_KEEP_MS;
            s.tombs.retain(|_, t| *t > cut);
            save(data, &s)?;
            Ok(n)
        }
        Err(e) => {
            s.last_error = format!("发送同步邮件失败：{}", e);
            let _ = save(data, &s);
            Err(e)
        }
    }
}

/// 收到的一批：过滤掉本机发的、以及比本机删除记录还旧的
pub fn filter_incoming(data: &Path, batches: Vec<Value>) -> Vec<Value> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let s = load(data);
    let mut out = vec![];
    for b in batches {
        if b.get("device").and_then(|x| x.as_str()) == Some(s.device_id.as_str()) { continue; }
        let Some(items) = b.get("items").and_then(|x| x.as_array()) else { continue };
        for it in items {
            let Some(id) = it.get("id").and_then(|x| x.as_str()) else { continue };
            let at = it.get("updatedAt").and_then(|x| x.as_i64()).unwrap_or(0);
            let deleted = it.get("deleted").and_then(|x| x.as_bool()).unwrap_or(false);
            if !deleted { if let Some(t) = s.tombs.get(id) { if *t >= at { continue; } } }
            out.push(it.clone());
        }
    }
    out
}

pub fn recv_cursor(data: &Path) -> (String, u32, u32) {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let s = load(data);
    (s.recv_account, s.recv_validity, s.recv_last_uid)
}

pub fn set_recv_cursor(data: &Path, account: &str, validity: u32, last_uid: u32) {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(data);
    s.recv_account = account.to_string();
    s.recv_validity = validity;
    s.recv_last_uid = last_uid;
    let _ = save(data, &s);
}

pub fn note_received(data: &Path, count: usize, error: Option<String>) {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = load(data);
    if count > 0 { s.last_recv = now_ms(); s.last_recv_count = count; }
    if let Some(e) = error { s.last_error = e; } else if count > 0 && s.last_error.starts_with("收到") { s.last_error.clear(); }
    let _ = save(data, &s);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_and_forwarded() {
        let sealed = seal("口令123", br#"{"v":1,"items":[]}"#);
        assert_eq!(unseal("口令123", &sealed).unwrap(), br#"{"v":1,"items":[]}"#);
        assert!(unseal("别的口令", &sealed).is_none());
        let body = body_of(&sealed);
        // 被转发成 HTML、包在引用里也能找出来
        let html = format!("<div>转发邮件</div><blockquote><p>{}</p></blockquote>", body.replace("\r\n", "<br>"));
        let raw = format!("Subject: Fw: [MiaoSend-Sync] x\r\nContent-Type: text/html; charset=utf-8\r\n\r\n{}", html);
        let b = extract(raw.as_bytes()).unwrap();
        assert_eq!(unseal("口令123", &b).unwrap(), br#"{"v":1,"items":[]}"#);
        // 新格式：块在 base64 编码的 txt 附件里
        let att = base64::engine::general_purpose::STANDARD.encode(block_of(&sealed));
        let raw = format!("Subject: [MiaoSend-Sync] x\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"b\"\r\n\r\n--b\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n{}\r\n--b\r\nContent-Type: text/plain; name=\"x.txt\"\r\nContent-Disposition: attachment; filename=\"x.txt\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{}\r\n--b--\r\n", NOTE, att);
        let b = extract(raw.as_bytes()).unwrap();
        assert_eq!(unseal("口令123", &b).unwrap(), br#"{"v":1,"items":[]}"#);
    }
}
