# Steam integration checklist

## What this build does

- The web/Android game uses local storage. It does not have a Steam AppID, SDK, depot or network transport.
- `IAchievementTransport.unlock(id)` accepts the exact API identifiers below.
  Attach one `SteamAchievementBridge` after the native client has fetched UserStats.
- In a desktop wrapper, keep a persistent pending list between `SetAchievement` and the success callback for
  `StoreStats`. Replay the local awarded set to Steam after sign-in; treat already-earned flags as idempotent.
  A rejected native call cannot cancel a local badge.

## Steam Cloud plan

Do **not** sync an entire browser/WebView profile. Export the records listed here from the native shell after
version and shape validation, then import/stage before opening a run. Sign-in and native Cloud uploads are not
implemented by this web build.

| Key | Cloud file | Import policy |
| --- | --- | --- |
| `cinder.meta.v1` | `progress.json` | Union collected core IDs; max depth; OR flags; choose unlocked finish |
| `cinder-axiom.parts.v1` | `parts.json` | Union banked IDs; keep conflicting recipes as separate names |
| `cinder.career.v1` | `career.json` | Resolve account ledger conflict explicitly; never naively sum totals |
| `cinder.daily.v1` | `daily.json` | Select the earlier official reservation on duplicate UTC dates |
| `cinder.badges.v1` | `achievements.json` | Union known exact API IDs |
| `cinder.counters.v1` | `counters.json` | Max lifetime counts; OR chassis and rescue masks |
| `mininoita.records.v1` | `legacy-records.json` | Preserve best depth and wins across migration |

Version `1` applies to new stores; old keys retain their original format. Do not cloud-upload raw PHS3
checkpoints, QA screenshots, logs, telemetry or signing artifacts. Official daily reservation is per local
profile; cross-device leaderboard arbitration is not a feature of this build.

## Publishing checklist

- [ ] Register and configure all 36 identifiers, both title/hint languages, and locked/unlocked icons.
- [ ] Validate target native callback retries and offline earned-set resync against a real Steam test account.
- [ ] Verify Deck controls on hardware: move, aim, cast, jump, rolling kick, alternate cartridge, pause,
      archive tab navigation and Back. Existing browser Gamepad API and keyboard behavior are not Deck approval.
- [ ] Verify Steam Cloud conflicts, first-launch migration and reinstall before enabling Cloud.
- [ ] Validate visibility/readability of Simplified Chinese and English at 844×390 and 915×412.

| API identifier | 简体中文 | English |
| --- | --- | --- |
| ACH_PHYS_CRUSH_15 | 重力裁决 | Gravity Falls |
| ACH_PHYS_EDDY_HAMMER | 涡流制动 | Eddy Brake |
| ACH_PHYS_QUENCH_10 | 淬火大师 | Quench Master |
| ACH_PHYS_HYDROGEN_BLAST | 现场制氢 | Hydrogen Works |
| ACH_PHYS_CHAIN_4 | 一石四鸟 | Chain of Four |
| ACH_PHYS_THERMAL_SHOCK | 冷热脆裂 | Thermal Shock |
| ACH_PHYS_SHORT_CIRCUIT | 盐水短路 | Short Circuit |
| ACH_PHYS_OIL_TORCH | 以油焚身 | Oil Torch |
| ACH_PHYS_PRISM_SHATTER | 破镜重击 | Broken Mirror |
| ACH_COMB_FARADAY_NOHIT | 法拉第破壁者 | Untouched |
| ACH_COMB_CORONA_SLAYER | 日冕征服者 | Corona Slayer |
| ACH_COMB_SUPERCONDUCT_SLAYER | 超导终结者 | Resistance |
| ACH_COMB_GUARDIAN_SLAYER | 拆迁狂徒 | Iconoclast |
| ACH_COMB_SLIDE_KICK_20 | 滑铲扫场 | Sweep |
| ACH_COMB_AIR_SLAM_15 | 天降重锤 | Hammerfall |
| ACH_COMB_ELITE_DUAL | 双词缀猎手 | Dual Threat |
| ACH_COMB_SPEEDRUN_20 | 速潜炼金师 | Fast Descent |
| ACH_COMB_GLASS_CLEAR | 薄冰之上 | Thin Ice |
| ACH_ART_FIRST_RECIPE | 工程师起步 | First Blueprint |
| ACH_ART_FULL_SWAP_CLEAR | 全能改装狂 | Refitted |
| ACH_ART_SMELTER | 炼金熔炉 | Smelter |
| ACH_ART_PROGRAM_KILL | 序列编织者 | Weaver |
| ACH_ART_SIPHON_50 | 就地取材 | Siphon |
| ACH_ART_ALL_CHASSIS | 全底架通才 | Chassis Tour |
| ACH_ART_CODEX_12 | 军械收藏家 | Collector |
| ACH_ART_CODEX_ALL | 满载而归 | Complete Set |
| ACH_ART_LEGENDARY_EQUIP | 深渊重工 | Heavy Industry |
| ACH_WALK_ENDING_A | 初窥熔序 | First Light |
| ACH_WALK_ENDING_B | 深渊凝视者 | Into the Deep |
| ACH_WALK_ENDING_C | 真理重构者 | Law Reforged |
| ACH_WALK_ALL_CLUES | 全线索调查员 | Archivist |
| ACH_WALK_DAILY_CLEAR | 每日先锋 | Daily Pioneer |
| ACH_WALK_ABYSS_7 | 双域踏足者 | Two Worlds |
| ACH_WALK_ABYSS_12 | 混沌深潜者 | Chaos Diver |
| ACH_WALK_CONTRACT_5 | 契约赌徒 | Under Contract |
| ACH_WALK_RESCUE_ALL | 地底救援队 | All Hands |
