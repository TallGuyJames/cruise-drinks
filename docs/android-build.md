# Android build (Port & Pour)

Capacitor 9 shell in `android/`. Web assets come from `www/`. App id `com.singletongrouptravel.portandpour`, versionCode 1, versionName 0.1.0.
Versions: Gradle 9.8.2 (wrapper), Android Gradle Plugin 9.4.1, compileSdk 37, targetSdk 37, minSdk 26 (see `android/variables.gradle`).

## Toolchain
Needs JDK 21 and the Android SDK (platform 37, build-tools 37.0.0). On this machine: `source /c/Users/TallGuy/dev/tools/env.sh` (Git Bash) sets `JAVA_HOME` and `ANDROID_HOME`. Gradle itself is downloaded by the wrapper on first build. `android/local.properties` (gitignored) may hold `sdk.dir=...` if `ANDROID_HOME` is not set.

## Debug APK
```
npm install
npx cap sync android          # copies www/ into the android project; rerun after any change in www/
cd android && ./gradlew assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk` (about 5.3 MB). Install with `adb install -r app-debug.apk` or copy it to a phone.

## Release (Play Store AAB)
```
npx cap sync android
cd android && ./gradlew bundleRelease
```
Output: `android/app/build/outputs/bundle/release/app-release.aab`. Without a signing config this produces an UNSIGNED bundle (fine for a test build, not uploadable). Release builds use R8 minify.

Before each Play upload, increase `versionCode` (integer, must rise every upload) and set `versionName` in `android/app/build.gradle`.

### Create an upload keystore (once)
Keep it OUTSIDE the repo, e.g. `C:\Users\<you>\keys\portandpour-upload.jks`, and back it up (password manager plus a second copy). If you enrol in Play App Signing (recommended) Google holds the app signing key and a lost upload key can be reset; the key you create here is only the upload key.
```
keytool -genkeypair -v -keystore C:\Users\<you>\keys\portandpour-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

### Wire signing (gitignored)
Create `android/keystore.properties` (already in `.gitignore`):
```
storeFile=C:/Users/<you>/keys/portandpour-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```
`android/app/build.gradle` reads it automatically: if the file exists, `release` is signed with it; if not, the release is unsigned. Never commit `*.jks`, `*.keystore` or `keystore.properties` (all ignored).

## Manifest, permissions, backup
- Merged manifest requests only `INTERNET` (needed for optional anonymous stats) plus the app-private signature permission `<applicationId>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` that AndroidX adds automatically (not a user-visible permission).
- Orientation locked to portrait (`screenOrientation="portrait"` on `MainActivity`). Remove that attribute to allow rotation.
- `allowBackup="true"` with explicit `res/xml/backup_rules.xml` (Android 11 and lower) and `res/xml/data_extraction_rules.xml` (Android 12+). Both include shared prefs and files, because Capacitor Preferences stores the user's logs in a SharedPreferences file; backup lets users keep data on a new phone. Nothing is excluded; revisit if secrets are ever stored. The gate, `www/privacy.html` and `docs/data-safety.md` say so ("if Android backup is on, the log is included in your own Google backup"); keep them in step if this changes.
- No `FileProvider`: Capacitor core only needs one for camera capture from `<input type="file">`, which the app does not use, so it and `res/xml/file_paths.xml` were removed.

## Play target API requirement
Google Play: from August 31, 2026, new apps and updates must target Android 16 (API 36) or higher. This project targets 37, which meets it. Source: https://support.google.com/googleplay/android-developer/answer/11926878 (checked 2026-12-11; no later requirement was announced on that page, but it may lag, so confirm in Play Console before each release). Re-check yearly; bump `targetSdkVersion` in `android/variables.gradle` (Capacitor upgrades usually do this).

## Icons and splash (placeholder)
Generated from the existing glass art on the theme colour `#0b3d5c`. Sources: `assets/icon-only.png`, `icon-foreground.png`, `icon-background.png`, `splash.png`, `splash-dark.png`, produced by `assets/make-sources.mjs`. Regenerate:
```
node assets/make-sources.mjs
npx capacitor-assets generate --android
```
This is placeholder quality; redesign later by replacing the five PNGs (1024 px icons, 2732 px splash) and rerunning the second command. Keep icon-foreground art inside the central 66% (adaptive-icon safe zone).

## Not yet verified
The APK has not been installed or run on a device or emulator.
