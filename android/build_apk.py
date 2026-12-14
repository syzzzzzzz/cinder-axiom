"""Assemble an offline release with the official Android SDK, without Gradle."""
import argparse
import hashlib
import os
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile
from init_keystore import DEFAULT_KEY

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--dist", type=Path, default=ROOT.parent / "dist")
parser.add_argument("--output", type=Path, default=ROOT.parent / "artifacts" / "cinder-axiom-release.apk")
parser.add_argument("--keystore", type=Path, default=DEFAULT_KEY)
parser.add_argument("--key-alias", default="cinder-axiom-release")
parser.add_argument("--version-name", default="2.3.1-qa.9")
parser.add_argument("--version-code", type=int, help="Minimum versionCode to reserve; never decreases the counter")
parser.add_argument("--qa", action="store_true", help="Enable the local-only QA capture and ZIP export bridge")
parser.add_argument("--playtest", action="store_true", help="Build the side-by-side Android playtest application")
args = parser.parse_args()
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
    subprocess.run([str(i) for i in cmd], check=True)

def capture(*cmd):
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

for name in ["index.html", "audio/manifest.json", "audio-asset-reader.js"]:
    if not (args.dist / name).is_file():
        raise SystemExit(f"Missing dist/{name}; build the game first")
files = sorted(f for f in args.dist.rglob("*") if f.is_file())
if args.dist.is_symlink() or any(f.is_symlink() for f in args.dist.rglob("*")):
    raise SystemExit("Refusing a symlink in dist")
if not any(f.suffix == ".js" for f in (args.dist / "assets").glob("*")):
    raise SystemExit("Missing game JS")
with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
    package_id = "com.mininoita.demo.playtest" if args.playtest else "com.cinderaxiom.game"
    version_code = reserve_version(package_id)
    xml = manifest.read_text(encoding="utf-8")
    xml = re.sub(r'android:versionCode="[^"]+"', f'android:versionCode="{version_code}"', xml)
    xml = re.sub(r'android:versionName="[^"]+"', f'android:versionName="{args.version_name}"', xml)
    generated_manifest = work / "AndroidManifest.xml"
    generated_manifest.write_text(xml, encoding="utf-8")
    res = work / "res"
    run("node", ROOT.parent / "scripts" / "generate-android-icons.mjs", res)
    compiled = work / "resources.zip"
    run(tool("aapt2"), "compile", "--dir", res, "-o", compiled)
    classes = work / "classes"
    classes.mkdir()
    dex = work / "dex"
    dex.mkdir()
    sources = sorted(ROOT.glob("src/**/*.java"))
    build_settings = work / "BuildSettings.java"
    qa = "true" if args.qa else "false"
    build_settings.write_text(
        "package com.mininoita.demo; final class BuildSettings { static final boolean QA = " + qa + "; }",
        encoding="ascii",
    )
    sources.append(build_settings)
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
            or "application-label:'熔序 / Cinder Axiom'" not in badging
            or not re.search(r"^application-icon-\d+:'[^']+'", badging, re.M)
            or "application-debuggable" in badging or "uses-permission" in badging):
        raise SystemExit("Release package/icon/label/debuggable/permission check failed.")
    print("=== aapt2 dump xmltree --file AndroidManifest.xml ===", flush=True)
    tree = capture(tool("aapt2"), "dump", "xmltree", signed, "--file", "AndroidManifest.xml")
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
