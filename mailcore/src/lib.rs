//! 妙传核心逻辑：配置结构、模板渲染、SMTP 发送。
//! 不依赖 Tauri，桌面端和以后的安卓端共用。

use base64::Engine;
use lettre::message::header::{Header, HeaderName, HeaderValue};
use lettre::message::{Body, Mailbox, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::{Credentials, Mechanism};
use lettre::transport::smtp::client::{Tls, TlsParameters, TlsVersion};
use lettre::transport::smtp::extension::ClientId;
use lettre::{Message, SmtpTransport, Transport};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

pub mod inbox;
pub mod todosync;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Recipient {
    pub name: String,
    pub address: String,
    pub checked: bool,
}
impl Default for Recipient {
    fn default() -> Self {
        Self { name: String::new(), address: String::new(), checked: true }
    }
}

/// 与前端共用的配置（password 为明文，只在内存中；落盘时由上层加密）
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub smtp_host: String,
    pub smtp_port: u16,
    pub security: String, // none | starttls | ssl
    pub ignore_cert_errors: bool,
    pub user_name: String,
    pub password: String,
    pub from_address: String,
    pub from_name: String,
    pub recipients: Vec<Recipient>,
    pub subject_template: String,
    pub body_template: String,
    pub auto_send: bool,
    pub close_after_menu_send: bool,
    pub timeout_seconds: u64,
    pub theme_color: String,
    /// 关闭窗口时：ask（第一次询问）| tray（缩到托盘）| quit（直接退出）
    pub close_action: String,
    /// 外观：system（跟随系统）| light | dark
    pub appearance: String,
    /// 收信（IMAP）服务器，留空时用发信服务器的地址
    pub imap_host: String,
    pub imap_port: u16,
    pub imap_security: String, // none | starttls | ssl
    /// 收件箱同步最近多少天
    pub inbox_days: u32,
    /// 是否启用收信
    pub inbox_enabled: bool,
    /// 收件箱以外也要收的文件夹（IMAP 原名，如 top），和收件箱合在一个列表里
    pub inbox_folders: Vec<String>,
    /// 邮件存放位置，留空时放在数据目录的 mail 下
    pub mail_dir: String,
    /// 邮件归类：sender（按发件人）| month（按月份）
    pub mail_group: String,
    /// 附件下载：auto（收信即下载）| click（点击才下载）
    pub attach_mode: String,
    /// 安卓：用流量时按“点击才下载”处理（桌面端忽略）
    pub attach_wifi_only: bool,
    /// 内外网待办同步：开关、同步邮件发到哪个地址、共享口令（明文只在内存，落盘由上层加密）、改动后静默多少分钟再发
    pub todo_sync_enabled: bool,
    pub todo_sync_to: String,
    pub todo_sync_key: String,
    pub todo_sync_delay: u32,
    /// 同步邮件用的发信 / 收信邮箱：默认跟主账号，可以单独设置
    pub todo_sync_send: SyncAccount,
    pub todo_sync_recv: SyncAccount,
    /// 系统通知：新邮件 / 待办到点 / 发送结果
    pub notify_mail: bool,
    pub notify_todo: bool,
    pub notify_send: bool,
}

/// 单独设置的同步邮箱（custom = false 时用主账号）。发信只看 smtp_*，收信只看 imap_*
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SyncAccount {
    pub custom: bool,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub security: String,
    pub imap_host: String,
    pub imap_port: u16,
    pub imap_security: String,
    pub user_name: String,
    pub password: String,
    pub from_address: String,
}
impl Default for SyncAccount {
    fn default() -> Self {
        Self { custom: false, smtp_host: String::new(), smtp_port: 25, security: "none".into(), imap_host: String::new(), imap_port: 993, imap_security: "ssl".into(), user_name: String::new(), password: String::new(), from_address: String::new() }
    }
}

