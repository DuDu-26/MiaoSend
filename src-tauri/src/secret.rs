//! 密码加密：Windows 上用 DPAPI（只有当前 Windows 用户能解密）；安卓上用应用私有目录里的随机密钥 AES-256-GCM 加密（和麒麟版同一套）。
use base64::{engine::general_purpose::STANDARD, Engine};

#[cfg(target_os = "android")]
#[path = "../../src-tauri-linux/src/secret.rs"]
mod aes;

/// 安卓：密钥放在哪个目录（启动时设好）
#[cfg(target_os = "android")]
static KEY_DIR: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();
#[cfg(target_os = "android")]
pub fn set_key_dir(dir: std::path::PathBuf) { let _ = KEY_DIR.set(dir); }


#[cfg(windows)]
mod dpapi {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    const ENTROPY: &[u8] = b"FileQuickMail.v1";

    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 }
    }

    unsafe fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData as _);
        v
    }

    pub fn protect(data: &[u8]) -> Option<Vec<u8>> {
        unsafe {
            let input = blob(data);
            let ent = blob(ENTROPY);
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
            let ok = CryptProtectData(&input, std::ptr::null(), &ent, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out);
            if ok == 0 { None } else { Some(take(out)) }
        }
    }

    pub fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
        unsafe {
            let input = blob(data);
            let ent = blob(ENTROPY);
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
            let ok = CryptUnprotectData(&input, std::ptr::null_mut(), &ent, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out);
            if ok == 0 { None } else { Some(take(out)) }
        }
    }
}

pub fn encrypt(plain: &str) -> String {
    if plain.is_empty() {
        return String::new();
    }
    #[cfg(target_os = "android")]
    if let Some(d) = KEY_DIR.get() {
        return aes::encrypt(d, plain);
    }
    #[cfg(windows)]
    if let Some(v) = dpapi::protect(plain.as_bytes()) {
        return format!("dpapi:{}", STANDARD.encode(v));
    }
    format!("b64:{}", STANDARD.encode(plain.as_bytes()))
}

pub fn decrypt(stored: &str) -> String {
    #[cfg(target_os = "android")]
    if let (Some(d), true) = (KEY_DIR.get(), stored.starts_with("aes:")) {
        return aes::decrypt(d, stored);
    }
    #[cfg(windows)]
    if let Some(rest) = stored.strip_prefix("dpapi:") {
        return STANDARD
            .decode(rest)
            .ok()
            .and_then(|b| dpapi::unprotect(&b))
            .and_then(|b| String::from_utf8(b).ok())
            .unwrap_or_default();
    }
    if let Some(rest) = stored.strip_prefix("b64:") {
        return STANDARD.decode(rest).ok().and_then(|b| String::from_utf8(b).ok()).unwrap_or_default();
    }
    String::new()
}
