// “点击才下载”本地测试：cargo run --example lite_smoke -- <host> <port> <user> <pass>
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut cfg = mailcore::Config::default();
    cfg.imap_host = a[1].clone();
    cfg.imap_port = a[2].parse().unwrap();
    cfg.imap_security = "none".into();
    cfg.user_name = a[3].clone();
    cfg.password = a[4].clone();
    cfg.attach_mode = "click".into();
    cfg.mail_group = "month".into();
    let dir = std::path::PathBuf::from("/tmp/lite-smoke");
    let _ = std::fs::remove_dir_all(&dir);
    use mailcore::inbox as ib;
    let r = ib::sync(&dir, &cfg, "inbox").expect("sync");
    println!("sync {} 封 待补 {}", r.items.len(), r.pending);
    let mut p = r.pending;
    while p > 0 { let r = ib::prefetch(&dir, &cfg, "inbox").expect("prefetch"); println!("prefetch -> {}", r.pending); if r.pending == p { break; } p = r.pending; }
    for m in &ib::cached(&dir, &cfg, "inbox").items { println!("  #{} {} lite={} partial={} att={:?} | {}", m.uid, m.subject, m.lite, m.partial, m.attachments, m.path); }
    let u = ib::usage(&dir, &cfg); println!("usage total={} att={} mails={}", u.total, u.attachments, u.mails);
    for uid in [2u64, 3, 4] {
        let d = ib::open(&dir, &cfg, "inbox", uid).expect("open");
        println!("open #{} html={} text={:?} html_has_data_img={}", uid, d.html.is_some(), d.text.chars().take(20).collect::<String>(), d.html.as_deref().map(|h| h.contains("data:image/png;base64,") && h.len() > 100_000).unwrap_or(false));
        for at in &d.attachments {
            println!("    att {} {} size={} ready={}", at.idx, at.name, at.size, at.ready);
            let path = ib::save_attachment(&dir, &cfg, "inbox", uid, at.idx, None).expect("save");
            println!("      -> {} ({} bytes)", path.display(), std::fs::metadata(&path).unwrap().len());
        }
        let d = ib::open(&dir, &cfg, "inbox", uid).unwrap();
        println!("    after: ready={:?}", d.attachments.iter().map(|a| a.ready).collect::<Vec<_>>());
    }
    let u = ib::usage(&dir, &cfg); println!("usage total={} att={} mails={}", u.total, u.attachments, u.mails);
    println!("clean freed {:?}", ib::clean(&dir, &cfg, 0));
    let u = ib::usage(&dir, &cfg); println!("usage after clean total={} att={} mails={}", u.total, u.attachments, u.mails);
    // 切回收信即下载：清理过的不自动补，lite 的补全
    cfg.attach_mode = "auto".into();
    let r = ib::sync(&dir, &cfg, "inbox").unwrap();
    println!("auto pending {}", r.pending);
    let d = ib::open(&dir, &cfg, "inbox", 2).expect("reopen");
    println!("reopen #2 atts ready={:?}", d.attachments.iter().map(|a| (a.name.clone(), a.ready)).collect::<Vec<_>>());
    for m in &ib::cached(&dir, &cfg, "inbox").items { println!("  #{} lite={} cleaned={} | {}", m.uid, m.lite, m.cleaned, m.path); }
}
