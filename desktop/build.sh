#!/bin/bash
# 构建 RunCat Neo.app —— 桌面悬浮版
# 用法: ./build.sh
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$DIR")"
APP="$ROOT/dist/RunCat Neo.app"

echo "==> 清理旧构建"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"

echo "==> 编译 Swift"
swiftc -O -target arm64-apple-macos11.0 \
  -framework Cocoa -framework WebKit \
  -o "$APP/Contents/MacOS/RunCatNeo" \
  "$DIR/RunCatNeo.swift"

echo "==> 拷贝网页资源"
cp "$ROOT/index.html" "$ROOT/runner.js" "$APP/Contents/Resources/web/"

echo "==> 写入 Info.plist"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>RunCat Neo</string>
  <key>CFBundleDisplayName</key><string>RunCat Neo</string>
  <key>CFBundleIdentifier</key><string>com.runcatneo.desktop</string>
  <key>CFBundleVersion</key><string>1.0.0</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleExecutable</key><string>RunCatNeo</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSUIElement</key><true/>
  <key>CFBundleIconFile</key><string>AppIcon</string>
</dict>
</plist>
PLIST

echo "==> 生成图标"
# 用网页版精灵表第 1 帧当图标：先用无头浏览器渲染，再转 icns
ICON_PNG="$ROOT/dist/icon.png"
if [ -f "$DIR/make-icon.js" ]; then
  node "$DIR/make-icon.js" "$ICON_PNG" || true
fi
if [ -f "$ICON_PNG" ]; then
  ICONSET="$ROOT/dist/AppIcon.iconset"
  rm -rf "$ICONSET"; mkdir -p "$ICONSET"
  for sz in 16 32 64 128 256 512; do
    sips -z $sz $sz "$ICON_PNG" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null 2>&1 || true
    sips -z $((sz*2)) $((sz*2)) "$ICON_PNG" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null 2>&1 || true
  done
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns" 2>/dev/null || \
    cp "$ICON_PNG" "$APP/Contents/Resources/AppIcon.png"
  rm -rf "$ICONSET"
fi

echo "==> 签名（ad-hoc）"
codesign --force --deep --sign - "$APP" 2>/dev/null || echo "   (ad-hoc 签名跳过)"

echo ""
echo "✅ 构建完成: $APP"
echo "   双击运行，或： open \"$APP\""
