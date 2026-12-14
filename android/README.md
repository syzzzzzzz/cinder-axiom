# Cinder Axiom offline Android test build

Native Android WebView wrapper, no server, Internet permission or embedded browser.
Requires Android 8+ and an updated Android System WebView supporting WebGL2.
Includes exactly the contents of the production dist/ under assets/public/.
Uses a local synthetic HTTPS origin for ES modules, Web Workers and local saves.
Do not enable WebView debugging or file:// access to work around rendering issues.
The default shell requests sensor landscape. The playtest shell follows the user’s rotation preference.
Android back targets the game's pause/menu handler, not WebView navigation.

## Rebuild

Install Android SDK Platform 35, Android SDK Build-Tools 35.0.0, JDK 17/21
(including javac and keytool), Python 3.10+, and the Node toolchain.
Point ANDROID_HOME at your local SDK; add the JDK bin directory to PATH.
In the repository root run, in order:

    npm ci
    npm run build
    python android/build_apk.py

For the separate QA flavor, use [the playtest recipe](../ANDROID-PLAYTEST.md).
The `--playtest` flag selects a separate manifest with a different Android application ID;
it does not replace the default app. An in-place update requires the same signing certificate and a non-decreasing version code.

On Windows set ANDROID_HOME with PowerShell and use py -3 instead of python.
The script checks dist assets byte for byte, verifies the signature and alignment.
Output is artifacts/MiniNoita-Android-Test.apk. Private debug key is generated
outside the checkout; retain it to install updates without erasing local saves.
For an isolated CI environment without javac, ECJ_JAR may point at Eclipse
ECJ 3.37.0 (published by org.eclipse.jdt on Maven Central); Android build tools
still provide d8, aapt2, zipalign and apksigner. Never ship a keystore.
No Gradle, Capacitor dependencies, telemetry endpoint or Android runtime download.

## Test on a phone

Open the APK on the device and allow installation from that source for this test.
Or use adb install -r artifacts/MiniNoita-Android-Test.apk from an authorized host.
Test offline cold launch, dual-stick simultaneous gestures, back to pause, switch apps
and resume with no stuck input or doubled voices, rotate, then revisit a save.
Browser emulation and static APK validation are not substitutes for these checks.
