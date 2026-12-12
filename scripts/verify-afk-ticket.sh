#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
log_dir=$(realpath -m "${1:?usage: verify-afk-ticket.sh directory [--render]}")
mkdir -p "$log_dir"
check() {
  local key=$1
  shift
  printf '$' > "$log_dir/$key.log"
  printf ' %q' "$@" >> "$log_dir/$key.log"
  printf '\n' >> "$log_dir/$key.log"
  if ! "$@" >> "$log_dir/$key.log" 2>&1; then
    tail -100 "$log_dir/$key.log"
    return 1
  fi
  printf '%s: exit=0\n' "$key"
}
lines=$(wc -l < src/game/GameApp.ts)
test "$lines" -le 120
printf 'GameApp.ts: %s lines\n' "$lines" | tee "$log_dir/source-limits.log"
if git diff --name-only --diff-filter=ACMR fa0f85e | grep -Ei '\.(png|jpe?g|webp|gif|svg|ico|bmp|avif|mp3|ogg|opus|wav|flac|aac|woff2?|otf|ttf)$'; then
  echo 'Binary or image asset change conflicts with the source-only gate.' >&2
  exit 1
fi
check hygiene npm run check:hygiene
check boundary node scripts/check-kernel-boundary.cjs
grep -q '"allowances":0,"errors":\[\]' "$log_dir/boundary.log"
check typecheck npx --no-install tsc --noEmit
check tests npm test
grep -qx 'ℹ fail 0' "$log_dir/tests.log"
grep -qx 'ℹ skipped 0' "$log_dir/tests.log"
grep -Eq '^ℹ pass [1-9][0-9]*$' "$log_dir/tests.log"
grep -E '^ℹ (tests|pass|fail|skipped) ' "$log_dir/tests.log"
check puzzles npm run verify:puzzles
test "$(grep -c '"pass": true' "$log_dir/puzzles.log")" -eq 8
grep -q '"passed": true' "$log_dir/puzzles.log"
check build npm run build
if [ "${2:-}" = '--render' ]; then
  check glsl node --test tests/glsl-integer-vector-constructors.test.cjs
  check wall node scripts/verify-rc-wall-webgl.mjs --cloud "$log_dir/wall.json"
fi
printf 'AFK gate: PASS\n'
