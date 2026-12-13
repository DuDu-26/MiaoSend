//! 收信：IMAP 同步收件箱 / 已发送、本地存放、读信、附件。
//!
//! 存放位置（默认 <数据目录>/mail，可在设置里改）：
//!   <根>/<发件人>/<日期 时间 主题>/邮件.eml 以及附件原文件   —— 收件箱，按发件人归类
//!   <根>/已发送/<收件人>/<日期 时间 主题>/...                —— 已发送，按收件人归类
//!   <根>/.miaosend/<inbox|sent>.json                         —— 列表索引

use crate::Config;
use base64::Engine;
use mail_parser::{MessageParser, MimeHeaders, PartType};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

/// 后台补下载正文时，超过这个大小的邮件不自动下，点开时再下
const AUTO_FETCH_MAX: u32 = 10 * 1024 * 1024;
/// 第一次同步最多拉多少封
const FIRST_SYNC_MAX: usize = 1000;
/// 每次补下载多少封
const PREFETCH_BATCH: usize = 12;

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MailMeta {
    pub uid: u32,
    pub subject: String,
    pub from_name: String,
    pub from_addr: String,
    pub to: Vec<String>,
    /// RFC 3339，本地时区
    pub date: String,
    pub ts: i64,
    pub seen: bool,
    pub answered: bool,
    pub flagged: bool,
    pub size: u32,
    pub snippet: String,
    pub attachments: Vec<String>,
    /// 还没下载正文
    pub partial: bool,
    pub message_id: String,
    /// 存放目录（相对于根目录）
    pub path: String,
    /// 待办同步邮件（不在列表里显示）；sync_done = 已经导入过
    pub sync: bool,
    pub sync_done: bool,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Index {
    account: String,
    mailbox: String,
    uid_validity: u32,
    last_sync: String,
    items: Vec<MailMeta>,
}

fn folder_key(f: &str) -> &'static str { if f == "sent" { "sent" } else { "inbox" } }

/// 邮件存放根目录
pub fn mail_root(data: &Path, cfg: &Config) -> PathBuf {
    let d = cfg.mail_dir.trim();
    if d.is_empty() { data.join("mail") } else { PathBuf::from(d) }
}
fn index_path(root: &Path, folder: &str) -> PathBuf { root.join(".miaosend").join(format!("{}.json", folder_key(folder))) }

fn load_index(root: &Path, folder: &str) -> Index {
    // 2.0 的旧缓存（raw/<uid>.eml）不再使用，清掉
    if root.join("raw").is_dir() && root.join("index.json").is_file() {
        let _ = std::fs::remove_dir_all(root.join("raw"));
        let _ = std::fs::remove_file(root.join("index.json"));
        let _ = std::fs::remove_dir_all(root.join("files"));
    }
    std::fs::read_to_string(index_path(root, folder)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
fn save_index(root: &Path, folder: &str, idx: &Index) -> Result<(), String> {
    let p = index_path(root, folder);
    std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| format!("无法写入邮件存放目录：{}", e))?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string(idx).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

fn account_key(cfg: &Config) -> String { format!("{}@{}", cfg.user_name.trim(), imap_host(cfg)) }
pub fn imap_host(cfg: &Config) -> String {
    let h = cfg.imap_host.trim();
    if h.is_empty() { cfg.smtp_host.trim().to_string() } else { h.to_string() }
}
pub fn imap_ready(cfg: &Config) -> bool {
    !imap_host(cfg).is_empty() && !cfg.user_name.trim().is_empty() && !cfg.password.is_empty()
}

// ---------------- 连接 ----------------
trait Stream: Read + Write {}
impl<T: Read + Write> Stream for T {}
type Session = imap::Session<Box<dyn Stream>>;

fn tls(cfg: &Config) -> Result<native_tls::TlsConnector, String> {
    native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(cfg.ignore_cert_errors)
        .danger_accept_invalid_hostnames(cfg.ignore_cert_errors)
        .min_protocol_version(Some(native_tls::Protocol::Tlsv10))
        .build()
        .map_err(|e| format!("TLS 初始化失败：{}", e))
}

fn connect(cfg: &Config) -> Result<Session, String> {
    let host = imap_host(cfg);
    if host.is_empty() { return Err("请先在设置里填写收信服务器".into()); }
    if cfg.user_name.trim().is_empty() { return Err("请先在设置里填写账号和密码".into()); }
    let port = if cfg.imap_port == 0 { 993 } else { cfg.imap_port };
    let timeout = Duration::from_secs(cfg.timeout_seconds.clamp(10, 120));
    let addr = (host.as_str(), port).to_socket_addrs().map_err(|e| explain(&e.to_string()))?
        .next().ok_or_else(|| "找不到收信服务器：请检查服务器地址（是否连上了内网/VPN）".to_string())?;
    let tcp = TcpStream::connect_timeout(&addr, timeout).map_err(|e| explain(&e.to_string()))?;
    tcp.set_read_timeout(Some(timeout)).ok();
    tcp.set_write_timeout(Some(timeout)).ok();
    let mut greeted = false;
    let stream: Box<dyn Stream> = match cfg.imap_security.as_str() {
        "none" => Box::new(tcp),
        "starttls" => {
            // imap 库的 secure() 会换掉连接类型，这里自己发 STARTTLS，再统一成 Box<dyn Stream>
            let mut tcp = tcp;
            read_line(&mut tcp)?;
            tcp.write_all(b"a0 STARTTLS\r\n").map_err(|e| explain(&e.to_string()))?;
            loop {
                let l = read_line(&mut tcp)?;
                if l.starts_with("a0 ") {
                    if !l[3..].trim_start().to_uppercase().starts_with("OK") {
                        return Err("收信服务器不支持 STARTTLS：请把收信加密方式改成“SSL”或“无加密”".into());
                    }
                    break;
                }
            }
            greeted = true;
            Box::new(tls(cfg)?.connect(&host, tcp).map_err(|e| explain(&e.to_string()))?)
        }
        _ => Box::new(tls(cfg)?.connect(&host, tcp).map_err(|e| explain(&e.to_string()))?),
    };
    let mut c = imap::Client::new(stream);
    if !greeted {
        c.read_greeting().map_err(|e| explain(&e.to_string()))?;
    }
    let mut s = c.login(cfg.user_name.trim(), &cfg.password).map_err(|(e, _)| {
        let m = e.to_string();
        if matches!(e, imap::Error::No(_) | imap::Error::Bad(_)) {
            format!("收信登录失败：请检查账号和客户端专用密码，并确认邮箱已开启 IMAP（服务器：{}）", m)
        } else { explain(&m) }
    })?;
    // 163/126 等网易邮箱要求客户端先报身份（IMAP ID），否则选文件夹时报 Unsafe Login；不支持的服务器忽略
    if host.ends_with("163.com") || host.ends_with("126.com") || host.ends_with("yeah.net") || host.ends_with("188.com") {
        let _ = s.run_command_and_check_ok("ID (\"name\" \"MiaoSend\" \"version\" \"2\" \"vendor\" \"MiaoSend\")");
    }
    Ok(s)
}

fn read_line(s: &mut TcpStream) -> Result<String, String> {
    let mut buf = Vec::new();
    let mut b = [0u8; 1];
    loop {
        let n = s.read(&mut b).map_err(|e| explain(&e.to_string()))?;
        if n == 0 { return Err(explain("unexpected eof")); }
        buf.push(b[0]);
        if buf.ends_with(b"\r\n") || buf.len() > 8192 { break; }
    }
    Ok(String::from_utf8_lossy(&buf).to_string())
}

fn explain(raw: &str) -> String {
    let low = raw.to_lowercase();
    if low.contains("refused") || low.contains("10061") { return "收信服务器拒绝连接：请检查收信服务器地址和端口（IMAP 一般是 993 + SSL，或 143）".into(); }
    if low.contains("timed out") || low.contains("10060") || low.contains("would block") || low.contains("10035") || low.contains("temporarily unavailable") {
        return "连接收信服务器超时：请检查地址、端口，以及是否连上了内网/VPN".into();
    }
    if low.contains("lookup") || low.contains("no such host") || low.contains("11001") || low.contains("not known") {
        return "找不到收信服务器：请检查服务器地址（是否连上了内网/VPN）".into();
    }
    if low.contains("wrong version") || low.contains("handshake") || low.contains("unexpected eof") {
        return "收信加密方式不对：993 端口选 SSL，143 端口选 STARTTLS 或无加密".into();
    }
    if low.contains("certificate") { return "收信服务器证书不受信任：如果是内网自签名证书，请打开“忽略证书错误”".into(); }
    if low.contains("10054") || low.contains("reset") || low.contains("forcibly") || low.contains("aborted") {
        return "连接被收信服务器断开：请检查端口和加密方式是否匹配（993 配 SSL，143 配 STARTTLS 或无加密）".into();
    }
    raw.to_string()
}
// ---------------- 文件夹 ----------------
/// IMAP 的“修改版 UTF-7”文件夹名解码（如 &XfJT0ZAB- → 已发送）
pub fn decode_mutf7(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i + 1..];
        let Some(j) = rest.find('-') else { out.push('&'); break };
        let chunk = &rest[..j];
        rest = &rest[j + 1..];
        if chunk.is_empty() { out.push('&'); continue; }
        let b64 = chunk.replace(',', "/");
        let pad = (4 - b64.len() % 4) % 4;
        let bytes = base64::engine::general_purpose::STANDARD.decode(format!("{}{}", b64, "=".repeat(pad))).unwrap_or_default();
        let units: Vec<u16> = bytes.chunks(2).filter(|c| c.len() == 2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
        out.push_str(&String::from_utf16_lossy(&units));
    }
    out.push_str(rest);
    out
}

fn find_sent(s: &mut Session) -> Result<String, String> {
    let names = s.list(None, Some("*")).map_err(|e| format!("读取文件夹失败：{}", e))?;
    let mut by_name = None;
    for n in names.iter() {
        let special = n.attributes().iter().any(|a| matches!(a, imap::types::NameAttribute::Custom(c) if c.eq_ignore_ascii_case("\\Sent")));
        if special { return Ok(n.name().to_string()); }
        let d = decode_mutf7(n.name());
        let leaf = d.rsplit(|c| c == '/' || c == '.').next().unwrap_or(&d).to_lowercase();
        if ["已发送", "已发送邮件", "已发邮件", "sent", "sent items", "sent messages", "sent mail"].contains(&leaf.as_str()) && by_name.is_none() {
            by_name = Some(n.name().to_string());
        }
    }
    by_name.ok_or_else(|| "邮箱里没有找到“已发送”文件夹".to_string())
}

fn mailbox_for(s: &mut Session, idx: &mut Index, folder: &str) -> Result<String, String> {
    if folder_key(folder) == "inbox" { return Ok("INBOX".into()); }
    if !idx.mailbox.is_empty() { return Ok(idx.mailbox.clone()); }
    let m = find_sent(s)?;
    idx.mailbox = m.clone();
    Ok(m)
}

// ---------------- 解析 ----------------
fn addr_label(a: &mail_parser::Addr) -> String {
    let name = a.name().unwrap_or("").trim().trim_matches('"').trim();
    if !name.is_empty() { name.to_string() } else { a.address().unwrap_or("").to_string() }
}

fn local_time(ts: i64) -> String {
    use chrono::TimeZone;
    chrono::Local.timestamp_opt(ts, 0).single().map(|d| d.to_rfc3339()).unwrap_or_default()
}

fn is_attachment(p: &mail_parser::MessagePart, html: &str) -> bool {
    if matches!(p.body, PartType::Text(_) | PartType::Html(_)) && p.attachment_name().is_none() { return false; }
    let disp_att = p.content_disposition().map(|d| d.ctype().eq_ignore_ascii_case("attachment")).unwrap_or(false);
    if disp_att { return true; }
    match p.content_id() {
        Some(cid) => !html.contains(cid.trim_matches(|c| c == '<' || c == '>')),
        None => true,
    }
}

fn part_name(p: &mail_parser::MessagePart, i: usize) -> String {
    if let Some(n) = p.attachment_name() { return sanitize(n); }
    if p.is_message() { return format!("附件邮件{}.eml", i + 1); }
    let ext = p.content_type().and_then(|c| c.subtype()).unwrap_or("bin");
    format!("附件{}.{}", i + 1, ext)
}

fn first_html(m: &mail_parser::Message) -> Option<String> {
    m.html_bodies().find_map(|p| match &p.body { PartType::Html(h) => Some(h.to_string()), _ => None })
}

fn meta_from(uid: u32, raw: &[u8], size: u32, partial: bool, fallback_ts: i64) -> MailMeta {
    let mut m = MailMeta { uid, size, partial, ts: fallback_ts, ..Default::default() };
    let Some(msg) = MessageParser::default().parse(raw) else { m.subject = "（无法解析的邮件）".into(); m.date = local_time(fallback_ts); return m };
    m.subject = msg.subject().unwrap_or("").trim().to_string();
    if let Some(a) = msg.from().and_then(|f| f.first()) {
        m.from_name = addr_label(a);
        m.from_addr = a.address().unwrap_or("").to_string();
    }
    m.to = msg.to().map(|t| t.iter().map(addr_label).collect()).unwrap_or_default();
    if let Some(d) = msg.date() { let t = d.to_timestamp(); if t > 0 { m.ts = t; } }
    m.date = local_time(m.ts);
    m.message_id = msg.message_id().unwrap_or("").to_string();
    if !partial {
        let pv = msg.body_preview(160).map(|s| s.to_string()).unwrap_or_default();
        m.snippet = pv.split_whitespace().collect::<Vec<_>>().join(" ");
        let html = first_html(&msg).unwrap_or_default();
        m.attachments = msg.attachments().enumerate().filter(|(_, p)| is_attachment(p, &html)).map(|(i, p)| part_name(p, i)).collect();
    } else if let Some(ct) = msg.content_type() {
        if ct.ctype().eq_ignore_ascii_case("multipart") && ct.subtype().map(|s| s.eq_ignore_ascii_case("mixed")).unwrap_or(false) {
            m.attachments = vec!["…".into()];
        }
    }
    m
}

fn apply_flags(m: &mut MailMeta, flags: &[imap::types::Flag]) {
    use imap::types::Flag;
    m.seen = flags.iter().any(|f| matches!(f, Flag::Seen));
    m.answered = flags.iter().any(|f| matches!(f, Flag::Answered));
    m.flagged = flags.iter().any(|f| matches!(f, Flag::Flagged));
}

fn uid_set(uids: &[u32]) -> String { uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",") }

fn sanitize(n: &str) -> String {
    let s: String = n.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let s = s.trim().trim_matches('.').trim().to_string();
    let s: String = s.chars().take(80).collect();
    if s.is_empty() { "未命名".into() } else { s }
}

/// 这封邮件存放的目录（相对路径）：<发件人>/<日期 时间 主题>，已发送按收件人
fn mail_rel_dir(m: &MailMeta, folder: &str, root: &Path) -> String {
    use chrono::TimeZone;
    let who = if folder_key(folder) == "sent" {
        m.to.first().cloned().unwrap_or_else(|| "未知收件人".into())
    } else if !m.from_name.is_empty() && m.from_name != m.from_addr {
        m.from_name.clone()
    } else if !m.from_addr.is_empty() { m.from_addr.clone() } else { "未知发件人".into() };
    let when = chrono::Local.timestamp_opt(m.ts, 0).single().map(|d| d.format("%Y-%m-%d %H%M").to_string()).unwrap_or_default();
    let subj: String = m.subject.chars().take(40).collect();
    let mut rel = PathBuf::new();
    if folder_key(folder) == "sent" { rel.push("已发送"); }
    rel.push(sanitize(&who));
    let base = sanitize(&format!("{} {}", when, if subj.is_empty() { "无主题" } else { &subj }));
    let mut name = base.clone();
    // 同一目录已被别的邮件占用时加上编号
    let mut n = 1;
    while root.join(&rel).join(&name).join("邮件.eml").exists() && n < 50 {
        n += 1;
        name = format!("{} ({})", base, n);
    }
    rel.push(name);
    rel.to_string_lossy().to_string()
}

/// 保存整封邮件：邮件.eml + 附件原文件
fn store_mail(root: &Path, m: &mut MailMeta, folder: &str, raw: &[u8]) -> Result<(), String> {
    if m.path.is_empty() || !root.join(&m.path).join("邮件.eml").exists() {
        m.path = mail_rel_dir(m, folder, root);
    }
    let dir = root.join(&m.path);
    std::fs::create_dir_all(&dir).map_err(|e| format!("无法写入邮件存放目录：{}", e))?;
    std::fs::write(dir.join("邮件.eml"), raw).map_err(|e| format!("保存邮件失败：{}", e))?;
    if let Some(msg) = MessageParser::default().parse(raw) {
        let html = first_html(&msg).unwrap_or_default();
        for (i, p) in msg.attachments().enumerate() {
            if !is_attachment(p, &html) { continue; }
            let _ = std::fs::write(dir.join(part_name(p, i)), part_bytes(p));
        }
    }
    Ok(())
}

fn part_bytes(p: &mail_parser::MessagePart) -> Vec<u8> {
    match &p.body { PartType::Message(m) => m.raw_message().to_vec(), _ => p.contents().to_vec() }
}

// ---------------- 同步 ----------------
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub items: Vec<MailMeta>,
    pub new_count: usize,
    pub last_sync: String,
    /// 还有多少封正文没下载（后台会继续补）
    pub pending: usize,
}

