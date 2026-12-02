//! 用本地测试 SMTP 服务器验证发送。账号信息从环境变量读取，不要把真实账号写进代码。
//! 用法：SMOKE_HOST=127.0.0.1 SMOKE_PORT=2525 SMOKE_SECURITY=none SMOKE_USER=... SMOKE_PASS=... \
//!       SMOKE_TO=someone@example.com cargo run -p mailcore --example smoke -- <要发送的文件>...
use mailcore::*;

fn env(k: &str, d: &str) -> String {
    std::env::var(k).unwrap_or_else(|_| d.to_string())
}

fn main() {
    let files: Vec<FileInfo> = std::env::args().skip(1).filter_map(|p| file_info(&p)).collect();
    if files.is_empty() {
        eprintln!("请在参数里给出至少一个文件");
        std::process::exit(2);
    }
    let cfg = Config {
        smtp_host: env("SMOKE_HOST", "127.0.0.1"),
        smtp_port: env("SMOKE_PORT", "2525").parse().unwrap_or(25),
        security: env("SMOKE_SECURITY", "none"),
        user_name: env("SMOKE_USER", ""),
        password: env("SMOKE_PASS", ""),
        from_address: env("SMOKE_FROM", "sender@example.com"),
        from_name: "妙传测试".into(),
        timeout_seconds: 20,
        ..Default::default()
    };
    let to = vec![Recipient { name: String::new(), address: env("SMOKE_TO", "receiver@example.com"), checked: true }];
    println!("测试连接：{:?}", test(&cfg));
    let r = send(&cfg, &files, &to, &render(&cfg.subject_template, &files), &render(&cfg.body_template, &files));
    println!("发送结果：{:?}", r.map(|r| r.message_id));
}
