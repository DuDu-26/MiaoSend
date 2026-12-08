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
    let r = mailcore::inbox::sync(&dir, &cfg).expect("sync");
    println!("sync {} 封, 新 {} ({:?})", r.items.len(), r.new_count, t.elapsed());
    for m in &r.items {
        println!("  #{} [{}{}] {} | {} <{}> | {} | att={:?} partial={} | {}", m.uid, if m.seen {"R"} else {"U"}, if m.flagged {"*"} else {""}, m.date, m.from_name, m.from_addr, m.subject, m.attachments, m.partial, m.snippet.chars().take(40).collect::<String>());
    }
    for m in &r.items[..2.min(r.items.len())] {
        let d = mailcore::inbox::open(&dir, &cfg, m.uid).expect("open");
        println!("open #{}: html={} text={:?} atts={:?} refs={}", m.uid, d.html.as_ref().map(|h| h.len()).unwrap_or(0), d.text.chars().take(30).collect::<String>(), d.attachments.iter().map(|x| (&x.name, x.size)).collect::<Vec<_>>(), d.references);
        if let Some(h) = &d.html { println!("  has data img: {}", h.contains("data:image/png;base64")); }
        if let Some(at) = d.attachments.first() {
            let p = mailcore::inbox::save_attachment(&dir, &cfg, m.uid, at.idx, None).expect("att");
            println!("  saved {:?} {} bytes", p, std::fs::metadata(&p).unwrap().len());
        }
        println!("  set seen: {:?}", mailcore::inbox::set_flag(&dir, &cfg, m.uid, "seen", true));
    }
    let big = r.items.iter().find(|m| m.partial);
    if let Some(b) = big { let d = mailcore::inbox::open(&dir, &cfg, b.uid).expect("open big"); println!("big opened: atts={:?}", d.attachments.iter().map(|x| (&x.name, x.size)).collect::<Vec<_>>()); }
    let r2 = mailcore::inbox::sync(&dir, &cfg).expect("sync2");
    println!("resync {} 封, 新 {}, 未读 {}", r2.items.len(), r2.new_count, r2.items.iter().filter(|m| !m.seen).count());
}