impl Config {
    /// 发同步邮件用的配置
    pub fn sync_send_config(&self) -> Config {
        let a = &self.todo_sync_send;
        if !a.custom { return self.clone(); }
        let mut c = self.clone();
        c.smtp_host = a.smtp_host.clone();
        c.smtp_port = a.smtp_port;
        c.security = a.security.clone();
        c.user_name = a.user_name.clone();
        c.password = a.password.clone();
        c.from_address = if a.from_address.trim().is_empty() { a.user_name.clone() } else { a.from_address.clone() };
        c.from_name = "妙传同步".into();
        c
    }
    /// 收同步邮件用的配置（单独设置时）
    pub fn sync_recv_config(&self) -> Config {
        let a = &self.todo_sync_recv;
        let mut c = self.clone();
        c.imap_host = a.imap_host.clone();
        c.imap_port = a.imap_port;
        c.imap_security = a.imap_security.clone();
        c.smtp_host = a.imap_host.clone();
        c.user_name = a.user_name.clone();
        c.password = a.password.clone();
        c.mail_dir = String::new();
        c
    }
}
impl Default for Config {
    fn default() -> Self {
        Self {
            smtp_host: String::new(),
            smtp_port: 25,
            security: "none".into(),
            ignore_cert_errors: true,
            user_name: String::new(),
            password: String::new(),
            from_address: String::new(),
            from_name: String::new(),
            recipients: vec![],
            subject_template: "文件：{文件名}".into(),
            body_template: "附件为 {文件名}，共 {文件数} 个文件（{总大小}），发送于 {日期} {时间}。".into(),
            auto_send: true,
            close_after_menu_send: true,
            timeout_seconds: 60,
            theme_color: "blue".into(),
            close_action: "ask".into(),
            appearance: "system".into(),
            imap_host: String::new(),
            imap_port: 993,
            imap_security: "ssl".into(),
            inbox_days: 60,
            inbox_enabled: true,
            inbox_folders: vec![],
            mail_dir: String::new(),
            mail_group: "sender".into(),
            attach_mode: "auto".into(),
            attach_wifi_only: true,
            todo_sync_enabled: false,
            todo_sync_to: String::new(),
            todo_sync_key: String::new(),
            todo_sync_delay: 5,
            todo_sync_send: SyncAccount::default(),
            todo_sync_recv: SyncAccount::default(),
            notify_mail: true,
            notify_todo: true,
            notify_send: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_dir: bool,
}

pub fn file_info(path: &str) -> Option<FileInfo> {
    let meta = std::fs::metadata(path).ok()?;
    let name = Path::new(path).file_name()?.to_string_lossy().to_string();
    Some(FileInfo { path: path.to_string(), name, size: if meta.is_file() { meta.len() } else { 0 }, is_dir: meta.is_dir() })
}

pub fn format_size(b: u64) -> String {
    let f = b as f64;
    let trim = |s: String| {
        if s.contains('.') { s.trim_end_matches('0').trim_end_matches('.').to_string() } else { s }
    };
    if b < 1024 { format!("{} B", b) }
    else if b < 1024 * 1024 { format!("{} KB", trim(format!("{:.1}", f / 1024.0))) }
    else if b < 1024 * 1024 * 1024 { format!("{} MB", trim(format!("{:.2}", f / 1024.0 / 1024.0))) }
    else { format!("{:.2} GB", f / 1024.0 / 1024.0 / 1024.0) }
}

pub fn render(template: &str, files: &[FileInfo]) -> String {
    let now = chrono::Local::now();
    let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
    let total: u64 = files.iter().map(|f| f.size).sum();
    let host = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_default();
    let user = std::env::var("USERNAME").or_else(|_| std::env::var("USER")).unwrap_or_default();
    template
        .replace("{文件名}", &names.join("、"))
        .replace("{文件数}", &files.len().to_string())
        .replace("{总大小}", &format_size(total))
        .replace("{日期}", &now.format("%Y-%m-%d").to_string())
        .replace("{时间}", &now.format("%H:%M").to_string())
        .replace("{计算机}", &host)
        .replace("{用户}", &user)
}

fn mailbox(name: &str, addr: &str) -> Result<Mailbox, String> {
    let address = addr.trim().parse().map_err(|_| format!("邮箱地址格式不对：{}", addr))?;
    let name = name.trim();
    Ok(Mailbox::new(if name.is_empty() { None } else { Some(name.to_string()) }, address))
}

fn transport(cfg: &Config) -> Result<SmtpTransport, String> {
    let host = cfg.smtp_host.trim();
    if host.is_empty() {
        return Err("请先填写服务器地址".into());
    }
    let tls_params = TlsParameters::builder(host.to_string())
        .dangerous_accept_invalid_certs(cfg.ignore_cert_errors)
        .dangerous_accept_invalid_hostnames(cfg.ignore_cert_errors)
        // 内网老邮件服务器常常只支持 TLS 1.0/1.1，lettre 默认要求 1.2 会被对方直接断开
        .set_min_tls_version(TlsVersion::Tlsv10)
        .build()
        .map_err(|e| format!("TLS 初始化失败：{}", e))?;
    let tls = match cfg.security.as_str() {
        "ssl" => Tls::Wrapper(tls_params),
        "starttls" => Tls::Required(tls_params),
        _ => Tls::None,
    };
    let mut b = SmtpTransport::builder_dangerous(host)
        .port(if cfg.smtp_port == 0 { 25 } else { cfg.smtp_port })
        .tls(tls)
        .hello_name(hello_name())
        .timeout(Some(Duration::from_secs(cfg.timeout_seconds.clamp(10, 3600))));
    if !cfg.user_name.trim().is_empty() {
        b = b
            .credentials(Credentials::new(cfg.user_name.trim().to_string(), cfg.password.clone()))
            .authentication(vec![Mechanism::Login, Mechanism::Plain]);
    }
    Ok(b.build())
}

/// EHLO 里用的本机名：中文或带特殊字符的计算机名会让部分服务器直接断开，换成安全的写法
fn hello_name() -> ClientId {
    let name = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_default();
    let ok = !name.is_empty()
        && name.len() <= 63
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        && !name.starts_with('-');
    ClientId::Domain(if ok { name } else { "localhost".into() })
}

fn is_reset(low: &str) -> bool {
    low.contains("10054") || low.contains("10053") || low.contains("connection reset")
        || low.contains("forcibly closed") || low.contains("强迫关闭") || low.contains("中止了一个已建立的连接")
        || low.contains("broken pipe") || low.contains("unexpected eof") || low.contains("connection aborted")
}

/// 把 lettre 的英文错误翻成好懂的中文
pub fn explain_with(e: &lettre::transport::smtp::Error, cfg: &Config) -> String {
    let low = format!("{:?} {}", e, e).to_lowercase();
    if is_reset(&low) {
        let port = if cfg.smtp_port == 0 { 25 } else { cfg.smtp_port };
        let hint = match (port, cfg.security.as_str()) {
            (465, s) if s != "ssl" => "465 端口一般要选“SSL”".to_string(),
            (587, s) if s == "ssl" => "587 端口一般要选“STARTTLS”".to_string(),
            (25, s) if s == "ssl" => "25 端口一般选“无加密”或“STARTTLS”".to_string(),
            _ => "请检查端口和加密方式是否匹配（465 配 SSL，587/25 配 STARTTLS 或无加密）".to_string(),
        };
        return format!("连接被服务器断开：{}。设置里点“测试连接”能自动找出能用的组合；如果测试连接是通的，可能是附件太大被拒", hint);
    }
    explain(e)
}

/// 把 lettre 的英文错误翻成好懂的中文
pub fn explain(e: &lettre::transport::smtp::Error) -> String {
    let raw = e.to_string();
    let low = format!("{:?} {}", e, raw).to_lowercase();
    if low.contains("authentication") || low.contains("535") || low.contains("auth") && e.is_permanent() {
        return format!("登录失败：请检查账号和客户端专用密码（服务器：{}）", raw);
    }
    if low.contains("connection refused") || low.contains("10061") {
        return "连接被拒绝：请检查服务器地址和端口".into();
    }
    if e.is_timeout() || low.contains("timed out") || low.contains("10060") || low.contains("os error 11)") || low.contains("temporarily unavailable") || low.contains("10035") {
        return "连接超时：请检查服务器地址、端口、加密方式，以及是否连上了内网/VPN".into();
    }
    if low.contains("failed to lookup") || low.contains("no such host") || low.contains("11001") || low.contains("name or service not known") {
        return "找不到服务器：请检查服务器地址（是否连上了内网/VPN）".into();
    }
    if low.contains("wrong version number") || low.contains("unexpected eof") || low.contains("packet length") || (e.is_tls() && low.contains("handshake")) {
        return "加密方式不对：这个端口可能不是 SSL，请改成“STARTTLS”或“无加密”再试".into();
    }
    if low.contains("certificate") || low.contains("cert") {
        return "服务器证书不受信任：如果是内网自签名证书，请打开“忽略证书错误”".into();
    }
    if low.contains("552") || low.contains("size") || low.contains("too large") {
        return format!("邮件被拒收，可能是附件超过了服务器大小限制（{}）", raw);
    }
    if low.contains("starttls") {
        return "服务器不支持 STARTTLS：请把加密方式改成“无加密”或“SSL”".into();
    }
    raw
}

fn try_conn(cfg: &Config) -> Option<Result<bool, lettre::transport::smtp::Error>> {
    Some(transport(cfg).ok()?.test_connection())
}

fn security_name(s: &str) -> &'static str {
    match s { "ssl" => "SSL", "starttls" => "STARTTLS", _ => "无加密" }
}

pub fn test(cfg: &Config) -> Result<(), String> {
    let e = match transport(cfg)?.test_connection() {
        Ok(true) => return Ok(()),
        Ok(false) => return Err("连接失败：服务器没有响应".into()),
        Err(e) => e,
    };
    let low = format!("{:?} {}", e, e).to_lowercase();
    // 被断开 / 握手失败时，自动换几种常见组合试一下，告诉用户哪种能用
    let stalled = low.contains("os error 11)") || low.contains("temporarily unavailable") || low.contains("10060") || low.contains("10035") || low.contains("timed out");
    if is_reset(&low) || e.is_tls() || low.contains("wrong version") || low.contains("handshake") || stalled {
        let port = if cfg.smtp_port == 0 { 25 } else { cfg.smtp_port };
        let mut combos: Vec<(u16, &str)> = ["ssl", "starttls", "none"].iter()
            .filter(|s| **s != cfg.security.as_str()).map(|s| (port, *s)).collect();
        // 超时多半是服务器根本连不上，只换加密方式试，别把其它端口挨个等一遍
        for c in [(465, "ssl"), (587, "starttls"), (25, "starttls"), (25, "none")] {
            if stalled { break; }
            if !combos.contains(&c) && !(c.0 == port && c.1 == cfg.security.as_str()) { combos.push(c); }
        }
        for (p, sec) in combos {
            let mut c2 = cfg.clone();
            c2.smtp_port = p;
            c2.security = sec.to_string();
            c2.timeout_seconds = 10;
            if matches!(try_conn(&c2), Some(Ok(true))) {
                return Err(format!("当前设置连不上，但试出“端口 {} + {}”可以连通，请改成这个再保存", p, security_name(sec)));
            }
        }
    }
    Err(explain_with(&e, cfg))
}

pub struct SendResult {
    pub message_id: String,
    /// 发出去的原始邮件（用来存一份到“已发送”）
    pub raw: Vec<u8>,
}

pub fn send(cfg: &Config, files: &[FileInfo], recipients: &[Recipient], subject: &str, body: &str) -> Result<SendResult, String> {
    send_ex(cfg, files, recipients, &[], subject, body, None)
}

/// 回复时带上的信头
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ReplyTo {
    pub in_reply_to: String,
    pub references: String,
}

pub fn send_ex(cfg: &Config, files: &[FileInfo], recipients: &[Recipient], cc: &[Recipient], subject: &str, body: &str, reply: Option<&ReplyTo>) -> Result<SendResult, String> {
    send_mail(cfg, &Outgoing { files: files.to_vec(), to: recipients.to_vec(), cc: cc.to_vec(), bcc: vec![], subject: subject.into(), body: body.into(), html: None, reply: reply.cloned() })
}

/// 一封要发出去的邮件（写信页用：可带 HTML 正文、抄送、密送）
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Outgoing {
    pub files: Vec<FileInfo>,
    pub to: Vec<Recipient>,
    pub cc: Vec<Recipient>,
    pub bcc: Vec<Recipient>,
    pub subject: String,
    /// 纯文本正文（HTML 邮件也要有，给不支持 HTML 的客户端看）
    pub body: String,
    pub html: Option<String>,
    pub reply: Option<ReplyTo>,
}

pub fn send_mail(cfg: &Config, o: &Outgoing) -> Result<SendResult, String> {
    if cfg.smtp_host.trim().is_empty() || cfg.from_address.trim().is_empty() {
        return Err("请先在设置里填写服务器和发件地址".into());
    }
    if o.to.is_empty() && o.cc.is_empty() && o.bcc.is_empty() {
        return Err("请至少选择一个收件人".into());
    }
    if o.files.is_empty() && o.body.trim().is_empty() && o.html.as_deref().unwrap_or("").trim().is_empty() {
        return Err("请先添加文件或写点文字".into());
    }
    let mut builder = Message::builder()
        .from(mailbox(&cfg.from_name, &cfg.from_address)?)
        .subject(o.subject.clone())
        .user_agent("MiaoSend 2".into());
    for r in &o.to { builder = builder.to(mailbox(&r.name, &r.address)?); }
    for r in &o.cc { builder = builder.cc(mailbox(&r.name, &r.address)?); }
    for r in &o.bcc { builder = builder.bcc(mailbox(&r.name, &r.address)?); }
    if let Some(rp) = &o.reply {
        let id = rp.in_reply_to.trim();
        if !id.is_empty() {
            let id = format!("<{}>", id.trim_matches(|c| c == '<' || c == '>'));
            builder = builder.in_reply_to(id.clone());
            let refs = if rp.references.trim().is_empty() { id } else { rp.references.trim().to_string() };
            builder = builder.references(refs);
        }
    }
    let html = o.html.as_deref().filter(|h| !h.trim().is_empty());
    let msg = if o.files.is_empty() {
        match html {
            // 只发文字：普通纯文本邮件，不带附件结构
            None => builder.singlepart(SinglePart::plain(o.body.clone())),
            Some(h) => builder.multipart(MultiPart::alternative_plain_html(o.body.clone(), h.to_string())),
        }
    } else {
        let mut mp = match html {
            None => MultiPart::mixed().singlepart(SinglePart::plain(o.body.clone())),
            Some(h) => MultiPart::mixed().multipart(MultiPart::alternative_plain_html(o.body.clone(), h.to_string())),
        };
        for f in &o.files {
            let data = std::fs::read(&f.path).map_err(|e| format!("读取文件失败：{}（{}）", f.name, e))?;
            let mime = mime_guess::from_path(&f.path).first_or_octet_stream().essence_str().to_string();
            let name = Path::new(&f.path).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| f.name.clone());
            let enc = encode_word(&name);
            let part = SinglePart::builder()
                .header(RawContentType(format!("{}; name=\"{}\"", mime, enc)))
                .header(RawDisposition(format!("attachment; filename=\"{}\"", enc)))
                // 附件一律 base64，纯文本附件也不按原文出现在邮件里
                .body(Body::new_with_encoding(data, lettre::message::header::ContentTransferEncoding::Base64).unwrap_or_else(Body::new));
            mp = mp.singlepart(part);
        }
        builder.multipart(mp)
    }.map_err(|e| format!("生成邮件失败：{}", e))?;
    let t = transport(cfg)?;
    let resp = t.send(&msg).map_err(|e| explain_with(&e, cfg))?;
    Ok(SendResult { message_id: resp.message().collect::<Vec<_>>().join(" "), raw: msg.formatted() })
}

