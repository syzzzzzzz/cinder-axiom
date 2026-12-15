#!/usr/bin/env python3
"""Archive and verify a production build and its reproducible source tree."""
from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import shlex
import subprocess
import sys
from tempfile import NamedTemporaryFile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
KEEP = ("src", "tests", "scripts", "public", "server", "deploy", "android", "crates", "docs", ".github", "artifacts")
TOP = (".gitignore", "LICENSE", "NOTICE", "README.md", "ANDROID-PLAYTEST.md", "index.html", "collapse.html",
       "package.json", "package-lock.json", "tsconfig.json", "tsconfig.test.json", "vite.config.ts")
SKIP_DIRS = {"target", "__pycache__", "node_modules", ".git", ".android-signing", "data"}
SKIP_SUFFIXES = {".apk", ".aab", ".jks", ".keystore", ".p12", ".pfx", ".phs3", ".zip", ".pyc", ".log"}
WASM = ("thermal-scalar.wasm", "thermal-simd.wasm", "field-solver.wasm")

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))

def inventory(base):
    files = {}
    for p in sorted(base.rglob("*")):
        if any(part in SKIP_DIRS for part in p.relative_to(base).parts):
            continue
        if p.is_symlink():
            raise ValueError(f"Refusing symlink: {p.relative_to(base)}")
        if p.is_file():
            if (p.suffix.lower() in SKIP_SUFFIXES or p.name.startswith(".env")
                    or p.name.casefold() in {"keystore.properties", "release.pass"}):
                raise ValueError(f"Unexpected private file or build artifact: {p.relative_to(base)}")
            files[p.relative_to(base).as_posix()] = sha256(p.read_bytes()).hexdigest()
    return files

def committed_source():
    # Only tracked source is eligible, never private captures, caches or local secrets.
    cmd = ["git", "ls-files", "-z", "--", *KEEP, *TOP]
    paths = subprocess.check_output(cmd, cwd=ROOT).decode("utf-8").split("\0")
    files = []
    for name in paths:
        if not name:
            continue
        p = ROOT / name
        if (p.is_symlink() or p.suffix.lower() in SKIP_SUFFIXES or
                any(part in SKIP_DIRS or part.startswith(".env") for part in p.relative_to(ROOT).parts) or
                p.name.casefold() in {"keystore.properties", "release.pass"}):
            raise ValueError(f"Refusing private/linked source: {name}")
        if p.is_file():
            files.append((name, p))
    return files

def package(args, command):
    package_json = read_json(ROOT / "package.json")
    version = package_json["version"]
    lock = read_json(ROOT / "package-lock.json")
    if any(meta["version"] != version or meta["name"] != package_json["name"]
           for meta in (lock, lock["packages"][""])):
        raise ValueError("Lockfile name/version differs from package.json")
    dist = args.dist.resolve(strict=True)
    if args.dist.is_symlink() or not (dist / "index.html").is_file():
        raise ValueError("Missing index.html or symlinked dist")
    marker = read_json(dist / "cinder-build.json")
    if marker != {"schema": 1, "name": package_json["name"], "version": version, "flavor": "release"}:
        raise ValueError("Expected matching formal Release dist; cannot package QA or stale builds")
    for name in WASM:
        if not (dist / "wasm" / name).read_bytes().startswith(b"\0asm\x01\0\0\0"):
            raise ValueError(f"Invalid production WASM file: {name}")
    dist_files = inventory(dist)
    dist_hash = sha256(json.dumps(dist_files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    proof = None
    if args.report:
        proof = read_json(args.report)
        if (proof.get("releaseVersion") != version or proof.get("status") != "passed"
                or proof.get("distSha256") != dist_hash):
            raise ValueError("Release report is not passing or is not bound to this exact dist inventory")
    output = args.output.resolve()
    if output.is_relative_to(dist):
        raise ValueError("Output must be outside the built dist")
    output.mkdir(parents=True, exist_ok=True)
    record = {
        "releaseVersion": version, "status": "passed" if proof else "package-verified-only",
        "generatedUtc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "command": command,
        "distSha256": dist_hash, "distFiles": dist_files,
        "scope": "archive and byte integrity" if not proof else "archive, byte integrity and supplied release evidence"
    }
    src_files = committed_source()
    required_source = {"LICENSE", "NOTICE", "android/build_apk.py", "android/flavors/qa/QaFileBridge.java",
                       "android/flavors/qa/FlavorHooks.java", "android/flavors/release/FlavorHooks.java",
                       "crates/thermal/Cargo.toml", "crates/field-solver/Cargo.toml", "vite.config.ts"}
    missing = required_source.difference(n for n, _ in src_files)
    if missing:
        raise ValueError("Required source not tracked: " + ", ".join(sorted(missing)))
    prefix = f"cinder-axiom-{version}"
    manifest = json.dumps(record, indent=2, ensure_ascii=False) + "\n"
    archive = output / f"{prefix}-Source.zip"
    with NamedTemporaryFile(dir=output, suffix=".tmp", delete=False) as f:
        temporary = Path(f.name)
    try:
        with ZipFile(temporary, "w", ZIP_DEFLATED, compresslevel=7) as z:
            for n, p in src_files:
                z.write(p, f"{prefix}/{n}")
            for n in dist_files:
                z.write(dist / n, f"{prefix}/dist/{n}")
            z.writestr(f"{prefix}/Release-Manifest.json", manifest)
            if proof:
                z.writestr(f"{prefix}/Verification-Report.json", json.dumps(proof, ensure_ascii=False, indent=2))
        with ZipFile(temporary) as z:
            if z.testzip() is not None or any(sha256(z.read(f"{prefix}/dist/{n}")).hexdigest() != h
                                            for n, h in dist_files.items()):
                raise ValueError("ZIP integrity or dist byte verification failed")
        temporary.replace(archive)
    finally:
        temporary.unlink(missing_ok=True)
    (output / f"{prefix}-Release-Manifest.json").write_text(manifest, encoding="utf-8")
    print(record["generatedUtc"], "$", command)
    print(f"{record['status']}: {len(src_files)} source + {len(dist_files)} dist files; {archive.stat().st_size} bytes")
    print("distSha256:", dist_hash)
    print("archiveSha256:", sha256(archive.read_bytes()).hexdigest())

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--dist", type=Path, default=ROOT / "dist")
    parser.add_argument("--report", type=Path, help="Optional passing verification report with exact distSha256")
    try:
        package(parser.parse_args(), shlex.join(["python3", *sys.argv]))
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Release packaging refused: {error}") from error
