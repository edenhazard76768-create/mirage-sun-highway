#!/usr/bin/env bash
set -euo pipefail

# ==========================================================================
# MIRAGE: SUN HIGHWAY — Standalone Signed Android APK Builder
# Uses Android SDK build-tools directly (zero Maven/internet required!).
# Produces verified release-signed MirageHorizon.apk in dist/
# ==========================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
OUT_DIR="$PROJECT_DIR/build/standalone"
DIST_DIR="$PROJECT_DIR/dist"
KEYSTORE="$PROJECT_DIR/scripts/mirage-release.jks"
KEY_ALIAS="mirage"
KEY_PASS="MirageSun2026"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/compiled_res" "$OUT_DIR/gen" "$OUT_DIR/classes" "$OUT_DIR/dex" "$DIST_DIR"

echo "[1/7] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$PROJECT_DIR/app/src/main/res" -o "$OUT_DIR/compiled_res.zip"

echo "[2/7] Linking resources, manifest, and game assets..."
"$BUILD_TOOLS/aapt2" link \
  -I "$ANDROID_JAR" \
  --manifest "$PROJECT_DIR/app/src/main/AndroidManifest.xml" \
  -A "$PROJECT_DIR/app/src/main/assets" \
  --java "$OUT_DIR/gen" \
  --auto-add-overlay \
  -o "$OUT_DIR/unsigned.apk" \
  "$OUT_DIR/compiled_res.zip"

echo "[3/7] Compiling Java sources (API 35)..."
javac --release 11 \
  -cp "$ANDROID_JAR" \
  -d "$OUT_DIR/classes" \
  "$OUT_DIR/gen/com/mirage/horizon/R.java" \
  "$PROJECT_DIR/app/src/main/java/com/mirage/horizon/MainActivity.java"

echo "[4/7] Converting bytecode to DEX with d8..."
"$BUILD_TOOLS/d8" \
  --min-api 24 \
  --lib "$ANDROID_JAR" \
  --output "$OUT_DIR/dex" \
  $(find "$OUT_DIR/classes" -name "*.class")

echo "[5/7] Packaging classes.dex into APK..."
cp "$OUT_DIR/unsigned.apk" "$OUT_DIR/with_dex.apk"
(cd "$OUT_DIR/dex" && zip -q -u "$OUT_DIR/with_dex.apk" classes.dex)

echo "[6/7] Aligning APK with zipalign..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT_DIR/with_dex.apk" "$OUT_DIR/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "Generating signing keystore..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KEY_PASS" -keypass "$KEY_PASS" \
    -dname "CN=Mirage Sun Highway, OU=Games, O=MirageStudio, L=Riyadh, C=SA" >/dev/null 2>&1
fi

echo "[7/7] Signing & verifying APK with apksigner..."
FINAL_APK="$DIST_DIR/MirageHorizon.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --out "$FINAL_APK" \
  "$OUT_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --print-certs "$FINAL_APK" | head -n 5
"$BUILD_TOOLS/aapt2" dump badging "$FINAL_APK" | head -n 6
ls -lh "$FINAL_APK"
echo "DONE: $FINAL_APK"
