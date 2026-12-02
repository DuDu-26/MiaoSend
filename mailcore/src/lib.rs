//! 妙传核心逻辑：配置结构、模板渲染、SMTP 发送。
//! 不依赖 Tauri，桌面端和以后的安卓端共用。

use base64::Engine;
use lettre::message::header::{Header, HeaderName, HeaderValue};
use lettre::message::{Body, Mailbox, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::{Credentials, Mechanism};
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::{Message, SmtpTransport, Transport};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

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
        .timeout(Some(Duration::from_secs(cfg.timeout_seconds.clamp(10, 3600))));
    if !cfg.user_name.trim().is_empty() {
        b = b
            .credentials(Credentials::new(cfg.user_name.trim().to_string(), cfg.password.clone()))
            .authentication(vec![Mechanism::Login, Mechanism::Plain]);
    }
    Ok(b.build())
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
    if e.is_timeout() || low.contains("timed out") || low.contains("10060") {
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

pub fn test(cfg: &Config) -> Result<(), String> {
    let t = transport(cfg)?;
    match t.test_connection() {
        Ok(true) => Ok(()),
        Ok(false) => Err("连接失败：服务器没有响应".into()),
        Err(e) => Err(explain(&e)),
    }
}

pub struct SendResult {
    pub message_id: String,
}

pub fn send(cfg: &Config, files: &[FileInfo], recipients: &[Recipient], subject: &str, body: &str) -> Result<SendResult, String> {
    if cfg.smtp_host.trim().is_empty() || cfg.from_address.trim().is_empty() {
        return Err("请先在设置里填写服务器和发件地址".into());
    }
    if recipients.is_empty() {
        return Err("请至少选择一个收件人".into());
    }
    if files.is_empty() {
        return Err("请先添加文件".into());
    }
    let mut builder = Message::builder()
        .from(mailbox(&cfg.from_name, &cfg.from_address)?)
        .subject(subject)
        .user_agent("MiaoSend 1.5".into());
    for r in recipients {
        builder = builder.to(mailbox(&r.name, &r.address)?);
    }
    let mut mp = MultiPart::mixed().singlepart(SinglePart::plain(body.to_string()));
    for f in files {
        let data = std::fs::read(&f.path).map_err(|e| format!("读取文件失败：{}（{}）", f.name, e))?;
        let mime = mime_guess::from_path(&f.path).first_or_octet_stream().essence_str().to_string();
        let name = Path::new(&f.path).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| f.name.clone());
        let enc = encode_word(&name);
        let part = SinglePart::builder()
            .header(RawContentType(format!("{}; name=\"{}\"", mime, enc)))
            .header(RawDisposition(format!("attachment; filename=\"{}\"", enc)))
            .body(Body::new(data));
        mp = mp.singlepart(part);
    }
    let msg = builder.multipart(mp).map_err(|e| format!("生成邮件失败：{}", e))?;
    let t = transport(cfg)?;
    let resp = t.send(&msg).map_err(|e| explain(&e))?;
    Ok(SendResult { message_id: resp.message().collect::<Vec<_>>().join(" ") })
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