fn pending_of(idx: &Index) -> usize { idx.items.iter().filter(|m| m.partial && !m.sync && m.size <= AUTO_FETCH_MAX).count() }
/// 给界面的列表：去掉待办同步邮件
fn visible(items: &[MailMeta]) -> Vec<MailMeta> { items.iter().filter(|m| !m.sync).cloned().collect() }

/// 本地缓存的邮件列表（不联网）
pub fn cached(data: &Path, cfg: &Config, folder: &str) -> SyncResult {
    let root = mail_root(data, cfg);
    let idx = load_index(&root, folder);
    let ok = idx.account == account_key(cfg);
    SyncResult { pending: if ok { pending_of(&idx) } else { 0 }, items: if ok { visible(&idx.items) } else { vec![] }, new_count: 0, last_sync: if ok { idx.last_sync } else { String::new() } }
}

/// 同步列表：已有的刷新已读状态，新邮件只下信头（很快），正文由 prefetch 在后台补
pub fn sync(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    if idx.account != account_key(cfg) {
        idx = Index { account: account_key(cfg), ..Default::default() };
    }
    let mut s = connect(cfg)?;
    let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
    let mb = s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
    let validity = mb.uid_validity.unwrap_or(0);
    if idx.uid_validity != validity {
        idx.items.clear();
        idx.uid_validity = validity;
    }
    let days = if cfg.inbox_days == 0 { 60 } else { cfg.inbox_days } as i64;
    let since = (chrono::Local::now() - chrono::Duration::days(days)).format("%d-%b-%Y").to_string();
    let mut on_server: Vec<u32> = s.uid_search(format!("SINCE {}", since)).map_err(|e| format!("读取邮件列表失败：{}", e))?.into_iter().collect();
    on_server.sort_unstable();
    if on_server.len() > FIRST_SYNC_MAX && idx.items.is_empty() {
        on_server = on_server.split_off(on_server.len() - FIRST_SYNC_MAX);
    }
    let server_set: HashSet<u32> = on_server.iter().copied().collect();
    // 服务器上已删除（或超出时间范围）的只从列表去掉，存下来的文件保留
    idx.items.retain(|m| server_set.contains(&m.uid));
    let known: HashSet<u32> = idx.items.iter().map(|m| m.uid).collect();

    let old: Vec<u32> = on_server.iter().copied().filter(|u| known.contains(u)).collect();
    let mut flags: HashMap<u32, Vec<imap::types::Flag<'static>>> = HashMap::new();
    for chunk in old.chunks(300) {
        if let Ok(fs) = s.uid_fetch(uid_set(chunk), "(UID FLAGS)") {
            for f in fs.iter() {
                if let Some(u) = f.uid { flags.insert(u, f.flags().iter().map(owned_flag).collect()); }
            }
        }
    }
    for m in idx.items.iter_mut() {
        if let Some(f) = flags.get(&m.uid) { apply_flags(m, f); }
    }

    let mut new: Vec<u32> = on_server.iter().copied().filter(|u| !known.contains(u)).collect();
    new.reverse(); // 新的先下
    let mut added = 0usize;
    for chunk in new.chunks(100) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID FLAGS RFC822.SIZE INTERNALDATE BODY.PEEK[HEADER])").map_err(|e| format!("读取邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(h)) = (f.uid, f.header()) else { continue };
            let ts = f.internal_date().map(|d| d.timestamp()).unwrap_or(0);
            let mut m = meta_from(u, h, f.size.unwrap_or(0), true, ts);
            apply_flags(&mut m, f.flags());
            if folder_key(folder) == "inbox" && crate::todosync::is_sync_subject(&m.subject) {
                m.sync = true;
                m.partial = false;
            } else {
                added += 1;
            }
            idx.items.push(m);
        }
    }
    let _ = s.logout();
    idx.items.sort_by(|a, b| b.ts.cmp(&a.ts).then(b.uid.cmp(&a.uid)));
    idx.last_sync = chrono::Local::now().to_rfc3339();
    save_index(&root, folder, &idx)?;
    let new_count = if known.is_empty() || folder_key(folder) == "sent" { 0 } else { added };
    Ok(SyncResult { pending: pending_of(&idx), items: visible(&idx.items), new_count, last_sync: idx.last_sync })
}

