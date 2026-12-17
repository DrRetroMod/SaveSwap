#!/bin/sh
# Builds "dist/SaveSwap.apk" with the Android SDK tools alone (no Gradle). Needs Node, a JDK and the SDK.
# Signs with the Android debug key unless KEYSTORE, KEY_ALIAS and KEYSTORE_PASS are set.
set -e
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"; api=35
tools="$sdk/build-tools/35.0.0"; jar="$sdk/platforms/android-$api/android.jar"
node build.mjs
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/assets" "$tmp/gen" "$tmp/classes"
node -e "
const fs = require('fs'); const page = fs.readFileSync('dist/SaveSwap.html', 'utf8'); if (!page.includes('</head>')) throw new Error('No head in the page');
fs.writeFileSync(process.argv[1], page.replace('</head>', () => '<script>' + fs.readFileSync('android/bridge.js', 'utf8') + '</script></head>'));" "$tmp/assets/index.html"
version=$(node -p "require('./package.json').version"); code=$(node -p "'$version'.split('.').reduce((n, v) => n * 100 + +v, 0)")
"$tools/aapt2" compile --dir android/res -o "$tmp/res.zip"
"$tools/aapt2" link -o "$tmp/a.apk" -I "$jar" --manifest android/AndroidManifest.xml --java "$tmp/gen" -A "$tmp/assets" --min-sdk-version 26 --target-sdk-version $api --version-name "$version" --version-code "$code" "$tmp/res.zip"
javac -nowarn --release 11 -cp "$jar" -d "$tmp/classes" "$tmp/gen/app/saveswap/R.java" android/src/app/saveswap/Main.java
"$tools/d8" --release --min-api 26 --lib "$jar" --output "$tmp" "$tmp"/classes/app/saveswap/*.class
(cd "$tmp" && zip -qj a.apk classes.dex)
"$tools/zipalign" -f 4 "$tmp/a.apk" "$tmp/b.apk"
export PASS="${KEYSTORE_PASS:-android}"
"$tools/apksigner" sign --ks "${KEYSTORE:-$HOME/.android/debug.keystore}" --ks-key-alias "${KEY_ALIAS:-androiddebugkey}" --ks-pass env:PASS --out dist/SaveSwap.apk "$tmp/b.apk"
rm -f dist/SaveSwap.apk.idsig
echo "dist/SaveSwap.apk"
