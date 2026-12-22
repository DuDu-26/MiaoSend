//! 收信：IMAP 同步收件箱 / 已发送、本地存放、读信、附件。
//!
//! 存放位置（默认 <数据目录>/mail，可在设置里改）：
//!   <根>/<发件人>/<日期 时间 主题>/邮件.eml 以及附件原文件   —— 收件箱，按发件人归类
//!   <根>/已发送/<收件人>/<日期 时间 主题>/...                —— 已发送，按收件人归类
//!   <根>/.miaosend/<inbox|sent>.json                         —— 列表索引
//! 归类方式可选按月份（cfg.mail_group = "month"）：<根>/<年-月>/<日 时间 发件人 主题>/...
//!
//! 附件下载策略（cfg.attach_mode）：
//!   auto  —— 收信即下载：后台下载整封信，附件存成原文件
//!   click —— 点击才下载：后台只下正文（IMAP BODYSTRUCTURE 按段取），附件在 邮件.eml 里留占位
//!            （带 X-Miaosend-Part 头的空段），点开/另存/定位时再单独下载那一段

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
/// “点击才下载”时，小于这个大小的邮件直接整封下（一次往返，比按段取还快）
const LITE_FULL_MAX: u32 = 256 * 1024;
/// “点击才下载”时，正文里引用的内嵌图片不超过这个大小就跟正文一起下
const INLINE_MAX: u32 = 512 * 1024;
/// 附件占位段的标记头
const PART_HEADER: &str = "X-Miaosend-Part";

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MailMeta {
    /// 邮件编号：服务器 uid；收件箱合并列表里的其它文件夹邮件，高 32 位是文件夹序号
    pub uid: u64,
    pub subject: String,
    pub from_name: String,
    pub from_addr: String,
    pub to: Vec<String>,
    /// 已发送：收件人和抄送的名字、地址，给联系人用（收件箱的不存，免得列表变大）
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub rcpt: Vec<Person>,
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
    /// 本地只有正文，附件还在服务器上（点击才下载）
    pub lite: bool,
    /// 本地文件被“清理”过，不再自动下载，点开时再下
    pub cleaned: bool,
    /// 待办同步邮件（不在列表里显示）；sync_done = 已经导入过
    pub sync: bool,
    pub sync_done: bool,
    /// 来自收件箱以外的文件夹时，是那个文件夹的名字
    pub box_name: String,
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

/// folder："inbox" | "sent" | "box:<IMAP 原名>"（收件箱以外要收的文件夹）
fn folder_key(f: &str) -> String {
    if f == "sent" { return "sent".into(); }
    match f.strip_prefix("box:") {
        Some(b) => {
            use sha2::Digest;
            let h = sha2::Sha256::digest(b.as_bytes());
            format!("box-{}", h.iter().take(6).map(|x| format!("{:02x}", x)).collect::<String>())
        }
        None => "inbox".into(),
    }
}

// 合并列表里，其它文件夹的邮件编号高 32 位放文件夹序号（1..31），低 32 位是真实 uid。
// （以前挤在 u32 里只留 27 位，163 等邮箱的 uid 很大，超出的邮件会被直接丢掉，列表就是空的）
const BOX_SHIFT: u32 = 32;
const BOX_MASK: u64 = (1 << BOX_SHIFT) - 1;
fn box_id(slot: usize, uid: u64) -> u64 { ((slot as u64) << BOX_SHIFT) | (uid & BOX_MASK) }
fn extra_boxes(cfg: &Config) -> Vec<String> {
    let mut v: Vec<String> = vec![];
    for b in &cfg.inbox_folders {
        let b = b.trim();
        if b.is_empty() || b.eq_ignore_ascii_case("INBOX") || v.iter().any(|x| x == b) { continue; }
        v.push(b.to_string());
    }
    v.truncate(31);
    v
}
/// 合并列表里的 uid → (真实文件夹, 真实 uid)
fn resolve(cfg: &Config, folder: &str, uid: u64) -> (String, u64) {
    let slot = (uid >> BOX_SHIFT) as usize;
    if folder == "inbox" && slot > 0 {
        if let Some(b) = extra_boxes(cfg).get(slot - 1) { return (format!("box:{}", b), uid & BOX_MASK); }
    }
    (folder.to_string(), uid & BOX_MASK)
}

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
    if !h.is_empty() { return h.to_string(); }
    // 没单独填收信服务器：smtp.xxx 换成 imap.xxx（如 smtp.vip.163.com → imap.vip.163.com），内网 mail.xxx 这类原样用
    let sm = cfg.smtp_host.trim();
    match sm.get(..5) {
        Some(p) if p.eq_ignore_ascii_case("smtp.") => format!("imap.{}", &sm[5..]),
        _ => sm.to_string(),
    }
}
pub fn imap_ready(cfg: &Config) -> bool {
    !imap_host(cfg).is_empty() && !cfg.user_name.trim().is_empty() && !cfg.password.is_empty()
}

// ---------------- 连接 ----------------
trait Stream: Read + Write {}
impl<T: Read + Write> Stream for T {}
type Session = imap::Session<Box<dyn Stream>>;

/// 发 IMAP ID 时用：imap 库解析不了服务器回的 "* ID (...)" 行，会把后面的 "aN OK" 留在连接里，
/// 下一条命令就对不上号（标签 a2/a3 不一致直接报错）。打开开关期间把 "* ID" 行滤掉。
struct IdFilter {
    inner: Box<dyn Stream>,
    on: std::sync::Arc<std::sync::atomic::AtomicBool>,
    partial: Vec<u8>,
    ready: Vec<u8>,
}
impl Read for IdFilter {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        use std::sync::atomic::Ordering;
        loop {
            if !self.ready.is_empty() {
                let n = buf.len().min(self.ready.len());
                buf[..n].copy_from_slice(&self.ready[..n]);
                self.ready.drain(..n);
                return Ok(n);
            }
            if !self.on.load(Ordering::Relaxed) {
                if !self.partial.is_empty() { self.ready = std::mem::take(&mut self.partial); continue; }
                return self.inner.read(buf);
            }
            let mut tmp = [0u8; 4096];
            let n = self.inner.read(&mut tmp)?;
            if n == 0 { self.ready = std::mem::take(&mut self.partial); if self.ready.is_empty() { return Ok(0); } continue; }
            self.partial.extend_from_slice(&tmp[..n]);
            while let Some(i) = self.partial.iter().position(|&b| b == b'\n') {
                let line: Vec<u8> = self.partial.drain(..=i).collect();
                let drop = line.len() >= 5 && line[..5].eq_ignore_ascii_case(b"* ID ");
                if !drop { self.ready.extend_from_slice(&line); }
            }
        }
    }
}
impl Write for IdFilter {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> { self.inner.write(buf) }
    fn flush(&mut self) -> std::io::Result<()> { self.inner.flush() }
}