/// RFC 2047 编码文件名。国内常见邮件系统（Coremail、Exchange/Outlook、Foxmail 等）发信时都用这种写法，兼容性最好。
fn encode_word(s: &str) -> String {
    let plain = s.chars().all(|c| (' '..='~').contains(&c) && c != '"' && c != '\\');
    if plain {
        return s.to_string();
    }
    format!("=?UTF-8?B?{}?=", base64::engine::general_purpose::STANDARD.encode(s.as_bytes()))
}

#[derive(Clone)]
struct RawContentType(String);
impl Header for RawContentType {
    fn name() -> HeaderName { HeaderName::new_from_ascii_str("Content-Type") }
    fn parse(s: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> { Ok(Self(s.into())) }
    fn display(&self) -> HeaderValue { HeaderValue::dangerous_new_pre_encoded(Self::name(), self.0.clone(), self.0.clone()) }
}

#[derive(Clone)]
struct RawDisposition(String);
impl Header for RawDisposition {
    fn name() -> HeaderName { HeaderName::new_from_ascii_str("Content-Disposition") }
    fn parse(s: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> { Ok(Self(s.into())) }
    fn display(&self) -> HeaderValue { HeaderValue::dangerous_new_pre_encoded(Self::name(), self.0.clone(), self.0.clone()) }
}
