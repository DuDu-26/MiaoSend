#!/bin/bash
# 打包麒麟 / Linux 版：.deb 安装包 + 免安装的绿色版 tar.gz
# 用法（在 Ubuntu 20.04 环境里，已执行 npm run build 生成 ../dist）：
#   cargo build --release --features custom-protocol && ./package.sh
set -euo pipefail
cd "$(dirname "$0")"
VER=${VER:-$(grep -m1 '"version"' ../package.json | cut -d'"' -f4)}
BIN=target/release/miaosend
ICONS=../src-tauri/icons
OUT=target/dist
rm -rf "$OUT" && mkdir -p "$OUT"

# ---------- .deb ----------
PKG="$OUT/deb"
install -Dm755 "$BIN" "$PKG/usr/bin/miaosend"
for s in 32x32 64x64 128x128; do install -Dm644 "$ICONS/$s.png" "$PKG/usr/share/icons/hicolor/$s/apps/miaosend.png"; done
install -Dm644 "$ICONS/128x128@2x.png" "$PKG/usr/share/icons/hicolor/256x256/apps/miaosend.png"
sed -e 's#{{exec}}#miaosend#' -e 's#{{icon}}#miaosend#' miaosend.desktop > desktop.tmp
install -Dm644 desktop.tmp "$PKG/usr/share/applications/miaosend.desktop" && rm desktop.tmp
SIZE=$(du -sk "$PKG/usr" | cut -f1)
mkdir -p "$PKG/DEBIAN"
cat > "$PKG/DEBIAN/control" <<CTL
Package: miaosend
Version: $VER
Section: utils
Priority: optional
Architecture: amd64
Installed-Size: $SIZE
Depends: libwebkit2gtk-4.0-37, libgtk-3-0, libappindicator3-1 | libayatana-appindicator3-1, libssl1.1
Maintainer: MiaoSend <noreply@example.com>
Homepage: https://github.com/DuDu-26/MiaoSend
Description: 妙传：把文件和文字一键发到预设邮箱
 拖入文件或写点文字，一键发到预设的（内网）邮箱。
CTL
cat > "$PKG/DEBIAN/postinst" <<'PI'
#!/bin/sh
command -v update-desktop-database >/dev/null && update-desktop-database -q /usr/share/applications || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t /usr/share/icons/hicolor || true
exit 0
PI
chmod 755 "$PKG/DEBIAN/postinst"
dpkg-deb --root-owner-group --build "$PKG" "$OUT/MiaoSend_${VER}_kylin_amd64.deb" >/dev/null

# ---------- 绿色版（不需要管理员权限） ----------
G="$OUT/MiaoSend-$VER-linux-x86_64"
install -Dm755 "$BIN" "$G/miaosend"
install -Dm644 "$ICONS/128x128.png" "$G/miaosend.png"
cat > "$G/install.sh" <<'INS'
#!/bin/bash
# 把妙传加到开始菜单和右键“打开方式”里（只对当前用户生效，不需要 sudo）
cd "$(dirname "$(readlink -f "$0")")"
DIR=$(pwd)
mkdir -p ~/.local/share/applications
cat > ~/.local/share/applications/miaosend.desktop <<DE
[Desktop Entry]
Type=Application
Name=妙传
Comment=把文件和文字一键发到预设邮箱
Exec="$DIR/miaosend" %F
Icon=$DIR/miaosend.png
Terminal=false
Categories=Utility;Network;
MimeType=$(grep '^MimeType=' "$DIR/mimetypes.txt" | cut -d= -f2-)
DE
command -v update-desktop-database >/dev/null && update-desktop-database -q ~/.local/share/applications || true
echo "完成：开始菜单里已经有「妙传」，文件右键 → 打开方式 里也能找到它。"
INS
cat > "$G/uninstall.sh" <<'UN'
#!/bin/bash
rm -f ~/.local/share/applications/miaosend.desktop ~/.config/autostart/miaosend.desktop
echo "已移除菜单项。配置在 ~/.config/com.miaosend.app，需要的话手动删除。"
UN
grep '^MimeType=' miaosend.desktop > "$G/mimetypes.txt"
chmod 755 "$G/install.sh" "$G/uninstall.sh"
tar -C "$OUT" -czf "$OUT/MiaoSend_${VER}_kylin_x86_64_portable.tar.gz" "$(basename "$G")"
ls -la "$OUT"
