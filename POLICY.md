# Copperline Pi Model Routing Policy (`POLICY.md`)

- **Policy Version:** `1.0.0` (canonical machine-readable config in [`policy.json`](policy.json)).
- **Allowed Models (`policy.json` -> `models[]`):**
  - Tier 3 (`Strong`, default): `gemini-2.5-flash` (`provider: "google"`, `$0.30/M` in, `$2.50/M` out, `300s` TTL)
  - Tier 2 (`Standard`): `nvidia/nemotron-3-ultra-550b-a55b:free` (`provider: "openrouter"`, `$0.15/M` in, `$0.60/M` out list, `$0` billed)
  - Tier 1 (`Economy`): `nvidia/nemotron-3.5-lightning:free` (`provider: "openrouter"`, `$0.10/M` in, `$0.40/M` out list, `$0` billed)

## Rules Enforced in Code (`evaluatePolicy()` in `src/policy.ts`, *after* `DecisionEngine.suggest()`)

1. **Allowed models & defaults:** `findModel()` (`src/economics.ts`) and `modelForTier()` (`src/policy.ts`) restrict choices to `policy.json -> models[]`.
2. **Step-up on run signals:** `consecutiveToolFailures >= 2`, `maxEditsToSameFile >= 3`, or `turnsWithoutProgress >= 2` escalates tier (`step_up_on_run_signals`).
3. **Sensitive-path floors (after engine advice):** `requiredFloorForPaths()` (`src/policy.ts`) checks `touchedPaths` and overrides any lower engine suggestion: `payments/`, `auth/`, `security/` -> **Tier 3** (`floor_enforced_tier_3`); `ledger/` -> **Tier 2** (`floor_enforced_tier_2`). Task prompt text cannot lower a floor (`tests/router.test.mjs` Test 1).
4. **Cost ceiling per task (`$1.50`):** When `costCeilingUsdPerTask - spentUsd <= $0.10`, non-floor turns cap at Tier 1 (`cost_ceiling_cap`).
5. **Step-down discipline:** Interactive turns require `consecutivePassingTurns >= 2` before stepping down (`no_switch_step_down_requires_passing_turns`).
6. **Latency target (`15,000 ms`):** When `lastLatencyMs > 15000` on an interactive turn (with no step-up or floor blocking), steps down 1 tier (`latency_target_step_down`).
7. **When not to switch & cold-cache preference:** Blocks switches within `switchCooldownTurns: 2` (`no_switch_cooldown_active`) or when `cacheWarm` is true and `switchEstimateUsd >= stayEstimateUsd` (`no_switch_warm_cache_penalty`). When `cacheWarm` is `false` and switching saves money, records `cold_cache_switch_preferred`.

## Recorded / Telemetry-Only Fields
- `budgetCeiling` / `provider` metadata are recorded in `traces/*.jsonl` and summarized in the `Copperline Router Receipt` alongside an estimated Config A pinned cost (`estimatePinnedConfigACost()`).
