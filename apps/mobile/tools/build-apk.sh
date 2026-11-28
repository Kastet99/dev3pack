#!/bin/sh
# Builds the release APK (arm64) into apps/mobile/dist/founder-arena.apk.
# On the shared build machine run it through the lock:
#   scripts/heavy.sh apps/mobile/tools/build-apk.sh [--prebuild]
set -eu
app=$(cd "$(dirname "$0")/.." && pwd)
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export NODE_ENV=production
cd "$app"
if [ "${1:-}" = "--prebuild" ] || [ ! -d android ]; then
  npx expo prebuild -p android --clean --no-install
fi
cd android
status=0
./gradlew :app:assembleRelease --console=plain --max-workers=3 --no-parallel || status=$?
./gradlew --stop || true
[ "$status" -eq 0 ] || exit "$status"
mkdir -p "$app/dist"
cp app/build/outputs/apk/release/app-release.apk "$app/dist/founder-arena.apk"
ls -l "$app/dist/founder-arena.apk"
