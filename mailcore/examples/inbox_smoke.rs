// 本地 IMAP 测试：cargo run --example inbox_smoke -- <host> <port> <ssl|starttls|none> <user> <pass>
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut cfg = mailcore::Config::default();
    cfg.imap_host = a[1].clone();
    cfg.imap_port = a[2].parse().unwrap();
    cfg.imap_security = a[3].clone();
    cfg.user_name = a[4].clone();
    cfg.password = a[5].clone();
    let dir = std::path::PathBuf::from("/tmp/inbox-smoke");
    println!("test: {:?}", mailcore::inbox::test(&cfg));
    let t = std::time::Instant::now();
    let r = mailcore::inbox::sync(&dir, &cfg, "inbox").expect("sync");
    println!("sync {} 封（只下信头），待补 {} ({:?})", r.items.len(), r.pending, t.elapsed());
    let mut pending = r.pending;
    while pending > 0 {
        let r = mailcore::inbox::prefetch(&dir, &cfg, "inbox").expect("prefetch");
        println!("prefetch -> 待补 {}", r.pending);
        if r.pending == pending { break; }
        pending = r.pending;
    }
    let r = mailcore::inbox::cached(&dir, &cfg, "inbox");
    for m in &r.items {
        println!("  #{} [{}] {} | {} | att={:?} partial={} | {}", m.uid, if m.seen {"R"} else {"U"}, m.from_name, m.subject, m.attachments, m.partial, m.path);
    }
    let big = r.items.iter().find(|m| m.partial).map(|m| m.uid);
    if let Some(u) = big { let d = mailcore::inbox::open(&dir, &cfg, "inbox", u).expect("open big"); println!("big opened: dir={} atts={:?}", d.dir, d.attachments.iter().map(|x| (&x.name, x.size)).collect::<Vec<_>>()); }
    let d = mailcore::inbox::open(&dir, &cfg, "inbox", r.items[0].uid).expect("open");
    println!("open: html={} atts={}", d.html.is_some(), d.attachments.len());
    if let Some(at) = d.attachments.first() { println!("att path {:?}", mailcore::inbox::save_attachment(&dir, &cfg, "inbox", d.meta.uid, at.idx, None)); }
    println!("flag: {:?}", mailcore::inbox::set_flag(&dir, &cfg, "inbox", d.meta.uid, "seen", true));
    // 已发送
    let raw = b"From: zhangsan@cncc.cn\r\nTo: =?UTF-8?B?5p2O5Zub?= <lisi@cncc.cn>\r\nSubject: =?UTF-8?B?5rWL6K+V5bey5Y+R6YCB?=\r\nDate: Tue, 08 Dec 2026 10:00:00 +0800\r\nMessage-ID: <t1@cncc.cn>\r\n\r\nhello sent\r\n";
    println!("append: {:?}", mailcore::inbox::append_sent(&dir, &cfg, raw));
    let s = mailcore::inbox::sync(&dir, &cfg, "sent").expect("sync sent");
    println!("sent {} 封 待补 {}", s.items.len(), s.pending);
    let s = mailcore::inbox::prefetch(&dir, &cfg, "sent").expect("pf sent");
    for m in &s.items { println!("  sent #{} to={:?} {} | {}", m.uid, m.to, m.subject, m.path); }
    // 搬家
    let to = std::path::PathBuf::from("/tmp/inbox-moved/邮件");
    println!("move: {:?}", mailcore::inbox::move_root(&dir.join("mail"), &to));
    println!("mutf7: {}", mailcore::inbox::decode_mutf7("&XfJT0ZAB-"));
}
