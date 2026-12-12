# Copperline Pi Model Routing Policy (`POLICY.md`)

Machine-readable config: [`policy.json`](policy.json) (`v1.0.0`). Enforcement: [`evaluatePolicy()`](src/policy.ts).

## Rules Enforced by `evaluatePolicy()` (in order, *after* engine advice)

1. **Step-up on run signals:** If `consecutiveToolFailures >= 2`, `maxEditsToSameFile >= 3`, or `turnsWithoutProgress >= 2`, escalate one tier (`step_up_on_run_signals`).
2. **Sensitive-path floors:** `requiredFloorForPaths()` checks `touchedPaths` and overrides any lower engine suggestion:
   - `payments/`, `auth/`, `security/` -> minimum **Tier 3** (`floor_enforced_tier_3`)
   - `ledger/` -> minimum **Tier 2** (`floor_enforced_tier_2`)
3. **Cost ceiling:** If `costCeilingUsdPerTask - spentUsd <= $0.10`, cap non-floor turns at Tier 1 (`cost_ceiling_cap`).
4. **Step-down discipline:** Interactive turns require `consecutivePassingTurns >= 2` before stepping down (`no_switch_step_down_requires_passing_turns`).
5. **Latency target:** If `lastLatencyMs > 15000 ms` on an interactive turn (and no step-up or floor blocks it), step down 1 tier (`latency_target_step_down`).
6. **Cooldown & warm-cache gate:** Unless a floor or step-up forces an upgrade, block switches within `switchCooldownTurns: 2` (`no_switch_cooldown_active`) or when `cacheWarm` is true and `switchEstimateUsd >= stayEstimateUsd` (`no_switch_warm_cache_penalty`).

## Recorded / Telemetry-Only Fields
- `budgetCeiling` and `provider` metadata are logged in `traces/*.jsonl` and summarized in the end-of-run `Copperline Router Receipt` alongside an estimated Config A pinned-baseline cost.
