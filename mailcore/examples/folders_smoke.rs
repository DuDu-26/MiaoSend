// 本地测试：收件箱 + 其它文件夹（top）合并收信、打开、标记、附件
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut cfg = mailcore::Config::default();
    cfg.imap_host = a[1].clone(); cfg.imap_port = a[2].parse().unwrap(); cfg.imap_security = a[3].clone();
    cfg.user_name = a[4].clone(); cfg.password = a[5].clone();
    let data = std::path::PathBuf::from("/tmp/folders-smoke");
    let _ = std::fs::remove_dir_all(&data);
    for (raw, name) in mailcore::inbox::list_folders(&cfg).expect("list") { println!("文件夹 {} = {}", raw, name); }
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync0");
    println!("只收件箱 {} 封", r.items.len());
    cfg.inbox_folders = vec!["top".into(), "不存在".into(), "&XeVPXA-TOP".into()];
    let r = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync1");
    while mailcore::inbox::prefetch(&data, &cfg, "inbox").unwrap().pending > 0 {}
    let r2 = mailcore::inbox::cached(&data, &cfg, "inbox");
    let tops: Vec<_> = r2.items.iter().filter(|m| m.box_name == "top").collect();
    println!("合并 {} 封（sync {}），top {} 封", r2.items.len(), r.items.len(), tops.len());
    let t = tops[0];
    println!("top 第一封 uid={} {}", t.uid, t.subject);
    let d = mailcore::inbox::open(&data, &cfg, "inbox", t.uid).expect("open");
    println!("打开：{} box={} uid={} 附件={:?}", d.meta.subject, d.meta.box_name, d.meta.uid, d.attachments.iter().map(|x| &x.name).collect::<Vec<_>>());
    mailcore::inbox::set_flag(&data, &cfg, "inbox", t.uid, "seen", true).expect("flag");
    let p = mailcore::inbox::save_attachment(&data, &cfg, "inbox", t.uid, d.attachments[0].idx, None).expect("att");
    println!("附件 {:?} = {:?}", p, std::fs::read_to_string(&p).unwrap());
    let r3 = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync2");
    println!("再收：top 第一封已读={}", r3.items.iter().find(|m| m.uid == t.uid).unwrap().seen);
    std::process::Command::new("python3").args(["/tmp/dv/top.py", "1"]).status().unwrap();
    let r4 = mailcore::inbox::sync(&data, &cfg, "inbox").expect("sync3");
    println!("新信到 top：new={} 第一封={} box={}", r4.new_count, r4.items[0].subject, r4.items[0].box_name);
}