/// 后台补下载正文（从新到旧，每次一小批）
pub fn prefetch(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    let todo: Vec<u32> = idx.items.iter().filter(|m| m.partial && !m.sync && m.size <= AUTO_FETCH_MAX).take(PREFETCH_BATCH).map(|m| m.uid).collect();
    if !todo.is_empty() {
        let mut s = connect(cfg)?;
        let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
        s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
        let fs = s.uid_fetch(uid_set(&todo), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
        let mut got: HashSet<u32> = HashSet::new();
        for f in fs.iter() {
            let (Some(u), Some(body)) = (f.uid, f.body()) else { continue };
            if let Some(m) = idx.items.iter_mut().find(|m| m.uid == u) {
                fill_from_raw(&root, m, folder, body)?;
                got.insert(u);
            }
        }
        let _ = s.logout();
        // 服务器没给正文的，标记成不再自动下载
        for m in idx.items.iter_mut().filter(|m| todo.contains(&m.uid) && !got.contains(&m.uid)) { m.size = AUTO_FETCH_MAX + 1; }
        save_index(&root, folder, &idx)?;
    }
    Ok(SyncResult { pending: pending_of(&idx), items: visible(&idx.items), new_count: 0, last_sync: idx.last_sync })
}

fn fill_from_raw(root: &Path, m: &mut MailMeta, folder: &str, raw: &[u8]) -> Result<(), String> {
    let n = meta_from(m.uid, raw, m.size, false, m.ts);
    m.snippet = n.snippet;
    m.attachments = n.attachments;
    m.partial = false;
    store_mail(root, m, folder, raw)
}

fn owned_flag(f: &imap::types::Flag) -> imap::types::Flag<'static> {
    use imap::types::Flag;
    match f {
        Flag::Seen => Flag::Seen,
        Flag::Answered => Flag::Answered,
        Flag::Flagged => Flag::Flagged,
        Flag::Deleted => Flag::Deleted,
        Flag::Draft => Flag::Draft,
        Flag::Recent => Flag::Recent,
        Flag::MayCreate => Flag::MayCreate,
        Flag::Custom(c) => Flag::Custom(c.to_string().into()),
    }
}

