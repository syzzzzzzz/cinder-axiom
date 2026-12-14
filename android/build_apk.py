"""Build the offline APK on Linux/macOS/Windows using official Android SDK tools."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--dist", type=Path, default=ROOT.parent / "dist")
parser.add_argument("--output", type=Path, default=ROOT.parent / "artifacts" / "MiniNoita-Android-Test.apk")
parser.add_argument("--keystore", type=Path, default=Path.home() / ".android" / "mininoita-test.jks")
parser.add_argument("--qa", action="store_true", help="Enable the local-only QA capture and ZIP export bridge")
parser.add_argument("--playtest", action="store_true", help="Build the side-by-side Android playtest application")
args = parser.parse_args()
manifest = ROOT / ("AndroidManifest.playtest.xml" if args.playtest else "AndroidManifest.xml")
sdk = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
bt = sdk / "build-tools" / "35.0.0"
platform = sdk / "platforms" / "android-35" / "android.jar"
win = os.name == "nt"
def tool(name):
    extension = (".bat" if name in ("apksigner", "d8") else ".exe") if win else ""
    return str(bt / (name + extension))

def run(*cmd):
    subprocess.run([str(i) for i in cmd], check=True)

def digest(data):
    return hashlib.sha256(data).hexdigest()

for name in ["index.html", "audio/manifest.json", "audio-asset-reader.js"]:
    if not (args.dist / name).is_file():
        raise SystemExit(f"Missing dist/{name}; build the game first")
files = sorted(f for f in args.dist.rglob("*") if f.is_file())
if any(f.is_symlink() for f in files):
    raise SystemExit("Refusing a symlink in dist")
if not any(f.suffix == ".js" for f in (args.dist / "assets").glob("*")):
    raise SystemExit("Missing game JS")
with tempfile.TemporaryDirectory() as temp:
    work = Path(temp)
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
    run(tool("aapt2"), "link", "-o", raw, "-I", platform, "--manifest", manifest)
    with zipfile.ZipFile(raw, "a", compression=zipfile.ZIP_DEFLATED) as package:
        package.write(dex / "classes.dex", "classes.dex")
        for f in files:
            package.write(f, "assets/public/" + f.relative_to(args.dist).as_posix())
    aligned = work / "aligned.apk"
    run(tool("zipalign"), "-f", "4", raw, aligned)
    args.keystore.parent.mkdir(exist_ok=True, parents=True)
    if not args.keystore.exists():
        run("keytool", "-genkeypair", "-keystore", args.keystore, "-storepass", "android",
            "-keypass", "android", "-alias", "mininoita-debug", "-keyalg", "RSA", "-keysize", "3072",
            "-validity", "3650", "-dname", "CN=MiniNoita Test Build")
        args.keystore.chmod(0o600)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    run(tool("apksigner"), "sign", "--ks", args.keystore, "--ks-key-alias", "mininoita-debug",
        "--ks-pass", "pass:android", "--v4-signing-enabled", "false", "--out", args.output, aligned)
    run(tool("apksigner"), "verify", "--verbose", "--print-certs", args.output)
    run(tool("zipalign"), "-c", "4", args.output)
    with zipfile.ZipFile(args.output) as apk:
        assets = {n for n in apk.namelist() if n.startswith("assets/public/")}
        expected = {"assets/public/" + f.relative_to(args.dist).as_posix() for f in files}
        assert assets == expected
        assert all(digest(apk.read("assets/public/" + f.relative_to(args.dist).as_posix()))
                   == digest(f.read_bytes()) for f in files)
    print(f"{args.output}: {args.output.stat().st_size} bytes; {len(files)} matched assets")
    print("SHA-256:", digest(args.output.read_bytes()))
