"""Assemble an offline release with the official Android SDK, without Gradle."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import shlex
import subprocess
import sys
import tempfile
import zipfile
from init_keystore import DEFAULT_KEY

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--dist", type=Path, default=ROOT.parent / "dist")
parser.add_argument("--output", type=Path, help="Defaults to a versioned, flavor-specific APK filename")
parser.add_argument("--keystore", type=Path, default=DEFAULT_KEY)
parser.add_argument("--key-alias", default="cinder-axiom-release")
parser.add_argument("--version-name", help="Override Android versionName for a compatibility build")
parser.add_argument("--version-code", type=int, help="Minimum versionCode to reserve; never decreases the counter")
parser.add_argument("--qa", action="store_true", help="Enable the local-only QA capture and ZIP export bridge")
parser.add_argument("--playtest", action="store_true", help="Build the side-by-side Android playtest application")
args = parser.parse_args()
metadata = json.loads((ROOT.parent / "package.json").read_text(encoding="utf-8"))
release_version = metadata["version"]
flavor = "qa" if args.qa else "release"
flavor_suffix = "-legacy-qa" if args.playtest else "-qa" if args.qa else "-release"
if args.playtest and not args.qa:
    parser.error("--playtest is a legacy QA variant and requires --qa")
if args.version_name is not None and not args.playtest:
    parser.error("--version-name is only supported for the legacy compatibility variant")
args.version_name = args.version_name or release_version + ("-qa" if args.qa else "")
args.output = args.output or ROOT.parent / "artifacts" / f"cinder-axiom-{release_version}{flavor_suffix}.apk"
print("UTC:", datetime.now(timezone.utc).isoformat(timespec="seconds"), flush=True)
print("$", shlex.join(["python3", *sys.argv]), flush=True)
manifest = ROOT / ("AndroidManifest.playtest.xml" if args.playtest else "AndroidManifest.xml")
if args.playtest and (args.keystore == DEFAULT_KEY or args.key_alias == "cinder-axiom-release"):
    raise SystemExit("Compatibility build requires explicit --keystore and --key-alias for the original signer.")
if not args.keystore.is_file() or not os.getenv("CINDER_ANDROID_KS_PASS"):
    raise SystemExit("Release signing requires a persistent keystore and CINDER_ANDROID_KS_PASS; "
                     "see android/README.md. No debug fallback.")
if not re.fullmatch(r"[0-9][0-9A-Za-z.\-]{0,39}", args.version_name):
    raise SystemExit("Invalid --version-name")
sdk_home = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
if not sdk_home:
    raise SystemExit("Set ANDROID_HOME or ANDROID_SDK_ROOT first.")
sdk = Path(sdk_home)
bt = sdk / "build-tools" / "35.0.0"
platform = sdk / "platforms" / "android-35" / "android.jar"
win = os.name == "nt"
def tool(name):
    extension = (".bat" if name in ("apksigner", "d8") else ".exe") if win else ""
    return str(bt / (name + extension))

def run(*cmd):
    print("$", shlex.join(map(str, cmd)), flush=True)
    subprocess.run([str(i) for i in cmd], check=True)

def capture(*cmd):
    print("$", shlex.join(map(str, cmd)), flush=True)
    result = subprocess.run([str(i) for i in cmd], check=True, stdout=subprocess.PIPE)
    output = result.stdout.decode("utf-8", errors="replace")
    print(output, end="", flush=True)
    return output


def reserve_version(package_id):
    # Lock only the reservation: simultaneous builds must not reuse a code.
    private = DEFAULT_KEY.parent
    private.mkdir(mode=0o700, exist_ok=True)
    ledger = private / (package_id + ".version")
    lock = ledger.with_suffix(".lock")
    try:
        lock.mkdir()
    except FileExistsError:
        raise SystemExit("Another build is reserving a version code; retry shortly.")
    try:
        previous = int(ledger.read_text()) if ledger.exists() else 20310
        code = max(previous + 1, args.version_code or 20311)
        if not 20311 <= code <= 2100000000:
            raise SystemExit("Reserved Android versionCode is out of range.")
        staging = ledger.with_suffix(".tmp")
        staging.write_text(str(code) + "\n", encoding="ascii")
        staging.replace(ledger)
        return code
    finally:
        lock.rmdir()


def digest(data):
    return hashlib.sha256(data).hexdigest()

for name in ["index.html", "audio/manifest.json", "audio-asset-reader.js", "cinder-build.json"]:
    if not (args.dist / name).is_file():
        raise SystemExit(f"Missing dist/{name}; build the game first")
build = json.loads((args.dist / "cinder-build.json").read_text(encoding="utf-8"))
if build != {"schema": 1, "name": "cinder-axiom", "version": release_version, "flavor": flavor}:
    raise SystemExit(f"Wrong dist flavor or version: expected {release_version} {flavor}; rebuild separately.")
for module in ("thermal-scalar", "thermal-simd", "field-solver"):
    f = args.dist / "wasm" / (module + ".wasm")
    if not f.is_file() or not f.read_bytes().startswith(b"\x00asm\x01\x00\x00\x00"):
        raise SystemExit(f"Missing or invalid WASM payload {f.name}; run npm run build:release first.")
files = sorted(f for f in args.dist.rglob("*") if f.is_file())
if args.dist.is_symlink() or any(f.is_symlink() for f in args.dist.rglob("*")):
    raise SystemExit("Refusing a symlink in dist")
if not any(f.suffix == ".js" for f in (args.dist / "assets").glob("*")):
    raise SystemExit("Missing game JS")
with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
    package_id = "com.mininoita.demo.playtest" if args.playtest else "com.cinderaxiom.game"
    if args.qa and not args.playtest:
        package_id += ".qa"
    version_code = reserve_version(package_id)
    xml = manifest.read_text(encoding="utf-8")
    xml = re.sub(r'android:versionCode="[^"]+"', f'android:versionCode="{version_code}"', xml)
    xml = re.sub(r'android:versionName="[^"]+"', f'android:versionName="{args.version_name}"', xml)
    xml = re.sub(r'package="[^"]+"', f'package="{package_id}"', xml, count=1)
    generated_manifest = work / "AndroidManifest.xml"
    generated_manifest.write_text(xml, encoding="utf-8")
    res = work / "res"
    run("node", ROOT.parent / "scripts" / "generate-android-icons.mjs", res)
    app_label = "熔序 / Cinder Axiom" + (" · QA" if args.qa else "")
    if args.qa:
        for strings in res.glob("values*/*.xml"):
            strings.write_text(strings.read_text(encoding="utf-8").replace("熔序 / Cinder Axiom", app_label),
                               encoding="utf-8")
    compiled = work / "resources.zip"
    run(tool("aapt2"), "compile", "--dir", res, "-o", compiled)
    classes = work / "classes"
    classes.mkdir()
    dex = work / "dex"
    dex.mkdir()
    sources = sorted(ROOT.glob("src/**/*.java"))
    sources.extend(sorted((ROOT / "flavors" / flavor).glob("*.java")))
    ecj = os.environ.get("ECJ_JAR")
    if ecj:
        run("java", "-jar", ecj, "-1.8", "-proc:none", "-bootclasspath", platform, "-d", classes, *sources)
    else:
        run("javac", "-source", "8", "-target", "8", "-bootclasspath", platform, "-d", classes, *sources)
    run(tool("d8"), "--min-api", "26", "--lib", platform, "--output", dex, *classes.rglob("*.class"))
    raw = work / "base.apk"
    run(tool("aapt2"), "link", "-o", raw, "-I", platform, "--manifest", generated_manifest, compiled)
    with zipfile.ZipFile(raw, "a", compression=zipfile.ZIP_DEFLATED) as package:
        package.write(dex / "classes.dex", "classes.dex")
        for f in files:
            package.write(f, "assets/public/" + f.relative_to(args.dist).as_posix())
    aligned = work / "aligned.apk"
    run(tool("zipalign"), "-f", "4", raw, aligned)
    signed = work / "release.apk"
    run(tool("apksigner"), "sign", "--ks", args.keystore, "--ks-key-alias", args.key_alias,
        "--ks-pass", "env:CINDER_ANDROID_KS_PASS", "--v1-signing-enabled", "true",
        "--v2-signing-enabled", "true", "--v3-signing-enabled", "true",
        "--v4-signing-enabled", "false", "--out", signed, aligned)
    print("=== aapt2 dump badging ===", flush=True)
    badging = capture(tool("aapt2"), "dump", "badging", signed)
    if (f"package: name='{package_id}' versionCode='{version_code}'" not in badging
            or f"application-label:'{app_label}'" not in badging
            or not re.search(r"^application-icon-\d+:'[^']+'", badging, re.M)
            or "application-debuggable" in badging or "uses-permission" in badging):
        raise SystemExit("Release package/icon/label/debuggable/permission check failed.")
    print("=== aapt2 dump xmltree --file AndroidManifest.xml ===", flush=True)
    tree = capture(tool("aapt2"), "dump", "xmltree", signed, "--file", "AndroidManifest.xml")
    if not re.search(r"android:screenOrientation\(0x[0-9a-f]+\)=(?:0x0*6|6)(?:\s|$)", tree):
        raise SystemExit("Expected Android sensorLandscape orientation (6).")
    for field, value in (("debuggable", "false"), ("usesCleartextTraffic", "false"),
                         ("allowBackup", "false"), ("icon", "@"), ("roundIcon", "@")):
        if not re.search(rf"android:{field}\(0x[0-9a-f]+\)={value}", tree):
            raise SystemExit(f"Invalid or missing Release manifest field: {field}")
    print("=== apksigner verify --verbose --print-certs ===", flush=True)
    capture(tool("apksigner"), "verify", "--verbose", "--print-certs", signed)
    # v1 is unused on API >=26 when stronger signatures are present; verify it explicitly.
    print("=== apksigner verify --verbose --print-certs --min-sdk-version 23 ===", flush=True)
    certificate = capture(tool("apksigner"), "verify", "--verbose", "--print-certs",
                          "--min-sdk-version", "23", signed)
    if "android debug" in certificate.lower() or not all(
        re.search(rf"^Verified using v{scheme} .+: true$", certificate, re.M) for scheme in (1, 2, 3)
    ):
        raise SystemExit("Missing Release signature scheme or unexpected debug certificate.")
    run(tool("zipalign"), "-c", "4", signed)
    with zipfile.ZipFile(signed) as apk:
        assets = {n for n in apk.namelist() if n.startswith("assets/public/")}
        expected = {"assets/public/" + f.relative_to(args.dist).as_posix() for f in files}
        if assets != expected or not all(digest(apk.read("assets/public/" + f.relative_to(args.dist).as_posix()))
                                         == digest(f.read_bytes()) for f in files):
            raise SystemExit("Release assets do not match the web build.")
        names = set(apk.namelist())
        dex_has_bridge = b"Lcom/mininoita/demo/QaFileBridge;" in apk.read("classes.dex")
        js_has_bridge = any(b"CinderQa" in apk.read(n) for n in assets if n.endswith(".js"))
        css_has_recorder = any(b"#qaRecorder" in apk.read(n) for n in assets if n.endswith(".css"))
        if dex_has_bridge != args.qa or js_has_bridge != args.qa or css_has_recorder != args.qa:
            raise SystemExit("QA capture/export found in wrong flavor, or missing from QA.")
        print("APK flavor:", flavor, "Dex QA bridge:", dex_has_bridge, "JS QA bridge:", js_has_bridge,
              "QA styles:", css_has_recorder)
        for icon in ("ic_launcher", "ic_launcher_round"):
            if f"res/mipmap-anydpi-v26/{icon}.xml" not in names:
                raise SystemExit(f"Missing adaptive icon: {icon}")
            for density in ("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"):
                if f"res/mipmap-{density}-v4/{icon}.png" not in names:
                    raise SystemExit(f"Missing {density} raster icon: {icon}")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(signed, args.output)
    print(f"{args.output}: {args.output.stat().st_size} bytes; {len(files)} matched assets")
    print("SHA-256:", digest(args.output.read_bytes()))
