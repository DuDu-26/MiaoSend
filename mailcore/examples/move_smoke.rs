// 本地测试：收信 → 换存放目录 → 新邮件到达 → 再收信
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut cfg = mailcore::Config::default();
    cfg.imap_host = a[1].clone(); cfg.imap_port = a[2].parse().unwrap(); cfg.imap_security = a[3].clone();
    cfg.user_name = a[4].clone(); cfg.password = a[5].clone();
    let data = std::path::PathBuf::from("/tmp/move-smoke");
    let _ = std::fs::remove_dir_all(&data);
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync1");
    println!("sync1 {} 封", r.items.len());
    while mailcore::inbox::prefetch(&data, &cfg, "inbox").unwrap().pending > 0 {}
    let from = mailcore::inbox::mail_root(&data, &cfg);
    let to = std::path::PathBuf::from("/tmp/move-smoke-new");
    let _ = std::fs::remove_dir_all(&to);
    mailcore::inbox::move_root(&from, &to).expect("move");
    cfg.mail_dir = to.to_string_lossy().to_string();
    println!("cached after move {} 封", mailcore::inbox::cached(&data, &cfg, "inbox").items.len());
    std::process::Command::new("python3").arg("/tmp/dv/one.py").status().unwrap();
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync2");
    println!("sync2 {} 封 new={} 第一封={}", r.items.len(), r.new_count, r.items[0].subject);
}
