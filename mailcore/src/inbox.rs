//! 收信：IMAP 同步收件箱、本地缓存、读信、附件。
//! 缓存放在 <数据目录>/mail/：index.json 是邮件列表，raw/<uid>.eml 是原始邮件。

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

/// 小于这个大小的邮件同步时整封下载（能显示摘要和附件名），大的只下信头，点开时再下
const FULL_FETCH_MAX: u32 = 2 * 1024 * 1024;
/// 第一次同步最多拉多少封
const FIRST_SYNC_MAX: usize = 400;

static SYNC_LOCK: Mutex<()> = Mutex::new(());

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
    /// 还没下载正文（大邮件）
    pub partial: bool,
    pub message_id: String,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Index {
    account: String,
    uid_validity: u32,
    last_sync: String,
    items: Vec<MailMeta>,
}

fn mail_dir(data: &Path) -> PathBuf { data.join("mail") }
fn raw_path(data: &Path, uid: u32) -> PathBuf { mail_dir(data).join("raw").join(format!("{}.eml", uid)) }

fn load_index(data: &Path) -> Index {
    std::fs::read_to_string(mail_dir(data).join("index.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
fn save_index(data: &Path, idx: &Index) -> Result<(), String> {
    let dir = mail_dir(data);
    std::fs::create_dir_all(dir.join("raw")).map_err(|e| e.to_string())?;
    let tmp = dir.join("index.json.tmp");
    std::fs::write(&tmp, serde_json::to_string(idx).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("index.json")).map_err(|e| e.to_string())
}

fn account_key(cfg: &Config) -> String {
    format!("{}@{}", cfg.user_name.trim(), imap_host(cfg))
}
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
    c.login(cfg.user_name.trim(), &cfg.password).map_err(|(e, _)| {
        let m = e.to_string();
        if matches!(e, imap::Error::No(_) | imap::Error::Bad(_)) {
            format!("收信登录失败：请检查账号和客户端专用密码，并确认邮箱已开启 IMAP（服务器：{}）", m)
        } else { explain(&m) }
    })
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
    if let Some(n) = p.attachment_name() { return n.to_string(); }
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
            m.attachments = vec!["（点开后显示附件）".into()];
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

fn uid_set(uids: &[u32]) -> String {
    uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",")
}

// ---------------- 同步 ----------------
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub items: Vec<MailMeta>,
    pub new_count: usize,
    pub last_sync: String,
}

/// 本地缓存的邮件列表（不联网）
pub fn cached(data: &Path, cfg: &Config) -> SyncResult {
    let idx = load_index(data);
    let ok = idx.account == account_key(cfg);
    SyncResult { items: if ok { idx.items } else { vec![] }, new_count: 0, last_sync: if ok { idx.last_sync } else { String::new() } }
}

pub fn sync(data: &Path, cfg: &Config) -> Result<SyncResult, String> {
    let _g = SYNC_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut idx = load_index(data);
    if idx.account != account_key(cfg) {
        let _ = std::fs::remove_dir_all(mail_dir(data).join("raw"));
        idx = Index { account: account_key(cfg), ..Default::default() };
    }
    let mut s = connect(cfg)?;
    let mb = s.select("INBOX").map_err(|e| format!("打开收件箱失败：{}", e))?;
    let validity = mb.uid_validity.unwrap_or(0);
    if idx.uid_validity != validity {
        let _ = std::fs::remove_dir_all(mail_dir(data).join("raw"));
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
    // 服务器上已删除（或超出时间范围）的从缓存里去掉
    let removed: Vec<u32> = idx.items.iter().filter(|m| !server_set.contains(&m.uid)).map(|m| m.uid).collect();
    for u in &removed { let _ = std::fs::remove_file(raw_path(data, *u)); }
    idx.items.retain(|m| server_set.contains(&m.uid));
    let known: HashSet<u32> = idx.items.iter().map(|m| m.uid).collect();

    // 已有的只刷新已读/星标状态
    let old: Vec<u32> = on_server.iter().copied().filter(|u| known.contains(u)).collect();
    let mut flags: HashMap<u32, Vec<imap::types::Flag<'static>>> = HashMap::new();
    for chunk in old.chunks(200) {
        if let Ok(fs) = s.uid_fetch(uid_set(chunk), "(UID FLAGS)") {
            for f in fs.iter() {
                if let Some(u) = f.uid { flags.insert(u, f.flags().iter().map(|x| owned_flag(x)).collect()); }
            }
        }
    }
    for m in idx.items.iter_mut() {
        if let Some(f) = flags.get(&m.uid) { apply_flags(m, f); }
    }

    // 新邮件：先看大小，小的整封下载，大的只下信头
    let new: Vec<u32> = on_server.iter().copied().filter(|u| !known.contains(u)).collect();
    let mut sizes: HashMap<u32, (u32, i64, Vec<imap::types::Flag<'static>>)> = HashMap::new();
    for chunk in new.chunks(200) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID FLAGS RFC822.SIZE INTERNALDATE)").map_err(|e| format!("读取邮件失败：{}", e))?;
        for f in fs.iter() {
            if let Some(u) = f.uid {
                let ts = f.internal_date().map(|d| d.timestamp()).unwrap_or(0);
                sizes.insert(u, (f.size.unwrap_or(0), ts, f.flags().iter().map(|x| owned_flag(x)).collect()));
            }
        }
    }
    std::fs::create_dir_all(mail_dir(data).join("raw")).map_err(|e| e.to_string())?;
    let (small, big): (Vec<u32>, Vec<u32>) = new.iter().partition(|u| sizes.get(u).map(|x| x.0 <= FULL_FETCH_MAX).unwrap_or(true));
    let mut added = 0usize;
    for chunk in small.chunks(10) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(body)) = (f.uid, f.body()) else { continue };
            let _ = std::fs::write(raw_path(data, u), body);
            let (size, ts, fl) = sizes.get(&u).cloned().unwrap_or_default();
            let mut m = meta_from(u, body, size, false, ts);
            apply_flags(&mut m, &fl);
            idx.items.push(m);
            added += 1;
        }
    }
    for chunk in big.chunks(50) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[HEADER])").map_err(|e| format!("下载邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(h)) = (f.uid, f.header()) else { continue };
            let (size, ts, fl) = sizes.get(&u).cloned().unwrap_or_default();
            let mut m = meta_from(u, h, size, true, ts);
            apply_flags(&mut m, &fl);
            idx.items.push(m);
            added += 1;
        }
    }
    let _ = s.logout();
    idx.items.sort_by(|a, b| b.ts.cmp(&a.ts).then(b.uid.cmp(&a.uid)));
    idx.last_sync = chrono::Local::now().to_rfc3339();
    save_index(data, &idx)?;
    let new_count = if known.is_empty() { 0 } else { added };
    Ok(SyncResult { items: idx.items, new_count, last_sync: idx.last_sync })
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
}

