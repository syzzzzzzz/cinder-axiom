# 熔序 / Cinder Axiom Android Release

The native Android wrapper runs the production web bundle fully offline.
Minimum Android 8, target API 35; the system WebView must support WebGL2.
The default application ID is `com.cinderaxiom.game`. Java class names are
unchanged internally. The Android wrapper requests sensorLandscape (both
landscape directions); web builds remain responsive in portrait. Android Back
targets the active game dialog/pause handler, not a history of web pages.

## Build & signing

Android SDK Platform 35, Build Tools 35.0.0, JDK 17/21, Python 3.10+ and
Node are required. Set `ANDROID_HOME` and put the JDK on PATH. Install the
Rust wasm32 target before the strict web build. The shipped APK carries
three external modules in `assets/public/wasm/`; assets must match the source
`dist` byte-for-byte. An ordinary development build is not a release input.

```sh
npm ci
npm run build:release
python android/init_keystore.py
read -rsp 'Release passphrase: ' CINDER_ANDROID_KS_PASS; echo
export CINDER_ANDROID_KS_PASS
python android/build_apk.py --dist dist
unset CINDER_ANDROID_KS_PASS
```

The key initialization step runs only once, prompts without echo, and refuses
to overwrite an existing key. On Windows use `py -3` for Python and inject the
password through a private process environment, not on the command line.
Back up the ignored `.android-signing/` key and version ledger securely and
separately from the source package. Store the password separately. Never
include credentials in source archives, CI logs, or Git.

This project intentionally uses official SDK tools directly instead of Gradle:
compile app/launcher resources, compile Java/Dex, align, sign v1/v2/v3, and
verify the APK before exporting it. Missing credentials stop the build; it
never creates a debug key or publishes an unsigned APK. `versionCode` rises
on every reservation, including failed attempts, per package and checkout.
If transferring to another checkout, transfer the private ledger or supply
`--version-code N` with a release code greater than the installed package.
`--version-code` is a floor, not a way to roll the counter back.

The build-only icon generator emits a 66%-safe adaptive vector foreground,
an obsidian background and five densities of PNG fallbacks for both icon
shapes. These generated files are not committed. Release verifies label,
icons, landscape request, zero requested permissions, no debugging, no cleartext, signature
schemes, alignment and identical assets. With platform minSdk 26, normal
`apksigner verify` skips v1 if v2/v3 is usable; the second verification
explicitly includes API 23 to verify v1 cryptographically. It does not
change the APK's declared minSdk.

The release builder refuses unmarked, stale or QA web bundles and omits
the QA bridge class at compile time. The separate QA build installs as
`com.cinderaxiom.game.qa` (label **熔序 / Cinder Axiom · QA**), with identical
signature requirements. For QA and compatibility instructions see [ANDROID-PLAYTEST.md](../ANDROID-PLAYTEST.md).
For CI without javac, `ECJ_JAR` may point to Eclipse ECJ 3.37.0.
Local release signing is not Google Play signing or a Play Protect
reputation verdict; restricted installs and scanner warnings must still be
verified on the recipient device.