/// 测试收信连接
pub fn test(cfg: &Config) -> Result<u32, String> {
    let mut s = connect(cfg)?;
    let mb = s.examine("INBOX").map_err(|e| format!("打开收件箱失败：{}", e))?;
    let _ = s.logout();
    Ok(mb.exists)
}

/// 把用妙传发出去的信存一份到服务器的“已发送”
pub fn append_sent(data: &Path, cfg: &Config, raw: &[u8]) -> Result<(), String> {
    if !cfg.inbox_enabled || !imap_ready(cfg) { return Ok(()); }
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, "sent");
    if idx.account != account_key(cfg) { idx = Index { account: account_key(cfg), ..Default::default() }; }
    let mut s = connect(cfg)?;
    let mailbox = mailbox_for(&mut s, &mut idx, "sent")?;
    s.append_with_flags(&mailbox, raw, &[imap::types::Flag::Seen]).map_err(|e| format!("存到已发送失败：{}", e))?;
    let _ = s.logout();
    let _ = save_index(&root, "sent", &idx);
    Ok(())
}

// ---------------- 读信 ----------------
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AttInfo { pub idx: usize, pub name: String, pub size: usize, pub mime: String }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Person { pub name: String, pub address: String }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MailDetail {
    pub meta: MailMeta,
    pub to: Vec<Person>,
    pub cc: Vec<Person>,
    pub reply_to: Option<Person>,
    pub html: Option<String>,
    pub text: String,
    pub attachments: Vec<AttInfo>,
    pub references: String,
    /// 存放目录的完整路径
    pub dir: String,
}