fn people(a: Option<&mail_parser::Address>) -> Vec<Person> {
    a.map(|a| a.iter().map(|x| Person { name: x.name().unwrap_or("").trim().trim_matches('"').to_string(), address: x.address().unwrap_or("").to_string() }).collect()).unwrap_or_default()
}

fn raw_of(data: &Path, cfg: &Config, uid: u32) -> Result<Vec<u8>, String> {
    let p = raw_path(data, uid);
    if let Ok(b) = std::fs::read(&p) { return Ok(b); }
    let mut s = connect(cfg)?;
    s.select("INBOX").map_err(|e| format!("打开收件箱失败：{}", e))?;
    let fs = s.uid_fetch(uid.to_string(), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
    let body = fs.iter().find_map(|f| f.body().map(|b| b.to_vec())).ok_or_else(|| "这封邮件在服务器上找不到了".to_string())?;
    let _ = s.logout();
    std::fs::create_dir_all(p.parent().unwrap()).ok();
    std::fs::write(&p, &body).map_err(|e| e.to_string())?;
    // 补全列表里的摘要和附件
    let mut idx = load_index(data);
    if let Some(m) = idx.items.iter_mut().find(|m| m.uid == uid) {
        let n = meta_from(uid, &body, m.size, false, m.ts);
        m.snippet = n.snippet; m.attachments = n.attachments; m.partial = false;
        let _ = save_index(data, &idx);
    }
    Ok(body)
}

pub fn open(data: &Path, cfg: &Config, uid: u32) -> Result<MailDetail, String> {
    let raw = raw_of(data, cfg, uid)?;
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    let idx = load_index(data);
    let mut meta = idx.items.iter().find(|m| m.uid == uid).cloned().unwrap_or_else(|| meta_from(uid, &raw, raw.len() as u32, false, 0));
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
    Ok(MailDetail {
        to: people(msg.to()),
        cc: people(msg.cc()),
        reply_to: people(msg.reply_to()).into_iter().next(),
        meta,
        html,
        text,
        attachments,
        references: refs,
    })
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

/// 标记已读（同时改本地缓存）
pub fn set_flag(data: &Path, cfg: &Config, uid: u32, flag: &str, on: bool) -> Result<(), String> {
    let name = match flag { "seen" => "\\Seen", "flagged" => "\\Flagged", "answered" => "\\Answered", _ => return Err("未知标记".into()) };
    {
        let mut idx = load_index(data);
        if let Some(m) = idx.items.iter_mut().find(|m| m.uid == uid) {
            match flag { "seen" => m.seen = on, "flagged" => m.flagged = on, _ => m.answered = on }
            let _ = save_index(data, &idx);
        }
    }
    let mut s = connect(cfg)?;
    s.select("INBOX").map_err(|e| format!("打开收件箱失败：{}", e))?;
    s.uid_store(uid.to_string(), format!("{}FLAGS ({})", if on { "+" } else { "-" }, name)).map_err(|e| format!("同步状态失败：{}", e))?;
    let _ = s.logout();
    Ok(())
}

/// 把附件写到指定位置；dest 为空时写到缓存目录并返回路径（用来直接打开）
pub fn save_attachment(data: &Path, cfg: &Config, uid: u32, idx: usize, dest: Option<&Path>) -> Result<PathBuf, String> {
    let raw = raw_of(data, cfg, uid)?;
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    let p = msg.attachments().nth(idx).ok_or("找不到这个附件")?;
    let name = sanitize(&part_name(p, idx));
    let path = match dest {
        Some(d) => d.to_path_buf(),
        None => {
            let dir = mail_dir(data).join("files").join(uid.to_string());
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            dir.join(name)
        }
    };
    let bytes: Vec<u8> = match &p.body {
        PartType::Message(m) => m.raw_message().to_vec(),
        _ => p.contents().to_vec(),
    };
    std::fs::write(&path, bytes).map_err(|e| format!("保存附件失败：{}", e))?;
    Ok(path)
}

fn sanitize(n: &str) -> String {
    let s: String = n.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let s = s.trim().trim_matches('.').to_string();
    if s.is_empty() { "附件".into() } else { s }
}

/// 用系统默认程序打开文件
pub fn open_path(p: &Path) -> Result<(), String> {
    #[cfg(windows)]
    let r = std::process::Command::new("explorer").arg(p).spawn();
    #[cfg(not(windows))]
    let r = std::process::Command::new("xdg-open").arg(p).spawn();
    r.map(|_| ()).map_err(|e| format!("打开失败：{}", e))
}
