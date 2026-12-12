#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
target=wasm32-unknown-unknown
manifest=crates/thermal/Cargo.toml
out=crates/thermal/target
printf 'rustc: '; rustc --version
printf 'cargo: '; cargo --version
if command -v rustup >/dev/null; then rustup target list --installed; fi
if command -v wasm-pack >/dev/null; then wasm-pack --version; else echo "wasm-pack: not found (not required)"; fi
for variant in scalar simd; do
  feature=-simd128
  [ "$variant" != simd ] || feature=+simd128
  printf 'building %s (%s)\n' "$variant" "$feature"
  RUSTFLAGS="-C target-feature=$feature -C link-arg=-zstack-size=65536" \
    cargo build --offline --locked --release --target "$target" --target-dir "$out" --manifest-path "$manifest"
  cp "$out/$target/release/thermal_flux.wasm" "$out/thermal-$variant.wasm"
  sha256sum "$out/thermal-$variant.wasm"
done
