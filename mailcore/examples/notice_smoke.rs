//! 新邮件通知的文字：连本地 dovecot 测。
//! 用法：notice_smoke <数据目录> <端口> [其它文件夹]，每跑一次收一次信，打印这次该弹的通知
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cfg = mailcore::Config {
        imap_host: "127.0.0.1".into(), imap_port: a[2].parse().unwrap(), imap_security: "none".into(),
        user_name: "zhangsan@cncc.cn".into(), password: "secret".into(), inbox_folders: a.get(3).cloned().into_iter().collect(), ..Default::default()
    };
    let r = mailcore::inbox::sync(std::path::Path::new(&a[1]), &cfg, "inbox").unwrap();
    println!("new_count={} errors={:?} notice={}", r.new_count, r.box_errors, serde_json::to_string(&r.notice).unwrap());
}
