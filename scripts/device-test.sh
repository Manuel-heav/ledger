#!/usr/bin/env bash
# Runs only on the project's disposable emulator. No real-device data is touched.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -d .local/java17 ]]; then source scripts/toolchain.sh; fi
export ANDROID_SERIAL=emulator-5588
[[ "$(adb emu avd name | head -1 | tr -d '\r')" == 'LedgerQA' ]] || { echo 'Use LedgerQA on port 5588'; exit 2; }
dir=.local/uitest
mkdir -p "$dir/classes"
sdk="$ANDROID_HOME/platforms/android-36/android.jar"
export PATH="$ANDROID_HOME/build-tools/36.0.0:$PATH"
javac --release 11 -classpath "$sdk" -d "$dir/classes" tests/android/LedgerSmoke.java
d8 --lib "$sdk" --min-api 26 --output "$dir" "$dir"/classes/app/ledgerprivate/tests/*.class
aapt2 link -I "$sdk" --manifest tests/android/AndroidManifest.xml -o "$dir/test-unsigned.apk"
(cd "$dir" && zip -q -u test-unsigned.apk classes.dex) || [[ $? == 12 ]]
zipalign -f 4 "$dir/test-unsigned.apk" "$dir/aligned.apk"
apksigner sign --ks .local/release.jks --ks-pass file:.local/keypass --out "$dir/check.apk" "$dir/aligned.apk"
adb install -r artifacts/Ledger.apk
adb install -r "$dir/check.apk"
if [[ -z "${1:-}" ]]; then
  adb shell am instrument -w app.ledgerprivate.tests/.LedgerSmoke | tee "$dir/result.txt"
  grep -q 'LEDGER_DEVICE_PASS' "$dir/result.txt"
fi
if [[ "${1:-}" != 'reports' ]]; then
  adb shell am instrument -w -e stage reopen app.ledgerprivate.tests/.LedgerSmoke | tee "$dir/reopen.txt"
grep -q 'LEDGER_REOPEN_PASS' "$dir/reopen.txt"
fi
adb shell am instrument -w -e stage reports app.ledgerprivate.tests/.LedgerSmoke | tee "$dir/reports.txt"
grep -q 'LEDGER_REPORTS_PIN_PASS' "$dir/reports.txt"
