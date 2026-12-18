# 妙传安卓版构建

- 安卓外壳就是 `src-tauri`（Tauri 2），`src-tauri/gen/android` 由 CI 每次用 `tauri android init` 生成，不入库。
- 原生能力在 `plugins/miaosend`（Kotlin）：写入手机日历、分享到妙传、选文件、打开/分享附件、全面屏边距、返回键。
- 构建：`.github/workflows/android.yml`，只打 arm64，产出签好名的 APK，发到 `android-preview` 预发布。
- 签名：仓库里设了 `ANDROID_KEYSTORE_B64`（base64 的 jks）、`ANDROID_KEYSTORE_PASS`、`ANDROID_KEY_ALIAS` 就用它；
  没设时用本目录的 `test-signing.jks`（测试签名，公开的，只适合自用测试）。换签名后手机上要先卸载旧版再装。
