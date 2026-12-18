// 本地测试：其它文件夹里 uid 很大（像 163 那样超过 2^27）的邮件也要能收、打开、标记
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut cfg = mailcore::Config::default();
    cfg.imap_host = a[1].clone(); cfg.imap_port = a[2].parse().unwrap(); cfg.imap_security = a[3].clone();
    cfg.user_name = a[4].clone(); cfg.password = a[5].clone();
    cfg.inbox_folders = vec![a[6].clone()];
    let data = std::path::PathBuf::from("/tmp/bigu-smoke");
    let _ = std::fs::remove_dir_all(&data);
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync");
    println!("合并列表 {} 封，出错 {:?}", r.items.len(), r.box_errors);
    while mailcore::inbox::prefetch(&data, &cfg, "inbox").unwrap().pending > 0 {}
    for m in &mailcore::inbox::cached(&data, &cfg, "inbox").items {
        let d = mailcore::inbox::open(&data, &cfg, "inbox", m.uid).expect("open");
        mailcore::inbox::set_flag(&data, &cfg, "inbox", m.uid, "seen", true).expect("flag");
        println!("  uid={} 文件夹={:?} {} | 打开={} 正文={:?}", m.uid, m.box_name, m.subject, d.meta.subject, d.text.trim());
    }
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync2");
    println!("再收：已读 {}/{}", r.items.iter().filter(|m| m.seen).count(), r.items.len());
}
