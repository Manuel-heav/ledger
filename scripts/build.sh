#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -d .local/java17/Contents/Home ]]; then source scripts/toolchain.sh; fi
export NODE_ENV=production EXPO_NO_TELEMETRY=1
mkdir -p .local artifacts
# Metro must re-embed configuration when the public project settings change.
if [[ -f .env.local ]]; then
  export EXPO_PUBLIC_SUPABASE_URL="$(node --env-file=.env.local -p 'process.env.EXPO_PUBLIC_SUPABASE_URL || ""')"
  export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$(node --env-file=.env.local -p 'process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""')"
fi
if [[ ! -d android ]]; then node_modules/.bin/expo prebuild --no-install --platform android; fi
grep -q 'scripts/ndk.gradle' android/build.gradle || printf '\napply from: "../scripts/ndk.gradle"\n' >> android/build.gradle
grep -qx 'expo.sqlite.useSQLCipher=true' android/gradle.properties || { echo 'SQLCipher must be enabled. Regenerate the native project.'; exit 1; }
umask 077
if [[ ! -f .local/release.jks ]]; then
 openssl rand -hex 32 > .local/keypass
 keytool -genkeypair -keystore .local/release.jks -alias ledger -keyalg RSA -keysize 3072 -validity 10000 -storepass:file .local/keypass -dname "CN=Ledger Android"
fi
export LEDGER_STORE="$PWD/.local/release.jks"
export LEDGER_PASS="$(cat .local/keypass)"
node <<'JS'
const fs=require('fs'),p='android/app/build.gradle';let t=fs.readFileSync(p,'utf8')
// Expo prebuild may have been run for an earlier version of this app.
const {expo}=require('./app.json')
t=t.replace(/versionCode \d+/, 'versionCode '+expo.android.versionCode)
   .replace(/versionName "[^"]+"/, 'versionName '+JSON.stringify(expo.version))
if(!t.includes('LEDGER_STORE')){
 t=t.replace('signingConfigs {',`signingConfigs {
        ledger {
            storeFile file(System.getenv('LEDGER_STORE') ?: 'release.jks')
            storePassword System.getenv('LEDGER_PASS')
            keyAlias 'ledger'
            keyPassword System.getenv('LEDGER_PASS')
        }`)
 const idx=t.indexOf('release {', t.indexOf('buildTypes {'))
 if(idx<0) throw Error('Missing release variant')
 t=t.slice(0,idx)+t.slice(idx).replace('signingConfig signingConfigs.debug','signingConfig signingConfigs.ledger')
 if(!t.includes('signingConfig signingConfigs.ledger'))throw Error('No release signing configuration')
}
fs.writeFileSync(p,t)
JS
(cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures="${ABIS:-arm64-v8a,armeabi-v7a}" --max-workers=4 -Dorg.gradle.jvmargs="-Xmx4096m -XX:MaxMetaspaceSize=1g" --console=plain)
cp android/app/build/outputs/apk/release/app-release.apk artifacts/Ledger.apk
chmod 644 artifacts/Ledger.apk
"${ANDROID_HOME}/build-tools/36.0.0/apksigner" verify --verbose --print-certs artifacts/Ledger.apk
shasum -a 256 artifacts/Ledger.apk > artifacts/Ledger.apk.sha256