fn tls(cfg: &Config) -> Result<native_tls::TlsConnector, String> {
    native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(cfg.ignore_cert_errors)
        .danger_accept_invalid_hostnames(cfg.ignore_cert_errors)
        .min_protocol_version(Some(native_tls::Protocol::Tlsv10))
        .build()
        .map_err(|e| format!("TLS 初始化失败：{}", e))
}

fn connect(cfg: &Config) -> Result<Session, String> { connect_with(cfg, true) }
fn connect_plain(cfg: &Config) -> Result<Session, String> { connect_with(cfg, false) }
fn connect_with(cfg: &Config, send_id: bool) -> Result<Session, String> {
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
    let id_on = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let stream: Box<dyn Stream> = Box::new(IdFilter { inner: stream, on: id_on.clone(), partial: vec![], ready: vec![] });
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
    if send_id && (host.ends_with("163.com") || host.ends_with("126.com") || host.ends_with("yeah.net") || host.ends_with("188.com")) {
        id_on.store(true, std::sync::atomic::Ordering::Relaxed);
        let r = s.run_command_and_check_ok("ID (\"name\" \"MiaoSend\" \"version\" \"2\" \"vendor\" \"MiaoSend\")");
        id_on.store(false, std::sync::atomic::Ordering::Relaxed);
        // 出错时连接里可能还有残留，重新连一次且不再发 ID
        if r.is_err() { return connect_plain(cfg); }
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
    if let Some(b) = folder.strip_prefix("box:") { return Ok(b.to_string()); }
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

fn meta_from(uid: u64, raw: &[u8], size: u32, partial: bool, fallback_ts: i64) -> MailMeta {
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

/// 信头里的收件人和抄送（名字 + 地址）
fn rcpt_of(raw: &[u8]) -> Vec<Person> {
    let Some(msg) = MessageParser::default().parse(raw) else { return vec![] };
    people(msg.to()).into_iter().chain(people(msg.cc())).filter(|p| p.address.contains('@')).collect()
}

/// 旧版本存下的已发送没有收件人地址，从本地邮件里补上
fn fill_rcpt(root: &Path, items: &mut [MailMeta]) {
    for m in items.iter_mut().filter(|m| m.rcpt.is_empty() && !m.to.is_empty() && !m.path.is_empty()) {
        if let Ok(b) = std::fs::read(root.join(&m.path).join("邮件.eml")) { m.rcpt = rcpt_of(&b); }
    }
}

fn apply_flags(m: &mut MailMeta, flags: &[imap::types::Flag]) {
    use imap::types::Flag;
    m.seen = flags.iter().any(|f| matches!(f, Flag::Seen));
    m.answered = flags.iter().any(|f| matches!(f, Flag::Answered));
    m.flagged = flags.iter().any(|f| matches!(f, Flag::Flagged));
}

fn uid_set<T: ToString>(uids: &[T]) -> String { uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",") }

fn sanitize(n: &str) -> String {
    let s: String = n.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let s = s.trim().trim_matches('.').trim().to_string();
    let s: String = s.chars().take(80).collect();
    if s.is_empty() { "未命名".into() } else { s }
}

/// 安卓：当前用的是不是流量（不是 Wi-Fi）。外壳按系统网络状态随时更新
pub static METERED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
fn lite_mode(cfg: &Config) -> bool {
    cfg.attach_mode == "click" || (cfg.attach_wifi_only && METERED.load(std::sync::atomic::Ordering::Relaxed))
}
fn by_month(cfg: &Config) -> bool { cfg.mail_group == "month" }

/// 这封邮件存放的目录（相对路径）：<发件人>/<日期 时间 主题>，已发送按收件人；
/// 按月份归类时为 <年-月>/<日 时间 发件人 主题>
fn mail_rel_dir(m: &MailMeta, folder: &str, root: &Path, month: bool) -> String {
    use chrono::TimeZone;
    let who = if folder_key(folder) == "sent" {
        m.to.first().cloned().unwrap_or_else(|| "未知收件人".into())
    } else if !m.from_name.is_empty() && m.from_name != m.from_addr {
        m.from_name.clone()
    } else if !m.from_addr.is_empty() { m.from_addr.clone() } else { "未知发件人".into() };
    let when = chrono::Local.timestamp_opt(m.ts, 0).single().map(|d| d.format("%Y-%m-%d %H%M").to_string()).unwrap_or_default();
    let subj: String = m.subject.chars().take(40).collect();
    let subj = if subj.is_empty() { "无主题".to_string() } else { subj };
    let mut rel = PathBuf::new();
    if folder_key(folder) == "sent" { rel.push("已发送"); }
    let base = if month {
        let d = chrono::Local.timestamp_opt(m.ts, 0).single();
        rel.push(d.map(|d| d.format("%Y-%m").to_string()).unwrap_or_else(|| "未知日期".into()));
        let day = d.map(|d| d.format("%d日 %H%M").to_string()).unwrap_or_default();
        let who: String = who.chars().take(16).collect();
        sanitize(&format!("{} {} {}", day, who, subj))
    } else {
        rel.push(sanitize(&who));
        sanitize(&format!("{} {}", when, subj))
    };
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

/// 保存邮件：邮件.eml，extract 时再把附件存成原文件（占位段跳过）
fn store_mail(root: &Path, m: &mut MailMeta, folder: &str, raw: &[u8], extract: bool, month: bool) -> Result<(), String> {
    if m.path.is_empty() || !root.join(&m.path).join("邮件.eml").exists() {
        m.path = mail_rel_dir(m, folder, root, month);
    }
    let dir = root.join(&m.path);
    std::fs::create_dir_all(&dir).map_err(|e| format!("无法写入邮件存放目录：{}", e))?;
    std::fs::write(dir.join("邮件.eml"), raw).map_err(|e| format!("保存邮件失败：{}", e))?;
    if extract {
        if let Some(msg) = MessageParser::default().parse(raw) {
            let html = first_html(&msg).unwrap_or_default();
            for (i, p) in msg.attachments().enumerate() {
                if !is_attachment(p, &html) || placeholder(p).is_some() { continue; }
                let _ = std::fs::write(dir.join(part_name(p, i)), part_bytes(p));
            }
        }
    }
    Ok(())
}

/// 附件占位段：返回 (段号, 服务器上的大小)
fn placeholder(p: &mail_parser::MessagePart) -> Option<(String, u32)> {
    let h = p.headers().iter().find(|h| h.name.as_str().eq_ignore_ascii_case(PART_HEADER))?;
    let v = h.value.as_text()?;
    let mut it = v.split(';');
    let sec = it.next()?.trim().to_string();
    let n = it.next().and_then(|x| x.trim().parse().ok()).unwrap_or(0);
    if sec.is_empty() { None } else { Some((sec, n)) }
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
    /// 勾选的其它文件夹里收取失败的（“文件夹名：原因”），收件箱照常
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub box_errors: Vec<String>,
    /// 这次新到、还没读的邮件（发系统通知用）
    #[serde(skip)]
    pub fresh: Vec<MailMeta>,
    /// 新邮件通知的文字，没有要通知的就没有
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notice: Option<Notice>,
}

/// 一条新邮件通知。uid：点通知时打开哪封（多封时是最新的一封，只用来区分）
#[derive(Clone, Debug, Serialize)]
pub struct Notice {
    pub title: String,
    pub body: String,
    pub uid: u64,
    pub count: usize,
}

/// 一封：标题是发件人，内容是主题；多封：标题是封数，内容每行一封，最多列 4 封
pub fn notice_of(fresh: &[MailMeta]) -> Option<Notice> {
    let mut list: Vec<&MailMeta> = fresh.iter().collect();
    list.sort_by(|a, b| b.ts.cmp(&a.ts).then(b.uid.cmp(&a.uid)));
    let first = *list.first()?;
    let who = |m: &MailMeta| if m.from_name.trim().is_empty() { m.from_addr.clone() } else { m.from_name.clone() };
    let subject = |m: &MailMeta| if m.subject.trim().is_empty() { "（无主题）".to_string() } else { m.subject.clone() };
    if list.len() == 1 {
        return Some(Notice { title: who(first), body: subject(first), uid: first.uid, count: 1 });
    }
    let mut lines: Vec<String> = list.iter().take(4).map(|m| format!("{}：{}", who(m), subject(m))).collect();
    if list.len() > 4 { lines.push(format!("还有 {} 封", list.len() - 4)); }
    Some(Notice { title: format!("{} 封新邮件", list.len()), body: lines.join("\n"), uid: first.uid, count: list.len() })
}

/// 后台还要补下载的邮件（待办同步邮件不下载）
fn needs_fetch(m: &MailMeta, lite: bool) -> bool {
    if m.cleaned || m.sync { return false; }
    if lite { m.partial } else { (m.partial || m.lite) && m.size <= AUTO_FETCH_MAX }
}
fn pending_of(idx: &Index, cfg: &Config) -> usize { idx.items.iter().filter(|m| needs_fetch(m, lite_mode(cfg))).count() }
/// 给界面的列表：去掉待办同步邮件
fn visible(items: &[MailMeta]) -> Vec<MailMeta> { items.iter().filter(|m| !m.sync).cloned().collect() }

/// 本地缓存的邮件列表（不联网）
fn cached_one(data: &Path, cfg: &Config, folder: &str) -> SyncResult {
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    let ok = idx.account == account_key(cfg);
    if ok && folder_key(folder) == "sent" { fill_rcpt(&root, &mut idx.items); }
    SyncResult { pending: if ok { pending_of(&idx, cfg) } else { 0 }, items: if ok { visible(&idx.items) } else { vec![] }, new_count: 0, last_sync: if ok { idx.last_sync } else { String::new() }, box_errors: vec![], fresh: vec![], notice: None }
}

/// 同步列表：已有的刷新已读状态，新邮件只下信头（很快），正文由 prefetch 在后台补
fn sync_one(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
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
    // 第一次收这个文件夹（或服务器重新编了号）：全部邮件都是“新”的，不提示
    let first_sync = idx.last_sync.is_empty() || idx.uid_validity != validity;
    if idx.uid_validity != validity {
        idx.items.clear();
        idx.uid_validity = validity;
    }
    let days = if cfg.inbox_days == 0 { 60 } else { cfg.inbox_days } as i64;
    let since = (chrono::Local::now() - chrono::Duration::days(days)).format("%d-%b-%Y").to_string();
    let mut on_server: Vec<u64> = s.uid_search(format!("SINCE {}", since)).map_err(|e| format!("读取邮件列表失败：{}", e))?.into_iter().map(|u| u as u64).collect();
    on_server.sort_unstable();
    if on_server.len() > FIRST_SYNC_MAX && idx.items.is_empty() {
        on_server = on_server.split_off(on_server.len() - FIRST_SYNC_MAX);
    }
    let server_set: HashSet<u64> = on_server.iter().copied().collect();
    // 服务器上已删除（或超出时间范围）的只从列表去掉，存下来的文件保留
    idx.items.retain(|m| server_set.contains(&m.uid));
    let known: HashSet<u64> = idx.items.iter().map(|m| m.uid).collect();

    let old: Vec<u64> = on_server.iter().copied().filter(|u| known.contains(u)).collect();
    let mut flags: HashMap<u64, Vec<imap::types::Flag<'static>>> = HashMap::new();
    for chunk in old.chunks(300) {
        match s.uid_fetch(uid_set(chunk), "(UID FLAGS)") {
            Ok(fs) => for f in fs.iter() {
                if let Some(u) = f.uid { flags.insert(u as u64, f.flags().iter().map(owned_flag).collect()); }
            },
            Err(_) => {
                // 出错后这条连接上可能还留着没读完的回应，换一条新连接，已读状态下次再刷新
                s = connect(cfg)?;
                s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
                break;
            }
        }
    }
    for m in idx.items.iter_mut() {
        if let Some(f) = flags.get(&m.uid) { apply_flags(m, f); }
    }

    let mut new: Vec<u64> = on_server.iter().copied().filter(|u| !known.contains(u)).collect();
    new.reverse(); // 新的先下
    let mut added = 0usize;
    let mut fresh: Vec<MailMeta> = vec![];
    for chunk in new.chunks(100) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID FLAGS RFC822.SIZE INTERNALDATE BODY.PEEK[HEADER])").map_err(|e| format!("读取邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(h)) = (f.uid.map(|u| u as u64), f.header()) else { continue };
            let ts = f.internal_date().map(|d| d.timestamp()).unwrap_or(0);
            let mut m = meta_from(u, h, f.size.unwrap_or(0), true, ts);
            apply_flags(&mut m, f.flags());
            if folder_key(folder) == "sent" { m.rcpt = rcpt_of(h); }
            if folder_key(folder) != "sent" && crate::todosync::is_sync_subject(&m.subject) {
                m.sync = true;
                m.partial = false;
            } else {
                added += 1;
                if !m.seen { fresh.push(m.clone()); }
            }
            idx.items.push(m);
        }
    }
    let _ = s.logout();
    idx.items.sort_by(|a, b| b.ts.cmp(&a.ts).then(b.uid.cmp(&a.uid)));
    if folder_key(folder) == "sent" { fill_rcpt(&root, &mut idx.items); }
    idx.last_sync = chrono::Local::now().to_rfc3339();
    save_index(&root, folder, &idx)?;
    if first_sync || folder_key(folder) == "sent" { added = 0; fresh.clear(); }
    let new_count = added;
    Ok(SyncResult { pending: pending_of(&idx, cfg), items: visible(&idx.items), new_count, last_sync: idx.last_sync, box_errors: vec![], fresh, notice: None })
}

