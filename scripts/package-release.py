#!/usr/bin/env python3
"""Collect the already-verified web build and current-version files without bulky images in the source ZIP."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import shutil
from zipfile import ZipFile, ZIP_DEFLATED

parser = ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--report", type=Path, help="Verified report for a release without a fresh panorama")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
artifact = root / "artifacts"
version = json.loads((root / "package.json").read_text())["version"]
lock = json.loads((root / "package-lock.json").read_text())
assert lock["version"] == lock["packages"][""]["version"] == version
name = "MiniNoita-v" + version
panoramas = artifact / "phase9d-panorama-manifest.json"
report = args.report.resolve() if args.report else artifact / f"{name}-Report.json"
proof = json.loads(report.read_text())
assert proof["releaseVersion"] == version and proof["status"] == "passed"
assert (root / "dist" / "index.html").is_file()
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
extras = []
if "colorPanorama" in proof:
    survey = json.loads(panoramas.read_text())
    assert survey["releaseVersion"] == version
    color = next(f for f in survey["sheets"] if f["filename"] == "phase9d-biomes-color.png")
    assert color["sha256"] == sha256((artifact / color["filename"]).read_bytes()).hexdigest()
    assert proof["colorPanorama"]["sha256"] == color["sha256"]
    shutil.copyfile(artifact / color["filename"], out / f"{name}-Biomes-Color.png")
    extras.append(panoramas)
shutil.copyfile(report, out / f"{name}-Report.json")
keep = ["src", "tests", "scripts", "public", "dist", "server", "deploy"]
files = [p for part in keep for p in (root / part).rglob("*") if p.is_file() and "__pycache__" not in p.parts]
files.extend(root / p for p in [".gitignore", "README.md", "index.html", "package.json", "package-lock.json",
                               "tsconfig.json", "tsconfig.test.json"])
files.extend(extras + [report])
archive = out / f"{name}-Source.zip"
with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=7) as output:
    for item in sorted(files):
        output.write(item, "MiniNoita/" + item.relative_to(root).as_posix())
with ZipFile(archive) as output:
    assert output.testzip() is None and "MiniNoita/dist/index.html" in output.namelist()
    assert not any(p.startswith("MiniNoita/artifacts/") and p.endswith(".png") for p in output.namelist())
print(name, "source package:", archive.stat().st_size, "bytes")
