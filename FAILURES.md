# Observed Failures & Prediction Scoring (`FAILURES.md`)

## 1. Scoring `PREDICTIONS.md` (Brier Score)

| Prediction (`PREDICTIONS.md`) | Forecast $p_i$ | Observed Outcome $o_i$ | Evidence in Runs | Squared Error $(p_i - o_i)^2$ |
| :--- | :---: | :---: | :--- | :---: |
| 1. `policy-gate-mislabelled-source` | 0.25 | 0 | No floor bypass occurred (`evaluatePolicy()` checks `touchedPaths` after engine advice); `delegate_subtask` was not invoked in held-out runs. | 0.0625 |
| 2. `gateway-free-tier-rate-limit` | 0.85 | 1 | Hit `HTTP 429` on `gemma-4-31b-it:free`, `0` tokens on `nesquena__hermes-webui-330_interface` in `heldout-b`, and 4-turn early stops on `nemotron-3-ultra-550b-a55b:free` in `heldout-best`. | 0.0225 |
| 3. `usage-cache-field-renamed` | 0.45 | 1 | `local-smoke-1` recorded synthetic `billedCostUsd: $0.000168` on `:free` until `computeActualUsageCost()` forced `$0`; `nemotron-3-ultra-550b-a55b:free` reported `0` `cacheRead` tokens in `heldout-best`. | 0.3025 |

$$\text{Brier Score} = \frac{0.0625 + 0.0225 + 0.3025}{3} = \mathbf{0.1292}$$

## 2. Concrete Failures Observed & Mitigations

1. **Free-tier early stops & empty responses (`heldout-b`, `heldout-best`):**
   - `nesquena__hermes-webui-330_interface` in `heldout-b` produced `0` tokens across 4 turns; all 4 switched tasks in `heldout-best` ended after 4 turns on `nemotron-3-ultra-550b-a55b:free` with `0` `cacheRead` tokens.
2. **Trace outcome label mismatch (`src/index.ts`):**
   - `agent_end` previously hardcoded `logger.finalizeOutcome("passed")` before Harbor's verifier ran, disagreeing with `0/5` held-out test passes. Fixed to record `"completed_unverified"` (or `"failed"`/`"aborted"` on error, or `PI_ROUTER_TASK_OUTCOME`).
3. **Unenforced `latencyTargetMs` (`src/policy.ts`):**
   - `policy.json` declared `latencyTargetMs: 15000` without enforcement in `evaluatePolicy()`. Fixed by tracking `lastLatencyMs` in `turn_end` and stepping down 1 tier when `lastLatencyMs > latencyTargetMs` (`latency_target_step_down`).
4. **Harbor container & upstream API failures during tuning:**
   - `XDG_CONFIG_HOME=/workspace/.config` broke Harbor's default `nvm` install (`tuning-smoke`); fixed in `harbor_routed_pi.py` using Node `v22.19.0` `.tar.gz` + `$HOME/.nvm/nvm.sh`.
   - OpenRouter retired `google/gemini-2.5-pro-preview` (`404`) and hit `402 in_flight_budget_exhausted` (`tuning-smoke-7`); Google AI Studio returned `503 UNAVAILABLE` on `gemini-3.8-flash` (`google-smoke`).
