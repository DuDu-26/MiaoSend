//! Linux 上的密码加密：随机生成一把本机密钥（权限 600，只有当前用户能读），用 AES-256-GCM 加密密码。
//! 配置文件被单独拷走也解不开；兼容 Windows 版写的 "b64:" 旧格式。
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::path::Path;

fn key(dir: &Path) -> Option<[u8; 32]> {
    let path = dir.join(".key");
    if let Ok(v) = std::fs::read(&path) {
        if v.len() == 32 {
            let mut k = [0u8; 32];
            k.copy_from_slice(&v);
            return Some(k);
        }
    }
    let mut k = [0u8; 32];
    getrandom::getrandom(&mut k).ok()?;
    std::fs::create_dir_all(dir).ok()?;
    std::fs::write(&path, k).ok()?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Some(k)
}

pub fn encrypt(dir: &Path, plain: &str) -> String {
    if plain.is_empty() {
        return String::new();
    }
    if let Some(k) = key(dir) {
        let cipher = Aes256Gcm::new_from_slice(&k).expect("key");
        let mut nonce = [0u8; 12];
        if getrandom::getrandom(&mut nonce).is_ok() {
            if let Ok(ct) = cipher.encrypt(Nonce::from_slice(&nonce), plain.as_bytes()) {
                let mut v = nonce.to_vec();
                v.extend(ct);
                return format!("aes:{}", STANDARD.encode(v));
            }
        }
    }
    format!("b64:{}", STANDARD.encode(plain.as_bytes()))
}

pub fn decrypt(dir: &Path, stored: &str) -> String {
    if let Some(rest) = stored.strip_prefix("aes:") {
        let Some(k) = key(dir) else { return String::new() };
        let Ok(v) = STANDARD.decode(rest) else { return String::new() };
        if v.len() < 13 {
            return String::new();
        }
        let cipher = Aes256Gcm::new_from_slice(&k).expect("key");
        return cipher
            .decrypt(Nonce::from_slice(&v[..12]), &v[12..])
            .ok()
            .and_then(|p| String::from_utf8(p).ok())
            .unwrap_or_default();
    }
    if let Some(rest) = stored.strip_prefix("b64:") {
        return STANDARD.decode(rest).ok().and_then(|v| String::from_utf8(v).ok()).unwrap_or_default();
    }
    String::new()
}

#[cfg(test)]
mod tests {
    #[test]
    fn roundtrip() {
        let dir = std::env::temp_dir().join(format!("miaosend-test-{}", std::process::id()));
        let enc = super::encrypt(&dir, "p@ss中文");
        assert!(enc.starts_with("aes:"));
        assert_eq!(super::decrypt(&dir, &enc), "p@ss中文");
        assert_eq!(super::decrypt(&dir, "b64:cEBzcw=="), "p@ss");
        let _ = std::fs::remove_dir_all(dir);
    }
}