fn people(a: Option<&mail_parser::Address>) -> Vec<Person> {
    a.map(|a| a.iter().map(|x| Person { name: x.name().unwrap_or("").trim().trim_matches('"').to_string(), address: x.address().unwrap_or("").to_string() }).collect()).unwrap_or_default()
}

/// 读出整封邮件；本地没有就从服务器下载并存好
fn raw_of(data: &Path, cfg: &Config, folder: &str, uid: u32) -> Result<(Vec<u8>, MailMeta), String> {
    let root = mail_root(data, cfg);
    {
        let idx = load_index(&root, folder);
        if let Some(m) = idx.items.iter().find(|m| m.uid == uid) {
            if !m.path.is_empty() {
                if let Ok(b) = std::fs::read(root.join(&m.path).join("邮件.eml")) { return Ok((b, m.clone())); }
            }
        }
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut idx = load_index(&root, folder);
    let mut s = connect(cfg)?;
    let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
    s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
    let fs = s.uid_fetch(uid.to_string(), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
    let body = fs.iter().find_map(|f| f.body().map(|b| b.to_vec())).ok_or_else(|| "这封邮件在服务器上找不到了".to_string())?;
    let _ = s.logout();
    let meta = match idx.items.iter_mut().find(|m| m.uid == uid) {
        Some(m) => { fill_from_raw(&root, m, folder, &body)?; m.clone() }
        None => { let mut m = meta_from(uid, &body, body.len() as u32, false, 0); store_mail(&root, &mut m, folder, &body)?; m }
    };
    save_index(&root, folder, &idx)?;
    Ok((body, meta))
}

pub fn open(data: &Path, cfg: &Config, folder: &str, uid: u32) -> Result<MailDetail, String> {
    let (raw, mut meta) = raw_of(data, cfg, folder, uid)?;
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    meta.partial = false;
    let html_raw = first_html(&msg);
    let html = html_raw.as_ref().map(|h| inline_cids(h, &msg));
    let text = msg.body_text(0).map(|t| t.to_string()).unwrap_or_default();
    let hr = html_raw.unwrap_or_default();
    let attachments = msg.attachments().enumerate().filter(|(_, p)| is_attachment(p, &hr)).map(|(i, p)| AttInfo {
        idx: i,
        name: part_name(p, i),
        size: p.len(),
        mime: p.content_type().map(|c| format!("{}/{}", c.ctype(), c.subtype().unwrap_or(""))).unwrap_or_default(),
    }).collect();
    let refs = {
        let mut r: Vec<String> = match msg.references() {
            mail_parser::HeaderValue::Text(t) => vec![t.to_string()],
            mail_parser::HeaderValue::TextList(l) => l.iter().map(|x| x.to_string()).collect(),
            _ => vec![],
        };
        if !meta.message_id.is_empty() { r.push(meta.message_id.clone()); }
        r.iter().map(|x| format!("<{}>", x.trim_matches(|c| c == '<' || c == '>'))).collect::<Vec<_>>().join(" ")
    };
    let dir = mail_root(data, cfg).join(&meta.path).to_string_lossy().to_string();
    Ok(MailDetail { to: people(msg.to()), cc: people(msg.cc()), reply_to: people(msg.reply_to()).into_iter().next(), meta, html, text, attachments, references: refs, dir })
}

/// 把 HTML 里的 cid: 内嵌图片换成 data: 地址
fn inline_cids(html: &str, msg: &mail_parser::Message) -> String {
    let mut out = html.to_string();
    for p in msg.attachments() {
        let Some(cid) = p.content_id() else { continue };
        let cid = cid.trim_matches(|c| c == '<' || c == '>');
        let needle = format!("cid:{}", cid);
        if !out.contains(&needle) { continue; }
        let mime = p.content_type().map(|c| format!("{}/{}", c.ctype(), c.subtype().unwrap_or("png"))).unwrap_or_else(|| "image/png".into());
        let url = format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(p.contents()));
        out = out.replace(&needle, &url);
    }
    out
}

/// 已读 / 星标 / 已回复（同时改本地列表）
pub fn set_flag(data: &Path, cfg: &Config, folder: &str, uid: u32, flag: &str, on: bool) -> Result<(), String> {
    let name = match flag { "seen" => "\\Seen", "flagged" => "\\Flagged", "answered" => "\\Answered", _ => return Err("未知标记".into()) };
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    if let Some(m) = idx.items.iter_mut().find(|m| m.uid == uid) {
        match flag { "seen" => m.seen = on, "flagged" => m.flagged = on, _ => m.answered = on }
    }
    let mut s = connect(cfg)?;
    let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
    let _ = save_index(&root, folder, &idx);
    s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
    s.uid_store(uid.to_string(), format!("{}FLAGS ({})", if on { "+" } else { "-" }, name)).map_err(|e| format!("同步状态失败：{}", e))?;
    let _ = s.logout();
    Ok(())
}

/// 附件：dest 为空时返回邮件目录里那份附件的路径（用来直接打开），否则另存到 dest
pub fn save_attachment(data: &Path, cfg: &Config, folder: &str, uid: u32, idx: usize, dest: Option<&Path>) -> Result<PathBuf, String> {
    let (raw, meta) = raw_of(data, cfg, folder, uid)?;
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    let p = msg.attachments().nth(idx).ok_or("找不到这个附件")?;
    let path = match dest {
        Some(d) => d.to_path_buf(),
        None => mail_root(data, cfg).join(&meta.path).join(part_name(p, idx)),
    };
    if dest.is_some() || !path.exists() {
        if let Some(parent) = path.parent() { let _ = std::fs::create_dir_all(parent); }
        std::fs::write(&path, part_bytes(p)).map_err(|e| format!("保存附件失败：{}", e))?;
    }
    Ok(path)
}

/// 用系统默认程序打开文件或文件夹
pub fn open_path(p: &Path) -> Result<(), String> {
    #[cfg(windows)]
    let r = std::process::Command::new("explorer").arg(p).spawn();
    #[cfg(not(windows))]
    let r = std::process::Command::new("xdg-open").arg(p).spawn();
    r.map(|_| ()).map_err(|e| format!("打开失败：{}", e))
}

/// 换存放位置：把旧目录里的东西整个搬过去
pub fn move_root(from: &Path, to: &Path) -> Result<(), String> {
    if from == to { return Ok(()); }
    if to.starts_with(from) { return Err("新位置不能放在原来的邮件目录里面".into()); }
    std::fs::create_dir_all(to).map_err(|e| format!("无法创建目录：{}", e))?;
    if !from.exists() { return Ok(()); }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    copy_dir(from, to).map_err(|e| format!("搬移邮件失败：{}", e))?;
    let _ = std::fs::remove_dir_all(from);
    Ok(())
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for e in std::fs::read_dir(from)? {
        let e = e?;
        let target = to.join(e.file_name());
        if e.file_type()?.is_dir() { copy_dir(&e.path(), &target)?; } else { std::fs::copy(e.path(), target)?; }
    }
    Ok(())
}

// ---------------- 待办同步邮件 ----------------
/// 收件箱里还没导入的同步邮件：下载、解密，返回 (uid 列表, 解出来的内容)。口令不对的直接标成已处理
pub fn sync_pull(data: &Path, cfg: &Config) -> Result<(Vec<u32>, Vec<serde_json::Value>), String> {
    if !crate::todosync::ready(cfg) { return Ok((vec![], vec![])); }
    if cfg.todo_sync_recv.custom { return sync_pull_custom(data, cfg); }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, "inbox");
    if idx.account != account_key(cfg) { return Ok((vec![], vec![])); }
    let todo: Vec<u32> = idx.items.iter().filter(|m| m.sync && !m.sync_done).map(|m| m.uid).collect();
    if todo.is_empty() { return Ok((vec![], vec![])); }
    let mut s = connect(cfg)?;
    s.select("INBOX").map_err(|e| format!("打开收件箱失败：{}", e))?;
    let mut uids = vec![];
    let mut out = vec![];
    let mut bad = 0;
    for chunk in todo.chunks(50) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[])").map_err(|e| format!("下载同步邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(body)) = (f.uid, f.body()) else { continue };
            match crate::todosync::decode(cfg, body) {
                Some(v) => { out.push(v); uids.push(u); }
                None => { bad += 1; if let Some(m) = idx.items.iter_mut().find(|m| m.uid == u) { m.sync_done = true; } }
            }
        }
    }
    // 处理过的同步邮件在服务器上标成已读，网页邮箱里也不显示未读
    let seen: Vec<u32> = todo.clone();
    let _ = s.uid_store(uid_set(&seen), "+FLAGS (\\Seen)");
    let _ = s.logout();
    // 服务器没给正文的也不再反复下载
    for m in idx.items.iter_mut().filter(|m| todo.contains(&m.uid) && !uids.contains(&m.uid)) { m.sync_done = true; }
    save_index(&root, "inbox", &idx)?;
    if bad > 0 {
        crate::todosync::note_received(data, 0, Some(format!("收到 {} 封同步邮件但解不开：请确认两端的同步口令一致", bad)));
    }
    Ok((uids, out))
}

