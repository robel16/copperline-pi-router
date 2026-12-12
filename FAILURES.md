# Observed Failures & Prediction Scoring (`FAILURES.md`)

## 1. Scoring `PREDICTIONS.md` (Brier Score)

| Prediction (`PREDICTIONS.md`) | Forecast $p_i$ | Outcome $o_i$ | Squared Error | Mechanism Explanation (Hits & Misses) |
| :--- | :---: | :---: | :---: | :--- |
| 1. `policy-gate-mislabelled-source` | 0.25 | **0 (Miss)** | 0.0625 | **Why it did not happen:** `evaluatePolicy()` (`src/policy.ts`) checks `requiredFloorForPaths()` on `touchedPaths` *after* engine advice (never trusting a `source` label), and `delegate_subtask` was not invoked by Pi in the 5 held-out runs. |
| 2. `gateway-free-tier-rate-limit` | 0.85 | **1 (Hit)** | 0.0225 | **Observed:** `HTTP 429` on `gemma-4-31b-it:free` (pre-check), `0` tokens across 4 turns on `nesquena__hermes-webui-330_interface` (`heldout-b`), and 4-turn early stops on `nemotron-3-ultra-550b-a55b:free` (`heldout-best`). |
| 3. `usage-cache-field-renamed` | 0.45 | **1 (Hit)** | 0.3025 | **Observed:** `local-smoke-1` recorded synthetic `billedCostUsd: $0.000168` on `:free` until `computeActualUsageCost()` forced `$0` when `billedZeroOnFreeTier: true`; `nemotron-3-ultra-550b-a55b:free` also reported `0` `cacheRead` tokens in `heldout-best`. |

$$\text{Brier Score} = \frac{0.0625 + 0.0225 + 0.3025}{3} = \mathbf{0.1292} \quad (< 0.25)$$

## 2. Unpredicted Failures & Fixes

1. **Docker `XDG_CONFIG_HOME` broke Harbor's `nvm` install (`tuning-smoke`):** `XDG_CONFIG_HOME=/workspace/.config` diverted `nvm` away from `$HOME/.nvm`. Fixed in `harbor_routed_pi.py` with Node `v22.19.0` `.tar.gz` + `$HOME/.nvm/nvm.sh`.
2. **Retired model IDs (`tuning-smoke-6`, `google-smoke`) & upstream `402`/`503`:** `google/gemini-2.5-pro-preview` (`404`), `google/gemini-2.5-pro` (`404`), OpenRouter `402 in_flight_budget_exhausted` (`tuning-smoke-7`), and Google AI Studio `503 UNAVAILABLE` on `gemini-3.8-flash` (`google-smoke`).
3. **Trace `taskOutcome` & `latencyTargetMs` gaps (`src/index.ts`, `src/policy.ts`):** `agent_end` previously hardcoded `"passed"` before Harbor's verifier ran (fixed to `"completed_unverified"` / `"failed"`), and `latencyTargetMs` was unenforced (fixed with `latency_target_step_down`).
