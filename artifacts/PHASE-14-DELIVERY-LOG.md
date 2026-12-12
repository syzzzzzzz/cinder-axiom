# Phase 14 · Six-field delivery record

Phase 13 freeze: `fa0f85e`. Main already contained the previous 14.1/14.2 work
when the six-field RFC arrived. Preserve those published commits, but qualify
the new tickets only against this RFC's gates.

## 14.0 · Registry and checkpoint directory

- 55 dense material rows; legacy IDs 0–48 unchanged. Six appended records
  for magnet, voltage port, AC coil, ground, graphite, and copper.
- Added versioned PHS3 directory with explicit reserved payload IDs.
  Malformed and unsupported blocks reject; no electromagnetic solve is
  enabled in this ticket.
- An independent process on the prior 14.2 build wrote a tick-27 snapshot
  containing a moving rigid body. The new build cold-loaded it and continued
  to tick 82. The migrated tick-82 control and continuation were identical:
  SHA-256 `63f44f365c4f345163cff1557941e0a0c5e9d9414a9a8f8979402109dfb69f5b`.
- Full local gate: hygiene passed, kernel 62 files / 0 allowances / 0 errors,
  type check passed, tests 532/532 (0 skipped), puzzles 8/8, production build
  with both thermal Wasm variants passed. GameApp.ts: 103 lines.