/// 单独的同步收信邮箱：只看上次之后的新邮件，挑出同步邮件解开。返回的 uid 是看过的全部邮件，确认后游标移到最大的那封
fn sync_pull_custom(data: &Path, main: &Config) -> Result<(Vec<u32>, Vec<serde_json::Value>), String> {
    let cfg = main.sync_recv_config();
    let account = account_key(&cfg);
    let (acc, validity, last) = crate::todosync::recv_cursor(data);
    let mut s = connect(&cfg)?;
    let mb = s.select("INBOX").map_err(|e| format!("打开同步收信邮箱失败：{}", e))?;
    let v = mb.uid_validity.unwrap_or(0);
    let fresh = acc != account || validity != v;
    let mut uids: Vec<u32> = if fresh {
        let since = (chrono::Local::now() - chrono::Duration::days(30)).format("%d-%b-%Y").to_string();
        s.uid_search(format!("SINCE {}", since)).map_err(|e| format!("读取同步邮件失败：{}", e))?.into_iter().collect()
    } else {
        s.uid_search(format!("UID {}:*", last + 1)).map_err(|e| format!("读取同步邮件失败：{}", e))?.into_iter().filter(|u| *u > last).collect()
    };
    uids.sort_unstable();
    if fresh { crate::todosync::set_recv_cursor(data, &account, v, 0); }
    let mut sync_uids = vec![];
    for chunk in uids.chunks(100) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[HEADER])").map_err(|e| format!("读取同步邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(h)) = (f.uid, f.header()) else { continue };
            if crate::todosync::is_sync_subject(&meta_from(u, h, 0, true, 0).subject) { sync_uids.push(u); }
        }
    }
    let mut out = vec![];
    let mut bad = 0;
    for chunk in sync_uids.chunks(50) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[])").map_err(|e| format!("下载同步邮件失败：{}", e))?;
        for f in fs.iter() {
            let Some(body) = f.body() else { continue };
            match crate::todosync::decode(main, body) { Some(v) => out.push(v), None => bad += 1 }
        }
    }
    if !sync_uids.is_empty() { let _ = s.uid_store(uid_set(&sync_uids), "+FLAGS (\\Seen)"); }
    let _ = s.logout();
    if bad > 0 {
        crate::todosync::note_received(data, 0, Some(format!("收到 {} 封同步邮件但解不开：请确认两端的同步口令一致", bad)));
    }
    Ok((uids, out))
}

/// 导入完成后标记
pub fn sync_ack(data: &Path, cfg: &Config, uids: &[u32]) -> Result<(), String> {
    if cfg.todo_sync_recv.custom {
        if let Some(max) = uids.iter().copied().max() {
            let (acc, v, last) = crate::todosync::recv_cursor(data);
            if max > last { crate::todosync::set_recv_cursor(data, &acc, v, max); }
        }
        return Ok(());
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, "inbox");
    for m in idx.items.iter_mut().filter(|m| uids.contains(&m.uid)) { m.sync_done = true; }
    save_index(&root, "inbox", &idx)
}
