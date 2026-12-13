//! 内外网待办同步的端到端测试（本地 dovecot 1143 + 模拟转发的 SMTP 2525）
//! cargo run -p mailcore --example todosync_e2e
use mailcore::{inbox, todosync, Config};
use serde_json::json;
use std::path::Path;

fn cfg(user: &str, key: &str) -> Config {
    let mut c = Config::default();
    c.smtp_host = "127.0.0.1".into();
    c.smtp_port = 2525;
    c.security = "none".into();
    c.user_name = user.into();
    c.password = "secret".into();
    c.from_address = user.into();
    c.imap_host = "127.0.0.1".into();
    c.imap_port = 1143;
    c.imap_security = "none".into();
    c.inbox_enabled = true;
    c.todo_sync_enabled = true;
    c.todo_sync_to = "top@top.test".into();
    c.todo_sync_key = key.into();
    c
}

fn write_todos(dir: &Path, v: serde_json::Value) { std::fs::write(dir.join("todos.json"), v.to_string()).unwrap(); }

fn pull(dir: &Path, c: &Config) -> Vec<serde_json::Value> {
    let r = inbox::sync(dir, c, "inbox").expect("sync");
    assert!(r.items.iter().all(|m| !m.subject.contains("MiaoSend-Sync")), "同步邮件应被隐藏");
    let (uids, batches) = inbox::sync_pull(dir, c).expect("pull");
    let items = todosync::filter_incoming(dir, batches);
    inbox::sync_ack(dir, c, &uids).unwrap();
    println!("  可见邮件 {} 封，新邮件数 {}，处理同步邮件 {} 封，导入 {} 条", r.items.len(), r.new_count, uids.len(), items.len());
    items
}

fn main() {
    let base = std::env::temp_dir().join("todosync-e2e");
    let _ = std::fs::remove_dir_all(&base);
    let (a, b, x) = (base.join("内网A"), base.join("外网B"), base.join("口令错C"));
    for d in [&a, &b, &x] { std::fs::create_dir_all(d).unwrap(); }
    let ca = cfg("cn@cncc.cn", "我们的口令");
    let cb = cfg("w@163.test", "我们的口令");

    println!("1. 内网新建两条待办，强制发送");
    write_todos(&a, json!([
        { "id": "t1", "title": "报送年度总结", "ddl": "2026-12-20", "updatedAt": 1000, "fired": ["x"] },
        { "id": "t2", "title": "审核图纸", "updatedAt": 1000 },
    ]));
    todosync::mark(&a, &["t1".into(), "t2".into()], &[]).unwrap();
    assert_eq!(todosync::flush(&a, &ca, false).unwrap(), 0, "还没到静默时间不该发");
    assert_eq!(todosync::flush(&a, &ca, true).unwrap(), 2);

    println!("2. 外网收信（转发成 HTML + Fw: 主题）");
    let got = pull(&b, &cb);
    assert_eq!(got.len(), 2);
    assert!(got.iter().all(|t| t.get("fired").is_none()), "提醒记录不该同步");

    println!("3. 内网收信：自己发的那封（top 转回来的）要跳过");
    assert_eq!(pull(&a, &ca).len(), 0);

    println!("4. 外网删除 t1，内网应收到删除");
    write_todos(&b, json!([{ "id": "t2", "title": "审核图纸", "updatedAt": 1000 }]));
    todosync::mark(&b, &[], &["t1".into()]).unwrap();
    assert_eq!(todosync::flush(&b, &cb, true).unwrap(), 1);
    let got = pull(&a, &ca);
    assert_eq!(got.len(), 1);
    assert_eq!(got[0]["deleted"], json!(true));

    println!("5. 外网本机删过 t1 后，内网迟到的旧修改不能把它变回来");
    write_todos(&a, json!([{ "id": "t1", "title": "旧修改", "updatedAt": 5 }]));
    todosync::mark(&a, &["t1".into()], &[]).unwrap();
    // 把 updatedAt 写回早于删除时间
    todosync::flush(&a, &ca, true).unwrap();
    assert_eq!(pull(&b, &cb).len(), 0, "比墓碑旧的修改应被丢掉");

    println!("6. 口令不对：不导入，记下错误");
    let cx = cfg("w@163.test", "别的口令");
    todosync::mark(&a, &["t2".into()], &[]).unwrap();
    write_todos(&a, json!([{ "id": "t2", "title": "审核图纸", "updatedAt": 9_999_999_999_999i64 }]));
    todosync::flush(&a, &ca, true).unwrap();
    assert_eq!(pull(&x, &cx).len(), 0);
    let st = todosync::status(&x);
    println!("  状态：{}", st["lastError"]);
    assert!(st["lastError"].as_str().unwrap().contains("口令"));

    println!("7. 单独设置的同步收信邮箱（不走主收件箱）");
    let d = base.join("单独收信D");
    std::fs::create_dir_all(&d).unwrap();
    let mut cd = cfg("nobody@x", "我们的口令");
    cd.inbox_enabled = false;
    cd.todo_sync_recv.custom = true;
    cd.todo_sync_recv.imap_host = "127.0.0.1".into();
    cd.todo_sync_recv.imap_port = 1143;
    cd.todo_sync_recv.imap_security = "none".into();
    cd.todo_sync_recv.user_name = "w@163.test".into();
    cd.todo_sync_recv.password = "secret".into();
    let (uids, batches) = inbox::sync_pull(&d, &cd).unwrap();
    let items = todosync::filter_incoming(&d, batches);
    inbox::sync_ack(&d, &cd, &uids).unwrap();
    println!("  看了 {} 封，导入 {} 条", uids.len(), items.len());
    assert!(!items.is_empty());
    let (uids2, b2) = inbox::sync_pull(&d, &cd).unwrap();
    assert!(uids2.is_empty() && b2.is_empty(), "确认后不应重复导入");

    println!("8. 单独设置的同步发信账号");
    let mut ce = ca.clone();
    ce.smtp_host = "坏地址.invalid".into();
    ce.todo_sync_send.custom = true;
    ce.todo_sync_send.smtp_host = "127.0.0.1".into();
    ce.todo_sync_send.smtp_port = 2525;
    ce.todo_sync_send.security = "none".into();
    ce.todo_sync_send.user_name = String::new();
    ce.todo_sync_send.from_address = "sync@cncc.cn".into();
    todosync::mark(&a, &["t2".into()], &[]).unwrap();
    assert_eq!(todosync::flush(&a, &ce, true).unwrap(), 1);

    println!("全部通过");
}
