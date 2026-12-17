#!/bin/sh
# Builds "dist/SaveSwap.app". Needs Node and the Xcode command line tools.
set -e
cd "$(dirname "$0")/.."
node build.mjs
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
app="$tmp/SaveSwap.app"; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$tmp/i.iconset"
cp "dist/SaveSwap.html" "$app/Contents/Resources/index.html"
cp mac/Info.plist "$app/Contents/Info.plist"
version=$(node -p "require('./package.json').version"); code=$(node -p "'$version'.split('.').reduce((n, v) => n * 100 + +v, 0)")
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $version" -c "Set :CFBundleVersion $code" "$app/Contents/Info.plist"
for a in arm64 x86_64; do swiftc -O -target $a-apple-macos13.0 mac/Main.swift -o "$tmp/$a"; done
lipo -create "$tmp/arm64" "$tmp/x86_64" -output "$app/Contents/MacOS/SaveSwap"
swiftc mac/icon.swift -o "$tmp/icon" && "$tmp/icon" "$tmp/icon.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$tmp/icon.png" --out "$tmp/i.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$tmp/icon.png" --out "$tmp/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/i.iconset" -o "$app/Contents/Resources/AppIcon.icns"
codesign --force --sign - "$app"
rm -rf "dist/SaveSwap.app"
mv "$app" dist/
echo "dist/SaveSwap.app"