/// 后台补下载正文（从新到旧，每次一小批）
fn prefetch_one(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    let lite = lite_mode(cfg);
    let todo: Vec<(u64, u32)> = idx.items.iter().filter(|m| needs_fetch(m, lite)).take(PREFETCH_BATCH).map(|m| (m.uid, m.size)).collect();
    if !todo.is_empty() {
        let mut s = connect(cfg)?;
        let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
        s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
        let mut got: HashSet<u64> = HashSet::new();
        // 点击才下载：大邮件只取正文
        let mut full: Vec<u64> = vec![];
        for &(uid, size) in &todo {
            if !lite || size <= LITE_FULL_MAX { full.push(uid); continue; }
            match fetch_lite(&mut s, uid) {
                Ok(Some(raw)) => {
                    if let Some(m) = idx.items.iter_mut().find(|m| m.uid == uid) { fill_from_raw(&root, m, folder, &raw, cfg, true)?; got.insert(uid); }
                }
                Ok(None) => full.push(uid),
                Err(_) => {
                    // 解析不了结构时连接可能已乱，重连后整封下
                    s = connect(cfg)?;
                    s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
                    full.push(uid);
                }
            }
        }
        if !full.is_empty() {
            let fs = s.uid_fetch(uid_set(&full), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
            for f in fs.iter() {
                let (Some(u), Some(body)) = (f.uid.map(|u| u as u64), f.body()) else { continue };
                if let Some(m) = idx.items.iter_mut().find(|m| m.uid == u) {
                    fill_from_raw(&root, m, folder, body, cfg, false)?;
                    got.insert(u);
                }
            }
        }
        let _ = s.logout();
        // 服务器没给正文的，标记成不再自动下载
        for m in idx.items.iter_mut().filter(|m| todo.iter().any(|t| t.0 == m.uid) && !got.contains(&m.uid)) { m.size = AUTO_FETCH_MAX + 1; m.cleaned = true; }
        save_index(&root, folder, &idx)?;
    }
    Ok(SyncResult { pending: pending_of(&idx, cfg), items: visible(&idx.items), new_count: 0, last_sync: idx.last_sync, box_errors: vec![], fresh: vec![], notice: None })
}

/// 收件箱的列表里并进设置里勾选的其它文件夹
fn merge_boxes(data: &Path, cfg: &Config, folder: &str, mut r: SyncResult) -> SyncResult {
    if folder != "inbox" { return r; }
    for (i, b) in extra_boxes(cfg).iter().enumerate() {
        let c = cached_one(data, cfg, &format!("box:{}", b));
        r.pending += c.pending;
        let name = decode_mutf7(b);
        for mut m in c.items {
            m.uid = box_id(i + 1, m.uid);
            m.box_name = name.clone();
            r.items.push(m);
        }
    }
    r.items.sort_by(|a, b| b.ts.cmp(&a.ts).then(b.uid.cmp(&a.uid)));
    r
}

/// 本地缓存的邮件列表（不联网）
pub fn cached(data: &Path, cfg: &Config, folder: &str) -> SyncResult {
    merge_boxes(data, cfg, folder, cached_one(data, cfg, folder))
}

/// 同步列表（收件箱会连同勾选的其它文件夹一起；其它文件夹出错不影响收件箱）
pub fn sync(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
    let mut r = sync_one(data, cfg, folder)?;
    if folder == "inbox" {
        let mut errs = vec![];
        for (i, b) in extra_boxes(cfg).iter().enumerate() {
            match sync_one(data, cfg, &format!("box:{}", b)) {
                Ok(x) => {
                    r.new_count += x.new_count;
                    r.fresh.extend(x.fresh.into_iter().map(|mut m| { m.uid = box_id(i + 1, m.uid); m }));
                }
                Err(e) => errs.push(format!("{}：{}", decode_mutf7(b), e)),
            }
        }
        let mut m = merge_boxes(data, cfg, folder, r);
        m.box_errors = errs;
        m.notice = notice_of(&m.fresh);
        return Ok(m);
    }
    Ok(merge_boxes(data, cfg, folder, r))
}

/// 后台补下载正文
pub fn prefetch(data: &Path, cfg: &Config, folder: &str) -> Result<SyncResult, String> {
    let r = prefetch_one(data, cfg, folder)?;
    if folder == "inbox" {
        for b in extra_boxes(cfg) { let _ = prefetch_one(data, cfg, &format!("box:{}", b)); }
    }
    Ok(merge_boxes(data, cfg, folder, r))
}

/// 下载结果写进列表和本地文件。lite = 这份原文只有正文
fn fill_from_raw(root: &Path, m: &mut MailMeta, folder: &str, raw: &[u8], cfg: &Config, lite: bool) -> Result<(), String> {
    let n = meta_from(m.uid, raw, m.size, false, m.ts);
    m.snippet = n.snippet;
    m.attachments = n.attachments;
    m.partial = false;
    m.lite = lite;
    m.cleaned = false;
    store_mail(root, m, folder, raw, !lite_mode(cfg), by_month(cfg))
}

// ---------------- 只取正文（点击才下载） ----------------
struct Node {
    path: Vec<u32>,
    /// 多段容器的分隔符；None 表示叶子
    boundary: Option<String>,
    children: Vec<Node>,
    /// 叶子：是否跟正文一起下载（否则留占位）
    fetch: bool,
    octets: u32,
}

fn param<'a>(ps: &'a imap_proto::types::BodyParams<'a>, key: &str) -> Option<&'a str> {
    ps.as_ref()?.iter().find(|(k, _)| k.eq_ignore_ascii_case(key) || k.to_ascii_lowercase().starts_with(&format!("{}*", key))).map(|(_, v)| *v)
}

fn build_node(bs: &imap_proto::types::BodyStructure, path: Vec<u32>) -> Option<Node> {
    use imap_proto::types::BodyStructure as B;
    match bs {
        B::Multipart { common, bodies, .. } => {
            let b = param(&common.ty.params, "boundary")?.to_string();
            let mut children = vec![];
            for (i, c) in bodies.iter().enumerate() {
                let mut p = path.clone();
                p.push(i as u32 + 1);
                children.push(build_node(c, p)?);
            }
            Some(Node { path, boundary: Some(b), children, fetch: false, octets: 0 })
        }
        B::Text { common, other, .. } | B::Basic { common, other, .. } => {
            let disp_att = common.disposition.as_ref().map(|d| d.ty.eq_ignore_ascii_case("attachment")).unwrap_or(false);
            let named = common.disposition.as_ref().and_then(|d| param(&d.params, "filename")).is_some() || param(&common.ty.params, "name").is_some();
            let is_text = matches!(bs, B::Text { .. }) && ["plain", "html"].iter().any(|t| common.ty.subtype.eq_ignore_ascii_case(t));
            let inline_img = other.id.is_some() && !disp_att && other.octets <= INLINE_MAX;
            let fetch = (is_text && !disp_att && !named) || inline_img;
            Some(Node { path, boundary: None, children: vec![], fetch, octets: other.octets })
        }
        B::Message { other, .. } => Some(Node { path, boundary: None, children: vec![], fetch: false, octets: other.octets }),
    }
}

fn sec_str(p: &[u32]) -> String { p.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(".") }

fn walk<'n>(n: &'n Node, out: &mut Vec<&'n Node>) { out.push(n); for c in &n.children { walk(c, out); } }

/// 去掉头部末尾的空行，统一成以一个 CRLF 结尾
fn trim_header(h: &[u8]) -> Vec<u8> {
    let mut v = h.to_vec();
    while v.last().map(|c| *c == b'\r' || *c == b'\n').unwrap_or(false) { v.pop(); }
    v.extend_from_slice(b"\r\n");
    v
}

fn render(n: &Node, head: &[u8], mimes: &HashMap<String, Vec<u8>>, bodies: &HashMap<String, Vec<u8>>, out: &mut Vec<u8>) -> Option<()> {
    let key = sec_str(&n.path);
    let h = if n.path.is_empty() { head.to_vec() } else { mimes.get(&key)?.clone() };
    out.extend_from_slice(&trim_header(&h));
    match &n.boundary {
        Some(b) => {
            out.extend_from_slice(b"\r\n");
            for c in &n.children {
                out.extend_from_slice(format!("--{}\r\n", b).as_bytes());
                render(c, head, mimes, bodies, out)?;
                out.extend_from_slice(b"\r\n");
            }
            out.extend_from_slice(format!("--{}--\r\n", b).as_bytes());
        }
        None if n.fetch => {
            out.extend_from_slice(b"\r\n");
            out.extend_from_slice(bodies.get(&key)?);
        }
        None => {
            out.extend_from_slice(format!("{}: {}; {}\r\n\r\n", PART_HEADER, key, n.octets).as_bytes());
        }
    }
    Some(())
}

/// 只下载正文和小内嵌图，拼成一封附件留占位的 .eml。
/// Ok(None)：这封信不适合按段取（单段邮件、没有分隔符等），请整封下载；Err：连接出错，需要重连
fn fetch_lite(s: &mut Session, uid: u64) -> Result<Option<Vec<u8>>, String> {
    use imap_proto::types::{MessageSection, SectionPath};
    let fs = s.uid_fetch(uid.to_string(), "(UID BODYSTRUCTURE BODY.PEEK[HEADER])").map_err(|e| e.to_string())?;
    let Some(f) = fs.iter().next() else { return Ok(None) };
    let (Some(bs), Some(head)) = (f.bodystructure(), f.header()) else { return Ok(None) };
    let Some(root) = build_node(bs, vec![]) else { return Ok(None) };
    if root.boundary.is_none() { return Ok(None); }
    let head = head.to_vec();
    let mut all = vec![];
    walk(&root, &mut all);
    let mut items = vec!["UID".to_string()];
    for n in all.iter().filter(|n| !n.path.is_empty()) {
        items.push(format!("BODY.PEEK[{}.MIME]", sec_str(&n.path)));
        if n.boundary.is_none() && n.fetch { items.push(format!("BODY.PEEK[{}]", sec_str(&n.path))); }
    }
    let fs = s.uid_fetch(uid.to_string(), format!("({})", items.join(" "))).map_err(|e| e.to_string())?;
    let Some(f) = fs.iter().next() else { return Ok(None) };
    let (mut mimes, mut bodies) = (HashMap::new(), HashMap::new());
    for n in all.iter().filter(|n| !n.path.is_empty()) {
        let k = sec_str(&n.path);
        if let Some(m) = f.section(&SectionPath::Part(n.path.clone(), Some(MessageSection::Mime))) { mimes.insert(k.clone(), m.to_vec()); }
        if n.boundary.is_none() && n.fetch {
            if let Some(b) = f.section(&SectionPath::Part(n.path.clone(), None)) { bodies.insert(k, b.to_vec()); }
        }
    }
    let mut out = vec![];
    Ok(render(&root, &head, &mimes, &bodies, &mut out).map(|_| out))
}

/// 单独下载一个附件段，返回解码后的内容
fn fetch_part(cfg: &Config, mailbox: &str, uid: u64, sec: &str) -> Result<Vec<u8>, String> {
    use imap_proto::types::{MessageSection, SectionPath};
    let path: Vec<u32> = sec.split('.').filter_map(|x| x.parse().ok()).collect();
    if path.is_empty() { return Err("附件位置无效".into()); }
    let mut s = connect(cfg)?;
    s.select(mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?;
    let fs = s.uid_fetch(uid.to_string(), format!("(UID BODY.PEEK[{0}.MIME] BODY.PEEK[{0}])", sec)).map_err(|e| format!("下载附件失败：{}", e))?;
    let _ = s.logout();
    let f = fs.iter().next().ok_or("这封邮件在服务器上找不到了")?;
    let mime = f.section(&SectionPath::Part(path.clone(), Some(MessageSection::Mime))).unwrap_or(b"");
    let body = f.section(&SectionPath::Part(path, None)).ok_or("服务器没有返回这个附件")?;
    let is_msg = MessageParser::default().parse_headers(mime).and_then(|m| m.content_type().map(|c| c.ctype().eq_ignore_ascii_case("message"))).unwrap_or(false);
    if is_msg { return Ok(body.to_vec()); }
    let mut raw = trim_header(mime);
    raw.extend_from_slice(b"\r\n");
    raw.extend_from_slice(body);
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析附件")?;
    Ok(msg.parts.first().map(|p| p.contents().to_vec()).unwrap_or_default())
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
pub struct AttInfo {
    pub idx: usize,
    pub name: String,
    pub size: usize,
    pub mime: String,
    /// 已经在本机（不用再从服务器下载）
    pub ready: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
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
fn raw_of(data: &Path, cfg: &Config, folder: &str, uid: u64) -> Result<(Vec<u8>, MailMeta), String> {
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
    let size = idx.items.iter().find(|m| m.uid == uid).map(|m| m.size).unwrap_or(u32::MAX);
    let mut lite = None;
    if lite_mode(cfg) && size > LITE_FULL_MAX {
        match fetch_lite(&mut s, uid) {
            Ok(r) => lite = r,
            Err(_) => { s = connect(cfg)?; s.select(&mailbox).map_err(|e| format!("打开文件夹失败：{}", e))?; }
        }
    }
    let is_lite = lite.is_some();
    let body = match lite {
        Some(b) => b,
        None => {
            let fs = s.uid_fetch(uid.to_string(), "(UID BODY.PEEK[])").map_err(|e| format!("下载邮件失败：{}", e))?;
            let b = fs.iter().find_map(|f| f.body().map(|b| b.to_vec())).ok_or_else(|| "这封邮件在服务器上找不到了".to_string())?;
            b
        }
    };
    let _ = s.logout();
    let meta = match idx.items.iter_mut().find(|m| m.uid == uid) {
        Some(m) => { fill_from_raw(&root, m, folder, &body, cfg, is_lite)?; m.clone() }
        None => {
            let mut m = meta_from(uid, &body, body.len() as u32, false, 0);
            m.lite = is_lite;
            store_mail(&root, &mut m, folder, &body, !lite_mode(cfg), by_month(cfg))?;
            m
        }
    };
    save_index(&root, folder, &idx)?;
    Ok((body, meta))
}

pub fn open(data: &Path, cfg: &Config, folder: &str, uid: u64) -> Result<MailDetail, String> {
    let (real, ruid) = resolve(cfg, folder, uid);
    let (raw, mut meta) = raw_of(data, cfg, &real, ruid)?;
    meta.uid = uid;
    if let Some(b) = real.strip_prefix("box:") { meta.box_name = decode_mutf7(b); }
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    meta.partial = false;
    let html_raw = first_html(&msg);
    let html = html_raw.as_ref().map(|h| inline_cids(h, &msg));
    let text = msg.body_text(0).map(|t| t.to_string()).unwrap_or_default();
    let hr = html_raw.unwrap_or_default();
    let mdir = mail_root(data, cfg).join(&meta.path);
    let attachments = msg.attachments().enumerate().filter(|(_, p)| is_attachment(p, &hr)).map(|(i, p)| {
        let name = part_name(p, i);
        let ph = placeholder(p);
        let b64 = p.headers().iter().any(|h| h.name.as_str().eq_ignore_ascii_case("Content-Transfer-Encoding") && h.value.as_text().map(|v| v.trim().eq_ignore_ascii_case("base64")).unwrap_or(false));
        AttInfo {
            idx: i,
            size: match &ph { Some((_, n)) => if b64 { *n as usize * 3 / 4 * 76 / 78 } else { *n as usize }, None => p.len() },
            ready: ph.is_none() || mdir.join(&name).is_file(),
            name,
            mime: p.content_type().map(|c| format!("{}/{}", c.ctype(), c.subtype().unwrap_or(""))).unwrap_or_default(),
        }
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
pub fn set_flag(data: &Path, cfg: &Config, folder: &str, uid: u64, flag: &str, on: bool) -> Result<(), String> {
    let (folder, uid) = resolve(cfg, folder, uid);
    let folder = folder.as_str();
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
pub fn save_attachment(data: &Path, cfg: &Config, folder: &str, uid: u64, idx: usize, dest: Option<&Path>) -> Result<PathBuf, String> {
    let (folder, uid) = resolve(cfg, folder, uid);
    let folder = folder.as_str();
    let (raw, meta) = raw_of(data, cfg, folder, uid)?;
    let msg = MessageParser::default().parse(&raw).ok_or("无法解析这封邮件")?;
    let p = msg.attachments().nth(idx).ok_or("找不到这个附件")?;
    let local = mail_root(data, cfg).join(&meta.path).join(part_name(p, idx));
    if !local.is_file() {
        let bytes = match placeholder(p) {
            Some((sec, _)) => {
                let mailbox = if let Some(b) = folder.strip_prefix("box:") { b.to_string() } else if folder_key(folder) == "inbox" { "INBOX".to_string() } else {
                    let root = mail_root(data, cfg);
                    let mut ix = load_index(&root, folder);
                    if ix.mailbox.is_empty() { let mut s = connect(cfg)?; let m = mailbox_for(&mut s, &mut ix, folder)?; let _ = s.logout(); m } else { ix.mailbox }
                };
                fetch_part(cfg, &mailbox, uid, &sec)?
            }
            None => part_bytes(p),
        };
        if let Some(parent) = local.parent() { let _ = std::fs::create_dir_all(parent); }
        std::fs::write(&local, &bytes).map_err(|e| format!("保存附件失败：{}", e))?;
    }
    match dest {
        Some(d) => { std::fs::copy(&local, d).map_err(|e| format!("保存附件失败：{}", e))?; Ok(d.to_path_buf()) }
        None => Ok(local),
    }
}

/// 用系统默认程序打开文件或文件夹
pub fn open_path(p: &Path) -> Result<(), String> {
    #[cfg(windows)]
    let r = std::process::Command::new("explorer").arg(p).spawn();
    #[cfg(not(windows))]
    let r = std::process::Command::new("xdg-open").arg(p).spawn();
    r.map(|_| ()).map_err(|e| format!("打开失败：{}", e))
}

/// 打开文件所在的文件夹并选中它
pub fn reveal_path(p: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // explorer 对引号很挑剔，参数得原样拼：/select,"C:\a b\c.pdf"
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{}\"", p.display())).spawn().map(|_| ()).map_err(|e| format!("打开失败：{}", e))
    }
    #[cfg(not(windows))]
    {
        // 先请文件管理器（麒麟 peony、nautilus、dolphin 等都支持 FileManager1）打开并选中，不行就只打开目录
        let uri = file_uri(p);
        let ok = std::process::Command::new("dbus-send")
            .args(["--session", "--print-reply", "--reply-timeout=3000", "--dest=org.freedesktop.FileManager1", "--type=method_call",
                "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems", &format!("array:string:{}", uri), "string:"])
            .stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null())
            .status().map(|s| s.success()).unwrap_or(false);
        if ok { return Ok(()); }
        open_path(p.parent().unwrap_or(p))
    }
}

#[cfg(not(windows))]
fn file_uri(p: &Path) -> String {
    let mut s = String::from("file://");
    for b in p.to_string_lossy().as_bytes() {
        if b.is_ascii_alphanumeric() || b"/-_.~".contains(b) { s.push(*b as char); } else { s.push_str(&format!("%{:02X}", b)); }
    }
    s
}

// ---------------- 存储：占用空间、清理 ----------------
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub total: u64,
    /// 其中附件（邮件.eml 以外的文件）
    pub attachments: u64,
    pub mails: usize,
}

fn dir_usage(d: &Path, u: &mut Usage) {
    let Ok(rd) = std::fs::read_dir(d) else { return };
    for e in rd.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_dir() { dir_usage(&e.path(), u); continue; }
        let n = e.metadata().map(|m| m.len()).unwrap_or(0);
        u.total += n;
        if e.file_name() == "邮件.eml" { u.mails += 1; } else if !e.path().components().any(|c| c.as_os_str() == ".miaosend") { u.attachments += n; }
    }
}

pub fn usage(data: &Path, cfg: &Config) -> Usage {
    let mut u = Usage::default();
    dir_usage(&mail_root(data, cfg), &mut u);
    u
}

/// 清理 days 天前带附件的邮件的本地文件（整个邮件文件夹）。列表保留，点开时重新下载。返回腾出的字节数
pub fn clean(data: &Path, cfg: &Config, days: u32) -> Result<u64, String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let cut = chrono::Local::now().timestamp() - days as i64 * 86400;
    let mut freed = 0u64;
    let mut folders = vec!["inbox".to_string(), "sent".to_string()];
    folders.extend(extra_boxes(cfg).into_iter().map(|b| format!("box:{}", b)));
    for folder in folders.iter() {
        let folder = folder.as_str();
        let mut idx = load_index(&root, folder);
        let mut changed = false;
        for m in idx.items.iter_mut().filter(|m| m.ts < cut && !m.path.is_empty() && !m.attachments.is_empty()) {
            let dir = root.join(&m.path);
            if !dir.starts_with(&root) || dir == root { continue; }
            let mut u = Usage::default();
            dir_usage(&dir, &mut u);
            if std::fs::remove_dir_all(&dir).is_ok() {
                freed += u.total;
                // 发件人文件夹空了也删掉
                if let Some(parent) = dir.parent() { if parent != root { let _ = std::fs::remove_dir(parent); } }
                m.path.clear();
                m.partial = true;
                m.lite = false;
                m.cleaned = true;
                changed = true;
            }
        }
        if changed { save_index(&root, folder, &idx)?; }
    }
    Ok(freed)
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
pub fn sync_pull(data: &Path, cfg: &Config) -> Result<(Vec<u64>, Vec<serde_json::Value>), String> {
    if !crate::todosync::ready(cfg) { return Ok((vec![], vec![])); }
    if cfg.todo_sync_recv.custom { return sync_pull_custom(data, cfg).map(|(u, o)| (u.into_iter().map(|x| x as u64).collect(), o)); }
    let mut uids = vec![];
    let mut out = vec![];
    let mut boxes = vec!["inbox".to_string()];
    boxes.extend(extra_boxes(cfg).into_iter().map(|b| format!("box:{}", b)));
    for (slot, folder) in boxes.iter().enumerate() {
        match sync_pull_one(data, cfg, folder) {
            Ok((u, o)) => {
                uids.extend(u.into_iter().map(|x| box_id(slot, x)));
                out.extend(o);
            }
            Err(e) => if slot == 0 { return Err(e) },
        }
    }
    Ok((uids, out))
}

fn sync_pull_one(data: &Path, cfg: &Config, folder: &str) -> Result<(Vec<u64>, Vec<serde_json::Value>), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut idx = load_index(&root, folder);
    if idx.account != account_key(cfg) { return Ok((vec![], vec![])); }
    let todo: Vec<u64> = idx.items.iter().filter(|m| m.sync && !m.sync_done).map(|m| m.uid).collect();
    if todo.is_empty() { return Ok((vec![], vec![])); }
    let mut s = connect(cfg)?;
    let mailbox = mailbox_for(&mut s, &mut idx, folder)?;
    s.select(&mailbox).map_err(|e| format!("打开收件箱失败：{}", e))?;
    let mut uids = vec![];
    let mut out = vec![];
    let mut bad = 0;
    for chunk in todo.chunks(50) {
        let fs = s.uid_fetch(uid_set(chunk), "(UID BODY.PEEK[])").map_err(|e| format!("下载同步邮件失败：{}", e))?;
        for f in fs.iter() {
            let (Some(u), Some(body)) = (f.uid.map(|u| u as u64), f.body()) else { continue };
            match crate::todosync::decode(cfg, body) {
                Some(v) => { out.push(v); uids.push(u); }
                None => { bad += 1; if let Some(m) = idx.items.iter_mut().find(|m| m.uid == u) { m.sync_done = true; } }
            }
        }
    }
    // 处理过的同步邮件在服务器上标成已读，网页邮箱里也不显示未读
    let seen: Vec<u64> = todo.clone();
    let _ = s.uid_store(uid_set(&seen), "+FLAGS (\\Seen)");
    let _ = s.logout();
    // 服务器没给正文的也不再反复下载
    for m in idx.items.iter_mut().filter(|m| todo.contains(&m.uid) && !uids.contains(&m.uid)) { m.sync_done = true; }
    save_index(&root, folder, &idx)?;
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
            if crate::todosync::is_sync_subject(&meta_from(u as u64, h, 0, true, 0).subject) { sync_uids.push(u); }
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
pub fn sync_ack(data: &Path, cfg: &Config, uids: &[u64]) -> Result<(), String> {
    if cfg.todo_sync_recv.custom {
        if let Some(max) = uids.iter().map(|&u| u as u32).max() {
            let (acc, v, last) = crate::todosync::recv_cursor(data);
            if max > last { crate::todosync::set_recv_cursor(data, &acc, v, max); }
        }
        return Ok(());
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = mail_root(data, cfg);
    let mut by_folder: HashMap<String, Vec<u64>> = HashMap::new();
    for &u in uids {
        let (f, r) = resolve(cfg, "inbox", u);
        by_folder.entry(f).or_default().push(r);
    }
    for (folder, list) in by_folder {
        let mut idx = load_index(&root, &folder);
        for m in idx.items.iter_mut().filter(|m| list.contains(&m.uid)) { m.sync_done = true; }
        save_index(&root, &folder, &idx)?;
    }
    Ok(())
}

/// 服务器上的全部文件夹：(原名, 显示名)，设置里勾选要收哪些用
pub fn list_folders(cfg: &Config) -> Result<Vec<(String, String)>, String> {
    let mut s = connect(cfg)?;
    let names = s.list(None, Some("*")).map_err(|e| format!("读取文件夹失败：{}", e))?;
    let mut out = vec![];
    for n in names.iter() {
        if n.attributes().iter().any(|a| matches!(a, imap::types::NameAttribute::NoSelect)) { continue; }
        out.push((n.name().to_string(), decode_mutf7(n.name())));
    }
    drop(names);
    let _ = s.logout();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rcpt_names_and_addresses() {
        let raw = "From: a@b.cn\r\nTo: =?utf-8?B?5byg5pWP?= <zm@cncc.cn>, plain@cncc.cn\r\nCc: \"Li, Si\" <ls@cncc.cn>\r\nSubject: x\r\n\r\nhi";
        let got: Vec<(String, String)> = rcpt_of(raw.as_bytes()).into_iter().map(|p| (p.name, p.address)).collect();
        assert_eq!(got, [("张敏", "zm@cncc.cn"), ("", "plain@cncc.cn"), ("Li, Si", "ls@cncc.cn")].map(|(a, b)| (a.to_string(), b.to_string())));
        // 旧索引没有 rcpt 字段也能读
        assert!(serde_json::from_str::<MailMeta>(r#"{"uid":1,"to":["张敏"]}"#).unwrap().rcpt.is_empty());
    }
}
