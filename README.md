<div align="center">

<img src="docs/logo.png" width="112" alt="妙传 logo" />

# 妙传 MiaoSend

**拖进来，就送达。**

把文件拖进窗口，或在文件上右键「发送到 → 妙传」，就能一键发到预设的邮箱。<br/>
专为“经常要把文件传到公司内网邮箱”的场景设计：不用再打开邮箱、填地址、添附件、点发送。

![平台](https://img.shields.io/badge/平台-Windows%2010%20%2F%2011-3071e1?style=flat-square)
![安装包](https://img.shields.io/badge/安装包-%3C2MB-8a63d2?style=flat-square)
![Tauri](https://img.shields.io/badge/Tauri-2-f29a3a?style=flat-square)
![版本](https://img.shields.io/badge/版本-1.8.0-3071e1?style=flat-square)

<img src="docs/screenshots/hero.png" alt="妙传界面预览" />

</div>

## ✨ 功能

| | |
|---|---|
| 🐾 **拖入即发** | 拖入文件或点击选择，立即发给勾选的收件人；框里写了文字会作为正文一起发出 |
| 💬 **直接发文字** | 文字和文件在同一个输入框里，只写文字也能发，Ctrl+Enter 发送 |
| 🖱️ **右键直达** | 一键加入 Windows 右键「发送到」菜单，选中文件 → 发送到 → 妙传，不用打开软件 |
| 👥 **多个预设收件人** | 常用地址存起来，主界面点一下就能切换这次发给谁 |
| 📝 **主题 / 正文模板** | 支持 `{文件名}` `{文件数}` `{总大小}` `{日期}` `{时间}` `{计算机}` `{用户}` 自动替换 |
| 🔐 **密码安全** | 客户端专用密码用 Windows DPAPI 加密保存，只有当前 Windows 账户能解开 |
| 🌐 **兼容内网邮箱** | 支持无加密 / STARTTLS / SSL，可忽略内网自签名证书；中文文件名附件不乱码 |
| 🎨 **主题色** | 六种预设主题色，也可以用取色器自定义；浅色 / 深色可以跟随系统，也可以手动指定 |
| 🐱 **托盘常驻** | 关闭窗口后缩到右下角托盘，单击小猫图标打开；可开机自启 |
| 🕘 **发送记录** | 发给了谁、有没有成功，一目了然；可一键清除 |
| 🪶 **轻巧** | 安装包不到 2MB，免管理员权限；也有解压即用的绿色版 |

## 📸 截图

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/main-light.png" width="360" /><br/><sub>主界面</sub></td>
    <td align="center"><img src="docs/screenshots/sent.png" width="360" /><br/><sub>发送文字</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings.png" width="360" /><br/><sub>邮件服务器设置</sub></td>
    <td align="center"><img src="docs/screenshots/theme.png" width="360" /><br/><sub>主题色</sub></td>
  </tr>
</table>

## 📦 安装

到 [Releases](../../releases) 下载最新版本：

- **`MiaoSend_x.y.z_x64-setup.exe`** 安装版（推荐）：双击安装，不需要管理员权限；缺少 WebView2 运行库时会自动补装。
- **`MiaoSend_x.y.z_x64-offline-setup.exe`** 内网离线版：内置 WebView2 运行库，**不能上外网的电脑用这个**（体积约 180MB）。
- **`MiaoSend_x.y.z_x64-portable.zip`** 绿色版：解压即用，`MiaoSend.exe` 和 `WebView2Loader.dll` 要放在同一个文件夹。需要系统自带 WebView2（Win11 和更新过的 Win10 都有）。

**银河麒麟 / Linux（x86_64，如海光、兆芯、Intel、AMD）**：

- **`MiaoSend_x.y.z_kylin_amd64.deb`** 安装包：`sudo dpkg -i MiaoSend_x.y.z_kylin_amd64.deb`，不需要联网。用系统自带的 webkit2gtk-4.0，银河麒麟 V10 SP1 已经装好了。
- **`MiaoSend_x.y.z_kylin_x86_64_portable.tar.gz`** 绿色版：解压后运行 `./install.sh`，只对当前用户生效，不需要管理员权限。

> 麒麟上没有右键「发送到」，装好后在文件上右键 → **打开方式** → 妙传 即可发送。

## 🚀 使用

1. **第一次打开**会进入设置，填写：
   - SMTP 服务器、端口、加密方式（邮箱帮助页里一般都有，例如 465 + SSL）
   - 登录账号和**客户端专用密码**（在邮箱网页后台生成，不是网页登录密码）
   - 收件人（可以添加多个）
2. 点 **测试连接**，看到“连接并登录成功”后保存。
3. 以后**把文件拖进窗口**，就会直接发出去。
4. 想用右键菜单：设置 → 其他 → 添加到右键“发送到”菜单。

> 💡 配置保存在 `%APPDATA%\com.miaosend.app\`（麒麟 / Linux 上是 `~/.config/com.miaosend.app/`）。在 exe 同目录放一个空的 `portable.txt`，配置就会改为保存在程序目录下，适合放 U 盘随身带。

## 🛠️ 技术栈

| 层 | 用到的技术 |
|---|---|
| 桌面外壳 | Windows：[Tauri 2](https://tauri.app)（WebView2）；麒麟 / Linux：Tauri 1（webkit2gtk-4.0），单实例、系统级拖放 |
| 界面 | React 19 · Vite · Tailwind CSS 4 · Radix UI · Lucide 图标 · Motion 动效 · Sonner 提示 |
| 发送核心 | Rust · [lettre](https://github.com/lettre/lettre)（native-tls / Windows SChannel） |
| 安全 | Windows 用 DPAPI 加密密码；Linux 用本机密钥（权限 600）+ AES-256-GCM |

```
MiaoSend/
├── src/            界面（React）
├── mailcore/       发送核心（Rust，不依赖 Tauri，桌面和安卓共用）
├── src-tauri/      Windows 外壳（Tauri 2）：配置读写、密码加密、右键菜单、单实例、托盘
├── src-tauri-linux/ 麒麟 / Linux 外壳（Tauri 1）：同样的命令，打 .deb 和绿色版
└── docs/           图标和截图
```

## 🧑‍💻 从源码构建

**准备**：Node.js 20+、Rust（stable）。

```bash
npm install

# 开发调试（在 Windows 上）
npx tauri dev

# 打包（在 Windows 上，生成 NSIS 安装包）
npx tauri build
```

**在 Linux 上交叉编译 Windows 版**（不需要 Windows 机器）：

```bash
sudo apt install gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 nsis
rustup target add x86_64-pc-windows-gnu
npx tauri build --target x86_64-pc-windows-gnu
# 产物：target/x86_64-pc-windows-gnu/release/bundle/nsis/妙传_x.y.z_x64-setup.exe
```

**麒麟 / Linux 版**（要在 Ubuntu 20.04 环境里构建，才能兼容麒麟 V10 的 glibc 2.31 和 webkit2gtk-4.0）：

```bash
sudo apt install build-essential pkg-config libwebkit2gtk-4.0-dev libgtk-3-dev libappindicator3-dev librsvg2-dev libssl-dev
npm run build                     # 先生成界面 dist/
cd src-tauri-linux
cargo build --release --features custom-protocol
./package.sh                      # 产物在 src-tauri-linux/target/dist/
```

**只预览界面**（浏览器里，使用模拟数据）：

```bash
npm run dev     # 打开 http://localhost:5173/?s=files&t=purple
```

**测试发送核心**：

```bash
SMOKE_HOST=smtp.example.com SMOKE_PORT=465 SMOKE_SECURITY=ssl \
SMOKE_USER=me@example.com SMOKE_PASS='客户端专用密码' SMOKE_FROM=me@example.com SMOKE_TO=you@example.com \
cargo run -p mailcore --example smoke -- ./某个文件.pdf
```

## 🚢 发布新版本

把 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 里的版本号改成新版本，提交并推送到 `main` 即可。

GitHub Actions 发现 `tauri.conf.json` 里的版本还没有对应的 `v<版本>` 标签时，会自动在 Windows 和 Ubuntu 20.04 上构建，打上标签，并把 Windows 的安装版、内网离线版、绿色版，以及麒麟的 .deb 和绿色版一起发布到 [Releases](../../releases)。

## 🗺️ 计划

- [ ] 安卓版：复用 `src/` 界面和 `mailcore`，通过系统「分享到 → 妙传」发送
- [ ] 发送大附件时显示进度

---

<div align="center"><sub>妙传 · 让文件像纸飞机一样，一下就飞到</sub></div>
